// The native host sends a channel only to the packaged main document.
if(document.documentElement.hasAttribute("data-vault")){
  window.domSession=new Promise(resolve=>{
    function receive(event){
      if(typeof event.data!=="string" || !event.data.startsWith("dom-session:") || event.ports.length!==1)return;
      window.removeEventListener("message",receive);
      let value=event.data.slice(12);
      const port=event.ports[0];
      localStorage.removeItem("boilernaya.dom.session");
      const pending=new Map();
      let id=0;
      port.onmessage=e=>{
        const reply=JSON.parse(e.data);
        pending.get(reply.id)?.(reply);
      };
      const mail=(action,data)=>new Promise((done,fail)=>{
        const number=++id;
        const timer=setTimeout(()=>{pending.delete(number);fail(new Error("Телефон не ответил. Повторите попытку."));},action==="permission"?90000:6000);
        pending.set(number,reply=>{clearTimeout(timer);pending.delete(number);if(reply.stale)fail(new Error("Сеанс изменился. Откройте дом заново."));else done(reply);});
        port.postMessage("dom-mail:"+JSON.stringify({id:number,action,data}));
      });
      resolve({mail,read:()=>value,save:raw=>{value=raw;port.postMessage(raw);}});
    }
    window.addEventListener("message",receive);
  });
}
