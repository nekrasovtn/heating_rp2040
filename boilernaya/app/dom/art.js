// Original vector scenery. Layers move independently and reflect actual house state.
// A visual model, not a snow gauge. Work in degrees Celsius and hours.
function degreesC(value,unit){
  if(value==null || value==="" || !Number.isFinite(+value))return null;
  return /F/i.test(unit||"")?(+value-32)/1.8:+value;
}
function weatherSample(state,a={}){
  const wind=Number(a.wind_speed)||0,unit=String(a.wind_speed_unit||"km/h").toLowerCase();
  return {state,wind:clamp(wind*({"mph":.447,"kn":.514,"kt":.514,"knots":.514,"ft/s":.3048,"m/s":1,"м/с":1}[unit]||1/3.6),0,30),
    temp:degreesC(a.temperature,a.temperature_unit)};
}
const gardenHour=3600000;
function advanceWeather(g,to){
  const h=clamp((to-g.at)/gardenHour,0,168);
  if(!h)return;
  const temp=g.temp??0,sun=g.state==="sunny";
  const snow=g.state.startsWith("snow"),rain=/rain|pouring/.test(g.state);
  // Warm sleet cannot replenish the snowpack faster than it thaws.
  const rate=snow?clamp((2-temp)/2,0,1)*(rain?.06:.16):0;
  // About 4% of a full pack per positive degree-day. Rain accelerates runoff.
  const melt=Math.max(0,temp)*.00145*(sun?1.17:1)+(rain && temp>=0?.009:0);
  const old=g.depth,k=rate+.0006;
  g.depth=clamp(old+((rate-melt)/k-old)*(-Math.expm1(-k*h)),0,1);
  if(g.snowman && g.depth<.12)g.snowman=0;
  // Separate drying after the last of the snow has melted from active run-off.
  const dry=(sun?.82:.095)+g.wind*.015+Math.max(0,temp)*.009;
  const source=rain?.68:melt*22;
  const wet=rain || g.depth>0?h:old && melt>rate?clamp(Math.log1p(k*old/(melt-rate))/k,0,h):0;
  const equilibrium=source/(source+dry);
  g.pool=clamp((equilibrium+(g.pool-equilibrium)*Math.exp(-(source+dry)*wet))*Math.exp(-dry*(h-wet)),0,1);
  g.at=to;
}
function saveGarden(g,app){
  g.saved=g.at;
  try{localStorage.setItem(g.key,JSON.stringify(g));}catch{}
  if(app?.h?.callWS)void app.h.callWS({type:"frontend/set_user_data",key:"boilernaya_garden",value:{...g}}).catch(()=>{});
}
async function replayWeather(app,g,id,outdoor,replay){
  const {from,to,base}=replay;
  const past={...base,at:from};
  const history=async(entity,minimal)=> {
    if(!entity)return [];
    try{
      const data=await app.h.callWS({type:"history/history_during_period",start_time:new Date(from).toISOString(),
        end_time:new Date(to).toISOString(),entity_ids:[entity],minimal_response:minimal,no_attributes:minimal,significant_changes_only:false});
      return data?.[entity]||[];
    }catch{return [];} // Recorder is optional.
  };
  replay.outdoor=outdoor;
  replay.conditions??=history(id,false);
  const [conditions,temperatures]=await Promise.all([replay.conditions,history(outdoor,true)]);
  if(g!==app.garden || replay!==app.gardenReplay || replay.outdoor!==outdoor)return;
  if(!conditions.length && !temperatures.length)return;
  // Never extrapolate today's precipitation over days with no history.
  if(!base.saved || replay.upgrading)past.state="";
  const unit=app.h.states[outdoor]?.attributes?.unit_of_measurement;
  let wi=0,ti=0,measured=null,forecast=past.temp;
  const stamp=r=>r?Number(r.lu??r.lc)*1000:Infinity;
  // Recorder returns each stream in chronological order, including the initial state.
  while(wi<conditions.length || ti<temperatures.length){
    const sensor=wi===conditions.length || stamp(temperatures[ti])<stamp(conditions[wi]);
    const row=sensor?temperatures[ti++]:conditions[wi++];
    const at=stamp(row);
    if(!Number.isFinite(at) || at>to)continue;
    advanceWeather(past,at);
    if(sensor)measured=degreesC(row.s,unit);
    else if(row.s && !["unknown","unavailable"].includes(row.s)){
      const sample=weatherSample(row.s,row.a||{});
      forecast=sample.temp??forecast;
      past.state=sample.state;
      past.wind=sample.wind;
    }else past.state="";
    past.temp=measured??forecast;
  }
  advanceWeather(past,to);
  if(!past.snowman && base.snowman)g.snowman=0;
  // On migration the replay can miss the preceding storm. Keep the corrected
  // local estimate if the recorder has no evidence of that snowfall.
  if(replay.upgrading)replay.floor??=g.depth;
  g.depth=Math.max(replay.floor??0,past.depth);
  g.pool=past.pool;
  saveGarden(g);
  app.refresh();
}
function landscape(app,id,outdoor){
  const s=app.h.states[id],probe=app.h.states[outdoor],now=Date.now();
  const sample=available(s)?weatherSample(s.state,s.attributes):{wind:0,temp:null,state:""};
  if(numeric(probe))sample.temp=degreesC(probe.state,probe.attributes?.unit_of_measurement)??sample.temp;
  const key=app.alertKey+".garden."+(id||outdoor||"local");
  let from,upgrading=false;
  if(app.garden?.key!==key){
    let prev;
    try{prev=JSON.parse(localStorage.getItem(key));}catch{}
    const valid=prev && typeof prev.state==="string" && [prev.at,prev.depth,prev.wind,prev.pool].every(Number.isFinite) && prev.at<=now;
    app.gardenReplay=null;
    app.garden=valid?{...prev,key}:{...sample,key,depth:0,pool:0,at:now};
    upgrading=valid && prev.model!==3;
    if(!valid || upgrading)from=now-168*gardenHour;
    // v2 removed roughly four times too much in a thaw. Only infer a winter
    // base where there is still snow and the stored estimate is recent.
    if(upgrading && prev.depth>0 && now-prev.at<168*gardenHour &&
        [11,0,1].includes(new Date(now).getMonth()) && (sample.temp??0)<6){
      app.garden.depth=Math.max(prev.depth,.68+.28*prev.depth);
    }
    app.garden.model=3;
  }
  const g=app.garden;
  if(!app.gardenSharedLoaded && app.h?.callWS){
    app.gardenSharedLoaded=true;
    void app.h.callWS({type:"frontend/get_user_data",key:"boilernaya_garden"}).then(data=>{
      if(data?.value?.at && (!g.at || data.value.at>=g.at)){Object.assign(g,data.value);saveGarden(g);app.refresh();}
    }).catch(()=>{});
  }
  if(from==null && now-g.at>2*gardenHour)from=Math.max(now-168*gardenHour,g.at);
  if(from!=null && app.h.callWS && (id || outdoor)){
    app.gardenReplay={base:{...g},from,to:now,upgrading};
    void replayWeather(app,g,id,outdoor,app.gardenReplay);
  }else if(app.gardenReplay){
    // The Boilernaya sensor mapping can arrive after the initial HA states.
    if(now-app.gardenReplay.to>60000)app.gardenReplay=null;
    else if(outdoor && outdoor!==app.gardenReplay.outdoor)void replayWeather(app,g,id,outdoor,app.gardenReplay);
  }
  const changed=sample.state!==g.state;
  if(from!=null)Object.assign(g,sample);
  advanceWeather(g,now);
  Object.assign(g,sample);
  if(upgrading || changed || !g.saved || now-g.saved>300000)saveGarden(g,app);
  return {wind:g.wind,temp:g.temp,depth:Math.round(g.depth*1000)/1000,pool:Math.round(g.pool*100)/100};
}
// Snow shrinks toward the shaded edges, revealing gravel, grass and thaw pools.
function frontGarden(depth,pool,season,night,grassColor){
  const snow=night?"#b7cde8":"#fbfdff",shade=night?"#748baa":"#b9d1e6";
  const bank=(x,y,w,h,amount,mirror=1)=>{
    if(amount<=0)return "";
    const width=w*Math.sqrt(amount),height=h*(.12+.88*amount);
    return `<g transform="translate(${x} ${y}) scale(${mirror*width/100} ${height/40})">
       <path d="M0 0Q5-27 28-29Q43-47 62-30Q74-23 81-24Q98-20 100-4Q86 7 62 4T30 5Q14 8 0 0" fill="${shade}"/>
       <path d="M0-1Q4-27 27-29Q43-49 63-31C77-23 91-31 100-5Q90-12 72-8Q49-17 30-7Q13-13 0-1" fill="${snow}"/>
       <path d="M15-19Q33-32 48-23M61-19Q70-22 81-16" stroke="${shade}" opacity=".72" stroke-width="2.2" fill="none"/></g>`;
  };
  const cover=clamp(depth*1.12,0,1);
  const patches=clamp((.97-depth)*3.5,0,1)*clamp((depth-.25)*3,0,1);
  const grass=[251,282,304,339,573,609,651,680].map((x,i)=>`<path transform="translate(${x} ${293+17*(i%3)}) scale(${1-cover*.8})"
    d="M-14 0Q-16-16-4-7L-10-19 1-9 5-23 9-9Q22-22 15-1Z" fill="${season===0?"#685d43":"#395d45"}"/>`).join("");
  return `<path fill="${grassColor}" d="M0 248 Q206 204 369 297L221 338H0ZM490 338Q522 272 720 265V338Z"/>
    <path d="M0 261Q211 219 380 289L255 338H0ZM457 338Q542 275 720 261V338Z" fill="${shade}" opacity="${clamp((depth-.18)*1.8,0,1)}"/>
    <g fill="${grassColor}" opacity="${patches}">
      <path d="M253 327q34-30 70-12t-8 15q-33-8-62-3M520 318q4-28 37-27t-5 25Z"/>
      <ellipse cx="648" cy="331" rx="33" ry="7"/>
    </g>
    ${grass}
    <g class="banks">
      ${bank(702,304,186,55,cover,-1)}${bank(174,301,199,62,depth)}
      ${bank(224,319,121,28,clamp(depth*1.55,0,1))}
      ${bank(689,328,163,28,clamp(depth*1.65,0,1),-1)}
      ${bank(368,303,56,11,clamp((depth-.38)*2,0,1))}
      ${bank(542,299,48,13,clamp((depth-.2)*1.5,0,1),-1)}
      <g fill="${grassColor}" opacity="${patches}">
        <path d="M283 324q8-11 20-9t17 8q-8 5-15 2t-22-1M590 327q8-16 24-9t21 10q-24-5-45-1"/>
        <ellipse cx="344" cy="298" rx="13" ry="4"/>
      </g>
    </g>
    ${pool>.005?`<g class="melt-pools" fill="${night?"#6584a5":"#87c5dc"}" stroke="#e4f6ff" stroke-width="2">
      <g transform="translate(406 310) scale(${Math.sqrt(pool)})">
        <path d="M-94 4Q-118-6-44-11T85-2Q103 6 54 7L25 13Q-40 15-94 4Z"/>
        <path d="M-63 2h54m12-7h25m-2 9h43" stroke="${night?"#ffe290":"#e4fcff"}" stroke-width="3"/></g>
      <ellipse cx="550" cy="296" rx="${40*Math.sqrt(pool)}" ry="${8*Math.sqrt(pool)}"/>
      <ellipse cx="338" cy="328" rx="${56*Math.sqrt(pool)}" ry="${6*Math.sqrt(pool)}"/>
    </g>`:""}`;
}
// The horizon follows the HA sun entity. Use local clock time without that integration.
function daylight(sun,weather){
  const now=new Date(),hour=now.getHours()+now.getMinutes()/60;
  const a=sun?.attributes||{},angle=Number(a.azimuth),alt=Number(a.elevation);
  const known=a.elevation!=null && a.azimuth!=null && Number.isFinite(alt) && Number.isFinite(angle) && available(sun);
  const night=known?alt<0:weather==="clear-night"||hour<6||hour>=21;
  const phase=night?((hour+3)%24)/9:known?(angle-60)/240:(hour-6)/15;
  const t=clamp(phase,0,1);
  const height=known&&!night?clamp(alt/55,0,1):Math.sin(t*Math.PI);
  return {night,x:Math.round((222+279*t)*10)/10,y:Math.round((80-height*46)*10)/10};
}

// Keep the sky fixed when HA refreshes readings. A seeded distribution avoids
// diagonal rows and gives the narrow and panoramic layouts the same stars.
const nightStars=(()=>{
  let seed=12731;
  const roll=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const scatter=(start,width,n)=>Array.from({length:n},()=>{
    const x=(start+roll()*width).toFixed(1),y=(3+roll()*114).toFixed(1);
    const size=roll()**2;
    const r=(.55+size*1.35).toFixed(2),opacity=(.36+.32*roll()+size*.32).toFixed(2);
    const color=roll()<.26?"#bcdcff":"#fff7dd";
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" opacity="${opacity}"/>`;
  }).join("");
  return `<g class="night-stars">${scatter(0,720,44)}<g class="garden-edge">${scatter(720,1730,106)}</g></g>`;
})();

// Each layer has a different repeat distance. The copies move with their
// original, leaving only six animations even on a wide wall panel.
const cloudSpan=[1080,1210,1050,1165,1070,1120];

// Each cloud crosses the whole scene off-screen before returning. Wind changes
// affect speed without jumping back to the beginning when new HA states arrive.
function moveSky(app){
  const svg=app.main.querySelector(".sky");
  if(!svg || !svg.animate)return;
  const motion=app.page.dataset.motion;
  const still=motion==="off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wind=+svg.dataset.wind||0;
  for(const cloud of svg.querySelectorAll(".drift")){
    const i=+cloud.dataset.layer;
    if(still){cloud.flight?.cancel();cloud.flight=null;continue;}
    if(!cloud.flight){
      const offset=+cloud.dataset.offset;
      const span=cloudSpan[i],duration=1000*(148-i*13.7)*span/1080;
      const path=Array.from({length:9},(_,j)=>({
        transform:"translate("+(j*span/8-180-offset)+"px,"+(Math.sin(j*Math.PI/2+i)*4).toFixed(2)+"px)"
      }));
      cloud.flight=cloud.animate(path,{duration,iterations:Infinity});
      cloud.flight.currentTime=duration*(180+offset)/span;
    }
    const flight=cloud.flight,direction=+svg.dataset.dir<0?"reverse":"normal";
    if(flight.effect.getTiming().direction!==direction){
      const duration=flight.effect.getTiming().duration;
      const phase=flight.currentTime%duration;
      flight.effect.updateTiming({direction});
      flight.currentTime=duration-phase;
    }
    const speed=(motion==="soft"?.55:1)*(.68+Math.min(wind,16)*.16);
    if(flight.playbackRate!==speed)flight.playbackRate=speed;
  }
  // Interpolate changes in HA solar coordinates between minute ticks.
  const body=svg.querySelector(".sun-body");
  if(!body)return;
  const x=+body.dataset.x,y=+body.dataset.y;
  if(still){body.travel?.cancel();body.travel=null;return;}
  if(body.travel && body.destination===x+","+y)return;
  const prev=body.travel?getComputedStyle(body).transform:"translate("+x+"px,"+y+"px)";
  body.travel?.cancel();
  body.destination=x+","+y;
  body.travel=body.animate([{transform:prev},{transform:"translate("+x+"px,"+y+"px)"}],{duration:57000,fill:"forwards"});
}

function scene(lit,weather,sun,{depth=0,pool=0,wind=0,temp=null}={},yard=0,bearing=270) {
  const {night}=sun;
  const compass=["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
  const index=compass.indexOf(String(bearing).toUpperCase());
  bearing=index>=0?index*22.5:Number.isFinite(+bearing)?+bearing:270;
  const cross=-Math.sin(bearing*Math.PI/180);
  const wet=/rain|pouring|snow|hail/.test(weather);
  const season=Math.floor((new Date().getMonth()+1)%12/3);
  const grassColor=night?"#334c4b":season===0?"#8b8161":season===3?"#a97044":"#619359";
  const frost=depth>.48,branch=clamp((depth-.27)*2.5,0,1),roof=clamp((depth-.23)*1.45,0,1);
  const overcast=/cloudy|fog|hail/.test(weather);
  const colors=[
    ["#a9c5e1","#f1e8e8","#d2e6f4"],["#acd8e4","#ffe5de","#ffc68e"],
    ["#89cde9","#f6e8cb","#ffcf7e"],["#9fbacc","#ffcd8e","#dc8e62"]
  ];
  const sky=night?["#1b243e","#585983","#f3ab8b"]:wet || overcast?["#92aabf","#c4d2dc","#d9e3ed"]:colors[season];
  const pine=(x,y,n,c)=>`<g transform="translate(${x} ${y}) scale(${n})" fill="${c}"><g class="${n>1.3 && wind>.2?"sway":""}" style="animation-delay:-${x%7*.43}s">
    <path d="M-1 0v-12l-19 4 9-11-6 2 9-11-5 1 8-11-5 1L0-63l9 24-4-1 9 14-6-2 9 12-6-2 10 12-19-6V0Z"/>
    ${branch?`<path opacity="${branch}" d="M-8-41 0-63 9-39 2-43-1-40-4-44ZM-12-27l9-10-2 7 3 2-8-1Z" fill="#ecf8ff"/>`:""}
    <path d="M0-57v43l16 5-11-12 8 2-11-11 7 1-7-12 4 1Z" fill="#121e2d" opacity=".23"/></g></g>`;
  const grove=(y,n,c)=>Array.from({length:31},(_,i)=>pine(i*24,y+Math.sin(i*.48)*11,n*(.7+Math.sin(i*15)*.27),c)).join("");
  return `<svg class="sky" data-season="${season}" data-dir="${+bearing>0 && +bearing<180?-1:1}" data-wind="${wind}" data-cross="${cross}" data-depth="${depth}" data-water="${pool}" data-temp="${temp??""}" data-weather="${esc(weather)}" data-night="${night}" data-lit="${lit}" style="--lean:${Math.min(wind*.52,9)}deg;--gust:${(4.5-3*Math.min(1,wind/16)).toFixed(2)}s" viewBox="0 0 720 338" aria-hidden="true" preserveAspectRatio="none">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">${sky.map((c,i)=>`<stop offset="${i*.38}" stop-color="${c}"/>`).join("")}</linearGradient>
      <radialGradient id="halo"><stop stop-color="#fff5c3"/><stop offset="1" stop-color="#ffeba5" stop-opacity="0"/></radialGradient>
      <linearGradient id="glass" x2=".8" y2="1"><stop stop-color="#3c545d"/><stop offset="1" stop-color="#1b2c33"/></linearGradient>
      <linearGradient id="warm" x2="0" y2="1"><stop stop-color="#ed823f"/><stop offset=".45" stop-color="#ffd18c"/><stop offset="1" stop-color="#ffad58"/></linearGradient>
      <linearGradient id="haze"><stop stop-color="${night?"#1b243e":"#ffeed9"}"/><stop offset=".5" stop-color="${night?"#202e46":"#fff0dd"}" stop-opacity="0"/></linearGradient>
      <linearGradient id="plaster" x2=".95" y2=".2"><stop stop-color="${night?"#a5aac3":"#fff7e6"}"/><stop offset="1" stop-color="${night?"#707996":"#e6d7c6"}"/></linearGradient>
      <linearGradient id="concrete" x2=".1" y2="1"><stop stop-color="${night?"#252b46":"#625e5e"}"/><stop offset="1" stop-color="${night?"#515872":"#bbb0a1"}"/></linearGradient>
      <linearGradient id="beam" x2="0" y2="1"><stop stop-color="#fff5c3"/><stop offset="1" stop-color="#ffd59a" stop-opacity="0"/></linearGradient>
      <linearGradient id="terrace" x2="0" y2="1"><stop stop-color="${night?"#171b33":"#433e40"}"/><stop offset="1" stop-color="${night?"#404562":"#89807b"}"/></linearGradient>
      <linearGradient id="soffit" x2=".22" y2="1"><stop stop-color="${night?"#484862":"#91887f"}"/><stop offset="1" stop-color="${night?"#202239":"#50494a"}"/></linearGradient>
      <linearGradient id="portico" x2="0" y2="1"><stop stop-color="#181422" stop-opacity=".68"/><stop offset=".42" stop-color="#201e2b" stop-opacity=".17"/><stop offset="1" stop-color="#201e2b" stop-opacity="0"/></linearGradient>
      <pattern id="wood" width="7" height="8" patternUnits="userSpaceOnUse"><rect width="7" height="8" fill="${night?"#80503d":"#bf8354"}"/><path d="M1 0V8" stroke="#674638" stroke-width="2"/><path d="M3 0V8" stroke="#ffca87" opacity=".6"/></pattern>
    </defs>
    <rect y="-48" width="2450" height="49" fill="${sky[0]}"/>
    <rect width="2450" height="338" fill="url(#sky)"/>
    ${night?nightStars:""}
    <g class="sun-body" transform="translate(${sun.x} ${sun.y})" data-x="${sun.x}" data-y="${sun.y}" opacity="${wet?.22:weather==="cloudy"?.43:1}">
      <circle class="corona" r="115" fill="url(#halo)" opacity="${night?.25:.84}"/>
      <circle r="${night?17:25}" fill="${night?"#f5f8ff":"#fff7cf"}"/>
      ${night?'<path d="M-3-17A17 17 0 0 1-3 17Q17 2-3-17" fill="#b5c3de"/>':
        '<g class="rays" stroke="#fffbe0" stroke-linecap="round" fill="none"><circle r="34" stroke-width="2" opacity=".36"/><path d="M-59 0H-31M31 0H51M0 30V42M0-30V-48M23 23L45 45M-23-23L-41-41M-22 22L-36 36M22-22L37-37" stroke-width="3" opacity=".55"/></g>'}
    </g>
    ${[[105,66,.68],[391,55,.52],[608,85,.93],[245,100,.88],[-65,32,.74],[500,18,.44]].map(([x,y,k],i)=>
      `<g transform="translate(${x} ${y})"><g class="drift" data-offset="${x}" data-layer="${i}">
        <g id="sky-cloud-${i}" transform="scale(${k*(overcast||wet?1.26:1)})" opacity="${(night?.24:wet?.82:overcast?.77:.52)*(1-i%3*.13)}">
        <path d="M-95 10Q-81-1-56 2Q-42-17-23-11C-6-48 38-42 49-13Q64-17 74 1Q94 1 101 10Q7 17-95 10" fill="${night?"#a2b9de":wet?"#dee7f2":"#fff9ef"}"/>
        <path d="M-92 10Q-55 1-26 5Q-4-8 19 0Q41-13 65 4L101 10Q-12 21-92 10" fill="#89a3bf" opacity=".35"/>
      </g>
      <g class="garden-edge">
        <use href="#sky-cloud-${i}" x="${cloudSpan[i]}"/>
        <use href="#sky-cloud-${i}" x="${2*cloudSpan[i]}"/>
      </g></g></g>`).join("")}
    <path fill="#958c99" opacity=".44" d="M0 218 162 122 209 162 302 118l31 15 28-18 83 54 86-47 38 3 62-47 90 72v163H0Z"/>
    <path fill="#697e8a" opacity=".62" d="M0 235l100-86 76 41 130-40 92 43 90-26 48 20 130-89 54 14v166H0Z"/>
    <path fill="#486a71" d="M0 208Q118 164 299 207T720 142V330H0Z"/>
    <g opacity=".8">${grove(235,1.1,"#425f65")}</g>
    <path fill="#304e52" d="M0 257Q280 188 510 242L720 180V338H0Z"/>
    ${[247,279,377,430,478,511,558,605,663,693].map((x,i)=>pine(x,258,[2.2,2.8,1.9,2.35,2.2,2.02,2.5,2.05,2.8,3.45][i],"#274749")).join("")}
    ${season!==0 && !frost?[245,273,599,652,682].map((x,i)=>`<g transform="translate(${x} ${130-(i%3)*15})"><path d="M0 130V5" stroke="#483738" stroke-width="6"/><path d="M0 45Q-65 41-37-15Q-38-48 1-56Q38-60 37-19Q68 29 0 45" fill="${night?"#243449":season===3?["#ad4e31","#da843c","#efae4c"][i%3]:season===1?"#dfa4a3":"#437967"}"/><circle cx="-11" cy="-19" r="26" fill="#fff1ba" opacity=".26"/></g>`).join(""):""}
    <path fill="${night?"#27414b":season===3?"#b4844e":"#718867"}" d="M0 298Q90 245 340 248L720 260V338H0Z"/>
    <path d="M0 298Q90 245 340 248L720 260V338H0Z" fill="${night?"#768ca9":"#dce4ec"}" opacity="${clamp(depth*1.5,0,1)}"/>
    <path fill="#193033" opacity=".65" d="M189 288 346 241 694 261 550 292Z"/>
    <g class="villa">
      <!-- Front-left view. Side glazing, timber return and recessed porch. -->
      <path d="M259 251 402 287 687 266 648 246 306 236Z" fill="#152934" opacity=".56"/>
      <path d="M268 165 398 127V277L268 248Z" fill="url(#concrete)"/>
      <path d="M268 166 398 128V277L268 248Z" fill="#223144" opacity=".26"/>
      <path d="M283 177 303 173V222L283 220ZM316 171 335 166V225L316 223Z" fill="url(#glass)" stroke="#19282d" stroke-width="4"/>
      <path d="M342 145 369 138V270L342 265Z" fill="url(#wood)"/>
      <path d="M342 145 369 138V270L342 265Z" fill="#493037" opacity=".29"/>
      <path d="M369 157 382 159V271L369 270Z" fill="url(#terrace)"/>
      <path d="M369 157 382 159V271L369 270Z" fill="#171c26" opacity=".39"/>
      <path d="M379 131 674 151V256L379 272Z" fill="url(#concrete)"/>
      <!-- Back wall of the porch sits behind the post, window and door on one plane. -->
      <path d="M379 150 548 160V263L379 272Z" fill="url(#terrace)"/>
      <path d="M379 150 429 155V268L379 272Z" fill="#18202c" opacity=".31"/>
      <path d="M482 155 516 157V264L482 266Z" fill="url(#wood)"/>
      <path d="M457 177 479 178V229H457Z" fill="url(#glass)" stroke="#1b292d" stroke-width="5"/>
      <path d="M516 187 543 188V264L516 265Z" fill="#101b24"/>
      <path d="M519 190 541 191V263L519 264Z" fill="#1e2732"/>
      <path d="M528 197H533V251H528Z" fill="${lit?"#dcb687":"#68717a"}"/>
      <path d="M521 221V237" stroke="#f6dbac" stroke-width="2"/>
      <path d="M379 150 548 160V263L379 272Z" fill="url(#portico)"/>
      <path d="M546 159 586 164V265L546 268Z" fill="url(#plaster)"/>
      <path d="M546 158 586 159V180L546 203Z" fill="#554f55" opacity=".32"/>
      <path d="M585 163 676 168V256L585 262Z" fill="url(#glass)"/>
      <path class="windows" opacity="${lit?1:0}" d="M585 175 669 179V254L585 260ZM458 179 477 180V228H458ZM285 179 301 175V220L285 218ZM318 173 333 169V223L318 221Z" fill="url(#warm)"/>
      <path d="M587 176H614L589 252H587ZM631 177H653L620 256H606Z" fill="#fff9df" opacity=".19"/>
      <path d="M586 260V237H603V243H641V233H662V255Z" fill="#19282c" opacity=".55"/>
      <path d="M585 174 668 178V254L585 261ZM612 175V258M646 177V256" fill="none" stroke="#162930" stroke-width="5"/>
      <path d="M262 145 343 125V152L262 170Z" fill="${night?"#555e77":"#c3bab0"}"/>
      <path d="M262 170 343 152 357 164 268 181Z" fill="#31303b"/>
      <path d="M551 133 697 148V172L551 163Z" fill="url(#plaster)"/>
      <path d="M550 163 697 172 674 185 580 178Z" fill="#37373d"/>
      <path d="M676 176H686V256H676Z" fill="url(#wood)"/>
      <path d="M658 139 678 141V260L658 262Z" fill="url(#plaster)"/>
      <path d="M650 145 658 139V262L650 257Z" fill="${night?"#4e5471":"#a69b90"}"/>
      <path d="M330 117 417 94V135L330 155Z" fill="${night?"#565f7a":"#d2c8bc"}"/>
      <path d="M330 155 417 135 565 151 546 171 378 160Z" fill="url(#soffit)"/>
      <path d="M417 94 565 114V151L417 135Z" fill="url(#plaster)"/>
      <path d="M332 154V264L342 266V156Z" fill="url(#plaster)"/>
      <path d="M417 135 565 151 562 154 415 138 334 156 330 155Z" fill="#413c42" opacity=".5"/>
      <path d="M260 145 330 128M330 117 417 94 565 114M565 134 697 148" stroke="${roof?"#f6fcff":"#ffe6c0"}" stroke-width="${2+roof*17}" stroke-linejoin="round" fill="none"/>
      <!-- The slab projects beyond both walls. The timber pier is set in
           from the edge of the canopy, leaving the full roof corner visible. -->
      <path d="M371 271 546 262 562 270 404 282Z" fill="${night?"#817776":"#c5b7a7"}"/>
      <path d="M371 271 443 268 416 281 404 282Z" fill="#3c363d" opacity=".39"/>
      <path d="M371 271 404 282V292L371 281Z" fill="${night?"#323246":"#625c59"}"/>
      <path d="M404 282 562 270V280L404 292Z" fill="${night?"#56536a":"#887e74"}"/>
      <path d="M404 282 562 270" stroke="${night?"#978983":"#ece1cf"}" stroke-width="1.8"/>
      <path d="M382 156 402 146 425 148V276L402 278 382 272Z" fill="url(#wood)"/>
      <path d="M382 156 402 146V278L382 272Z" fill="#32252a" opacity=".38"/>
      <path d="M382 156 402 146 425 148V276L402 278 382 272Z" fill="url(#portico)"/>
      <path d="M382 269 402 275 425 273V277L402 279 382 273Z" fill="#524b49"/>
      <path d="M441 289 532 282 436 338H256Z" fill="${night?"#76707c":"#d4c6b7"}"/>
      <path d="M417 295 520 289M366 309 497 302M310 324 465 321M488 286 349 337" stroke="#615657" opacity=".44" stroke-width="2"/>
      <g class="windows" opacity="${lit?1:0}">
        <path d="M563 207 545 265H585Z" fill="url(#beam)"/><path d="M563 201 548 171H581Z" fill="url(#beam)"/>
        <ellipse cx="474" cy="152" rx="6" ry="2" fill="#ffe5ab"/>
        <ellipse cx="526" cy="158" rx="5" ry="2" fill="#ffe5ab"/>
      </g>
      <rect x="559" y="198" width="8" height="14" rx="1" fill="#273338"/>
    </g>
    ${frontGarden(depth,pool,season,night,grassColor)}
    ${pine(251,286,2.48,"#213938")}
    ${weather==="fog"?'<rect width="720" height="338" fill="#dbe4ed" opacity=".36"/>':""}
    <rect width="720" height="338" fill="url(#haze)"/>
    ${yard?`<g transform="translate(0 337) scale(1 1.87)">
      <path d="M0 0H720V201H0Z" fill="${grassColor}"/>
      <path d="M0 0H720V201H0Z" fill="${night?"#748baa":"#b9d1e6"}" opacity="${clamp((depth-.18)*1.8,0,1)}"/>
      <path d="M0 40Q172 12 245 37L92 201H0ZM525 44Q598 19 720 32V201H671Z" fill="#192d42" opacity=".16"/>
      <path d="M256 0H436L214 201H-75Z" fill="${night?"#76707c":"#d4c6b7"}"/>
      <path d="M221 21H411M166 56H374M96 99H326M4 155H264" stroke="#544a4a" opacity=".34" stroke-width="4"/>
      <path d="M437 66Q500 8 726 30V201H237Z" fill="${frost?"#e1e9ee":"#80925e"}" opacity=".5"/>
      <rect width="720" height="201" fill="url(#haze)"/>
    </g>`:""}
    <g class="garden-edge">
      <path d="M719 158Q794 96 918 137T1130 111Q1240 60 1360 118T1680 95T2100 136L2450 76V338H719Z" fill="${night?"#454b69":"#879cac"}" opacity=".66"/>
      <path d="M719 146Q823 129 946 180T1230 161Q1320 107 1510 158T1870 126T2190 155T2450 150V338H719Z" fill="${night?"#34405a":"#64868a"}"/>
      <path d="M719 210Q865 231 980 201T1310 216T1670 190T2020 197T2450 204V338H719Z" fill="${night?"#27394e":"#4d736a"}"/>
      <path d="M719 238Q1010 229 1380 249T1930 239T2450 251V338H719Z" fill="${night?"#52647a":"#a5c1ca"}"/>
      <path d="M848 254h170m-58 8h159m176-5h188m98 12h160m-53-10h85m209 15h210m98-9h153" stroke="#fff" opacity=".23" stroke-width="2"/>
      <path d="M719 265Q948 256 1154 290T1822 274T2450 259V338H719Z" fill="${grassColor}"/>
      <path d="M719 261Q948 252 1154 286T1822 270T2450 255V338H719Z" fill="${night?"#748baa":"#b9d1e6"}" opacity="${clamp((depth-.18)*1.8,0,1)}"/>
      <path d="M765 338Q925 265 1210 312T1860 301T2450 316V338Z" fill="${night?"#202f43":"#425f59"}" opacity=".35"/>
      <path d="M939 338Q1136 322 1168 299Q1206 277 1517 282Q1229 281 1196 302Q1175 320 1073 338Z" fill="${night?"#76707c":"#d4c6b7"}"/>
      ${[954,1080,1144,1226,1320,1420].map((x,i)=>`<g transform="translate(${x} ${331-[0,14,30,44,48,50][i]}) scale(${1-i*.116})">
        <ellipse rx="12" ry="3" fill="#192938" opacity=".35"/>
        <rect x="-3" y="-25" width="6" height="25" rx="2" fill="#263741"/>
        <path d="M-3-21H3" stroke="${night?"#ffeac4":"#fdfaf2"}" stroke-width="5"/>
        ${night?'<circle cy="-21" r="15" fill="url(#halo)" opacity=".55"/>':""}</g>`).join("")}
      ${[759,796,841,884,1268,1336,1376,1431,1724,1756,1812,2160,2224].map((x,i)=>pine(x,279+i%3*7,[2.8,1.8,2.2,1.4][i%4],night?"#213445":"#2e5553")).join("")}
    </g>
    ${pine(716,303,3.5,"#193439")}
  </svg><div class="family-film" aria-hidden="true"><canvas width="1440" height="384"></canvas>${wet?'<canvas class="drops" width="900" height="423"></canvas>':""}</div>`;
}

window.boilernayaSplash=()=>{
  const month=new Date().getMonth(), winter=[11,0,1].includes(month);
  return scene(false,winter?"snowy":"sunny",{night:false,x:390,y:65},{depth:winter?.92:0,pool:0,wind:.1,temp:winter?-4:22},0,270);
};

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


