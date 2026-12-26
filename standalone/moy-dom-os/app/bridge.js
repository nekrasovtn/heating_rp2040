// Runs before connect.js inside the bundled page, never in remote content.
function attachPanel(config) {
  "use strict";
  const app=document.querySelector("dom-application");
  const launch=document.getElementById("launch");
  let last=performance.now();
  const activity=()=>{last=performance.now()};
  for(const name of ["pointerdown","wheel","keydown","touchstart","scroll"])
    document.addEventListener(name,activity,{capture:true,passive:true});
  window.moyPanelCheck=()=>{
    if(!app?.h?.states||app.hidden||!app.page?.isConnected)return 0;
    const editing=app.draft||app.sheet?.open||app.pending?.size||document.activeElement?.matches("textarea,input");
    return !editing&&performance.now()-last>=300000?2:1;
  };
  const labels={server:"Подключение",subscribe:"Подписка",family:"Жильцы в доме","app-version":"Обновления",logout:"Учетная запись"};
  let leaving=false;
  async function logout(){
    if(leaving)return;
    leaving=true;
    try {
      const result=await fetch("/logout",{method:"POST"});
      if(!result.ok)throw Error();
    } catch {
      leaving=false;
      if(!app.hidden)app.note("Не удалось выйти. Попробуйте снова.");
    }
  }
  function account(){
    app.showSheet("advanced","Подключение",'<p id="panel-host"></p><p>Чтобы подключить другой дом или сменить пользователя, выйдите из текущей учётной записи.</p><button class="primary" id="panel-exit">Выйти на этой панели</button>');
    app.sheet.querySelector("#panel-host").textContent=config.server;
    app.sheet.querySelector("#panel-exit").onclick=logout;
  }
  function family(){
    const [n,k]=document.documentElement.dataset.household.split(",").map(Number);
    const numbers=(value,min,max)=>Array.from({length:max-min+1},(_,i)=>'<option '+(value===min+i?'selected':'')+'>'+(min+i)+'</option>').join("");
    app.showSheet("advanced",labels.family,'<div class="form"><label>Всего жильцов<select id="members">'+numbers(n,1,6)+'</select></label><label>Детей<select id="kids">'+numbers(k,0,5)+'</select></label></div><button class="primary" id="apply-people">Сохранить</button>');
    app.sheet.querySelector("#apply-people").onclick=()=>{
      const count=Number(app.sheet.querySelector("#members").value);
      const kids=Math.min(count-1,Number(app.sheet.querySelector("#kids").value));
      const value=count+","+kids;
      localStorage.setItem("panel.people",value);document.documentElement.dataset.household=value;
      app.dismiss();app.render();
    };
  }
  window.addEventListener("click",event=>{
    const button=event.composedPath().find(node=>node.dataset?.ui);
    const ui=button?.dataset.ui;
    if(!["display","server","app-version","subscribe","family","logout"].includes(ui))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(ui==="display"){
      const mode=button.dataset.mode;
      if(["dark","light","auto"].includes(mode)){localStorage.setItem("panel.theme",mode);window.moyTheme(mode);}
    } else if(ui==="family")family();
    else if(!config.demo && (ui==="server"||ui==="logout"))account();
    else {
      const body={
        server:"Демонстрация без подключения к дому.",
        subscribe:"Управление подпиской доступно в приложении «Бойлерная».",
        "app-version":"Проверяем новые карточки каждые 30 минут. Обновление применяется после пяти минут простоя.",
        logout:"В демонстрации нет учётной записи."
      };
      app.showSheet("advanced",labels[ui],'<p>Мой дом OS · интерфейс '+config.version+'</p><p>'+body[ui]+'</p>');
    }
  },true);
  if(!config.demo) {
    let expires=0, pending, accessToken="", invalid=false;
    const auth={
      wsUrl:"ws"+config.server.slice(4)+"/api/websocket",
      get accessToken(){return accessToken;},
      get expired(){return Date.now()>=expires;},
      refreshAccessToken(){
        if(!pending)pending=fetch("/session",{cache:"no-store"}).then(r=>r.json()).then(data=>{
          invalid=!!data.invalid;
          if(invalid)throw HAWS.ERR_INVALID_AUTH;
          if(!data.token||data.ttl<=0)throw Error("Нет связи с домом");
          accessToken=data.token;
          expires=Date.now()+data.ttl-Math.min(30000,data.ttl/3);
        }).finally(()=>{pending=null;});
        return pending;
      },
      revoke:logout
    };
    HAWS.getAuth=async()=>{
      if(auth.expired)await auth.refreshAccessToken();
      return auth;
    };
    const enter=document.getElementById("enter");
    document.addEventListener("click",event=>{
      if(event.target.id==="forget"||(event.target===enter&&(invalid||enter.textContent.startsWith("Войти")))){
        event.preventDefault();event.stopImmediatePropagation();logout();
      }
    },true);
    const retry=()=>{if(!invalid&&!leaving&&!launch.hidden&&!document.hidden)location.reload()};
    setTimeout(retry,45000);
    window.addEventListener("online",retry);
    return;
  }
  const states=Object.fromEntries(config.states.map(v=>[v.entity_id,v]));
  const user={id:"test-house",name:"Демо",is_admin:true,is_owner:true};
  const api={user,states,connection:{connected:true},themes:{darkMode:false},callWS:async m=>{
    if(m.type==="auth/current_user")return user;
    if(m.type==="get_states")return Object.values(states);
    if(m.type.startsWith("frontend/"))return {};
    if(m.type.includes("list"))return [];
    throw new Error("Демонстрационный режим");
  },callService:async(domain,svc,data,target)=>{
    const id=target?.entity_id||data?.entity_id, row=states[id];
    if(!row)return;
    const update={...row,attributes:{...row.attributes}};
    if(svc==="set_temperature")update.attributes.temperature=data.temperature;
    else if(svc==="toggle")update.state=row.state==="on"?"off":"on";
    else update.state=({turn_on:"on",turn_off:"off",start:"cleaning",return_to_base:"docked",pause:"paused"})[svc]||row.state;
    states[id]=update;app.model={...api,states:{...states}};
  }};
  app.installed=true;app.configure({dashboard:"boilernaya-home",standalone:true});
  launch.hidden=true;app.hidden=false;app.model=api;
}
