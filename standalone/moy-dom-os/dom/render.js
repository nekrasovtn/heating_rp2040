// Injected into the dashboard closure. No DOM snapshots, frame scheduling or CSS changes.
const panelNumber = new Intl.NumberFormat("ru",{maximumFractionDigits:1});
const panelDates = new Map();
function panelDate(date,kind,options){
  if(!Number.isFinite(date.getTime()))return "Invalid Date";
  // A new local offset or day also refreshes the browser's default time zone.
  const key=date.getTimezoneOffset()+"/"+new Date().toDateString();
  let item=panelDates.get(kind);
  if(!item || key!==item.key){
    item={key,fmt:new Intl.DateTimeFormat("ru",options)};
    panelDates.set(kind,item);
  }
  return item.fmt.format(date);
}

// The old packer searches all occupied grid cells for every auto-positioned
// tile. A state update does not normally alter the grid. Match every input
// used by dimensions() and arrange(), including order and local room overrides.
const panelLayouts=new WeakMap();
function panelArrange(app,list){
  const cols=app.cols;
  if(app.draft || app.drag)return arrange(list,cols);
  const keys=[];
  for(const w of list){
    const d=dimensions(w,cols);
    keys.push(w.id,d.x,d.y,d.width,d.height);
  }
  const last=panelLayouts.get(app);
  if(last && last.cols===cols && keys.length===last.keys.length &&
     keys.every((v,i)=>Object.is(v,last.keys[i])))return last.placed;
  const placed=arrange(list,cols);
  panelLayouts.set(app,{keys,cols,placed});
  return placed;
}

// Keep templates only for single-source tiles with no secondary subscriptions,
// camera, control state machine or history. Complex cards always run the full
// renderer. The original HTML comparison still decides whether to touch a node.
const panelTiles=new WeakMap();
const panelSingle=new Set(["light","cover","input_boolean","button","input_button","number",
  "input_number","select","input_select","scene","script","lock","climate","water_heater"]);
function panelTile(app,w,i){
  const render=()=>app.tile(w,false,i);
  if(app.draft || app.drag || app.h.formatEntityState || w.equipment ||
     w.entities.length!==1 || w.mode==="full" || w.inspect)return render();
  const id=w.entities[0].id, type=app.displayType(id);
  if(!panelSingle.has(type) || type!==domainOf(id) || cardKind(app,id)!==type)return render();
  const state=app.h.states[id];
  if(!state)return render();
  const key=JSON.stringify([app.h.user?.id,w,i,app.placed.get(w.id),app.room,app.roomName(w.room),
    app.offline,app.pending.has(id),app.plants.heat?.links.dhw,app.uid,state.state,state.attributes]);
  const last=panelTiles.get(w);
  if(last?.key===key){
    // SVG fragment IDs in the tiles after this one must remain unique.
    app.uid=last.next;
    return last.html;
  }
  const html=render();
  panelTiles.set(w,{key,next:app.uid,html});
  return html;
}

// New dialogs have an empty detail container. Parse once in its final location.
// For an already open dialog keep focus, controls, animation nodes and details.
// Reconcile again after local input or changes made by a component itself.
const panelDetails=new WeakMap();
function panelPatch(root,html,slot=null){
  if(slot!==null || !(root.classList?.contains("inspect") || root.classList?.contains("plant-details")))
    return patchHTML(root,html,slot);
  let entry=panelDetails.get(root);
  if(!entry){
    const dirty=()=>{entry.html=null};
    entry={html:null,observer:new MutationObserver(dirty)};
    panelDetails.set(root,entry);
    root.addEventListener("input",dirty,true);
    root.addEventListener("change",dirty,true);
  }
  if(entry.html===html && !entry.observer.takeRecords().length)return;
  entry.observer.disconnect();
  entry.html=null;
  if(root.firstChild)patchHTML(root,html);
  else root.innerHTML=html;
  entry.html=html;
  entry.observer.observe(root,{childList:true,subtree:true,characterData:true,attributes:true});
}

// Skip an identical application of appearance variables. Continue deriving the
// complete UI model each time. The settings iframe has its own live theme hook.
const panelStyles=new WeakMap();
function panelStyled(app,inputs){
  if(app.sheet.querySelector("iframe[data-updates]")){
    panelStyles.delete(app.page);
    return false;
  }
  const prev=panelStyles.get(app.page);
  if(prev && inputs.every((x,i)=>x===prev[i]))return true;
  panelStyles.set(app.page,inputs);
  return false;
}
