// Shared by the setup flow, the service desk and the Android sheet.
// The integration compiles both previews and saves. No actuator service here.
const HydraulicWizard = (() => {
  const text = s => String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const style = `<style>
  .hy{color:var(--ink);font:inherit;line-height:1.45;overflow-wrap:anywhere;min-width:0}
  .hy h3{margin:12px 0 6px;font-size:19px;letter-spacing:-.02em;color:inherit}
  .hy p,.hy small{display:block;color:var(--muted);font-size:13px;margin:5px 0 10px}
  .hy .hy-steps,.hy .hy-buttons,.hy .hy-track{display:flex;gap:7px;align-items:center;flex-wrap:wrap}
  .hy .hy-steps i{flex:1;background:var(--line);height:4px;border-radius:4px}
  .hy .hy-steps i.on{background:var(--accent)}
  .hy .hy-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(126px,100%),1fr));gap:7px}
  .hy .hy-options button{display:block;min-width:0;text-align:left;overflow-wrap:normal;hyphens:auto}
  .hy .hy-layout{grid-template-columns:repeat(auto-fit,minmax(min(224px,100%),1fr))}
  .hy .hy-layout button{display:grid;grid-template-columns:52px 1fr;align-items:center;gap:0 10px}
  .hy .hy-layout button svg{grid-row:span 2;margin:0}
  .hy .hy-layout button small{margin:0}
  .hy .hy-label{display:block;font-weight:600;margin:16px 0 7px;font-size:14px}
  .hy button,.hy input{box-sizing:border-box;font:inherit;color:inherit;min-height:44px;background:var(--chip);
    border-radius:15px;border:1px solid var(--line);padding:11px 12px;line-height:1.35;white-space:normal;text-align:left;width:auto}
  .hy button[aria-pressed=true]{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 14%,transparent)}
  .hy button[aria-pressed=true] b:after{content:" ✓";color:var(--accent)}
  .hy button small{margin:5px 0 0;font-size:12px}
  .hy button svg{display:block;width:48px;height:34px;margin-bottom:8px;stroke:var(--accent);fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
  .hy .hy-track{padding:9px 0;border-bottom:1px solid var(--line);justify-content:space-between}
  .hy .hy-track input{width:88px;text-align:center;padding:6px}
  .hy .hy-track span{flex:1;min-width:94px}
  .hy .hy-buttons{margin:18px 0 6px}
  .hy .hy-go{background:var(--ink);color:var(--bg,var(--solid,#fff));font-weight:600;text-align:center;flex:1 1 124px}
  .hy .hy-map{background:linear-gradient(130deg,color-mix(in srgb,var(--accent) 12%,transparent),var(--chip));padding:15px;border-radius:20px;margin-top:12px}
  .hy .hy-branch{margin:0 0 0 8px;padding:8px 0 0 19px;border-left:2px solid var(--line);position:relative}
  .hy .hy-branch:before{content:"";position:absolute;left:-4px;top:15px;width:7px;height:7px;border-radius:50%;background:var(--accent)}
  .hy .hy-branch small{margin:2px 0}
  .hy .hy-error:not(:empty){border-left:3px solid #e48746;padding:9px 12px;margin-top:10px;font-size:14px}
  .hy ul{padding-left:19px;font-size:13px}.hy li{margin:6px 0}
  </style>`;
  const drawings={
    radiators:"M3 16h6m30 0h6M10 6h28v21H10zM15 10v13m6-13v13m6-13v13m6-13v13M13 27v3m22-3v3",
    floor:"M3 6h36q6 0 6 4t-6 4H9q-6 0-6 4t6 4h30q6 0 6 4t-6 4H3",
    mixed:"M3 6h18v21H3zM9 10v13m6-13v13M27 6h14q4 0 4 4t-4 4H30q-4 0-4 4t4 4h11q4 0 4 4t-4 4H27"
  };
  function mount(el,{state,names,call,onSaved,setup=false,staged=null}){
    let current=state, plan, step=0, graph, busy=false;
    const zones=state.zones;
    const label=n=>text(names[n]||"Зона "+n);
    function summary(g){
      return `<div class="hy-map"><b>${text(g.source)}</b><small>${text(g.pump)}</small>
        ${g.groups.map(x=>`<div class="hy-branch"><b>${text(x.title)}</b><small>${text(x.note)}</small>${x.zones.map(label).join(" · ")}</div>`).join("")}
        <div class="hy-branch">${text(g.dhw)}</div>
        ${g.coil?`<div class="hy-branch">Калорифер · ${text(g.coil)}<small>Только наблюдение</small></div>`:""}</div>
        ${g.model?`<small>Выбег · ${g.model.postSec} с &nbsp; Пауза · ${g.model.restartSec} с${g.model.prioritySec?" · ГВС до "+g.model.prioritySec/60+" мин":""}</small>`:""}
        <b class="hy-label">Что проверить на объекте</b><ul>${g.checks.map(x=>`<li>${text(x)}</li>`).join("")}</ul>`;
    }
    function choices(key,title,items){
      return `<b class="hy-label">${title}</b><div class="hy-options ${key==="layout"?"hy-layout":""}">${items.map(([id,name,hint])=>
        `<button type="button" data-hy-key="${key}" data-value="${id}" aria-pressed="${plan[key]===id}">
        ${drawings[id]?`<svg viewBox="0 0 48 34" aria-hidden="true"><path d="${drawings[id]}"/></svg>`:""}<b>${name}</b>${hint?`<small>${hint}</small>`:""}</button>`).join("")}</div>`;
    }
    const field=(k,title,lo,hi)=>`<label class="hy-track"><span>${title}<small>${lo}–${hi}</small></span><input type="number" inputmode="numeric" min="${lo}" max="${hi}" required data-hy-field="${k}" value="${text(plan[k])}"></label>`;
    const btn=(key,title,go=false)=>`<button type="button" data-hy="${key}" class="${go?"hy-go":""}">${title}</button>`;
    function page(){
      if(step===1)return choices("layout","Как устроено отопление?",[
        ["radiators","Радиаторы","Одна подача"],["floor","Тёплый пол","Низкая подача котла"],
        ...(zones.length>1?[["mixed","Два контура","Радиаторы и пол с подмесом"]]:[])])+
        choices("source","Источник тепла",[["gas","Газовый"],["electric","Электрический"]])+
        choices("control","Запрос тепла",[["contact","Контакт"],...(current.ot&&plan.source==="gas"?[["ot","OpenTherm"]]:[])])+
        (!current.ot?"<small>OpenTherm доступен с модулем в составе системы.</small>":"")+
        choices("pump","Насос отопления",[["internal","В котле"],["external","Внешний"]]);
      if(step===2)return (plan.layout==="mixed"?
        `<p>Укажите контур каждой комнаты. Один номер зоны относится к одному контуру.</p>${zones.map(n=>
          `<div class="hy-track"><span>${n} · ${label(n)}</span><button type="button" data-hy-zone="${n}" aria-pressed="${plan.floor.includes(n)}"><b>${plan.floor.includes(n)?"Пол":"Радиаторы"}</b> ⇄</button></div>`).join("")}`+
          choices("mixer","Узел подмеса пола со своим насосом",[["passive","Термоголовка"],["three_point","Трёхточечный"],["analog","0–10 В"]])+
          (plan.mixer==="three_point"?field("stroke","Полный ход привода, с",10,600):"")
          :`<p>${plan.layout==="floor"?"Тёплый пол":"Радиаторы"} · ${zones.map(label).join(", ")}</p>`)+
        (plan.layout!=="radiators"?field("floorMax","Предел подачи пола, °C",25,50)+"<small>Температура воды после подмеса или котла. Нужен независимый ограничитель.</small>":"")+
        choices("dhw","Горячая вода",[["none","Без ГВС"],["combi","Внутри котла"],["valve","Бойлер","Трёхходовой клапан"],["pumps","Бойлер","Два отдельных насоса"]])+
        (["valve","pumps"].includes(plan.dhw)?field("priority","Приоритет бойлера, мин",1,120):"");
      if(step===3)return choices("coil","Водяной калорифер вентиляции",[["none","Нет"],["shared","Общий насос"],["separate","Свой насос"],["constant","Постоянный проток"]])+
        (plan.coil==="none"?"":choices("link","Связь с вентиляцией",[["wifi","Wi-Fi через HA"],["modbus","Modbus"]])+
          "<p>Запрос виден для диагностики. Самостоятельный пуск котла заблокирован.</p>")+
        field("post","Выбег насоса, с",0,900)+field("restart","Пауза перед повторным пуском, с",0,3600)+
        "<small>Значения для модели. Сверьте с паспортами оборудования.</small>";
      return summary(graph)+(current.fuel&&plan.source!==current.fuel?"<p>Тип котла отличается от настроек учёта энергии. Проверьте раздел «Энергия» отдельно.</p>":"");
    }
    function draw(top=false){
      const title=["","Источник и схема","Комнаты и ГВС","Потребители и паузы","Проверка проекта"][step];
      const saved=staged || current;
      const start=!zones.length?"<p>Сначала включите зоны отопления.</p>":
        (saved.status==="stale"?"<p>Изменились контроллер или зоны. Составьте схему заново.</p>":
          saved.graph?summary(saved.graph):"<p>Выберите котёл, распределите комнаты и проверьте, какие защиты понадобятся.</p>")+
        `<div class="hy-buttons">${btn("start",saved.graph?"Изменить схему":"Настроить контуры",true)}
        ${staged?btn("discard","Отменить изменения"):!setup&&current.status!=="empty"?btn("remove","Удалить проект"):""}</div>`;
      el.innerHTML=style+`<div class="hy"><small>${step?"Шаг "+step+" из 4":staged?"Принято в мастер · сохранится в конце":saved.graph?"Сохранённый проект":"Проект котельной"}</small>
        ${step?`<div class="hy-steps">${[1,2,3,4].map(n=>`<i class="${n<=step?"on":""}"></i>`).join("")}</div>`:""}
        <h3>${title||"Гидравлические контуры"}</h3>
        <p>Проект не меняет работу котла, реле и уставки. ${setup?"Этот этап можно пропустить.":""}</p>
        ${step?page():start}<div class="hy-error" role="alert"></div>
        ${step?`<div class="hy-buttons">${btn("back",step>1?"Назад":"Отмена")}${btn("next",step===4?(setup?"Принять схему":"Сохранить проект"):step===3?"Проверить":"Продолжить",true)}</div>`:""}</div>`;
      if(top)el.scrollIntoView({block:"start"});
    }
    const error=message=>{el.querySelector(".hy-error").textContent=message;};
    function normalize(){
      if(plan.layout!=="mixed"){
        plan.floor=plan.layout==="floor"?[...zones]:[];
        plan.mixer="none";
      }
      if(plan.layout==="radiators")plan.floorMax=0;
      if(plan.mixer!=="three_point")plan.stroke=0;
      if(!["valve","pumps"].includes(plan.dhw))plan.priority=0;
      if(plan.coil==="none")plan.link="none";
      if(!current.ot||plan.source!=="gas")plan.control="contact";
    }
    el.oninput=e=>{
      if(e.target.dataset.hyField)plan[e.target.dataset.hyField]=e.target.value===""?"":Number(e.target.value);
    };
    el.onclick=async e=>{
      const button=e.target.closest("button");
      if(!button||busy)return;
      const {hy,hyKey,hyZone,value}=button.dataset;
      if(hyKey){
        if(plan[hyKey]===value)return;
        plan[hyKey]=value;
        if(hyKey==="layout"&&value==="mixed"){plan.floor=[];plan.mixer="passive";}
        if(hyKey==="layout"&&value!=="radiators")plan.floorMax=plan.floorMax||40;
        if(hyKey==="mixer"&&value==="three_point")plan.stroke=120;
        if(hyKey==="dhw")plan.priority=plan.priority||30;
        if(hyKey==="coil"&&value!=="none"&&plan.link==="none")plan.link="wifi";
        normalize();draw();return;
      }
      if(hyZone){
        const n=Number(hyZone);
        plan.floor=plan.floor.includes(n)?plan.floor.filter(z=>z!==n):[...plan.floor,n];
        draw();return;
      }
      if(hy==="start"){
        plan=JSON.parse(JSON.stringify((staged||current).plan||
          {v:1,source:current.fuel||"electric",control:"contact",pump:"internal",layout:"radiators",floor:[],
           mixer:"none",dhw:"none",coil:"none",link:"none",floorMax:0,stroke:0,priority:0,post:90,restart:180}));
        normalize();step=1;draw(true);return;
      }
      if(hy==="back"){step--;draw(true);return;}
      if(hy==="discard"){staged=null;onSaved(null);draw();return;}
      if(hy==="remove"&&!confirm("Удалить только проект контуров? Работа контроллера не изменится."))return;
      if(hy==="next"){
        const invalid=el.querySelector("input:invalid");
        if(invalid){invalid.reportValidity();return;}
        if(step===2&&plan.layout==="mixed"&&(!plan.floor.length||plan.floor.length===zones.length))
          return error("Назначьте хотя бы одну комнату на радиаторы и одну на пол.");
        if(step===2&&plan.dhw==="pumps"&&plan.pump!=="external")
          return error("Вернитесь на шаг 1 и выберите внешний насос отопления.");
        if(step<3){step++;draw(true);return;}
      }
      const change={revision:current.revision,plan:hy==="remove"?null:plan};
      try{
        busy=true;el.querySelector(".hy").inert=true;
        if(step===3){
          graph=await call({action:"preview",change});
          step=4;
        }else{
          if(setup){staged={...change,graph};onSaved(staged);}
          else{current=await call({action:"save",change});onSaved(current);}
          step=0;
        }
        draw(true);
      }catch(err){error(err.message||"Не удалось проверить схему. Проверьте соединение.");}
      finally{busy=false;el.querySelector(".hy").inert=false;}
    };
    draw();
    return {editing:()=>step>0,back:()=>{if(busy)return true;if(!step)return false;step--;draw(true);return true;}};
  }
  return {mount};
})();
