// Map providers share the HA session. No MQTT credentials or direct device access.
const VacuumMaps=(()=>{
  const media=/^(camera|image)\.[a-z0-9_]+$/;
  function sources(app,id,prefs){
    const states=app.h.states,device=app.entities[id]?.device_id,keys=Object.keys(states);
    const siblings=keys.filter(k=>device && app.entities[k]?.device_id===device);
    const linked=[],external=[];
    for(const k of keys){
      if(!media.test(k))continue;
      const a=states[k].attributes||{},reg=app.entities[k];
      const ref=a.vacuum_entity_id||a.vacuum;
      if(typeof ref==="string" && ref.startsWith("vacuum.") && ref!==id)continue;
      const label=k+" "+app.nameOf(k);
      const extractor=reg?.platform==="xiaomi_cloud_map_extractor" || /xiaomi[ _]cloud[ _]map[ _]extractor/i.test(label);
      if(ref===id || (siblings.includes(k) && (extractor || /map|карт|地图|план/i.test(label))))linked.push(k);
      else if(extractor || /vacuum[ _]map|карта пылесоса|valetudo.*map/i.test(label))external.push(k);
    }
    const ready=linked.filter(k=>states[k].state!=="unavailable");
    const candidates=ready.length?ready:linked.length?linked:keys.filter(k=>k.startsWith("vacuum.")).length===1?external:[];
    const map=prefs.mapEntity?(media.test(prefs.mapEntity)?prefs.mapEntity:null):candidates.length===1?candidates[0]:null;
    const position=prefs.positionEntity||siblings.find(k=>k.startsWith("sensor.") && /robot_position|vacuum_position|координаты/i.test(k+" "+app.nameOf(k)));
    // Keep ambiguous sources watched so removing one can resolve the selection.
    const watch=prefs.mapEntity?[map]:linked.length?linked:external;
    const sensors=siblings.filter(k=>{
      if(!k.startsWith("sensor."))return false;
      const a=states[k].attributes||{};
      return a.map_data || a.robot_position || a.vacuum_position || a.cleaning_path || a.trajectory || (a.layers && a.entities);
    });
    return {map,position,siblings,watch,sensors,ambiguous:!map && candidates.length>1};
  }

  // Valetudo's HA MQTT camera wraps deflated JSON in a PNG zTXt chunk.
  async function bounded(stream,limit){
    const reader=stream.getReader(),parts=[];
    let size=0;
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>limit){await reader.cancel();throw Error("Map too large");}
      parts.push(value);
    }
    const bytes=new Uint8Array(size);
    let at=0;
    for(const p of parts){bytes.set(p,at);at+=p.length;}
    return bytes;
  }
  async function embedded(bytes){
    if(bytes.length<20 || bytes[0]!==137 || bytes[1]!==80)return;
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const utf8=new TextDecoder();
    for(let i=8;i+12<=bytes.length;){
      const len=view.getUint32(i),start=i+8,end=start+len;
      if(end+4>bytes.length)throw Error("Short PNG");
      if(view.getUint32(i+4)===0x7a545874 && len>13 && utf8.decode(bytes.subarray(start,start+13))==="ValetudoMap\0\0"){
        const stream=new Blob([bytes.subarray(start+13,end)]).stream().pipeThrough(new DecompressionStream("deflate"));
        return JSON.parse(utf8.decode(await bounded(stream,4194304)));
      }
      i=end+4;
    }
  }

  // Layer runs are in pixels, entity coordinates in centimetres, origin top left.
  function render(m){
    if(!Array.isArray(m?.layers)||!Array.isArray(m.entities)||!(m.pixelSize>0 && m.pixelSize<=100))return;
    const layers=[],rank={floor:0,segment:1,wall:2};
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,budget=180000;
    for(const l of m.layers.slice(0,128)){
      if(!l || !Object.hasOwn(rank,l.type))continue;
      const runs=l.compressedPixels?.length?l.compressedPixels:l.pixels,step=runs===l.pixels?2:3;
      if(!Array.isArray(runs)||!runs.length || runs.length%step)continue;
      if((budget-=runs.length/step)<0)return;
      for(let i=0;i<runs.length;i+=step){
        const x=runs[i],y=runs[i+1],n=step===3?runs[i+2]:1;
        if(![x,y,n].every(Number.isInteger)||x<0||y<0||n<=0||x+n>100000||y>100000)return;
        left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+n);bottom=Math.max(bottom,y+1);
      }
      const name=typeof l.metaData?.name==="string"?l.metaData.name.trim().slice(0,22):"";
      layers.push({runs,step,type:l.type,name});
    }
    if(!layers.length)return;
    const canvas=document.createElement("canvas");
    canvas.width=960;canvas.height=624;
    const c=canvas.getContext("2d"),scale=Math.min(876/(right-left),540/(bottom-top));
    const dx=(960-(left+right)*scale)/2,dy=(624-(bottom+top)*scale)/2;
    const palette=["#307c78","#345b84","#735d90","#a27054","#517981","#9c596b"];
    const labels=[];
    let room=0;
    for(const {runs,step,type,name} of layers.sort((a,b)=>rank[a.type]-rank[b.type])){
      c.fillStyle=type==="wall"?"#c9e6ef":type==="floor"?"#354d62":palette[room++%palette.length];
      let widest=0,label;
      for(let i=0;i<runs.length;i+=step){
        const x=Math.round(dx+runs[i]*scale),y=Math.round(dy+runs[i+1]*scale);
        const width=Math.round(dx+(runs[i]+(step===3?runs[i+2]:1))*scale)-x;
        c.fillRect(x,y,width,Math.round(dy+(runs[i+1]+1)*scale)-y);
        if(name && type==="segment" && width>widest){
          widest=width;label={x:x+width/2,y:y+30,width,name};
        }
      }
      if(label)labels.push(label);
    }
    const unit=scale/m.pixelSize;
    c.font="600 26px sans-serif";c.textAlign="center";c.textBaseline="middle";
    for(const {x,y,width,name} of labels){
      const size=c.measureText(name).width+34;
      if(size>width-10 || y>590)continue;
      c.beginPath();
      if(c.roundRect)c.roundRect(x-size/2,y-20,size,40,20);
      else c.rect(x-size/2,y-20,size,40);
      c.fillStyle="#102a3dd9";c.fill();
      c.fillStyle="#f5fcff";c.fillText(name,x,y+1);
    }
    for(const kind of ["path","charger_location","robot_position"])for(const entity of m.entities.slice(0,128)){
      if(entity?.type!==kind)continue;
      const p=entity.points;
      if(!Array.isArray(p)||p.length<2 || p.length%2 || p.length>60000 || !p.every(Number.isFinite))continue;
      const x=dx+p[0]*unit,y=dy+p[1]*unit;
      c.beginPath();
      if(kind==="path"){
        c.moveTo(x,y);
        for(let i=2;i<p.length;i+=2)c.lineTo(dx+p[i]*unit,dy+p[i+1]*unit);
        c.lineCap=c.lineJoin="round";c.lineWidth=17;c.strokeStyle="#b6fffa2b";c.stroke();
        c.lineWidth=5;c.strokeStyle="#91f8e6";c.stroke();
      }else{
        const robot=kind==="robot_position";
        c.fillStyle=robot?"#faffff":"#ffc977";c.strokeStyle="#152c40";c.lineWidth=6;
        if(robot)c.arc(x,y,24,0,Math.PI*2);else c.rect(x-23,y-17,46,34);
        c.fill();c.stroke();c.fillStyle="#152c40";c.beginPath();
        if(robot)c.arc(x,y-5,8,0,Math.PI*2);else c.rect(x-11,y-3,22,6);
        c.fill();
      }
    }
    return canvas.toDataURL();
  }

  async function camera(h,map,signal){
    const res=await h.fetchWithAuth("/api/"+domainOf(map)+"_proxy/"+map,{signal,cache:"no-store"});
    if(!res.ok || !res.body)throw Error("No camera");
    const bytes=await bounded(res.body,5000000);
    const raw=await embedded(bytes);
    if(raw){
      const url=render(raw);
      if(!url)throw Error("Invalid map");
      return {url,label:"Valetudo · MQTT"};
    }
    const type=res.headers.get("content-type")?.split(";")[0];
    if(!/^image\/(png|jpeg|webp)$/.test(type))throw Error("Not an image");
    const url=await new Promise((resolve,reject)=>{
      const r=new FileReader();
      r.onload=()=>resolve(r.result);
      r.onerror=reject;r.readAsDataURL(new Blob([bytes],{type}));
    });
    const img=new Image();img.src=url;await img.decode();
    return {url,label:"Home Assistant"};
  }

  // This method uses the local transport of Xiaomi Miot. Never issue a movement,
  // edit, cloud API or map upload command. A successful property read can be empty.
  async function local(h,id){
    const params=[[23,1],[23,3],[18,11]].map(([siid,piid])=>({did:"prop."+siid+"."+piid,siid,piid}));
    const reply=await h.callWS({type:"call_service",domain:"xiaomi_miot",service:"send_command",return_response:true,
      service_data:{entity_id:id,method:"get_properties",params}});
    const rows=reply?.response?.result;
    if(!Array.isArray(rows))throw Error("No local response");
    const item=rows.find(p=>p?.siid===23 && p.piid===1 && p.code===0);
    const value=item?.value;
    if(typeof value==="string" && value.startsWith("{") && value.length<=4194304){
      const url=render(JSON.parse(value));
      if(url)return {url,label:"Xiaomi Miot · локально"};
    }
    if(value==="tmp")return {markerOnly:true,message:"Робот на связи, но не передал план. Для карты нужен источник в HA, например камера Valetudo."};
    if(rows.some(p=>p?.code===0 && p.value))return {message:"Робот ответил, но формат данных карты не распознан."};
    return {message:"Пылесос не передал карту по локальной сети."};
  }

  function current(app,id,data,moving){
    const {map,ambiguous}=data,h=app.h;
    const source=map && h.states[map];
    const linked=source && source.state!=="unavailable";
    const platform=app.entities[id]?.platform;
    const miot=!map && !ambiguous && miot1C(app,id) && (typeof platform==="string"?platform:app.remotes.get(id)?.platform)==="xiaomi_miot";
    if(app.offline)return {message:"Нет связи с Home Assistant."};
    if(ambiguous && !data.vector)return {message:"Несколько карт. Выберите нужную в редакторе карточки."};
    if(map && !linked)return {message:"Выбранный источник карты недоступен."};
    if(linked && !h.fetchWithAuth)return data.picture?{url:data.picture,label:"Home Assistant"}:{};
    const raw=data.vector;
    if(!raw && !linked && !miot)return {};
    const label=raw?"Valetudo":linked?app.nameOf(map):"Xiaomi Miot";
    const stamp=[id,map,h.user?.id,raw?h.states[id]?.last_updated:"",source?.last_updated,
      moving?Math.floor(Date.now()/12000):"idle"].join("|");
    const previous=app.mapFrame;
    // A marker is not a map. Retry once on entering cleaning, then only on demand.
    if(miot && !raw && previous?.markerOnly && previous.id===id && previous.moving===moving)return previous;
    if(previous?.stamp===stamp && previous.raw===raw && previous.id===id)return previous;
    if(previous?.busy && previous.id===id && previous.map===map && previous.raw===raw)return previous;
    const frame=app.mapFrame={id,map,moving,stamp,raw,label,busy:true,controller:new AbortController()};
    previous?.controller?.abort();
    if(previous?.id===id && previous.map===map)frame.url=previous.url;
    const timeout=setTimeout(()=>frame.controller.abort(),9000);
    const operation=async()=>{
      if(raw){
        const url=render(raw);
        if(url)return {url,label:"Valetudo"};
      }
      if(linked)return camera(h,map,frame.controller.signal);
      if(miot)return local(h,id);
      throw Error("No source");
    };
    const expired=new Promise((_,reject)=>frame.controller.signal.addEventListener("abort",()=>reject(Error("Timeout")),{once:true}));
    Promise.race([operation(),expired]).then(result=>Object.assign(frame,result),()=>{
      frame.message=miot?"Не удалось прочитать карту через Xiaomi Miot. Проверьте доступность локального подключения.":"Не удалось получить карту из Home Assistant.";
    }).finally(()=>{
      clearTimeout(timeout);
      frame.busy=false;
      if(frame.message)frame.url=null;
      if(app.mapFrame===frame && app.inspectId===id && app.modal==="device" && app.sheet.open)app.refresh();
    });
    return frame;
  }
  return {sources,current};
})();
