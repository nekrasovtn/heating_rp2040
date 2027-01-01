// Independent client. The dashboard host is optional, authentication always belongs to the viewer.
(() => {
  const app = document.querySelector("dom-application");
  const launch = document.querySelector("#launch");
  const enter = document.querySelector("#enter"), forget = document.querySelector("#forget");
  const key = "boilernaya.dom.session";
  const here = location.origin + location.pathname;
  const androidClient=location.pathname==="/boilernaya-android/index.html" && /BoilernayaAndroid\//.test(navigator.userAgent);
  const qrStorage="boilernaya.connect.pending";
  let qrConnect=null;
  if(androidClient)try{
    const encoded=document.documentElement.dataset.invitation;
    delete document.documentElement.dataset.invitation;
    const native=document.documentElement.hasAttribute("data-vault");
    if(native)sessionStorage.removeItem(qrStorage);
    const query=native?(encoded?atob(encoded):""):new URLSearchParams(location.search).get("connect");
    const raw=query || sessionStorage.getItem(qrStorage);
    const data=JSON.parse(raw || "null");
    if(data && typeof data.server==="string" && /^https:\/\//.test(data.server) &&
      typeof data.activation==="string" && /^[A-Za-z0-9_-]{40,128}$/.test(data.activation)){
      qrConnect={server:data.server,activation:data.activation};
      if(query && !native)sessionStorage.setItem(qrStorage,raw);
    }
  }catch{/* Native code validates the QR again before binding. */}
  let auth, connection, vault;
  if (!androidClient && "serviceWorker" in navigator && isSecureContext)
    navigator.serviceWorker.register("./worker.js").catch(()=>{});
  app.installed=androidClient || matchMedia("(display-mode: standalone)").matches || navigator.standalone===true;
  window.addEventListener("appinstalled",()=>{
    app.installPrompt=null;
    app.installed=true;
    app.render();
    app.note("«Мой дом» установлен");
  });
  window.addEventListener("beforeinstallprompt",event=>{
    if(app.installed)return;
    event.preventDefault();
    app.installPrompt=event;
    if(app.modal==="install"){
      const button=document.createElement("button");
      button.className="primary";
      button.dataset.ui="install";
      button.textContent="Установить «Мой дом»";
      app.sheet.querySelector("section").append(button);
    }
    app.refresh();
  });
  if(androidClient){
    const settings=document.createElement("button");
    settings.textContent="Изменить адрес сервера";
    settings.style.cssText="background:transparent;color:inherit";
    settings.onclick=()=>location.assign("./settings");
    launch.append(settings);
    window.domCanSwitch=()=>!app.draft && !app.pending?.size &&
      (!app.sheet?.open || ["device","equipment","summary","alerts","menu"].includes(app.modal));
    // A socket bound to a lost network can stay OPEN until TCP times out.
    window.domNetworkChanged=()=>{
      if(app.pending?.size)return false;
      if(connection?.connected)connection.reconnect(true);
      else if(!connection && !launch.hidden && !forget.hidden)location.replace(here);
      return true;
    };
    window.domTakeAlerts=()=>app.takeAlerts();
    window.addEventListener("storage",e=>{
      if(e.key!==app.alertKey || !app.h?.user)return;
      app.loadInbox(app.h.user.id);
      app.refresh();
    });
    window.domBack=()=>{
      if(app.hidden)return "server";
      if(app.choice?.open)app.choice.close();
      else if(app.sheet?.open)app.dismiss();
      else if(app.main.querySelector("dom-home-systems")?.back())return "handled";
      else if(app.view==="plant" && app.plantDetail)app.main.querySelector("[data-ui=plant-back]")?.click();
      else if(app.draft)app.page.querySelector('[data-ui="cancel"]')?.click();
      else if(app.view==="rooms" && app.room!=="*")app.navigate("rooms");
      else if(app.view!=="home" || app.favorites || app.room!=="*")app.navigate("home");
      else return "home";
      return "handled";
    };
  }else if(app.androidLaunchLink){
    const link=app.androidLaunchLink();
    if(link)launch.insertAdjacentHTML("beforeend",link);
  }
  const saveTokens = data => {
    const raw=data?JSON.stringify(data):"";
    if(vault)return vault.save(raw);
    if(data)localStorage.setItem(key,raw); else localStorage.removeItem(key);
  };
  async function logout() {
    connection?.close();
    if(androidClient)sessionStorage.setItem("dom.loggedOut","1");
    saveTokens(null);
    try { await auth?.revoke(); } finally { location.replace(here); }
  }
  function promptUser(text, retry=false) {
    document.querySelector("#message").textContent=text;
    app.hidden=true;
    launch.hidden=false;
    enter.hidden=false;
    enter.textContent=retry?"Повторить подключение":"Войти через Home Assistant";
    forget.hidden=!retry;
    enter.onclick=()=>retry?location.replace(here):start();
    forget.onclick=logout;
  }
  async function activateConnect(callWS,user){
    const progress=text=>{document.querySelector("#message").textContent=text;};
    if(!user.is_admin)throw new Error("Активацию Connect должен выполнить администратор Home Assistant");
    const read=async msg=>{
      let timer;
      try{return await Promise.race([callWS(msg),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("Home Assistant не ответил")),12000);})]);}
      finally{clearTimeout(timer);}
    };
    progress("Настраиваем Бойлерную Connect…");
    const {addons}=await read({type:"supervisor/api",method:"GET",endpoint:"/addons"});
    const matches=addons.filter(a=>/^(?:[a-z0-9_]+_)?boilernaya$/.test(a.slug) && a.state==="started");
    if(matches.length!==1)throw new Error("Запустите приложение «Бойлерная» и повторите активацию");
    const slug=matches[0].slug;
    const info=await read({type:"supervisor/ingress/info",slug});
    if(info.slug!==slug || !/^\/api\/hassio_ingress\/[a-zA-Z0-9_-]+=*\/?$/.test(info.ingress_url))
      throw new Error("Home Assistant не открыл защищённый доступ к Бойлерной");
    const {session}=await read({type:"supervisor/ingress/session",slug});
    if(!session || /[;\s]/.test(session))throw new Error("Не удалось создать сеанс Бойлерной");
    document.cookie=`ingress_session=${session};path=/api/hassio_ingress/;SameSite=Strict${location.protocol==="https:"?";Secure":""}`;
    const base=info.ingress_url.replace(/\/?$/,"/");
    const request=async body=>{
      const response=await fetch(base+"api/connect",{method:"POST",credentials:"same-origin",
        headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const payload=await response.json().catch(()=>null);
      if(!response.ok || !payload?.ok)throw new Error(payload?.error || "Сервер Бойлерной не ответил");
      return payload.data || {};
    };
    let status=await request({action:"status"});
    if(!status.enabled){
      progress("Активируем подписку и настраиваем HA…");
      status=await request({action:"activate",activation:qrConnect.activation,server:qrConnect.server});
    }
    if(!status.enabled || status.server!==qrConnect.server ||
      status.external_url!==`${qrConnect.server}/connect/home/${status.home_id}`)
      throw new Error("В HA уже настроен другой сервер Connect или получен неверный адрес дома");
    sessionStorage.removeItem(qrStorage);
    progress("Дом активирован. Привязываем приложение…");
    location.assign("./bind?entry="+encodeURIComponent(status.external_url));
  }
  async function start(){
    enter.hidden=forget.hidden=true;
    if(androidClient)sessionStorage.removeItem("dom.loggedOut");
    document.querySelector("#message").textContent="Подключаемся к дому…";
    const timeout=setTimeout(()=>promptUser("Дом долго не отвечает. Проверьте подключение к сети.",true),12000);
    try {
      vault=await window.domSession;
      auth=await HAWS.getAuth({hassUrl:location.origin, redirectUrl:here, limitHassInstance:true,
        saveTokens, loadTokens:async()=>{
          if(vault)return JSON.parse(vault.read() || "null");
          return JSON.parse(localStorage.getItem(key));
        }});
      history.replaceState(null,"",here);
      connection=await HAWS.createConnection({auth});
      const callWS=msg=>connection.sendMessagePromise(msg);
      const user=await HAWS.getUser(connection);
      if(androidClient){
        // Only a digest of a random OTA credential crosses the WebView boundary.
        let pending=false,nextTry=0;
        window.domBindOta=identity=>{
          if(!/^[a-f0-9]{64}$/.test(identity))return false;
          if(window.domBoundOta===identity)return true;
          if(pending||Date.now()<nextTry)return false;
          pending=true;
          nextTry=Date.now()+60000;
          callWS({type:"boilernaya/mobile_ota",identity}).then(result=>{
            if(result?.linked)window.domBoundOta=identity;
          }).catch(()=>{}).finally(()=>{pending=false;});
          return false;
        };
      }
      const scheme=matchMedia("(prefers-color-scheme: dark)");
      const fetchWithAuth=async(path,opts={})=>{
        if(!/^\/api\/(config\/(?:script|automation)\/config\/[a-z0-9_]+|(?:image|camera)_proxy\/[a-z0-9_.]+)$/.test(path))throw Error("Некорректный адрес");
        if(auth.expired)await auth.refreshAccessToken();
        return fetch(path,{...opts,redirect:"error",headers:{...opts.headers,Authorization:"Bearer "+auth.accessToken}});
      };
      const snapshot={connection,callWS,fetchWithAuth,user,callService:(...args)=>HAWS.callService(connection,...args),logout};
      const queued=[];
      let noticesStarted=false,familyOpen=false;
      const startNotices=()=>{
        if(familyOpen || !androidClient || !app.h?.user || document.hidden || !vault?.mail)return;
        app.setupNotices().catch(()=>{}).finally(()=>app.promoPrompt());
      };
      const sync=()=>{
        if(!snapshot.states)return;
        clearTimeout(timeout);
        launch.hidden=true;
        app.hidden=false;
        if(snapshot.themes?.darkMode!==scheme.matches)snapshot.themes={darkMode:scheme.matches};
        app.model={...snapshot};
        if(androidClient && !noticesStarted){
          noticesStarted=true;
          const ready=async()=>{
            if(document.hidden)return;
            const info=await vault?.mail?.("ready").catch(()=>null);
            if(info?.family){
              familyOpen=true;
              window.addEventListener("boilernaya-family-closed",()=>{familyOpen=false;startNotices();},{once:true});
            }
            else setTimeout(startNotices,1800);
          };
          if(document.hidden)document.addEventListener("visibilitychange",ready,{once:true});
          else void ready();
          window.addEventListener("boilernaya-foreground",()=>{
            if(app.modal==="mail" && app.sheet?.open)app.mailSheet();
            else startNotices();
          });
        }
        if(androidClient && window.domOpenSupport)window.domShowSupport?.();
        if(queued.length){for(const args of queued.splice(0))app.persistentBatch(...args);app.refresh();}
      };
      scheme.addEventListener("change",sync);
      if(document.documentElement.hasAttribute("data-vault")){
        window.domShowSupport=()=>{
          if(!app.h?.states || app.hidden || app.draft)return false;
          window.domOpenSupport=false;
          app.navigate("settings");
          app.supportSheet();
          return true;
        };
        window.domDisplay=(mode,dark)=>{
          if(!["light","dark","auto"].includes(mode))return;
          Object.assign(document.documentElement.dataset,{display:mode,dark:String(dark)});
          if(app.h?.states){app.appearance(app.draft||app.getLayout());app.render();}
        };
      }
      app.configure({dashboard:"boilernaya-home",standalone:true});
      connection.addEventListener("disconnected",()=>app.setOnline(false));
      connection.addEventListener("ready",()=>{app.setOnline(true);app.enrich();});
      connection.addEventListener("reconnect-error",()=>promptUser("Подключение прервано. Проверьте доступ к дому.",true));
      if(!qrConnect)HAWS.subscribeEntityStates(connection,states=>{snapshot.states=states;sync();});
      if(qrConnect){
        clearTimeout(timeout);
        try{await activateConnect(callWS,user);}
        catch(error){
          promptUser(error.message || "Не удалось активировать дом",true);
          enter.textContent="Повторить активацию";
        }
        return;
      }
      let refreshRegistry;
      const registryChanged=()=>{
        clearTimeout(refreshRegistry);
        refreshRegistry=setTimeout(()=>app.enrich(),1200);
      };
      for(const type of ["device_registry_updated","entity_registry_updated"])
        connection.subscribeEvents(registryChanged,type).catch(()=>{});
      connection.subscribeMessage(event=>{
        if(!["current","added","updated"].includes(event.type))return;
        const args=[Object.values(event.notifications||{}),event.type!=="current"];
        if(snapshot.states)app.persistentBatch(...args);
        else if(queued.length<40)queued.push(args);
        app.refresh();
      },{type:"persistent_notification/subscribe"}).catch(()=>{});
    } catch (error) {
      clearTimeout(timeout);
      history.replaceState(null,"",here);
      const invalid=error===HAWS.ERR_INVALID_AUTH || error===HAWS.ERR_INVALID_AUTH_CALLBACK;
      if(invalid)saveTokens(null);
      promptUser(invalid?"Сеанс завершён. Войдите снова.":"Не удалось подключиться к дому. Проверьте сеть и доступность сервера.",!invalid);
    }
  }
  if(!window.HAWS || !customElements.get("dom-application"))promptUser("Файлы приложения не загрузились.",true);
  else if((androidClient && !sessionStorage.getItem("dom.loggedOut")) || localStorage.getItem(key) || new URLSearchParams(location.search).has("auth_callback"))start();
  else promptUser("Войдите под своей учётной записью, чтобы управлять устройствами дома.");
})();



