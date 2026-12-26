// Device-only presentation state. The APK supplies all cards, dialogs, styles and scenes.
(() => {
  const page=document.documentElement.dataset;
  const dark=matchMedia("(prefers-color-scheme: dark)");
  window.moyTheme=mode=>{
    page.display=mode;
    page.dark=String(mode==="dark" || mode==="auto" && dark.matches);
    const app=document.querySelector("dom-application");
    if(app?.h?.user){app.appearance(app.draft||app.getLayout());app.render();}
  };
  window.moyTheme(localStorage.getItem("panel.theme")||"auto");
  page.household=localStorage.getItem("panel.people")||"3,1";
  dark.onchange=()=>{if(page.display==="auto")window.moyTheme("auto");};
})();

// A small touch keyboard only for editable fields. Keep the controls in the APK's shadow tree intact.
document.addEventListener("DOMContentLoaded",()=>{
  const keys=document.createElement("section");
  keys.popover="manual";
  keys.style.cssText="margin:0;inset:auto 0 0;padding:7px;border:0;background:#19232ef5;color:white;width:100%;box-sizing:border-box;box-shadow:0 -4px 26px #0003";
  document.body.append(keys);
  let field=null,ru=true,shift=false;
  const close=()=>{if(keys.matches(":popover-open"))keys.hidePopover();field=null;};
  const paint=()=>{
    keys.replaceChildren();
    const rows=["1234567890",...(ru?["йцукенгшщзхъ","фывапролджэ","ячсмитьбюё"]:["qwertyuiop","asdfghjkl","zxcvbnm"]),["⇧",ru?"EN":"РУ","-",".",",","Пробел","⌫","Готово"]];
    for(const row of rows){
      const line=document.createElement("div");
      line.style.cssText="display:flex;justify-content:center;gap:4px;margin:4px";
      for(const token of row){
        const value=shift&&token.length===1?token.toUpperCase():token;
        const key=document.createElement("button");
        key.type="button";key.textContent=value;
        key.style.cssText="border-radius:8px;background:#314252;color:white;margin:0;padding:0 2px;height:clamp(29px,6.6vh,52px);font:500 16px Dom,system-ui;flex:"+(value==="Пробел"?4:value==="Готово"?2:1);
        key.onpointerdown=e=>{
          e.preventDefault();
          if(!field?.isConnected){close();return;}
          if(value==="Готово"){field.blur();close();return;}
          if(value==="⇧"){shift=!shift;paint();return;}
          if(value==="EN"||value==="РУ"){ru=!ru;paint();return;}
          if(value==="⌫")document.execCommand("delete");
          else document.execCommand("insertText",false,value==="Пробел"?" ":value);
        };
        line.append(key);
      }
      keys.append(line);
    }
  };
  document.addEventListener("focusin",event=>{
    const f=event.composedPath()[0];
    if(!f?.matches?.("input:not([type]),input[type=text],input[type=search],input[type=number],textarea")||f.readOnly||f.disabled)return;
    field=f;paint();
    if(!keys.matches(":popover-open"))keys.showPopover();
    field.scrollIntoView({block:"center"});
  },true);
  document.addEventListener("pointerdown",e=>{
    if(!e.composedPath().includes(keys)&&!e.composedPath().includes(field))close();
  },true);
  document.addEventListener("close",close,true);
});
