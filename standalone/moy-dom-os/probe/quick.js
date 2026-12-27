// Installed only inside the reviewed Wayland dashboard. All device actions
// keep the application's original click/change handlers.
function panelResponse(app) {
  const {sheet, main, page, dock, shadowRoot:root}=app;
  const style=document.createElement("style");
  style.textContent=`
    .native .grid[data-browse] article,.native dialog{touch-action:manipulation}
    .native [data-moy-press]{outline:2px solid color-mix(in srgb,var(--pop) 70%,transparent);outline-offset:-3px}
    .native dialog[popover]:popover-open::backdrop{pointer-events:none}
  `;
  root.append(style);

  // Give feedback at contact. Never run a command on pointerdown or pointerup.
  let press,keyboardClick=false;
  function clearPress(){
    press?.removeAttribute("data-moy-press");
    press=null;
  }
  page.addEventListener("pointerdown",e=>{
    clearPress();
    if(!e.isPrimary || e.button || app.draft || e.target.closest("input,textarea,select,[data-handle]"))return;
    const button=e.target.closest("button");
    press=button ? (button.disabled ? null : button) : e.target.closest(".grid[data-browse] .device");
    press?.setAttribute("data-moy-press","");
  },{capture:true,passive:true});
  for(const name of ["pointerup","pointercancel","lostpointercapture","pointerleave"])
    page.addEventListener(name,clearPress,{capture:name!=="pointerleave",passive:true});
  page.addEventListener("click",e=>{
    clearPress();
    keyboardClick=e.detail===0;
    if(keyboardClick)setTimeout(()=>{keyboardClick=false;},0);
  },true);

  if(!sheet.showPopover || !sheet.hidePopover || !window.AbortController)return;
  const nativeShow=sheet.showModal.bind(sheet), nativeClose=sheet.close.bind(sheet);
  let release;
  // A manual top-layer sheet keeps the original dialog, ::backdrop, glass,
  // controls and animations. Isolate input locally instead of making every
  // animated SVG and tile inert for every open/close.
  sheet.showModal=function(){
    if(!app.isConnected || sheet.open || app.draft || keyboardClick ||
       !["device","equipment"].includes(app.modal))return nativeShow();
    const previous=root.activeElement, controller=new AbortController();
    const shield=document.createElement("div");
    shield.setAttribute("aria-hidden","true");
    shield.style.cssText="position:fixed;inset:0;z-index:2147483647;touch-action:none;pointer-events:auto";
    shield.addEventListener("wheel",e=>e.preventDefault(),{passive:false});
    const background=[main,dock].map(el=>[el,el.getAttribute("aria-hidden")]);
    const options={capture:true,signal:controller.signal};
    const focus=()=> (sheet.querySelector(".spread button:enabled")||sheet).focus({preventScroll:true});
    const cleanup=()=>{
      if(release!==cleanup)return;
      release=null;
      controller.abort();
      shield.remove();
      if(sheet.matches(":popover-open"))sheet.hidePopover();
      sheet.removeAttribute("popover");
      sheet.removeAttribute("aria-modal");
      for(const [el,old] of background){
        if(old===null)el.removeAttribute("aria-hidden");else el.setAttribute("aria-hidden",old);
      }
    };
    release=cleanup;
    try{
      document.body.append(shield);
      sheet.setAttribute("aria-modal","true");
      sheet.setAttribute("popover","manual");
      sheet.open=true;
      sheet.showPopover();
      if(!sheet.matches(":popover-open"))throw Error("No top layer");
      focus();
      for(const [el] of background)el.setAttribute("aria-hidden","true");
    }catch{
      cleanup(); sheet.open=false;
      return nativeShow();
    }

    // The existing Wayland outside-tap handler receives shield touches. Scroll,
    // a second finger, a cancelled gesture or a keyboard tap must not dismiss.
    const belongs=event=>event.composedPath().some(el=>el===sheet || el.matches?.(":popover-open"));
    window.addEventListener("focusin",event=>{
      if(!belongs(event))focus();
    },options);
    window.addEventListener("click",event=>{
      if(!belongs(event)){event.preventDefault();event.stopImmediatePropagation();}
    },options);
    window.addEventListener("keydown",event=>{
      if(event.defaultPrevented)return;
      if(event.key==="Escape"){
        event.preventDefault(); event.stopPropagation();
        if(!event.repeat)app.dismiss();
        return;
      }
      if(event.key!=="Tab")return;
      const controls=[...sheet.querySelectorAll("button,input,select,textarea,a[href],summary,iframe,[tabindex]")]
        .filter(el=>el.tabIndex>=0 && !el.disabled && el.getClientRects().length);
      const current=root.activeElement;
      if(!controls.includes(current) || current===(event.shiftKey?controls[0]:controls.at(-1))){
        event.preventDefault();
        (event.shiftKey?controls.at(-1):controls[0])?.focus();
      }
    },options);
    sheet.addEventListener("close",()=>{if(!sheet.open)cleanup();},{once:true,signal:controller.signal});
    sheet.addEventListener("toggle",()=>{
      if(!sheet.matches(":popover-open") && sheet.open)sheet.close();
    },{signal:controller.signal});
    cleanup.restore=()=>{if(previous?.isConnected)previous.focus({preventScroll:true});};
  };
  sheet.close=function(...args){
    const cleanup=release;
    cleanup?.();
    nativeClose(...args);
    cleanup?.restore?.();
  };
  app.panelRelease=()=>{clearPress();if(release)sheet.close();};
}
