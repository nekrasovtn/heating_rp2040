// Original vector scenery. Layers move independently and reflect actual house state.
// Bounded visual approximation. Snow settles into a denser layer, meltwater feeds puddles.
function weatherSample(state,a={}){
  const wind=Number(a.wind_speed)||0,unit=String(a.wind_speed_unit||"km/h").toLowerCase();
  const temp=Number(a.temperature);
  return {state,wind:clamp(wind*({"mph":.447,"kn":.514,"m/s":1,"м/с":1}[unit]||1/3.6),0,30),
    temp:a.temperature==null||!Number.isFinite(temp)?null:/F/i.test(a.temperature_unit||"")?(temp-32)/1.8:temp};
}
function advanceWeather(g,to){
  const h=clamp((to-g.at)/3600000,0,96);
  if(!h)return;
  const snow=g.state.startsWith("snow"),rain=/rain|pouring/.test(g.state),sun=g.state==="sunny";
  const melt=Math.max(0,g.temp??0)*.004+(rain?.015:0);
  const old=g.depth;
  const rate=snow?.19:0;
  // Exact integration of snowfall, settling and melting, independent of render frequency.
  const k=rate+.004;
  const change=1-Math.exp(-k*h);
  g.depth=clamp(old*(1-change)+(rate-melt)*change/k,0,1);
  const water=rain?.68:Math.min(old/h,melt)*1.5;
  const loss=water+(sun?.88:.13)+g.wind*.019+Math.max(0,g.temp||0)*.009;
  g.pool=clamp(g.pool+(water/loss-g.pool)*(1-Math.exp(-loss*h)),0,1);
  g.at=to;
}
function landscape(app,id){
  const s=app.h.states[id],now=Date.now();
  if(!available(s))return {depth:0,pool:0,wind:0};
  const key=app.alertKey+".garden."+id, sample=weatherSample(s.state,s.attributes);
  if(app.garden?.key!==key){
    let prev;
    try{prev=JSON.parse(localStorage.getItem(key));}catch{}
    const seed=sample.temp!=null && sample.temp<0 && [11,0,1].includes(new Date().getMonth())?.24:0;
    const valid=prev && typeof prev.state==="string" && [prev.at,prev.depth,prev.wind,prev.pool].every(Number.isFinite) && prev.at<=now;
    const g=app.garden=valid?{...prev,key}:{...sample,key,depth:seed,pool:0,at:now};
    const since=Math.max(now-72*3600000,valid?prev.at:0);
    if(now-since>2*3600000 && app.h.callWS){
      const base={...g,at:since};
      void (async()=>{
        try{
          const data=await app.h.callWS({type:"history/history_during_period",start_time:new Date(since).toISOString(),
            entity_ids:[id],minimal_response:false,no_attributes:false,significant_changes_only:false});
          if(g!==app.garden || !data?.[id]?.length)return;
          for(const row of data[id]){
            const t=(row.lu??row.lc)*1000;
            if(!Number.isFinite(t) || t>now || !row.s || ["unknown","unavailable"].includes(row.s))continue;
            advanceWeather(base,t);
            Object.assign(base,weatherSample(row.s,row.a));
          }
          advanceWeather(base,now);
          g.depth=base.depth;g.pool=base.pool;g.saved=0;app.refresh();
        }catch{} // Recorder is optional.
      })();
    }
  }
  const g=app.garden;
  advanceWeather(g,now);
  const changed=sample.state!==g.state;
  Object.assign(g,sample);
  if(changed || !g.saved || now-g.saved>300000){
    g.saved=now;
    try{localStorage.setItem(key,JSON.stringify(g));}catch{}
  }
  return {wind:g.wind,depth:Math.round(g.depth*100)/100,pool:Math.round(g.pool*100)/100};
}
function scene(lit,weather,hour,{depth=0,pool=0,wind=0}={},yard=0) {
  const night=hour<6 || hour>=21 || weather==="clear-night";
  const snow=weather.startsWith("snow"), wet=/rain|pouring|lightning|snow/.test(weather);
  const season=Math.floor((new Date().getMonth()+1)%12/3);
  const frost=depth>.06;
  const overcast=/cloudy|fog|hail/.test(weather);
  const colors=[
    ["#a9c5e1","#f1e8e8","#d2e6f4"],["#acd8e4","#ffe5de","#ffc68e"],
    ["#89cde9","#f6e8cb","#ffcf7e"],["#9fbacc","#ffcd8e","#dc8e62"]
  ];
  const sky=night?["#1b243e","#585983","#f3ab8b"]:wet || overcast?["#92aabf","#c4d2dc","#d9e3ed"]:colors[season];
  const pine=(x,y,n,c)=>`<g transform="translate(${x} ${y}) scale(${n})" fill="${c}"><g class="${n>1.3 && wind>.2?"sway":""}" style="animation-delay:-${x%7*.43}s">
    <path d="M-1 0v-12l-19 4 9-11-6 2 9-11-5 1 8-11-5 1L0-63l9 24-4-1 9 14-6-2 9 12-6-2 10 12-19-6V0Z"/>
    ${frost?'<path d="M-8-41 0-63 9-39 2-43-1-40-4-44ZM-12-27l9-10-2 7 3 2-8-1Z" fill="#ecf8ff" opacity=".8"/>':""}
    <path d="M0-57v43l16 5-11-12 8 2-11-11 7 1-7-12 4 1Z" fill="#121e2d" opacity=".23"/></g></g>`;
  const grove=(y,n,c)=>Array.from({length:31},(_,i)=>pine(i*24,y+Math.sin(i*.48)*11,n*(.7+Math.sin(i*15)*.27),c)).join("");
  return `<svg class="sky" data-season="${season}" data-depth="${depth}" data-water="${pool}" data-lit="${lit}" style="--lean:${Math.min(wind*.52,9)}deg;--gust:${(4.5-3*Math.min(1,wind/16)).toFixed(2)}s" viewBox="0 0 720 ${338+yard}" aria-hidden="true" preserveAspectRatio="none">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">${sky.map((c,i)=>`<stop offset="${i*.38}" stop-color="${c}"/>`).join("")}</linearGradient>
      <radialGradient id="halo"><stop stop-color="#fff5c3"/><stop offset="1" stop-color="#ffeba5" stop-opacity="0"/></radialGradient>
      <linearGradient id="glass" x2=".8" y2="1"><stop stop-color="#3c545d"/><stop offset="1" stop-color="#1b2c33"/></linearGradient>
      <linearGradient id="warm" x2="0" y2="1"><stop stop-color="#ed823f"/><stop offset=".45" stop-color="#ffd18c"/><stop offset="1" stop-color="#ffad58"/></linearGradient>
      <linearGradient id="haze"><stop stop-color="${night?"#1b243e":"#ffeed9"}"/><stop offset=".5" stop-color="${night?"#202e46":"#fff0dd"}" stop-opacity="0"/></linearGradient>
      <linearGradient id="plaster" x2=".95" y2=".2"><stop stop-color="${night?"#a5aac3":"#fff7e6"}"/><stop offset="1" stop-color="${night?"#707996":"#e6d7c6"}"/></linearGradient>
      <linearGradient id="concrete" x2=".1" y2="1"><stop stop-color="${night?"#252b46":"#625e5e"}"/><stop offset="1" stop-color="${night?"#515872":"#bbb0a1"}"/></linearGradient>
      <linearGradient id="beam" x2="0" y2="1"><stop stop-color="#fff5c3"/><stop offset="1" stop-color="#ffd59a" stop-opacity="0"/></linearGradient>
      <pattern id="wood" width="7" height="8" patternUnits="userSpaceOnUse"><rect width="7" height="8" fill="${night?"#80503d":"#bf8354"}"/><path d="M1 0V8" stroke="#674638" stroke-width="2"/><path d="M3 0V8" stroke="#ffca87" opacity=".6"/></pattern>
    </defs>
    <rect width="720" height="338" fill="url(#sky)"/>
    <circle cx="338" cy="78" r="123" fill="url(#halo)" opacity="${night?.25:.76}"/>
    <circle cx="338" cy="78" r="${night?19:31}" fill="#fff5d5" opacity="${wet || overcast?.22:1}"/>
    ${night?Array.from({length:35},(_,i)=>`<circle cx="${i*103%710}" cy="${i*41%111}" r="${i%2+.65}" fill="#fffae8"/>`).join(""):""}
    <g class="breeze" fill="#fff" opacity=".46"><path d="M208 109q36-9 85-9 24-31 63-13 22-4 42 17l-62 4Z"/><path d="M530 69q28-11 43-7 32-27 53 0 42 0 64 7Z"/></g>
    ${overcast||wet?'<path class="breeze" fill="#eaf3fa" opacity=".58" d="M98 98Q151 50 202 78Q243 19 307 64Q349 42 407 95ZM434 48Q493 18 527 38Q576-10 668 44Z"/>':""}
    <path fill="#958c99" opacity=".44" d="M0 218 162 122 209 162 302 118l31 15 28-18 83 54 86-47 38 3 62-47 90 72v163H0Z"/>
    <path fill="#697e8a" opacity=".62" d="M0 235l100-86 76 41 130-40 92 43 90-26 48 20 130-89 54 14v166H0Z"/>
    <path fill="#486a71" d="M0 208Q118 164 299 207T720 142V330H0Z"/>
    <g opacity=".8">${grove(235,1.1,"#425f65")}</g>
    <path fill="#304e52" d="M0 257Q280 188 510 242L720 180V338H0Z"/>
    ${[247,279,377,430,478,511,558,605,663,693].map((x,i)=>pine(x,258,[2.5,3.55,2.4,2.9,3.55,2.72,3.25,2.05,3,3.95][i],"#274749")).join("")}
    ${!frost?[255,285,529,583,671].map((x,i)=>`<g transform="translate(${x} ${130-(i%3)*15})"><path d="M0 130V5" stroke="#483738" stroke-width="6"/><path d="M0 45Q-65 41-37-15Q-38-48 1-56Q38-60 37-19Q68 29 0 45" fill="${night?"#243449":season===3?["#ad4e31","#da843c","#efae4c"][i%3]:season===1?"#dfa4a3":"#437967"}"/><circle cx="-11" cy="-19" r="26" fill="#fff1ba" opacity=".26"/></g>`).join(""):""}
    <path fill="${frost?"#dce4ec":night?"#27414b":season===3?"#b4844e":"#718867"}" d="M0 298Q90 245 340 248L720 260V338H0Z"/>
    <path fill="#193033" opacity=".65" d="M189 288 346 241 694 261 550 292Z"/>
    <g class="villa">
      <!-- Timber return wall and deep, sheltered entrance. -->
      <path d="M307 149 391 126V273L307 255Z" fill="url(#wood)"/>
      <path d="M307 149 391 126V273L307 255Z" fill="#281f29" opacity=".36"/>
      <path d="M332 174 346 171V230L332 228Z" fill="url(#glass)" stroke="#19282d" stroke-width="4"/>
      <path d="M376 144 546 150 545 263 376 271Z" fill="url(#concrete)"/>
      <path d="M380 156 410 168V265L380 273Z" fill="url(#wood)"/>
      <path d="M413 173 437 174V230H413Z" fill="url(#glass)" stroke="#1b292d" stroke-width="5"/>
      <path d="M441 164H482V266H441Z" fill="url(#wood)"/>
      <path d="M479 193H508V265H479Z" fill="#1e282f"/><path d="M483 197V261H495V197Z" fill="#334048"/>
      <path d="M488 222V240" stroke="#e8c298" stroke-width="2"/>
      <path fill="#3c3a3b" d="M380 143 553 155 533 176 410 168Z"/>
      <path fill="url(#plaster)" d="M508 168 561 163V267L508 268Z"/>
      <path fill="#443d42" opacity=".33" d="M508 168 561 163V181L508 206Z"/>
      <!-- Panoramic window with dark mullions, reflected sky and a warm interior. -->
      <path d="M550 145 672 158V256L550 266Z" fill="url(#concrete)"/>
      <path d="M557 180 634 182V253L557 258Z" fill="url(#glass)"/>
      <path class="windows" opacity="${lit?1:0}" d="M557 180 634 182V253L557 258ZM414 175H435V228H414ZM334 176L344 174V228L334 226Z" fill="url(#warm)"/>
      <path fill="#fcf0dc" opacity=".21" d="M559 181H590L566 256H559ZM607 183H623L598 255H586Z"/>
      <path fill="#19282c" opacity=".51" d="M565 258V239H577V249H611V235H630V254Z"/>
      <path d="M556 179 634 181V254L556 259ZM583 180V257M613 181V255" fill="none" stroke="#172930" stroke-width="5"/>
      <path d="M656 177H672V256H656Z" fill="url(#wood)"/>
      <!-- Two stepped flat parapets and the projecting white pier. -->
      <path d="M536 129 683 143V172L536 163Z" fill="url(#plaster)"/>
      <path d="M536 163 683 172 672 182 536 175Z" fill="#353638"/>
      <path d="M632 133 653 135V263H632Z" fill="url(#plaster)"/>
      <path d="M623 139 632 133V263L623 259Z" fill="${night?"#495370":"#aa9f94"}"/>
      <path d="M285 131 385 97V142L285 168Z" fill="${night?"#545e76":"#c3baae"}"/>
      <path d="M285 168 385 142 410 168 307 181Z" fill="#403739" opacity=".88"/>
      <path d="M385 97 551 119V158L385 142Z" fill="url(#plaster)"/>
      <path d="M285 131 385 97 551 119M552 130 683 143" stroke="${frost?"#f6fcff":"#ffdeb1"}" stroke-width="${2+depth*14}" fill="none"/>
      <path d="M370 142H385V273L370 270Z" fill="url(#plaster)"/>
      <path d="M385 142 405 167V265L385 273Z" fill="url(#wood)"/>
      <path d="M386 265 511 260 524 270 382 278Z" fill="#c6ab91"/>
      <path d="M382 278 524 270V277L382 286Z" fill="#67605e"/>
      <path d="M443 287 505 283 436 338H256Z" fill="${night?"#76707c":"#d4b597"}"/>
      <path d="M413 295 494 292M369 307 480 303M313 323 461 318" stroke="#544a4a" opacity=".6" stroke-width="3"/>
      <g class="windows" opacity="${lit?1:0}">
        <path d="M528 212 505 263H552Z" fill="url(#beam)"/><path d="M528 205 509 170H547Z" fill="url(#beam)"/>
        <ellipse cx="451" cy="157" rx="6" ry="2" fill="#ffe5ab"/>
      </g>
      <rect x="524" y="201" width="8" height="13" rx="1" fill="#273338"/>
    </g>
    <path fill="${frost?"#c5d5e0":season===3?"#865338":"#34544d"}" d="M0 248 Q206 204 369 297L221 338H0ZM490 338Q522 272 720 265V338Z"/>
    <path fill="${frost?"#a3b9cd":season===3?"#654437":"#233f40"}" d="M525 338Q598 270 720 285V338ZM0 306Q212 264 292 316L244 338H0Z"/>
    ${[264,327,552,584,655].map((x,i)=>`<g transform="translate(${x} ${293+i%2*13})"><path d="M-23 0Q-16-26-5-7L-10-25 1-11 5-33 9-9Q29-25 23-1Z" fill="#5c7764"/><path d="M-6-12l-5-15M1-19l3-14M10-11l7-15" stroke="#b09cb8" stroke-linecap="round" stroke-width="4"/></g>`).join("")}
    ${depth>.01?`<g transform="translate(0 303) scale(1 ${depth})" fill="${night?"#b4c6de":"#fbfdff"}">
      <path d="M482 11Q516-32 574-24Q616-56 684-49L720-36V19Q534-5 482 11ZM82 8Q141-65 211-47Q303-60 376-12L322 17Z"/>
      <path fill="#819fc8" opacity=".3" d="M507 6Q599-33 711-18L720 17Z"/></g>`:""}
    ${pool>.01?`<g transform="translate(382 317) scale(${Math.sqrt(pool)})" fill="${night?"#657999":"#95c7d7"}" stroke="#e4f6ff" stroke-width="1.8">
      <path d="M-65 3Q-69-5-13-7T59 1Q79 7 11 8T-65 3Z"/><ellipse cx="70" cy="-19" rx="26" ry="3"/>
      <path d="M-37 0h44m9 2h13" stroke="${lit?"#ffe290":"#446b82"}" stroke-width="3"/></g>`:""}
    ${pine(716,303,3.5,"#193439")}${pine(251,286,2.48,"#213938")}
    ${weather==="fog"?'<rect width="720" height="338" fill="#dbe4ed" opacity=".36"/>':""}
    <rect width="720" height="338" fill="url(#haze)"/>
    ${yard?`<g transform="translate(0 337)">
      <path d="M0 0H720V201H0Z" fill="${frost?"#c5d5e0":season===3?"#865338":"#34544d"}"/>
      <path d="M0 0H245L92 201H0ZM525 0H720V201H671Z" fill="${frost?"#a3b9cd":season===3?"#654437":"#233f40"}"/>
      <path d="M256 0H436L214 201H-75Z" fill="${night?"#76707c":"#d4b597"}"/>
      <path d="M221 21H411M166 56H374M96 99H326M4 155H264" stroke="#544a4a" opacity=".34" stroke-width="4"/>
      <path d="M437 66Q500 8 726 30V201H237Z" fill="${frost?"#e1e9ee":"#80925e"}" opacity=".5"/>
      <rect width="720" height="201" fill="url(#haze)"/>
    </g>`:""}
    <g class="garden-edge">
      <rect x="719" width="640" height="338" fill="url(#sky)"/>
      <path d="M719 139L821 80L942 157L1080 66L1280 182V338H719Z" fill="#778c97" opacity=".8"/>
      <path d="M719 185Q977 150 1360 197V338H719Z" fill="#486a71"/>
      ${[761,823,883,940,995,1050,1120,1192,1274].map((x,i)=>pine(x,275,[2.6,3.8,2.4,3.1][i%4],"#274749")).join("")}
      <path d="M719 265Q950 304 1360 247V338H719Z" fill="${frost?"#c5d5e0":season===3?"#865338":"#34544d"}"/>
    </g>
    ${wet?`<g class="drops ${snow?"snow":""}" stroke="#fff9" stroke-linecap="round" stroke-width="${snow?5:2}">${Array.from({length:65},(_,i)=>`<path d="M${i*59%720} ${i*83%420-70}${snow?"v1":"l-4 12"}"/>`).join("")}</g>`:""}
  </svg>`;
}

// Reusable miniature devices. Prefix paint servers per instance, including settings previews.
function objectArt(type,status,a,id,pm) {
  const bulb=status==="on" && Array.isArray(a.rgb_color) && a.rgb_color.length===3?
    `rgb(${a.rgb_color.map(v=>clamp(v,0,255)).join(",")})`:"#ffedbc";
  const on=["on","cleaning","playing","heat","cool","auto","open"].includes(status);
  const glass=`url(#${id}glass)`, dark=`url(#${id}dark)`, white=`url(#${id}white)`, light=`url(#${id}light)`;
  const percent=clamp(a.current_position??(on?100:0),0,100);
  const shadow=`<ellipse cx="70" cy="110" rx="50" ry="7" fill="#111f32" opacity=".13"/>`;
  const art={
    light:()=>`<ellipse class="glow" cx="70" cy="87" rx="70" ry="43" fill="${light}" opacity="${on?.4+.6*(a.brightness??255)/255:0}"/>
      <path d="M70-5V32" stroke="#55545a" stroke-width="3"/><rect x="61" y="23" width="18" height="28" rx="5" fill="${dark}"/>
      <path d="M17 76 Q23 35 70 34T123 76Z" fill="${glass}"/>
      <path d="M24 64 Q42 32 89 39 Q44 29 24 64" fill="#fffb"/>
      <ellipse cx="70" cy="76" rx="53" ry="11" fill="#6d615b"/>
      <ellipse cx="70" cy="77" rx="50" ry="8" fill="${on?bulb:"#ceccca"}"/>
      <ellipse class="glow" cx="70" cy="78" rx="30" ry="7" fill="#fffce9" opacity="${on?1:0}"/>`,
    vacuum:()=>`${shadow}<g class="sweep">
      <g stroke="#667380" stroke-width="2.4" stroke-linecap="round"><path d="M37 89 15 100M37 89l-8 19M37 89 9 87M105 88l21 11M105 88l7 19M105 88l26-3"/></g>
      <ellipse cx="70" cy="78" rx="56" ry="28" fill="#192531"/>
      <path d="M11 55v20a59 29 0 0 0 118 0V55" fill="${white}"/>
      <path d="M11 61v9a59 29 0 0 0 118 0v-9a59 29 0 0 1-118 0" fill="${dark}"/>
      <path d="M43 91q27 7 54 0" stroke="#101c29" stroke-linecap="round" stroke-width="8" fill="none"/>
      <circle cx="70" cy="94" r="2.5" fill="#647f94"/><circle cx="69" cy="93" r="1" fill="#fff"/>
      <ellipse cx="70" cy="56" rx="59" ry="29" fill="#d0d6df"/>
      <ellipse cx="70" cy="54" rx="59" ry="29" fill="${white}" stroke="#f8fcff"/>
      <ellipse cx="70" cy="54" rx="54" ry="26" fill="#f3f6fa" stroke="#c6ced9"/>
      <path d="M17 51Q70 63 123 51" fill="none" stroke="#c7cfda"/>
      <ellipse cx="70" cy="45" rx="23" ry="12" fill="#b9c4d2"/>
      <path d="M49 35v8a21 10 0 0 0 42 0v-8" fill="${dark}"/>
      <path d="M51 40q19 16 38 0" fill="none" stroke="#ff7252" stroke-width="2"/>
      <ellipse cx="70" cy="35" rx="21" ry="10" fill="${white}" stroke="white"/>
      <ellipse cx="70" cy="35" rx="17" ry="7.5" fill="#f6f9fc" stroke="#d7dee4"/>
      <rect x="57" y="65" width="26" height="7" rx="3.5" fill="#d2dae2"/>
      <path d="M63 69h3m8 0h3" stroke="${on?"#0eae8c":"#63748b"}" stroke-width="2" stroke-linecap="round"/>
    </g>`,
    fan:()=>`${shadow}<rect x="29" y="17" width="82" height="91" rx="16" fill="${white}"/>
      <ellipse cx="70" cy="100" rx="40" ry="11" fill="${white}"/>
      <ellipse cx="70" cy="22" rx="41" ry="13" fill="#fbfcfd"/><ellipse cx="70" cy="22" rx="34" ry="10" fill="${dark}"/>
      <g transform="translate(70 22) scale(1 .29)"><g class="rotor">${Array.from({length:8},(_,i)=>`<path d="M0 0Q0-32 19-25Q24-9 0 0" fill="#99a9b3" transform="rotate(${i*45})"/>`).join("")}</g></g>
      <circle cx="66" cy="56" r="13" fill="#2c3a45" stroke="#c3c4c6" stroke-width="2"/>
      ${pm!=null?`<text x="66" y="57" font-size="9" text-anchor="middle" fill="#f0fcff">${Math.round(pm)}</text>`:""}
      <path d="M61 60q5 4 10 0" stroke="${on?"#60eeb3":"#8d959c"}" stroke-width="2" fill="none"/>
      ${Array.from({length:6},(_,i)=>`<path d="M35 ${73+i*4}q33 13 71 0" stroke="#788595" stroke-width="1.7" stroke-dasharray="1 3" fill="none"/>`).join("")}
      <g class="wind" fill="none" stroke="#7abbbc" stroke-linecap="round" stroke-width="3"><path d="M49 17q5-10-2-17M70 16q-7-6 1-20M89 16q7-13 0-19"/></g>`,
    climate:()=>`${shadow}<circle cx="70" cy="63" r="48" fill="${glass}"/><circle cx="70" cy="59" r="46" fill="${white}"/>
      <circle cx="70" cy="59" r="39" fill="${dark}"/><circle cx="70" cy="59" r="33" fill="none" stroke="#ffffff70" stroke-width="4" stroke-dasharray="1 3"/>
      <circle cx="70" cy="59" r="33" fill="none" stroke="${status==="cool"?"#80cfff":"#ff9569"}" stroke-width="4" stroke-linecap="round" transform="rotate(135 70 59)" stroke-dasharray="${on?clamp((a.temperature??20)*5,10,155):0} 208"/>
      <text x="70" y="67" text-anchor="middle" fill="#fff" font-size="21" font-weight="550">${a.temperature==null?"—":fmt(a.temperature)+"°"}</text>`,
    cover:()=>`${shadow}<rect x="19" y="8" width="102" height="100" rx="4" fill="white"/><path d="M24 13H116V103H24Z" fill="#b4d6e8"/>
      <path d="M24 93q60-37 92-26v36H24Z" fill="#6f9c84"/><path stroke="white" stroke-width="4" d="M70 12v91M21 57h96"/>
      <g class="blind" style="transform:scaleY(${1-percent*.009})"><rect x="12" y="8" width="116" height="100" rx="4" fill="${white}"/>
      ${Array.from({length:12},(_,i)=>`<path d="M12 ${15+i*8}H128" stroke="#87959e" opacity=".5"/>`).join("")}</g>`,
    media_player:()=>`${shadow}<rect x="30" y="23" width="80" height="87" rx="18" fill="${dark}"/><ellipse cx="70" cy="25" rx="40" ry="13" fill="#485665"/>
      <ellipse cx="70" cy="25" rx="34" ry="9" fill="#18202c" stroke="${on?"#c9a8ff":"#65717c"}" stroke-width="2"/>
      ${Array.from({length:15},(_,i)=>`<path d="M36 ${40+i*4}q34 12 68 0" stroke="#ffffff40" stroke-width="1.4" stroke-dasharray="1 3" fill="none"/>`).join("")}
      <g stroke="#fff" stroke-width="3" stroke-linecap="round">${[8,14,23,11,7].map((v,i)=>`<path class="bar" d="M${58+i*6} 80v-${v}" style="animation-delay:-${i*.16}s"/>`).join("")}</g>`,
    switch:()=>`${shadow}<rect x="25" y="17" width="92" height="92" rx="17" fill="#adb4bc"/><rect x="23" y="12" width="92" height="92" rx="17" fill="${white}"/>
      <rect x="32" y="22" width="73" height="72" rx="10" fill="#818790"/><rect class="rocker" x="33" y="${on?26:21}" width="71" height="66" rx="9" fill="${white}" stroke="#fff"/>
      <path d="M61 77h15" stroke="${on?"#25b68a":"#858a95"}" stroke-linecap="round" stroke-width="4"/>`
  };
  if(!Object.hasOwn(art,type))return "";
  return `<svg class="object" viewBox="0 0 140 124" aria-hidden="true">
    <defs>
      <linearGradient id="${id}white" x2="1" y2=".25"><stop stop-color="#bcc4ce"/><stop offset=".35" stop-color="#f8fafd"/><stop offset=".72" stop-color="#e6ebf0"/><stop offset="1" stop-color="#a8b2bc"/></linearGradient>
      <linearGradient id="${id}glass" x2="1" y2=".24"><stop stop-color="#696765"/><stop offset=".32" stop-color="#e4b78b"/><stop offset=".75" stop-color="#a76b4a"/><stop offset="1" stop-color="#7a4338"/></linearGradient>
      <linearGradient id="${id}dark" x2="1" y2=".4"><stop stop-color="#64717d"/><stop offset=".4" stop-color="#34414c"/><stop offset="1" stop-color="#192332"/></linearGradient>
      <radialGradient id="${id}light"><stop stop-color="${bulb}"/><stop offset="1" stop-color="${bulb}" stop-opacity="0"/></radialGradient>
    </defs>${art[type]()}</svg>`;
}

// Small interiors for the room directory. Fall back to a deterministic variant for custom names.
function interior(name,index,lit) {
  const match=[/гост|зал|living|комната отдыха/i,/спаль|детск|bed/i,/кух|столов|kitchen/i,/холл|прихож|коридор|hall/i,/кабинет|офис|office/i].findIndex(x=>x.test(name));
  const n=match<0?index%5:match;
  const lamp=`<g><path d="M66-12v61" stroke="#483e39" stroke-width="2"/><ellipse cx="66" cy="61" rx="18" ry="5" fill="${lit?"#fff1c7":"#a6856d"}"/><path d="M45 61a21 21 0 0 1 42 0Z" fill="#ae633f"/>
    <path d="M48 62 25 137h83L84 62Z" fill="#fff5c3" opacity="${lit?.32:0}"/></g>`;
  const plant=`<g stroke="#486651" stroke-width="2" fill="#52816b"><path d="M202 130q-6-38-16-46l14 23 10-42-9 45 20-23" fill="none"/>
    <ellipse cx="208" cy="65" rx="5" ry="16" transform="rotate(15 208 65)"/><ellipse cx="186" cy="87" rx="6" ry="17" transform="rotate(-43 186 87)"/><ellipse cx="218" cy="88" rx="6" ry="14" transform="rotate(43 218 88)"/></g>
    <path d="M186 112h31l-5 27h-21Z" fill="#f3e7d4"/><path d="M206 112h11l-5 27h-8Z" fill="#bb9276"/>`;
  const painting=`<rect x="109" y="25" width="49" height="51" fill="#fbede0" stroke="#946c59" stroke-width="3"/><circle cx="130" cy="44" r="10" fill="#ec9662"/><path d="M113 70q17-25 41-15v16Z" fill="#75897a"/>`;
  const objects=[
    `${painting}${lamp}<path d="M58 148v-23h106v23" stroke="#674a38" stroke-width="6" fill="none"/>
    <rect x="49" y="88" width="123" height="42" rx="14" fill="#ae6748"/><rect x="53" y="84" width="54" height="37" rx="10" fill="#d77d52"/><rect x="110" y="84" width="55" height="37" rx="10" fill="#d77d52"/>
    <rect x="66" y="94" width="23" height="25" rx="6" transform="rotate(-15 70 98)" fill="#ffdb9a"/>
    <rect x="42" y="112" width="137" height="26" rx="9" fill="#ab573a"/><rect x="52" y="111" width="115" height="15" rx="6" fill="#f0a471"/>
    <rect x="37" y="103" width="21" height="35" rx="8" fill="#c76a4b"/><rect x="159" y="103" width="21" height="35" rx="8" fill="#c76a4b"/>`,
    `${lamp}<circle cx="138" cy="48" r="23" fill="#ffead0"/><circle cx="147" cy="40" r="22" fill="var(--wash)"/>
    <rect x="92" y="83" width="88" height="49" rx="10" fill="#76908a"/><rect x="39" y="116" width="146" height="25" rx="4" fill="#a96e49"/>
    <path d="M50 145h123" stroke="#785441" stroke-width="6"/>
    <rect x="102" y="90" width="34" height="28" rx="6" fill="#fff1df"/><rect x="138" y="90" width="34" height="28" rx="6" fill="#e9e2d4"/>
    <path d="M39 121 97 101h79l9 20Z" fill="#fff5ec"/><path d="M39 121 97 101h38l-40 20v17H39Z" fill="#7293a0"/><path d="M55 121l56-20M71 121l52-20" stroke="#fff9" stroke-width="2"/>`,
    `${lamp}<rect x="94" y="29" width="83" height="38" rx="3" fill="#84746a"/><path d="M135 30v36" stroke="#fff7"/>
    <rect x="41" y="96" width="138" height="48" fill="#bb8963"/><rect x="35" y="91" width="150" height="8" rx="3" fill="#fcf5e1"/>
    <rect x="111" y="104" width="52" height="34" rx="2" fill="#384048"/><path d="M115 111h44" stroke="#aaa"/>
    <path d="M57 91v-9q0-12 12-10v7M82 99v45" stroke="#634f45" fill="none" stroke-width="3"/>
    <path d="M117 80h38l-5 11h-27Z" fill="#c4684d"/><circle cx="127" cy="79" r="6" fill="#dc8d47"/><circle cx="141" cy="78" r="7" fill="#e75643"/>`,
    `<rect x="91" y="27" width="73" height="118" fill="#794a39"/><path d="M95 31h65v114H95Z" fill="#b38160"/><path d="M104 41v105m47-105v105" stroke="#895d40" stroke-width="2"/>
    <circle cx="143" cy="92" r="4" fill="#efe9ca"/><path d="M52 144V36m-16 17h33M44 53l-4-10m23 10 5-10" fill="none" stroke="#564139" stroke-width="4"/><path d="M58 57l10 8 11 42-21 7-5-26Z" fill="#6a828c"/>
    <ellipse cx="125" cy="150" rx="52" ry="6" fill="#bd694d"/>`,
    `${lamp}<rect x="91" y="43" width="82" height="48" rx="4" fill="#303e4d"/><path d="M96 48h72v37H96Z" fill="#91b1bf"/><path d="M132 91v13m-10 0h20M50 105v38m119-38v38" stroke="#574435" stroke-width="5"/><path d="M41 103h137v8H41Z" fill="#ad6944"/><path d="M82 132v11m-21 1h45" stroke="#614834" stroke-width="5"/><rect x="60" y="91" width="45" height="41" rx="10" fill="#cf785a"/>`
  ];
  return `<svg class="interior" viewBox="0 0 240 175" aria-hidden="true"><ellipse cx="122" cy="145" rx="112" ry="12" fill="#0001"/>${objects[n]}${plant}</svg>`;
}
