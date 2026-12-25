// The native host sends a channel only to the packaged main document.
if(document.documentElement.hasAttribute("data-vault")){
  window.domSession=new Promise(resolve=>{
    function receive(event){
      if(typeof event.data!=="string" || !event.data.startsWith("dom-session:") || event.ports.length!==1)return;
      window.removeEventListener("message",receive);
      let value=event.data.slice(12);
      const port=event.ports[0];
      localStorage.removeItem("boilernaya.dom.session");
      resolve({read:()=>value,save:raw=>{value=raw;port.postMessage(raw);}});
    }
    window.addEventListener("message",receive);
  });
}
