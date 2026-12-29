// Shared house view. Separate HA dashboards keep their own navigation.
const androidPlant=(()=>{
  const tabs=[
    ["heat","Отопление","climate","heating","#ff945c"],
    ["water","Вода","humidity","water","#65b8fa"],
    ["energy","Энергия","energy","heating","#f3b74c"],
    ["vent","Воздух","fan","ventilation","#4bcab4"]
  ];
  const availableTabs=({plants:p})=>tabs.filter(([id])=>id==="water"?p.ox||p.soft||p.septic:p[id]);
  function allows(app,id){
    const p=app.plants,W=app.plantConfig?.maps?.W||{};
    if(id==="energy")return !!p.energy;
    if(id==="w_septic")return !!p.septic;
    if(id==="w_salt")return !!p.soft;
    if(id==="w_regen")return !!(p.ox||p.soft);
    if(id==="w_filters")return Object.keys(W).some(k=>/BB20|bypass/i.test(k));
    return true;
  }
  const section=app=>tabs.find(([id])=>id===app.systemTab)||tabs[0];
  const details=app=>{
    const [key,,,kind]=section(app);
    return customElements.get("dom-home-systems").pages[kind].filter(([id])=>allows(app,id) && (key==="energy"?id==="energy":id!=="energy"));
  };
  function init(app,user){
    app.plantKey="boilernaya.plant.view."+(user||"local");
    app.plantHA=false;
    try{app.plantHA=localStorage.getItem(app.plantKey)==="ha";}catch{}
    app.systemTab="heat";
    app.plantDetail=null;
    app.plantHours=24;
    if(!app.plantListener){
      app.plantListener=e=>openDetail(app,e.detail);
      app.main.addEventListener("plant-open",app.plantListener);
    }
  }
  function switcher(app){
    return `<button class="plant-style" data-ui="plant-style" aria-label="${app.plantHA?"Вид приложения":"Вид Home Assistant"}">${icon(app.plantHA?"home":"rooms")}${app.plantHA?"Мой дом":"Вид HA"}</button>`;
  }
  function openDetail(app,id){
    if(!allows(app,id))return;
    if(id==="energy")app.systemTab="energy";
    else if(id && app.systemTab==="energy")app.systemTab="heat";
    const pages=details(app);
    if(id && !pages.some(([page])=>id===page))return;
    if(!app.plantDetail)app.plantScroll=window.scrollY;
    app.plantDetail=id||null;
    app.render();
    window.scrollTo(0,app.plantDetail?0:app.plantScroll);
  }
  function handle(app,button){
    const {ui,systemTab,plantHours,plantPage}=button.dataset;
    const previous=section(app);
    if(button.dataset.details && button.closest(".pl-screen") && !app.sheet.open){
      app.inspect(button.dataset.details,false,app.plantHours);
      return true;
    }
    if(ui==="plant-style"){
      app.plantHA=!app.plantHA;
      app.plantDetail=null;
      try{localStorage.setItem(app.plantKey,app.plantHA?"ha":"mobile");}catch{}
    }else if(app.plantHA)return false;
    else if(systemTab){
      app.systemTab=systemTab;
      app.plantDetail=null;
    }else if(plantHours){
      app.plantHours=+plantHours;
    }else if(plantPage || ui==="plant-back"){
      openDetail(app,plantPage);
      return true;
    }else return false;
    app.render();
    if(!plantHours)window.scrollTo(0,0);
    if(systemTab && previous!==section(app) && app.hasMotion){
      const offset=tabs.indexOf(section(app))>tabs.indexOf(previous)?14:-14;
      app.main.querySelector(".pl-screen")?.animate(
        [{transform:"translateX("+offset+"px)",opacity:.4},{transform:"translateX(0)",opacity:1}],
        {duration:220,easing:"ease-out"});
    }
    return true;
  }
  function landscape(key,active,plants){
    // Section-specific silhouettes, lit by the state of the equipment.
    const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
    const prefix="plant-"+key;
    const paint=name=>"url(#"+prefix+name+")";
    const metal=paint("steel"),shade=paint("shade"),light=paint("light");
    let drawing="";
    if(key==="heat"){
      drawing=`<path d="M5 97 86 63 187 90 104 129Z" fill="${shade}"/>
        <path d="M5 92 86 58 187 86 104 124Z" fill="${metal}"/>
        <path d="M35 55 95 33 158 51V84L96 110 35 92Z" fill="${metal}"/>
        <path d="M96 72 158 51V84L96 110Z" fill="#728194"/>
        <path d="M40 60 91 73V100L40 86Z" fill="#283848"/>
        <path d="M44 65 87 76V96L44 84Z" fill="${light}"/>
        <path d="M57 67V89M73 71V93" stroke="#394350" stroke-width="3"/>
        <path d="M102 72 151 55V82L102 101Z" fill="#26394a"/>
        <path d="M107 74 146 60V80L107 95Z" fill="${light}"/>
        <path d="M120 68V92M135 63V86" stroke="#344558" stroke-width="3"/>
        <path d="M32 46 95 24 164 42V53L96 77 32 59Z" fill="${shade}"/>
        <path d="M28 42 95 20 166 38V47L96 71 28 53Z" fill="${metal}"/>
        <path d="M28 42 95 20 166 38 96 62Z" fill="#ebf2f8"/>
        <path d="M72 37V15L87 18V41Z" fill="#879bae"/><path d="M87 18 98 14V37L87 41Z" fill="#65798c"/><path d="M72 15 83 11 98 14 87 18Z" fill="#dbe4ef"/>
        <g fill="none" stroke="#ffb16e" stroke-linecap="round" stroke-width="2.4">
          ${repeat(3,i=>`<path class="pl-warm" style="animation-delay:-${i*.7}s" d="M${50+17*i} ${83+i*4}q-5-4 0-8t0-7"/>`)}
          <path d="M31 96 101 118 160 91" stroke-width="3"/>
        </g>`;
    }else if(key==="water"){
      const vessels=[plants.ox,plants.soft].flatMap((p,i)=>p?[i]:[]);
      if(!vessels.length)return plantArt("septic",prefix,active);
      drawing=`<g fill="none" stroke="#a9d8fa" stroke-width="6" stroke-linecap="round"><path d="${vessels.length===1?"M30 46H59V30H125V46H154":"M15 46H51V31H126V42H174"}"/></g>
        ${vessels.map(i=>`<g class="pl-vessel" transform="translate(${vessels.length===1?67:34+i*66} ${5-i*5})">
          <rect x="10" y="12" width="32" height="24" rx="6" fill="${shade}"/>
          <rect x="14" y="16" width="23" height="9" rx="3" fill="#20354b"/>
          <rect x="19" y="19" width="12" height="3" rx="1" fill="#9de0df"/>
          <rect x="3" y="33" width="46" height="78" rx="19" fill="${metal}"/>
          <path d="M11 53Q25 47 41 53V91Q41 103 26 103Q11 103 11 91Z" fill="${i?"#5c9fe1":"#35b5cb"}"/>
          <path d="M11 78q10 3 30 0V91Q41 103 26 103Q11 103 11 91Z" fill="#294674" opacity=".6"/>
          <path d="M17 53v37" stroke="#edffff" opacity=".55" stroke-width="4" stroke-linecap="round"/>
          ${repeat(4,j=>`<circle cx="${22+j*4}" cy="88" r="2" fill="#d9faff" class="pl-bubble" style="animation-delay:-${j*.55+i}s"/>`)}
        </g>`).join("")}`;
    }else if(key==="vent"){
      drawing=`<path d="M20 33 48 19 174 32 150 49Z" fill="#e1eff8"/><path d="M150 49 174 32V86L150 103Z" fill="#677c8b"/>
        <path d="M20 33 150 49V103L20 89Z" fill="${metal}"/>
        ${[51,116].map((x,i)=>`<g transform="translate(${x} ${65+8*i})"><circle r="24" fill="${shade}"/>
          <g class="pl-impeller">${repeat(6,j=>`<path transform="rotate(${j*60})" d="M-2-2Q-22-15 0-21Q16-18 2-3Z" fill="${metal}"/>`)}</g>
          <circle r="6" fill="#68dcca"/></g>`).join("")}
        ${repeat(3,i=>`<path d="M10 ${90+i*7}q31-3 69 11t89-5" stroke="#6bdac9" stroke-width="2.5" stroke-linecap="round" fill="none" class="pl-air" opacity=".75"/>`)}`;
    }else{
      drawing=`<circle cx="109" cy="63" r="48" fill="${light}" opacity=".7"/>
        ${repeat(3,i=>`<path d="M0 ${15+i*19}Q43 ${56+i*21} 76 ${22+i*17}M137 ${22+i*17}Q170 ${49+i*20} 197 ${20+i*19}" fill="none" stroke="currentColor" opacity=".55" stroke-width="1.5"/>`)}
        <g fill="none" stroke="${shade}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M75 115 106 9 137 115M83 85 128 95 93 55 119 55 99 32H113L93 55 119 55 84 95 128 85M75 22H137M68 39H144M61 56H151M70 115H87M125 115H142"/></g>
        ${repeat(3,i=>`<path d="M${75-i*7} ${24+i*17}v7M${137+i*7} ${24+i*17}v7" stroke="#ffe0a2" stroke-width="5" stroke-linecap="round"/>`)}
        <path class="pl-volt" d="M50 47 19 85H40L31 113 68 70H46Z" fill="#ffbf51" stroke="#ffe2a6" stroke-width="2"/>`;
    }
    return `<svg class="pl-art ${active?"live":""}" viewBox="0 0 190 135" aria-hidden="true">
      <defs><linearGradient id="${prefix}steel"><stop stop-color="#93abbd"/><stop offset=".27" stop-color="#f8fcff"/><stop offset=".61" stop-color="#cfdae2"/><stop offset="1" stop-color="#788fa4"/></linearGradient>
      <linearGradient id="${prefix}shade" x2="0" y2="1"><stop stop-color="#66829b"/><stop offset="1" stop-color="#25354b"/></linearGradient>
      <linearGradient id="${prefix}light" x2="0" y2="1"><stop stop-color="${active?"#ffedb9":"#c0ddea"}"/><stop offset="1" stop-color="${active?"#f9904a":"#65859c"}"/></linearGradient></defs>
      <ellipse cx="93" cy="111" rx="74" ry="10" opacity=".1" fill="#142335"/>${drawing}</svg>`;
  }
  function screen(app){
    const [key,,glyph,kind,accent]=section(app);
    const tabsUI=availableTabs(app).length<2?"":`<nav class="pl-tabs" aria-label="Системы">${availableTabs(app).map(([id,label,iconName,,tone])=>
      `<button data-system-tab="${id}" aria-pressed="${id===key}" style="--pl:${tone}">${icon(iconName)}${label}</button>`).join("")}</nav>`;
    const cfg=app.plantConfig,states=app.h.states,plants=app.plants;
    if(!cfg?.maps)return tabsUI+'<div class="blank">Нет данных «Бойлерной». Проверьте подключение интеграции в HA.</div>';
    const pages=details(app);
    const detail=pages.find(([id])=>id===app.plantDetail);
    if(detail)return `<div class="pl-sub"><button data-ui="plant-back">${icon("back")}${detail[1]}</button>
      <dom-home-systems data-kind="${kind}" data-detail="${detail[0]}"></dom-home-systems></div>`;
    const {H={},W={},B={},V={}}=cfg.maps;
    const p=key==="water"?plants.ox||plants.soft||plants.septic:plants[key];
    const l=p?.links||{},view=p && plantView(p,states,app.offline);
    const lookup=(map,start)=>map[Object.keys(map).find(k=>k.startsWith(start))];
    const outdoor=lookup(H,"sensor/K1 "),loss=lookup(H,"sensor/K4 ");
    const present=m=>m && states[m[1]];
    const watch=id=>{
      if(id && !app.monitored.has(id)){app.monitored.add(id);app.watched.push(id);}
    };
    for(const device of Object.values(plants))device.ids.forEach(watch);
    const reading=m=>plantReading(m,states).map(esc).filter(Boolean).join(" ");
    const open=(id,body,cls="")=>`<button class="${cls}" data-details="${esc(id)}">${body}</button>`;
    const items=(list,render)=>list.filter(present).map(m=>{watch(m[1]);return render(m);}).join("");
    const group=(title,body,action="")=>body?`<section class="pl-group"><div class="row spread"><h2>${title}</h2>${action}</div>${body}</section>`:"";
    const line=(attr,symbol,label,value="")=>`<button class="pl-line" ${attr}>${icon(symbol)}<span>${esc(label)}</span><b>${esc(value)}</b>${icon("right")}</button>`;
    const more=(id,label,symbol="tune")=>`<button class="pl-route" data-plant-page="${id}">${icon(symbol)}<span>${esc(label)}</span>${icon("right")}</button>`;
    const heading=(id,label)=>`<button class="pl-link" data-plant-page="${id}">${label} ${icon("right")}</button>`;
    const sectionLinks=list=>`<div class="pl-routes">${list.filter(([id])=>allows(app,id)).map(args=>more(...args)).join("")}</div>`;
    let shortcuts="",headline="";
    const liveCount=(list)=>list.filter(m=>states[m[1]]?.attributes.hvac_action==="heating").length;
    const charts=list=>{
      list.forEach(m=>watch(m?.[1]));
      const cards=items(list.filter(m=>m && numeric(states[m[1]])),m=>open(m[1],`<small>${esc(m[0])}</small><strong>${reading(m)}</strong>${spark(app,m[1],app.plantHours)}`,"pl-trend"));
      return cards?`<div class="pl-trends">${cards}</div>`:"";
    };
    const modeRow=(id,label,symbol)=>{
      if(!states[id])return "";
      watch(id);
      return line(`data-quick="${esc(id)}"`,symbol,label,available(states[id])?states[id].state:"—");
    };
    let main,metrics=[],status=view?.status,body="",advanced="",active=view?.active;
    if(key==="heat"){
      main=["Средняя в доме",l.house,"°"];
      metrics=[["Подача",l.supply,"°"],["Обратка",l.returnLine,"°"],["Бойлер",l.tank,"°"]];
      const zones=p?heatZones(p):[];
      const zone=(m,water=false)=>{
        const id=m[1],heating=states[id].attributes.hvac_action==="heating";
        return `<div class="pl-zone ${heating?"is-hot":""}"><span>${icon(water?"humidity":"climate")}</span>${zoneControls(m,app)}</div>`;
      };
      const controls=modeRow(l.scenario,"Сценарий","scene");
      if(controls)body+=`<div class="pl-list">${controls}</div>`;
      const project=cfg.hydraulics;
      if(project?.connected){
        const g=project.graph;
        const names=new Map((cfg.zones||[]).map(z=>[z.n,z.name]));
        const rows=g?g.groups.map(x=>`<div class="pl-response"><b>${esc(x.title)} · ${esc(x.note)}</b><span>${x.zones.map(n=>esc(names.get(n)||"Зона "+n)).join(" · ")}</span></div>`).join("")+
          `<div class="pl-response"><b>${esc(g.source)}</b><span>${esc([g.pump,g.dhw,g.coil&&"Калорифер · "+g.coil].filter(Boolean).join(" · "))}</span></div>`:"";
        const edit=app.h.user?.is_admin?line('data-ui="hydraulics"',"plant",g?"Изменить проект":"Мастер настройки",project.status==="stale"?"Сверьте зоны":""):"";
        body+=group("Проект контуров",rows||edit?`<div class="pl-list">${rows}${edit}</div>`:"");
      }
      body+=group("Комнаты",zones.map(m=>zone(m)).join(""),heading("zones","Все зоны"));
      if(states[l.dhw])body+=group("Горячая вода",zone(["Бойлер",l.dhw,"°"],true)+modeRow(l.recMode,"Рециркуляция","cycle"),heading("boiler","Контур"));
      const balance=charts([["На улице",outdoor,"°"],["Дом теряет",loss,"кВт"],["Мощность котла",l.power,"кВт"],["Горячая вода",l.tank,"°"]]);
      body+=group("Тепловой баланс",balance,heading("climate","Климат"));
      const diag=(cfg.zones?.length?cfg.zones:Array.from({length:7},(_,i)=>({n:i+1})))
        .filter(z=>!z.inactive).map(z=>{
          const n=Number(z.n)||Number(z.code?.slice(1));
          return [z.name||"Зона "+n,lookup(H,"text_sensor/A"+n+" ")];
        });
      const tips=new Map([
        ["Приток тепла","Воздух быстро нагревается выше цели. Регулятор сохраняет прежнюю оценку потребности комнаты."],
        ["Восстановление","После пика температура снижается. При подходе к цели регулятор учитывает скорость остывания."],
        ["Резкое охлаждение","Показания быстро падают. Отопление продолжает работать по температуре."],
        ["Скачок показаний","Если это повторяется, проверьте, не нагревается ли сам датчик."],
        ["Предел пола","Нагрев ограничен для защиты пола."]
      ]);
      const rows=items(diag.filter(m=>!states[m[1]]?.state?.includes("Зона отключена")),m=>{
        const text=available(states[m[1]])?states[m[1]].state:"Нет данных";
        const tip=tips.get(text.split(" · ")[1]);
        return `<div class="pl-response"><b>${esc(m[0])}</b><span>${esc(text)}</span>${tip?`<small>${tip}</small>`:""}</div>`;
      });
      const vent=lookup(H,"text_sensor/A10 "),horizon=lookup(H,"sensor/A8 "),calls=lookup(H,"sensor/A9 ");
      watch(vent);
      const model=charts([["Горизонт дома",horizon,"ч"],["Запросы с запуска",calls,""]]);
      const pending=horizon && !numeric(states[horizon])?`<div class="pl-response"><b>Горизонт дома</b><span>${numeric(states[calls])?"Сбор данных. Нужна оценка нагрева и остывания хотя бы одной комнаты с R² от 45%.":"Нет данных. Проверьте связь с контроллером."}</span></div>`:"";
      body+=group("Отклик комнат",model+(pending||rows?`<div class="pl-list">${pending}${rows}</div>`:"")+
        (available(states[vent])?`<div class="pl-response"><b>Запрос вентиляции</b><span>${esc(states[vent].state)}${states[vent].state==="Нет сигнала"?" · Проверьте связь, если подключён водяной контур.":""}</span></div>`:""),heading("climate","Подробнее"));
      headline=zones.length?`Греются зоны · ${liveCount(zones)} из ${zones.length}`:"Тепловой контур";
      shortcuts=sectionLinks([["scheme","Схема","plant"],["overview","Сводка","sensor"],["diag","Диагностика","service"]]);
      advanced=sectionLinks([...(!zones.length?[["zones","Зоны отопления","rooms"]]:[]),
        ...(!states[l.dhw]?[["boiler","Бойлер","humidity"]]:[]),
        ...(!balance?[["climate","Климат","weather"]]:[]),
        ["settings","Настройки отопления"]]);
    }else if(key==="water"){
      const valves=[plants.ox,plants.soft].filter(Boolean);
      main=["Вода сегодня",B.water_ox_day,"л"];
      metrics=[["Расход",l.flow,"л/мин"],["Соль",plants.soft?.links.salt,"%"],["Септик",plants.septic?.links.today,"л"]];
      if(valves.length){
        active=valves.some(v=>plantView(v,states,app.offline).active || numeric(states[v.links.flow]) && +states[v.links.flow].state>0);
        const trouble=valves.map(v=>plantView(v,states,app.offline)).find(v=>v.warn);
        status=trouble?.status||(valves.some(v=>states[v.links.reg]?.state==="on")?"Промывка":"Водоочистка");
      }
      const filters=valves.map(v=>{
        const link=v.links,washing=states[link.reg]?.state==="on",metric=washing?link.progress:link.resource;
        const pct=numeric(states[metric])?clamp(states[metric].state,0,100):null;
        const title=PLANT_NAMES[v.key];
        const amount=washing?["Осталось",link.left,"мин"]:["До промывки",link.remaining,"м³",2];
        return `<div class="pl-filter" style="--valve:${v.accent}">
          <button data-plant="${v.key}"><i style="--pct:${pct??0}%"><b>${pct==null?"—":Math.round(pct)+"%"}</b></i>
          <span><strong>${title}</strong><small>${washing?(present(amount)?"Осталось "+reading(amount):"Промывка"):present(amount)?reading(amount)+" до промывки":"Ресурс фильтра"}</small></span>${icon("right")}</button>
          <button data-section="wash" data-system="${v.key}">${icon("cycle")}${available(states[link.next])?esc(states[link.next].state):"Промывка"}</button></div>`;
      }).join("");
      body+=group("Очистка воды",filters?`<div class="pl-trends">${filters}</div>`:"","");
      let stock=items([["BB20 · вход",W["sensor/BB20 in resource"],"%"],["BB20 · выход",W["sensor/BB20 out resource"],"%"]],m=>line('data-plant-page="w_filters"',"cycle",m[0],reading(m)));
      if(states[plants.soft?.links.salt])stock+=line('data-section="brine" data-system="soft"',"salt","Солевой бак",reading(metrics[1]));
      if(stock)body+=`<div class="pl-list">${stock}</div>`;
      if(plants.septic)body+=group("Септик",meterBars(app,plants.septic),heading("w_septic","Подробнее"));
      body+=charts([["Через оксидайзер",plants.ox?.links.flow,"л/мин"],["Через умягчитель",plants.soft?.links.flow,"л/мин"]]);
      headline=valves.length===1?`Вода · ${PLANT_NAMES[valves[0].key]}`:valves.length?"Вода · два фильтра":"Водоснабжение";
      shortcuts=sectionLinks([["w_scheme","Схема","plant"],["w_overview","Сводка","sensor"],["w_diag","Диагностика","service"]]);
      advanced=sectionLinks([["w_regen","Промывки","cycle"],["w_salt","Запас соли","salt"],["w_use","Потребление","sensor"],["w_filters","Картриджи и байпас","humidity"],
        ["w_settings","Настройки воды"]]);
    }else if(key==="vent"){
      main=["Расход воздуха",l.flow,"м³/ч"];
      const exchange=lookup(V,"sensor/V13"),waste=p?.metrics.find(([label])=>label==="Потери");
      metrics=[["Обмен",exchange,"1/ч",2],waste,["На улице",outdoor,"°"]];
      status=available(states[l.demand])?(states[l.demand].state==="on"?"Есть запрос":"Нет запроса"):"Вентиляция";
      const method=lookup(V,"select/V18");
      watch(method);
      const control=modeRow(l.mode,"Режим","fan")+(states[method]?line('data-plant-page="v_controls"',"tune","Расчёт расхода",states[method].state):"");
      body+=group("Управление",control?`<div class="pl-list">${control}</div>`:"","");
      body+=group("Воздухообмен",charts([metrics[0],waste,metrics[2]]));
      const schedule=items([["Работа","V07"],["Пауза","V08"],["Начало","V09"],["Окончание","V10"],["Порог влажности","V19"]].map(([label,code])=>[label,lookup(V,"number/"+code+" ")]),
        m=>line('data-details="'+esc(m[1])+'"',"clock",m[0],reading(m)));
      if(schedule)body+=group("Автоматика",`<div class="pl-list">${schedule}</div>`);
      const profile=lookup(V,"select/R01 "),health=lookup(V,"text_sensor/R09 "),refs=lookup(V,"text_sensor/R21 ");
      [profile,health,refs].forEach(watch);
      if(available(states[profile]) && states[profile].state!=="Выключено"){
        const balance=charts([["КПД притока",10,"%"],["КПД вытяжки",11,"%"],["Возвращено",12,"Вт"],["Остаток",13,"Вт"],
          ["Преднагрев",14,"Вт"],["Дисбаланс",15,"%"],["Без рекуперации",16,"Вт"],["Снято с вытяжки",17,"Вт"],["Фильтр притока",19,"Па"],["Фильтр вытяжки",20,"Па"]]
          .map(([label,n,u])=>[label,lookup(V,"sensor/R"+n+" "),u]));
        body+=group("Рекуперация",`<div class="pl-list"><div class="pl-response"><b>${esc(states[profile].state)}</b><span>${esc(states[health]?.state||"Нет данных")}</span></div>
          <div class="pl-response"><b>Расчёт заданий</b><span>${esc(states[refs]?.state||"—")}</span></div></div>`+balance,heading("v_controls","Настроить"));
      }
      headline="Вентиляция";
      shortcuts=sectionLinks([["v_overview","Почасовые графики","sensor"],["v_controls","Настройки вентиляции","tune"]]);
    }else{
      main=["Мощность дома",l.house,"кВт"];
      metrics=[["Сегодня",l.day,"кВт·ч"],["Стоимость",l.cost,"₽"],["Котёл",l.power,"кВт"]];
      const share=view?.utility?.ratio;
      if(share!=null){
        const pct=share*100,other=states[l.day].state-states[l.boilerDay].state;
        body+=group("Потребление за день",`<button class="pl-split" data-plant="energy">
          <span><i></i>Котёл <b>${fmt(states[l.boilerDay].state)} кВт·ч</b></span>
          <span><i></i>Остальное <b>${fmt(other)} кВт·ч</b></span>
          <em style="--pct:${pct}%"></em></button>`);
      }
      body+=group("Электричество",charts([["Котёл сейчас",l.power,"кВт"],["Дом сегодня",l.day,"кВт·ч"],["Дом за месяц",B.house_kwh_month,"кВт·ч"],["Котёл за месяц",B.kwh_month,"кВт·ч"]]));
      const phases=states[l.power]?.attributes?.фазы_кВт;
      if(Array.isArray(phases) && phases.length>1 && phases.some(Number.isFinite)){
        const loads=phases.map((v,i)=>`<span><small>L${i+1}</small><b>${Number.isFinite(v)?fmt(v)+" кВт":"—"}</b></span>`);
        body+=group("Фазы котла",`<div class="pl-phases">${loads.join("")}</div>`);
      }
      if(plants.heat)body+=powerPicker(app,plants.heat);
      headline="Электроэнергия";
      shortcuts=sectionLinks([["energy","Учёт котла и тарифы","energy"]]);
      const money=items([["Дом сегодня",B.house_rub_day,"₽"],["Дом за месяц",B.house_rub_month,"₽"],["Котёл сегодня",B.rub_day,"₽"],["Котёл за месяц",B.rub_month,"₽"]],
        m=>line('data-details="'+esc(m[1])+'"',"energy",m[0],reading(m)));
      if(money)body+=group("Расходы",`<div class="pl-list">${money}</div>`);
      if(p)advanced=`<div class="pl-list">${line('data-plant="energy"',"energy","Все показания и затраты")}</div>`;
    }
    const candidates=[main,...metrics,...(p?.metrics||[])];
    candidates.forEach(m=>watch(m?.[1]));
    const mainMetric=candidates.find(m=>m && numeric(states[m[1]]));
    const hours=app.plantHours;
    let hero="";
    if(mainMetric){
      const [n,u]=plantReading(mainMetric,states),id=mainMetric[1];
      watch(id);
      const others=items(metrics.filter(m=>m && m[1]!==id),m=>open(m[1],`<small>${esc(m[0])}</small><b>${reading(m)}</b>`));
      const data=`<span class="pl-read"><span class="pl-label">${esc(mainMetric[0])} ${icon("right")}</span>
          <strong>${esc(n)}<small>${esc(u)}</small></strong>
          ${status?`<span class="pl-state ${view?.warn?"pl-alert":""}">${esc(app.offline?"Нет связи":status)}</span>`:""}</span>
          ${landscape(key,active && !app.offline,plants)}`;
      hero=`<div class="pl-hero">${open(id,data,"pl-top")}
        ${open(id,spark(app,id,hours),"pl-graph")}
        <div class="pl-interval">${[1,6,24,168].map((h,i)=>`<button data-plant-hours="${h}" aria-pressed="${h===hours}">${["1 час","6 часов","Сутки","Неделя"][i]}</button>`).join("")}</div>
        ${others?`<div class="pl-values">${others}</div>`:""}</div>`;
    }else if(p){
      hero=`<div class="pl-list">${line(`data-plant="${p.key}"`,glyph,PLANT_NAMES[p.key],status)}</div>`;
    }
    const empty=hero||body?"":'<div class="blank">Нет показаний. Проверьте подключение оборудования в «Бойлерной».</div>';
    return tabsUI+`<div class="pl-screen pl-${key}" style="--pl:${accent}">
      <div class="pl-lead"><div class="pl-heading">${icon(glyph)}${esc(headline)}</div>${hero}${empty}${shortcuts}</div>
      <div class="pl-stack">${body}${group(key==="energy"?"Детализация":"Параметры системы",advanced)}</div></div>`;
  }
  return {screen,init,switcher,handle,availableTabs,allows};
})();
