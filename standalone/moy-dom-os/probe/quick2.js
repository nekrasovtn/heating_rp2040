// The Wayland stylesheet arrives after the dashboard upgrade. Narrow only
// the modal pause. Leave the existing swipe, sky and canvas rules intact.
function panelImmediate({main,sheet,shadowRoot:root}) {
  if(!main.getAnimations || !window.CSSAnimation)return;
  const held=new Map();
  let frame=0;
  function forget({target}){held.delete(target);}
  function hold(animations){
    for(const a of animations){
      if(!(a instanceof CSSAnimation) || held.has(a) || !a.playbackRate || a.playState==="idle")continue;
      // pause()/play() would take control away from CSS animation-play-state
      // when the user next scrolls. A temporary rate leaves that state alone.
      held.set(a,a.playbackRate);
      a.playbackRate=0;
      a.addEventListener("cancel",forget,{once:true});
    }
  }
  function sync(){
    cancelAnimationFrame(frame);
    if(sheet.open){
      // No forced style query in the click handler. Allow the first paint
      // before freezing CSS motion in the background, never in the sheet.
      frame=requestAnimationFrame(()=>{
        frame=requestAnimationFrame(()=>{
          if(sheet.open)hold(main.getAnimations({subtree:true}));
        });
      });
    }else{
      for(const [a,rate] of held){
        a.removeEventListener("cancel",forget);
        if(!a.playbackRate)a.playbackRate=rate;
      }
      held.clear();
    }
  }
  function install(){
    const css=root.getElementById("moy-native-glass")?.sheet;
    if(!css)return false;
    for(const [index,rule] of Array.from(css.cssRules).entries()){
      if(rule.selectorText!==".native .inner.in-scroll, .native .inner.in-scroll *" ||
         rule.style.length!==1 || rule.style.getPropertyValue("animation-play-state")!=="paused")continue;
      css.deleteRule(index);
      new MutationObserver(sync).observe(sheet,{attributeFilter:["open"]});
      main.addEventListener("animationstart",e=>{
        if(sheet.open)hold(e.target.getAnimations());
      },true);
      if(sheet.open)sync();
      break;
    }
    return true;
  }
  if(!install()){
    const watch=new MutationObserver(()=>{if(install())watch.disconnect();});
    watch.observe(root,{childList:true});
  }
}
