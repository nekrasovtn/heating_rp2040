// Used on the address page and in an isolated JS world on the chosen HA origin.
(()=>{
  function ready(){
    const host=document.createElement("div");
    host.setAttribute("popover","manual");
    host.style.cssText="inset:auto 0 0;width:100%;padding:0;margin:0;border:none;background:#14202bf7;box-shadow:0 -8px 36px #08112255";
    document.body.append(host);
    const root=host.attachShadow({mode:"closed"});
    const back=document.createElement("button");
    let field,shift=false,layout=0;
    if(location.pathname!=="/"){
      back.textContent="‹ Назад";
      back.style.cssText="position:fixed;top:10px;left:10px;z-index:2147483647;border:1px solid #ffffff20;background:#243342;color:white;font:16px system-ui;padding:10px 18px;border-radius:14px";
      back.onclick=()=>location.hash="moy-cancel";
      document.body.append(back);
    }
    function close(){
      if(host.matches(":popover-open"))host.hidePopover();
      field=null;
    }
    function paint(){
      const letters=[["qwertyuiop","asdfghjkl","zxcvbnm"],["йцукенгшщзхъ","фывапролджэ","ячсмитьбюё"],
                     ["!@#$%^&*()","_+-=[]{}<>","~" + String.fromCharCode(96) + "|\\;\"'?,"]];
      root.innerHTML="<style>div{display:flex;gap:5px;margin:6px;justify-content:center}button{border:none;font:500 clamp(15px,3vh,21px) system-ui;background:#2c4052;color:white;flex:1;min-width:0;padding:0;border-radius:10px;height:clamp(32px,6.8vh,54px)}button:active{background:#52708b}.wide{flex:2}.ok{background:#ffaf82;color:#302424;flex:2}</style>";
      for(const row of ["1234567890",...letters[layout],["⇧",layout===1?"EN":"РУ",layout===2?"abc":"#+=",".",":","/","-","Пробел","⌫","Готово"]]){
        const line=document.createElement("div");
        for(const letter of row){
          const value=shift&&letter.length===1?letter.toUpperCase():letter;
          const btn=document.createElement("button");
          btn.textContent=value;
          btn.className=value==="Готово"?"ok":value==="Пробел"?"wide":"";
          btn.onpointerdown=e=>{
            e.preventDefault();
            if(!field?.isConnected){close();return}
            if(value==="Готово"){field.blur();close();return}
            if(value==="⇧")shift=!shift;
            else if(["РУ","EN","#+=","abc"].includes(value))layout=value==="РУ"?1:value==="#+="?2:0;
            else{
              if(value==="⌫")document.execCommand("delete");
              else document.execCommand("insertText",false,value==="Пробел"?" ":value);
              if(!shift)return;
              shift=false;
            }
            paint();
          };
          line.append(btn);
        }
        root.append(line);
      }
    }
    function focus(f){
      if(!f?.matches?.("input:not([type]),input:is([type=text],[type=search],[type=email],[type=number],[type=tel],[type=password],[type=url]),textarea") || f.disabled||f.readOnly)return;
      field=f; paint();
      if(!host.matches(":popover-open"))host.showPopover();
      f.scrollIntoView({block:"center"});
      const overlap=f.getBoundingClientRect().bottom-host.getBoundingClientRect().top+10;
      if(overlap>0)window.scrollBy(0,overlap);
    }
    document.addEventListener("focusin",e=>focus(e.composedPath()[0]),true);
    document.addEventListener("click",e=>{
      const node=e.composedPath()[0];
      if(node!==field && node.matches?.("input,textarea"))focus(node);
    },true);
    document.addEventListener("pointerdown",e=>{
      if(!e.composedPath().includes(host)&&!e.composedPath().includes(field))close();
    },true);
    let active=document.activeElement;
    while(active?.shadowRoot?.activeElement)active=active.shadowRoot.activeElement;
    focus(active);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ready);else ready();
})();
