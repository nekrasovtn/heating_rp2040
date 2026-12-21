// Capability adapters. Positions are local robot/map coordinates, never phone location.
const directions=[
  ["up","Вперёд",/forward|впер[её]д|前进/i],["left","Влево",/(turn|move|remote)[_ ]left|влево|左转/i],
  ["stop","Стоп",/(remote|move)[_ ]stop|остановить движение|停止移动/i],
  ["right","Вправо",/(turn|move|remote)[_ ]right|вправо|右转/i],["down","Назад",/backward|назад|后退/i]
];
function vacuumOptions(app,w,opt){
  const ids=Object.keys(app.h.states),pick=(k,title,choices)=>opt(k,title,[["","Автоматически"],...choices.map(id=>[id,app.nameOf(id)])],w[k]||"");
  const controls=ids.filter(k=>/^(button|input_button|script)\./.test(k));
  return `<details class="vac-bind"><summary>Карта и пульт пылесоса</summary>
    ${pick("mapEntity","Источник карты",ids.filter(k=>/^(camera|image)\./.test(k)))}
    ${pick("positionEntity","Координаты робота",ids.filter(k=>/^(sensor|vacuum|camera|image)\./.test(k)))}
    <small>Для нестандартной интеграции можно назначить кнопки или сценарии короткого шага.</small>
    ${directions.map(([dir,title])=>pick("remote_"+dir,title,controls)).join("")}</details>`;
}
function point(p){
  if(!p || typeof p!=="object")return null;
  const x=p?.x??p?.[0],y=p?.y??p?.[1];
  if(![x,y].every(v=>(typeof v==="number" || (typeof v==="string" && v.trim())) && Math.abs(+v)<1e9))return null;
  return [+x,+y];
}
function miot1C(app,id){
  const device=app.devices[app.entities[id]?.device_id],a=app.h.states[id]?.attributes;
  return [device?.model,device?.model_id,a?.model,a?.miot_model].some(m=>/\bdreame\.vacuum\.mc1808\b/i.test(m||""));
}
function routeData(app,id,prefs){
  const states=app.h.states,device=app.entities[id]?.device_id,robot=states[id];
  if(app.vacuumData.has(id))return app.vacuumData.get(id);
  const siblings=Object.keys(app.entities).filter(k=>device && app.entities[k]?.device_id===device && states[k]);
  const maps=Object.keys(states).filter(k=>/^(image|camera)\./.test(k) && (siblings.includes(k) ||
    [states[k].attributes?.vacuum_entity_id,states[k].attributes?.vacuum].includes(id)));
  const extractors=Object.keys(states).filter(k=>/^(image|camera)\./.test(k) &&
    (app.entities[k]?.platform==="xiaomi_cloud_map_extractor" || /xiaomi[ _]cloud[ _]map[ _]extractor|vacuum_map|карта пылесоса/i.test(k+" "+app.nameOf(k))));
  const unique=extractors.length===1 && Object.keys(states).filter(k=>k.startsWith("vacuum.")).length===1?extractors[0]:null;
  const map=prefs.mapEntity||maps.find(k=>/map|карт|地图/i.test(k+" "+app.nameOf(k)))||(maps.length===1?maps[0]:unique);
  const position=prefs.positionEntity||siblings.find(k=>k.startsWith("sensor.") && /robot_position|vacuum_position|координаты/i.test(k+" "+app.nameOf(k)));
  const refs=[position,map,id].filter(Boolean);
  for(const key of refs)if(!app.watched.includes(key))app.watched.push(key);
  const inputs=refs.filter(k=>states[k] && states[k].state!=="unavailable").flatMap(k=>{
    const a=states[k].attributes||{};
    return [a.map_data,a].filter(Boolean);
  });
  const locate=keys=>inputs.flatMap(a=>keys.map(k=>point(a[k]))).find(Boolean);
  const xy=locate(["vacuum_position","robot_position","robotPosition","position","robot","vacuum"])||
    point(states[position]?.attributes)||point(states[position]?.state?.split(/[,; ]+/))||
    inputs.map(a=>point([a.robot_x??a.vacuum_x,a.robot_y??a.vacuum_y])).find(Boolean);
  const dock=locate(["charger_position","dock_position","charger","dock"]);
  const raw=inputs.map(a=>a.path?.points??a.path?.path??a.path??a.cleaning_path??a.trajectory).find(Array.isArray);
  const path=[];
  if(raw)for(const p of raw.slice(-1200)){
    const v=point(p);
    if(v)path.push(v);
    else if(Array.isArray(p))for(const item of p.slice(-1200)){const v=point(item);if(v)path.push(v);if(path.length>=1200)break;}
    if(path.length>=1200)break;
  }
  app.tracks??=new Map();
  const floor=inputs.find(a=>a.map_id!=null)?.map_id;
  let track=app.tracks.get(id);
  const source=[position,map].join("/");
  if(!track || track.floor!==floor || track.source!==source || (robot.state==="cleaning" && ["docked","idle","returning"].includes(track.state))){
    track={points:[],floor,source};app.tracks.set(id,track);
  }
  track.state=robot.state;
  if(xy && ["cleaning","returning","paused"].includes(robot.state) && String(track.points.at(-1))!==String(xy)){
    track.points.push(xy);
    if(track.points.length>1200)track.points=track.points.filter((_,i)=>i%2);
  }
  const mapState=states[map],a=mapState?.attributes||{};
  const picture=mapState && mapState.state!=="unavailable" && (a.entity_picture ||
    (a.access_token?`/api/${domainOf(map)}_proxy/${map}?token=${encodeURIComponent(a.access_token)}`:null));
  // Some map integrations expose room boundaries in the same frame as the vacuum.
  const rooms=Object.values(inputs.find(a=>a.rooms && typeof a.rooms==="object")?.rooms||{}).slice(0,50).flatMap(room=>{
    if(!room || typeof room!=="object")return [];
    const start=point([room.x0,room.y0]),end=point([room.x1,room.y1]);
    if(!start||!end)return [];
    return [{start,end,name:String(room.name||"").slice(0,18)}];
  });
  const roomName=inputs.find(a=>typeof a.vacuum_room_name==="string")?.vacuum_room_name;
  const result={siblings,map,xy,dock,rooms,roomName,path:path.length?path:track.points,
    picture:/^\/api\/(image_proxy|camera_proxy)\//.test(picture)?picture:null};
  app.vacuumData.set(id,result);
  return result;
}
function liveRoute({xy,dock,path,rooms,roomName}){
  if(!xy && path.length<2 && !rooms.length)return "";
  const pts=[...path,xy,dock,...rooms.flatMap(r=>[r.start,r.end])].filter(Boolean);
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  const left=Math.min(...xs),bottom=Math.min(...ys),w=Math.max(...xs)-left,h=Math.max(...ys)-bottom;
  const scale=Math.min(278/(w||.001),169/(h||.001));
  const map=([x,y])=>[+(160+(x-left-w/2)*scale).toFixed(2),+(104-(y-bottom-h/2)*scale).toFixed(2)];
  const colors=["#69d6c3","#8bbdff","#e2ad84","#bd9cf2","#ef96b4"];
  const layer=rooms.map((room,i)=>{
    const [x,y]=map(room.start),[x2,y2]=map(room.end);
    const width=Math.abs(x2-x),height=Math.abs(y2-y),l=Math.min(x,x2),t=Math.min(y,y2);
    const active=roomName?room.name===roomName:xy && map(xy)[0]>=l && map(xy)[0]<=l+width && map(xy)[1]>=t && map(xy)[1]<=t+height;
    const c=colors[i%colors.length];
    const rect=`x="${l}" y="${t}" width="${width}" height="${height}" rx="5"`;
    return `<rect ${rect} fill="${c}" fill-opacity="${active?.32:.15}" stroke="#0f1b28" stroke-width="5"/><rect ${rect} fill="none" stroke="${c}" stroke-opacity=".8" stroke-width="1.7"/>`;
  }).join("");
  const names=rooms.map((r,i)=>{
    if(!r.name)return "";
    const [x,y]=map(r.start),[x2,y2]=map(r.end);
    const width=r.name.length*5.9+12,cx=(x+x2)/2,cy=Math.min(y,y2)+14;
    if(width>Math.abs(x2-x)-3 || Math.abs(y2-y)<30 || [xy,dock].filter(Boolean).some(p=>Math.abs(map(p)[0]-cx)<width/2+12 && Math.abs(map(p)[1]-cy)<20))return "";
    return `<g transform="translate(${cx} ${cy})"><rect x="${-width/2}" y="-8" width="${width}" height="16" rx="8" fill="#132433ee"/><text y="3.3" font-size="10" text-anchor="middle" fill="${colors[i%colors.length]}">${esc(r.name)}</text></g>`;
  }).join("");
  const points=path.map(map).join(" ");
  return `<div class="track"><div class="row spread"><strong>${rooms.length?"План уборки":"Маршрут"}</strong><small>${esc(roomName||(xy?"Позиция робота":"История пути"))}</small></div>
    <div class="map-scroll"><svg viewBox="0 0 320 208" role="img" aria-label="Маршрут уборки">
    ${layer}
    <g fill="none" stroke-linejoin="round" stroke-linecap="round">
      <polyline stroke="#66ead6" stroke-width="9" opacity=".18" points="${points}"/>
      <polyline stroke="#89f8e9" stroke-width="2.2" points="${points}"/></g>${names}
    ${dock?`<g transform="translate(${map(dock)})"><rect x="-12" y="-9" width="24" height="18" rx="6" fill="#ffbf74" stroke="#483b38" stroke-width="2"/><path d="M1-6-4 1H1L-1 6 5-2H0Z" fill="#563706"/></g>`:""}
    ${xy?`<g transform="translate(${map(xy)})"><circle class="beacon" r="18" fill="#70ffdb50"/><circle r="12" fill="#152839" stroke="#88ffde" stroke-width="2"/><circle r="9" fill="#f3f8ff"/><circle r="3" cy="-3" fill="#354758"/><path d="M-4 4Q0 6 4 4" stroke="#58788c" stroke-width="1.5" fill="none"/></g>`:""}
    </svg></div>
    <div class="map-key">${xy?'<span class="robot-key">Робот</span>':""}${path.length>1?"<span>Путь</span>":""}${dock?'<span class="dock-key">База</span>':""}</div></div>`;
}
async function loadRemote(app,id){
  const account=app.h.user?.id;
  try{
    const entry=app.entities[id];
    let platform=typeof entry?.platform==="string" && entry.platform;
    if(!platform){
      try{platform=(await app.h.callWS({type:"config/entity_registry/get",entity_id:id}))?.platform;}catch{}
      if(!platform && miot1C(app,id))platform="xiaomi_miot";
    }
    if(!["xiaomi_miot","xiaomi_miio","dreame_vacuum"].includes(platform))return;
    const services=app.h.services||await app.h.callWS({type:"get_services"});
    const available=services[platform]||{};
    if(platform==="xiaomi_miot"){
      if(available.call_action && miot1C(app,id) && app.h.user?.id===account){
        app.remotes.set(id,{platform,step:"call_action"});app.refresh();
      }
      return;
    }
    const step=["vacuum_remote_control_move_step","remote_control_move_step"].find(k=>{
      const fields=available[k]?.fields;
      return fields && ["velocity","rotation"].every(f=>Object.hasOwn(fields,f)) && (platform==="dreame_vacuum" || !!fields.duration);
    });
    if(!step || account!==app.h.user?.id)return;
    const stop=step.replace(/move_step$/,"stop");
    app.remotes.set(id,{platform,step,stop:available[stop]?stop:null});
    app.refresh();
  }catch{} // Optional registry/service permissions. Buttons still work.
}
async function moveRobot(app,id,dir){
  const remote=app.remotes?.get(id);
  if(!remote || app.offline || app.draft || (app.pending.has(id) && dir!=="stop") || !available(app.h.states[id]) || app.inspectId!==id || app.modal!=="device")return;
  if(remote.platform==="xiaomi_miot" && miot1C(app,id)){
    const send=(aiid,params=[])=>app.h.callService("xiaomi_miot","call_action",{entity_id:id,siid:21,aiid,params});
    const step=({up:["0","140"],down:["0","-120"],left:["45","0"],right:["-45","0"]})[dir];
    try{
      if(dir==="stop")return await send(2);
      if(!step)return;
      app.pending.add(id);app.render();
      // Issue stop independently of the HA response time.
      let acknowledged=false;
      const movement=send(1,step).then(()=>{acknowledged=true;},err=>err);
      await new Promise(resolve=>setTimeout(resolve,480));
      const delayed=!acknowledged;
      await send(2);
      if(delayed){
        const error=await Promise.race([movement,new Promise(resolve=>setTimeout(()=>resolve(Error("Нет ответа Xiaomi Miot")),2500))]);
        await send(2);
        if(error)throw error;
      }
    }catch(e){app.note(e.message||"Нет ответа от Xiaomi Miot");}
    finally{if(dir!=="stop"){app.pending.delete(id);app.render();}}
    return;
  }
  const dreame=remote.platform==="dreame_vacuum";
  const move={up:[dreame?100:.15,0],down:[dreame?-100:-.12,0],left:[0,30],right:[0,-30],stop:[0,0]}[dir];
  if(!move)return;
  const stop=dir==="stop" && remote.stop;
  app.pending.add(id);app.render();
  try{
    await app.h.callService(remote.platform,stop||remote.step,{entity_id:id,...(stop?{}:{velocity:move[0],rotation:move[1],...(dreame?{}:{duration:450})})});
  }catch(e){app.note(e.message||"Нет ответа от пылесоса");}
  finally{app.pending.delete(id);app.render();}
}
function vacuumSpeed(app,id){
  const a=app.h.states[id].attributes;
  if((a.supported_features&32) && a.fan_speed_list?.length)
    return {key:id,service:"set_fan_speed",field:"fan_speed",values:a.fan_speed_list,current:a.fan_speed};
  const device=app.entities[id]?.device_id;
  if(!device)return null;
  const key=Object.keys(app.entities).find(k=>k.startsWith("select.") && app.entities[k]?.device_id===device &&
    /fan_speed|suction|清扫模式|吸力|мощность всасывания|clean(?:ing)?[ _]mode/i.test(k+" "+app.nameOf(k)) && app.h.states[k]?.attributes.options?.length);
  if(key)return {key,service:"select_option",field:"option",values:app.h.states[key].attributes.options,current:app.h.states[key].state};
}
function vacuumPanel(app,id,direct){
  const prefs=app.getLayout().widgets.find(w=>w.entities?.some(e=>e.id===id))||{};
  const data=routeData(app,id,prefs),route=liveRoute(data);
  const moving=["cleaning","returning"].includes(app.h.states[id].state);
  let src=data.picture && (data.picture+(data.picture.includes("?")?"&":"?")+"v="+(moving?Math.floor(Date.now()/6000):encodeURIComponent(app.h.states[data.map].last_updated||"")));
  if(!src && data.map && app.h.states[data.map] && app.h.states[data.map].state!=="unavailable" && app.h.fetchWithAuth){
    const stamp=data.map+"-"+(moving?Math.floor(Date.now()/6000):app.h.states[data.map].last_updated);
    if(app.mapFrame?.stamp!==stamp){
      const frame=app.mapFrame={stamp};
      void app.h.fetchWithAuth("/api/"+domainOf(data.map)+"_proxy/"+data.map).then(async response=>{
        if(!response.ok)return;
        const blob=await response.blob();
        if(blob.size>5000000 || !/^image\/(png|jpeg|webp)$/.test(blob.type))return;
        const reader=new FileReader();
        reader.onload=()=>{if(app.mapFrame===frame){frame.url=reader.result;app.refresh();}};
        reader.readAsDataURL(blob);
      }).catch(()=>{});
    }
    src=app.mapFrame.url;
  }
  clearTimeout(app.cameraTimer);
  if(moving && data.map)app.cameraTimer=setTimeout(()=>{
    if(app.isConnected && app.sheet.open && app.modal==="device" && app.inspectId===id && !document.hidden)app.refresh();
  },6100);
  let supported=false;
  if(miot1C(app,id) && !app.remotes.has(id) && app.checkedMiot!==id){
    app.checkedMiot=id;
    void loadRemote(app,id);
  }
  const keys=directions.map(([glyph,label,re])=>{
    const key=prefs["remote_"+glyph]||data.siblings.find(k=>/^(button|input_button)\./.test(k) && re.test(k+" "+app.nameOf(k)));
    if(key)app.watched.push(key);
    const script=key?.startsWith("script.");
    if(key || app.remotes.has(id))supported=true;
    const enabled=(direct || glyph==="stop" && !app.offline && app.pending.has(id)) && (key?/^(button|input_button|script)\./.test(key) && available(app.h.states[key]) && !app.pending.has(key):app.remotes.has(id));
    const action=key?`data-service="${script?"turn_on":"press"}" data-entity="${esc(key)}"`:`data-move="${esc(id)}"`;
    return `<button aria-label="${label}" data-direction="${glyph}" ${action} ${enabled?"":"disabled"}>${icon(glyph)}<span>${label}</span></button>`;
  });
  const plan=src && (!route || !app.routeOnly);
  const large=app.page.classList.contains("map-large");
  return `<section class="vac-tools"><div class="row spread"><h3>Карта уборки</h3>
    ${src||route?`<button data-ui="map-size" aria-pressed="${large}">${large?"Уменьшить":"Увеличить"}</button>`:""}</div>
    ${src && route?`<div class="segments"><button data-ui="map-view" data-layer="camera" aria-pressed="${!!plan}">Карта</button><button data-ui="map-view" data-layer="route" aria-pressed="${!plan}">Маршрут</button></div>`:""}
    ${plan?`<div data-map><img src="${esc(src)}" alt="Карта помещения"></div>`:route}
    ${!src&&!route?`<small>${data.map?"Источник карты пока не передал изображение.":miot1C(app,id)?"Для Mi Mop 1C нужна камера Xiaomi Cloud Map Extractor.":"Через HA пока не поступают карта или координаты робота."}</small>`:""}
    ${!data.map && miot1C(app,id) && app.h.user?.is_admin?`<button data-ui="map-setup" ${app.offline?"disabled":""}>${icon("add")} Подключить карту</button>`:""}
    ${miot1C(app,id)?`<small>Xiaomi Miot · 1C · короткие шаги</small>`:""}
    <h3>Пульт</h3><div class="remote-pad">${keys.join("")}</div>
    ${!supported?"<small>Движение недоступно. Для отдельных команд HA назначьте кнопки в «Карта и пульт пылесоса».</small>":""}</section>`;
}

// The integration is downloaded by the user's HACS. No Xiaomi credentials pass through the app.
const extractorRepo="PiotrMachowski/Home-Assistant-custom-components-Xiaomi-Cloud-Map-Extractor";
const extractorId="299753146";
const cameraYaml=`camera:
  - platform: xiaomi_cloud_map_extractor
    name: Xiaomi Cloud Map Extractor
    host: !secret xiaomi_vacuum_host
    token: !secret xiaomi_vacuum_token
    username: !secret xiaomi_cloud_username
    password: !secret xiaomi_cloud_password
    draw: ['all']
    attributes:
      - charger
      - path
      - rooms
      - vacuum_position
      - vacuum_room_name`;

async function mapSetup(app,install=false){
  const id=app.inspectId,h=app.h;
  if(!h.user?.is_admin || app.offline || !miot1C(app,id) || app.mapBusy)return;
  const valid=()=>app.modal==="map-setup" && app.sheet.open && app.h.user?.id===h.user.id && app.inspectId===id;
  if(install && (!valid() || !app.mapOffer))return;
  const version=app.mapOffer;
  app.mapOffer=null;
  app.mapBusy=true;
  const display=html=>app.showSheet("map-setup","Карта Xiaomi",html);
  display(`<p role="status">${install?"Устанавливаем через HACS…":"Проверяем источник карты в HACS…"}</p>`);
  const config=`<h3>Подключение в Home Assistant</h3>
    <p>В secrets.yaml задайте адрес робота, его локальный токен, логин и пароль Xiaomi. Названия ключей указаны после !secret.</p>
    <small>В configuration.yaml добавьте камеру. Если раздел camera уже есть, добавьте только пункт списка.</small>
    <pre class="map-config">${esc(cameraYaml)}</pre>
    <button data-ui="copy-camera">Скопировать YAML</button>
    <p>Проверьте конфигурацию и перезапустите HA. При одном роботе и одной карте она подключится автоматически. Если карт несколько, выберите нужную в редакторе карточки.</p>`;
  try{
    const info=await h.callWS({type:"hacs/repository/info",repository_id:extractorId});
    if(!valid())return;
    if(info.full_name?.toLowerCase()!==extractorRepo.toLowerCase() || info.category!=="integration" ||
       (info.domain && info.domain!=="xiaomi_cloud_map_extractor"))throw Error();
    if(info.installed)return display("<p>Xiaomi Cloud Map Extractor уже установлен.</p>"+config);
    if(info.can_download===false || info.beta || !/^v?\d+\.\d+\.\d+$/.test(info.available_version)){
      return display("<p>Проверьте доступность стабильной версии Xiaomi Cloud Map Extractor в HACS и её совместимость с вашим HA.</p>"+config);
    }
    if(!install || version!==info.available_version){
      app.mapOffer=info.available_version;
      return display(`<h3>Xiaomi Cloud Map Extractor · ${esc(app.mapOffer)}</h3>
        <p>HACS загрузит стороннюю интеграцию PiotrMachowski на сервер HA. Она получает план из Xiaomi Cloud. Затем нужно один раз настроить камеру в HA.</p>
        <button class="primary" data-ui="install-map">Установить через HACS</button>
        <small>«Мой дом» не получает пароль Xiaomi и не перезапускает сервер.</small>`);
    }
    await h.callWS({type:"hacs/repository/download",repository:extractorId,version});
    if(valid())display("<p>HACS загрузил Xiaomi Cloud Map Extractor.</p>"+config);
  }catch{
    if(valid())display(`<p>${install?"HACS не подтвердил установку. Проверьте состояние интеграции в HACS.":"Убедитесь, что HACS установлен и доступен. Найдите Xiaomi Cloud Map Extractor в каталоге интеграций."}</p>
      <button data-ui="map-setup">Проверить ещё раз</button>`+config);
  }finally{app.mapBusy=false;}
}
