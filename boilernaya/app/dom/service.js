// The add-on owns form validation, permissions and device writes. The phone owns
// navigation and search. Index only sections the signed-in administrator can see.
function styleComponent(page,doc){
  const root=doc.documentElement, theme=getComputedStyle(page);
  for(const name of ["ink","muted","solid","line","chip","radius","pop","paper","surface","surface-blur"]){
    root.style.setProperty("--home-"+name,theme.getPropertyValue("--"+name));
  }
  if(doc.getElementById("home-style"))return;
  const css=doc.createElement("style");
  page.getRootNode().host?.installChoices?.(doc);
  css.id="home-style";
  css.textContent=`
    *{-webkit-tap-highlight-color:transparent}
    .update-picture{display:block;width:82px;height:60px;margin-bottom:8px;--machine:var(--home-pop)}
    .update-picture>svg{width:100%;height:100%;filter:drop-shadow(0 5px 5px #0e1e321c)}
    :root,body:is(.service-view,.updates-view){
      --bgimg:none!important;--bg:transparent!important;--ink:var(--home-ink)!important;
      --muted:var(--home-muted)!important;--line:var(--home-line)!important;--chip:var(--home-chip)!important;
      --accent:var(--home-pop)!important;--solid:var(--home-solid)!important;--panel:var(--home-paper)!important;
      --card:var(--home-paper)!important;--radius:var(--home-radius)!important;
      background:transparent!important;font:15px/1.45 system-ui,sans-serif;letter-spacing:-.012em}
    .service-view #app{padding:0 14px 40px}
    .service-view #sec .ccard,.service-view #sec .card{background:var(--panel);border-radius:var(--radius);box-shadow:none}
    .service-view #sec h4 .ico,.service-view #sec .secthead .ico{display:none}
    .service-view #sec .crow{padding:16px;border-color:var(--line)}
    .service-view #sec .crow .top{flex-wrap:wrap;gap:12px}
    .service-view #sec .crow .top>div:first-child{flex:1 1 124px}
    .service-view #sec .crow .t{font-size:15px;font-weight:550}
    .service-view #sec :is(.ghint,.d,.hint){font-size:13px;color:var(--muted);line-height:1.45}
    .service-view #sec :is(.opts,.pills){gap:6px;flex-wrap:wrap}
    .service-view #sec .stepper{background:var(--chip);padding:3px;border-radius:17px}
    .service-view #sec .stepper button{color:var(--accent);background:var(--card);border:0;min-width:40px}
    .service-view #sec .stepper input{background:none;border:none}
    .service-view #sec :is(.pill,.radio).on{background:color-mix(in srgb,var(--accent) 15%,transparent);color:var(--ink);border-color:var(--accent)}
    .service-view #sec :is(input,select,button){font-family:inherit}
    .service-view #sec .footer{background:var(--home-surface);backdrop-filter:blur(var(--home-surface-blur))}
    body[data-home-group] #sec .secthead,body[data-home-group] #sec .ccard>h4,
    body[data-home-group] #sec>:not(.cgrid),body[data-home-group] #sec>.cgrid>:not([data-home-active]){display:none!important}
  `;
  doc.head.append(css);
}

function serviceDesk(app,frame,active){
  const doc=frame.contentDocument,slot=frame.parentElement;
  const title=slot.previousElementSibling.querySelector("h2");
  const desk=document.createElement("div");
  desk.className="service-desk";slot.prepend(desk);
  const items={
    hydraulics:"Проект котельной",ctrlH:"Котёл и контуры",ctrlW:"Фильтры и промывка",ctrlV:"Приток и вытяжка",
    tpp06Entities:"Экран и кнопки",zones:"Климат комнат",weather:"Датчики и прогноз",
    energy:"Тарифы и счётчики",notify:"Правила и события",extras:"Голосовые команды",
    connect:"Удалённый доступ",devices:"Состав оборудования"
  };
  let section="",group="",full=false,query="",scroll=0;
  const cards=()=>[...doc.querySelectorAll("#sec>.cgrid>.ccard")];
  const heading=c=>[...c.querySelector("h4")?.childNodes||[]].filter(n=>n.nodeType===3).map(n=>n.textContent).join("").trim();
  function filter(){
    const normalized=query.trim().toLocaleLowerCase("ru");
    let found=false;
    for(const row of desk.querySelectorAll("[data-query]")){
      row.hidden=!row.dataset.query.toLocaleLowerCase("ru").includes(normalized);
      found||=!row.hidden;
    }
    desk.querySelector("p").hidden=found;
  }
  function show(content){
    const focus=desk.contains(document.activeElement);
    desk.innerHTML=`<label>${icon("search")}<input type="search" placeholder="Поиск параметра" aria-label="Поиск параметра" value="${esc(query)}"></label>${content}<p hidden>Совпадений нет</p>`;
    const field=desk.querySelector("input");
    field.oninput=()=>{query=field.value;filter();};
    filter();
    if(focus)field.focus({preventScroll:true});
    desk.scrollTop=scroll;
  }
  function render(){
    if(!active() || !frame.isConnected)return;
    const tabs=[...doc.querySelectorAll(".service-grid [data-tab]")];
    const list=cards();
    const groups=list.map((card,i)=>({name:heading(card),i,labels:[...card.querySelectorAll(".crow .t")].map(x=>x.textContent)}))
      .filter(x=>x.name && x.labels.length);
    const current=groups.find(g=>g.name===group);
    const directory=tabs.length>0,choose=!directory && !full && !current && groups.length && /^ctrl[HWV]$/.test(section);
    if(directory){section=group="";full=false;}
    if(current)doc.body.dataset.homeGroup="";else delete doc.body.dataset.homeGroup;
    list.forEach((card,i)=>card.toggleAttribute("data-home-active",i===current?.i));
    const up=title.parentElement.querySelector("[data-ui=close]");
    if(up && nativeHome)up.hidden=directory;
    title.textContent=current?.name||doc.body.dataset.componentTitle||"Сервисные настройки";
    frame.hidden=!!(directory||choose);desk.hidden=!frame.hidden;
    if(directory){
      const tiles=tabs.map((b,i)=>{
        const id=b.dataset.tab,hint=items[id]||"Настройки";
        const name=b.querySelector("strong")?.textContent||b.textContent;
        const art=tilePicture(({hydraulics:"plant",ctrlH:"heat",ctrlW:"soft",ctrlV:"vent"})[id]||id,"desk");
        return `<button data-index="${i}" data-query="${esc(name+" "+hint)}"><i>${art}</i><strong>${esc(name)}</strong><small>${hint}</small></button>`;
      });
      show(`<div class="desk-grid">${tiles.join("")}</div>`);
      desk.querySelector("input").placeholder="Найти раздел";
    }else if(choose && section==="ctrlH"){
      const tiles=groups.map(g=>{
        const art=/бойлер|ГВС|вод/i.test(g.name)?"water":/энерг|счёт/i.test(g.name)?"energy":/вентил/i.test(g.name)?"vent":"heat";
        return `<button data-group="${g.i}" data-query="${esc([g.name,...g.labels].join(" "))}"><i>${tilePicture(art,"topic"+g.i)}</i><strong>${esc(g.name)}</strong><small>${esc(g.labels.slice(0,2).join(" · "))}</small></button>`;
      });
      show(`<div class="desk-grid">${tiles.join("")}</div><button data-all>Все параметры и подключение</button>`);
    }else if(choose){
      show(`<div class="desk-list">${groups.map(g=>`<button data-group="${g.i}" data-query="${esc([g.name,...g.labels].join(" "))}"><span>${esc(g.name)}<small>${esc(g.labels.slice(0,3).join(" · "))}</small></span>${icon("right")}</button>`).join("")}</div>
        <button data-all>Все параметры и подключение</button>`);
    }
  }
  desk.onclick=e=>{
    const button=e.target.closest("button");if(!button||!active())return;
    if(button.hasAttribute("data-index")){
      const tab=doc.querySelectorAll(".service-grid [data-tab]")[button.dataset.index];
      if(!tab)return;
      section=tab.dataset.tab;query="";scroll=0;tab.click();
    }else{
      scroll=desk.scrollTop;full=button.hasAttribute("data-all");
      group=full?"":heading(cards()[button.dataset.group]);render();
      frame.contentWindow.scrollTo(0,0);
    }
  };
  // A refresh replaces #app's children, including the original event handlers.
  const observer=new MutationObserver(render);
  observer.observe(doc.querySelector("#app"),{childList:true});
  render();
  return {back(){
    if(!frame.isConnected)return false;
    if(group||full){group="";full=false;render();return !desk.hidden;}
    query="";scroll=0;return false;
  },dispose(){observer.disconnect();}};
}

// Older add-ons expose component keys in the status row. Keep their live buttons.
function updatePictures(doc){
  const root=doc.querySelector("#app");
  function paint(){
    let i=0;
    for(const glyph of root.querySelectorAll(".update-glyph")){
      const card=glyph.closest(".ucard");
      const key=card?.querySelector('[id^="upd-status-"]')?.id.slice(11)||"";
      const part=key+" "+(card?.querySelector("b")?.textContent||"");
      const kind=key==="app"||key==="integration"?key:
        /tpp06|thermo|screen|экран/i.test(part)?"tpp06Entities":/vent|вентиляц/i.test(part)?"vent":
        /soft|умягч/i.test(part)?"soft":/oxid|water|обезжелез/i.test(part)?"ox":
        /heat|отоплен/i.test(part)?"heat":"controller";
      const art=doc.createElement("span");
      art.className="update-picture";
      art.innerHTML=tilePicture(kind,"update"+ ++i);
      glyph.replaceWith(art);
    }
  }
  const observer=new MutationObserver(paint);
  observer.observe(root,{childList:true});
  paint();
}
