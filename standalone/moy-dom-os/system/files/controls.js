// Device controls stay outside the replaceable Android bundle.
(()=>{
  const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
  const api=async(action,opts={})=>{
    const r=await fetch("/os",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...opts})});
    if(!r.ok && r.status>=500)throw Error("Системная служба запускается");
    const result=await r.json();if(result.error)throw Error(result.error);return result;
  };
  const host=el("aside"), shade=el("div"), opener=el("button","Экран");
  const shell=host.attachShadow({mode:"open"}), css=el("style"), box=el("section");
  host.hidden=true;
  css.textContent=`
    :host{position:fixed;inset:0;z-index:2147483646;display:grid;align-items:end;justify-items:center;background:#050c1870;color:#eef6ff;font:500 16px/1.4 Dom,system-ui}
    :host([hidden]){display:none}*{box-sizing:border-box}section{width:min(580px,100%);background:linear-gradient(150deg,#26394dfc,#111d30fc 63%);border:1px solid #fff2;border-radius:28px 28px 0 0;padding:20px;max-height:92dvh;overflow:auto;overscroll-behavior:contain}
    h2,h3,p{margin:0}header,.pair{display:flex;align-items:center;justify-content:space-between;gap:12px}
    h2{font-size:23px;letter-spacing:-.7px}h3{font-size:17px;margin-bottom:8px}article{padding:16px;margin-top:12px;border-radius:19px;background:#cadaff0d;border:1px solid #cfe5ff14}
    p,small{font-size:14px;color:#bed1e3;overflow-wrap:anywhere}button,input,select{min-height:46px;color:inherit;background:#44587275;border:0;border-radius:14px;font:inherit;padding:10px 14px;max-width:100%}button{cursor:pointer;touch-action:manipulation;margin-top:9px}header button{margin:0}
    input{accent-color:#ffb285;width:100%;margin-top:5px}input[type=range]{padding:0}select{background:#304159}button:active{transform:scale(.97)}
    .prime{background:#ffb185;color:#2c1e19;font-weight:650}button:disabled{opacity:.55}code{display:block;color:#ffbf98;font-size:30px;letter-spacing:5px;margin:6px 0}output{color:#ffd1b6;display:block;margin:10px 0}footer{display:flex;gap:10px;flex-wrap:wrap}
  `;
  shell.append(css,box);
  opener.type="button";opener.style.cssText="position:fixed;top:8px;right:9px;z-index:2147483644;padding:9px 14px;border:1px solid #91b9ec35;border-radius:14px;background:#17283bdf;color:#d4edff;font:600 14px Dom,system-ui;width:auto";
  if(document.getElementById("moy-fps"))opener.style.cssText+=";top:auto;bottom:10px;right:10px";
  shade.style.cssText="position:fixed;inset:0;z-index:2147483647;pointer-events:none;background:black;opacity:0";
  document.body.append(opener,host,shade);
  const close=()=>{host.hidden=true;box.replaceChildren()};
  host.addEventListener("click",e=>{if(e.composedPath()[0]===host)close()});
  document.addEventListener("keydown",e=>{if(!host.hidden&&e.key==="Escape"){e.preventDefault();close()}},true);
  let last=0,idle=false,os,output,prev="",inFlight=false;
  const apply=d=>{
    os=d;idle=!d.awake;
    shade.style.opacity=idle?1:1-d.brightness/100;
    shade.style.pointerEvents=idle?"auto":"none";
    if(output&&d.message&&d.message!==prev){output.textContent=d.message;prev=d.message}
  };
  const sync=async()=>{if(inFlight)return;inFlight=true;try{
    const before=os, state=await api("status");apply(state);
    if(before&&!host.hidden&&(before.busy!==state.busy||before.available!==state.available)&&!state.busy)await open();
  }catch{}finally{inFlight=false}};
  const touch=()=>{
    if(idle)return;
    const t=performance.now();if(t-last<8000&&last)return;last=t;api("touch").catch(()=>{});
  };
  for(const name of ["pointerdown","keydown","wheel"])document.addEventListener(name,touch,{capture:true,passive:true});
  shade.onclick=e=>{e.preventDefault();e.stopPropagation();api("wake").then(apply).catch(()=>{})};
  const fail=e=>{if(output)output.textContent=e.message};
  function button(target,text,fn,primary=false){
    const b=el("button",text);b.type="button";if(primary)b.className="prime";target.append(b);
    b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){fail(e)}finally{b.disabled=false}};return b;
  }
  function section(title,caption){
    const n=el("article");box.append(n);n.append(el("h3",title));if(caption)n.append(el("p",caption));return n;
  }
  async function open(){
    host.hidden=false;
    const scroll=box.scrollTop;
    const h=el("header");h.append(el("h2","Мой дом OS"));button(h,"Закрыть",close);
    output=el("output","Подключаемся…");box.replaceChildren(h,output);
    const d=await api("status",{details:true});apply(d);
    const link=await api("link");if(host.hidden)return;
    const model=d.board==="w2"?"Tanix W2":"Orange Pi 3 LTS";
    box.insertBefore(el("small",model+"  ·  "+d.version+"  ·  "+d.slot.toUpperCase()),output);
    output.textContent=d.message;
    const display=section("Изображение","Программное затемнение HDMI. Коснитесь экрана, чтобы разбудить его.");
    const label=el("div","Яркость  ·  "+d.brightness+"%"),bar=el("input");
    bar.type="range";bar.min=10;bar.max=100;bar.value=d.brightness;
    bar.oninput=()=>{label.textContent="Яркость  ·  "+bar.value+"%";shade.style.opacity=1-bar.value/100};
    bar.onchange=()=>api("brightness",{value:+bar.value}).then(apply).catch(fail);
    const pair=el("div"),sel=el("select");pair.className="pair";
    for(const n of [0,1,5,10,15,30,60])sel.add(new Option(n?n+" мин":"Никогда",String(n),false,d.idle===n));
    sel.onchange=()=>api("idle",{value:+sel.value}).then(apply).catch(fail);
    pair.append(el("span","Гасить через"),sel);display.append(label,bar,pair);
    button(display,"Погасить сейчас",async()=>{close();apply(await api("sleep"))});
    const hub=section("Бойлерная",link.login?(link.linked?(link.online?"Панель подключена к HA":"Восстанавливаем соединение с HA"):"Введите этот код в «Бойлерная → Панели → Сенсорные экраны». Код действует 5 минут."):"Сначала войдите в Home Assistant.");
    if(link.login){
      if(link.pin)hub.append(el("code",link.pin));
      button(hub,link.linked?"Отключить управление":link.pin?"Проверить подключение":"Получить код",async()=>{
        if(link.linked)await api("unlink");else if(!link.pin)await api("pair");await open()
      },!link.linked);
    }
    const net=section("Сеть",d.ip.join("  ·  ")||"Ожидаем адрес сети");
    if(d.wifi){
      const ssid=el("input"),password=el("input");
      ssid.dataset.osInput=password.dataset.osInput="";ssid.placeholder="Название Wi-Fi";ssid.type="text";password.placeholder="Пароль WPA2";password.type="password";
      ssid.autocomplete=password.autocomplete="off";net.append(ssid,password);
      button(net,"Подключиться",async()=>{await api("wifi",{ssid:ssid.value,password:password.value});password.value="";output.textContent="Подключаемся к Wi-Fi…";setTimeout(()=>{if(!host.hidden)open().catch(fail)},6000)});
    }else net.append(el("p","Адаптер Wi-Fi не обнаружен. Используйте Ethernet."));
    const upd=section("Обновления",d.available?"Доступна ОС "+d.available:"Интерфейс проверяется каждые 30 минут. Система проверяется каждые 6 часов.");
    const row=el("footer");upd.append(row);
    for(const [a,t] of [["ui","Интерфейс"],["check","Проверить ОС"]])button(row,t,async()=>apply(await api(a))).disabled=d.busy;
    if(d.available)button(row,"Установить и перезапустить",async()=>apply(await api("update")),true).disabled=d.busy;
    button(upd,d.automatic?"Автоустановка ОС включена · выключить":"Включить автоустановку ОС после 15 мин покоя",async()=>{await api("automatic",{value:!d.automatic});await open()});
    const sys=section("Система",d.kernel+"  ·  "+(d.board==="w2"?"LINEAR · профиль W2":"HDMI · режим монитора"));
    if(d.board==="w2"){
      if(d.installed)button(sys,"Выключить и извлечь USB",()=>api("poweroff"));
      else button(sys,"Проверить установку на eMMC",async()=>{
        const r=await api("probe");sys.replaceChildren(el("h3","Установить на "+r.target+"?"),el("p","Панель будет запускать Мой дом OS вместо прежнего Linux. Профиль HA потребуется создать заново. Не отключайте питание."));
        button(sys,"Отмена",open);button(sys,"Установить на eMMC",async()=>{apply(await api("emmc",{confirm:r.confirm}));await open()},true);
      }).disabled=d.busy;
    }
    box.scrollTop=scroll;
  }
  opener.onclick=()=>open().catch(fail);
  sync();setInterval(sync,2000);
})();
