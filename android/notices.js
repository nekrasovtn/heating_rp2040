// Read-only snapshot. Never initiate a login, navigate or request control of a device.
(async()=>{
  let connection;
  const vault=await window.domSession;
  const key="boilernaya.dom.session",readSaved=()=>vault?vault.read():localStorage.getItem(key);
  const saved=readSaved();
  if(!saved || location.protocol!=="https:")return [];
  let active=saved;
  try{
    const auth=await HAWS.getAuth({hassUrl:location.origin,limitHassInstance:true,
      loadTokens:async()=>JSON.parse(saved),
      saveTokens:data=>{
        if(data && readSaved()===active){
          active=JSON.stringify(data);
          if(vault)vault.save(active);else localStorage.setItem(key,active);
        }
      }});
    connection=await HAWS.createConnection({auth});
    const read=type=>connection.sendMessagePromise({type});
    const alerts=!window.domNoAlerts && (!window.domOnlyConnect || window.domFallbackSince);
    const persistent=alerts && new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(null),3000);
      connection.subscribeMessage(event=>{
        if(event.type==="current"){clearTimeout(timer);resolve(Object.values(event.notifications||{}));}
      },{type:"persistent_notification/subscribe"}).catch(()=>resolve(null));
    });
    const [user,list,config,devices,notices]=await Promise.all([
      HAWS.getUser(connection),read("get_states"),read("boilernaya/ui").catch(()=>null),
      alerts && read("config/device_registry/list").catch(()=>null),persistent]);
    if(readSaved()!==active || !user?.id)return [];
    const states=Object.fromEntries(list.map(s=>[s.entity_id,s]));
    if(window.domWidgets && vault){
      try{
        const profile=await connection.sendMessagePromise({type:"frontend/get_user_data",key:"boilernaya_dom_profile"}).catch(()=>null);
        const layout=profile?.value?.layout || (await connection.sendMessagePromise({type:"frontend/get_system_data",key:"boilernaya_dom"}).catch(()=>null))?.value?.layout;
        await window.domBackgroundWidgets(vault,user,states,config,layout);
      }catch{}
    }
    if(!alerts)return [];
    const app=document.createElement("dom-application");
    const batch=app.backgroundAlerts(user,states,config,devices,notices);
    // Older Connect versions expose answers through the authenticated HA add-on only.
    if(window.domFallbackSince){
      app.h.callWS=msg=>connection.sendMessagePromise(msg);
      try{
        const {answers}=await app.contact({action:"reply_signals"});
        const key=app.alertKey+".answers";
        const seen=new Set(JSON.parse(localStorage.getItem(key)||"[]"));
        for(const row of answers){
          if(Date.parse(row.updated_at)>window.domFallbackSince && !seen.has(row.id))
            batch.push("Получен ответ на обращение №"+row.id);
        }
        localStorage.setItem(key,JSON.stringify(answers.map(row=>row.id)));
      }catch{ /* HA events still work when support is unavailable. */ }
    }
    return batch;
  }catch(error){
    // A revoked refresh token must not trigger invalid logins every 15 minutes.
    if(vault && readSaved()===active && error===HAWS.ERR_INVALID_AUTH)void vault.mail("expired").catch(()=>{});
    return [];
  }finally{connection?.close();}
})().then(items=>window.noticeResult=items,()=>window.noticeResult=[]);
