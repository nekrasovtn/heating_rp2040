// Read-only snapshot. Never initiate a login, navigate or request control of a device.
(async()=>{
  let connection;
  const key="boilernaya.dom.session",saved=localStorage.getItem(key);
  if(!saved || location.protocol!=="https:")return [];
  let active=saved;
  try{
    const auth=await HAWS.getAuth({hassUrl:location.origin,limitHassInstance:true,
      loadTokens:async()=>JSON.parse(saved),
      saveTokens:data=>{
        if(data && localStorage.getItem(key)===active)localStorage.setItem(key,active=JSON.stringify(data));
      }});
    connection=await HAWS.createConnection({auth});
    const read=type=>connection.sendMessagePromise({type});
    const persistent=new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(null),3000);
      connection.subscribeMessage(event=>{
        if(event.type==="current"){clearTimeout(timer);resolve(Object.values(event.notifications||{}));}
      },{type:"persistent_notification/subscribe"}).catch(()=>resolve(null));
    });
    const [user,list,config,devices,notices]=await Promise.all([
      HAWS.getUser(connection),read("get_states"),read("boilernaya/ui").catch(()=>null),
      read("config/device_registry/list").catch(()=>null),persistent]);
    if(localStorage.getItem(key)!==active || !user?.id)return [];
    const app=document.createElement("dom-application");
    return app.backgroundAlerts(user,Object.fromEntries(list.map(s=>[s.entity_id,s])),config,devices,notices);
  }finally{connection?.close();}
})().then(items=>window.noticeResult=items,()=>window.noticeResult=[]);
