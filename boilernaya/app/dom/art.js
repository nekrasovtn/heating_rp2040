// Original vector scenery. Layers move independently and reflect actual house state.
function scene(lit,weather,hour) {
  const night=hour<6 || hour>=21 || weather==="clear-night";
  const wet=/rain|pouring|lightning|snow/.test(weather);
  const sky=night?["#1b243e","#585983","#f3ab8b"]:wet?["#92aabf","#c4d2dc","#f8dac1"]:["#a6cde2","#ffd4bc","#ffb279"];
  const pine=(x,y,n,c)=>`<g transform="translate(${x} ${y}) scale(${n})" fill="${c}">
    <path d="M-1 0v-12l-19 4 9-11-6 2 9-11-5 1 8-11-5 1L0-63l9 24-4-1 9 14-6-2 9 12-6-2 10 12-19-6V0Z"/>
    <path d="M0-57v43l16 5-11-12 8 2-11-11 7 1-7-12 4 1Z" fill="#121e2d" opacity=".23"/></g>`;
  const grove=(y,n,c)=>Array.from({length:42},(_,i)=>pine(i*18,y+Math.sin(i*.48)*11,n*(.7+Math.sin(i*15)*.27),c)).join("");
  return `<svg class="sky" viewBox="0 0 720 338" aria-hidden="true" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">${sky.map((c,i)=>`<stop offset="${i*.38}" stop-color="${c}"/>`).join("")}</linearGradient>
      <radialGradient id="halo"><stop stop-color="#fff5c3"/><stop offset="1" stop-color="#ffeba5" stop-opacity="0"/></radialGradient>
      <linearGradient id="glass" x2=".8" y2="1"><stop stop-color="#3c545d"/><stop offset="1" stop-color="#1b2c33"/></linearGradient>
      <linearGradient id="warm" x2="0" y2="1"><stop stop-color="#ed823f"/><stop offset=".45" stop-color="#ffd18c"/><stop offset="1" stop-color="#ffad58"/></linearGradient>
      <linearGradient id="haze"><stop stop-color="${night?"#1b243e":"#ffeed9"}"/><stop offset=".5" stop-color="${night?"#202e46":"#fff0dd"}" stop-opacity="0"/></linearGradient>
      <linearGradient id="roof" x2="1" y2=".2"><stop stop-color="#263844"/><stop offset="1" stop-color="#68727b"/></linearGradient>
      <pattern id="wood" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#b46f45"/><path d="M0 0V6" stroke="#573f32" stroke-width="2"/></pattern>
    </defs>
    <rect width="720" height="338" fill="url(#sky)"/>
    <circle cx="455" cy="112" r="141" fill="url(#halo)" opacity="${night?.25:.76}"/>
    <circle cx="455" cy="112" r="41" fill="#fff5d5"/>
    ${night?Array.from({length:35},(_,i)=>`<circle cx="${i*103%710}" cy="${i*41%111}" r="${i%2+.65}" fill="#fffae8"/>`).join(""):""}
    <g class="breeze" fill="#fff" opacity=".46"><path d="M208 109q36-9 85-9 24-31 63-13 22-4 42 17l-62 4Z"/><path d="M530 69q28-11 43-7 32-27 53 0 42 0 64 7Z"/></g>
    <path fill="#958c99" opacity=".44" d="M0 218 162 122 209 162 302 118l31 15 28-18 83 54 86-47 38 3 62-47 90 72v163H0Z"/>
    <path fill="#697e8a" opacity=".62" d="M0 235l100-86 76 41 130-40 92 43 90-26 48 20 130-89 54 14v166H0Z"/>
    <path fill="#486a71" d="M0 208Q118 164 299 207T720 142V330H0Z"/>
    <g opacity=".8">${grove(235,1.1,"#425f65")}</g>
    <path fill="#304e52" d="M0 257Q280 188 510 242L720 180V338H0Z"/>
    ${[274,318,350,662,693,725].map((x,i)=>pine(x,272,1.5+(i%3)*.65,"#253f43")).join("")}
    <path fill="#64816e" d="M0 298Q90 245 340 248L720 260V338H0Z"/>
    <path fill="#233e42" d="M226 295 462 255 691 258 552 302Z"/>
    <path fill="#daaa76" d="M434 286 520 283 628 338H466L511 309Z"/>
    <g class="villa">
      <path d="M318 264V180l100-61 106 64v87Z" fill="url(#wood)"/>
      <path d="M420 121 568 116 651 167 516 191Z" fill="url(#roof)"/>
      <path d="M555 114V82h24v46Z" fill="#354553"/><path d="M555 82h8v36l-8-4Z" fill="#596069"/>
      <path d="M510 182 641 161v100l-131 11Z" fill="#473f3a"/>
      <path d="M332 254v-66l86-53 79 53v73Z" fill="url(#glass)"/>
      <path class="windows" opacity="${lit?1:.14}" d="M332 254v-66l86-53 79 53v73Z" fill="url(#warm)"/>
      <path d="M346 249v-30h35v34m58-10v-14h44v26M332 188l37-21-19 85h-18Z" fill="#654331" opacity=".45"/>
      <path d="M332 193h165m-106-39v104m27-123v125m27-105v104m-84-83v81m111-86v88" fill="none" stroke="#27343b" stroke-width="5"/>
      <path d="M300 190 418 112 530 185 659 162" fill="none" stroke="#182a33" stroke-width="14"/>
      <path d="M296 185 418 104 534 178 659 154" fill="none" stroke="#fdd6aa" stroke-width="3"/>
      <path d="M508 225 661 204v59l-153 10Z" fill="url(#wood)"/>
      <path d="M532 220 638 207v52l-106 5Z" fill="url(#glass)"/>
      <path class="windows" opacity="${lit?.95:.12}" d="M532 220 638 207v52l-106 5Z" fill="url(#warm)"/>
      <path stroke="#27343b" stroke-width="5" d="M563 216v49m43-54v52"/>
      <path fill="#f3cba4" d="M492 216 672 194v6l-180 25Z"/><path fill="#24323d" d="M492 223 672 198v10l-180 23Z"/>
      <path fill="#efb17f" d="M303 260 516 264 674 253 661 260 516 272 291 266Z"/>
      <path fill="#24343c" d="M291 266 516 272 661 260v13l-148 12-222-8Z"/>
      <path stroke="#e6ab74" stroke-width="5" d="M365 277l114 4m-127 4 140 5m-155 3 166 4"/>
    </g>
    <path fill="#234341" d="M0 248 Q210 212 361 338H0ZM539 338q72-78 181-73v73Z"/>
    ${pine(707,310,3.8,"#193439")}${pine(656,314,1.41,"#1e4040")}${pine(270,305,1.7,"#213938")}
    <rect width="720" height="338" fill="url(#haze)"/>
    ${wet?`<g class="drops" stroke="#fff9" stroke-width="2">${Array.from({length:80},(_,i)=>`<path d="M${i*59%720} ${i*83%420-70}l-4 12"/>`).join("")}</g>`:""}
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
