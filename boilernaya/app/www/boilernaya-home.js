// Compatibility entry for the original dashboard. The independent app has its own entry and storage.
class DashboardHost extends DomApplication {
  getCardSize(){return 12;}
  set hass(snapshot){this.model=snapshot;}
  setConfig(config){
    this.configure({...config,linked:standaloneInstalled});
    if(standaloneInstalled && this.h && !this.houseReady)void this.loadHouse();
  }
  async persist(layout){
    if(standaloneInstalled)return super.persist(layout);
    const url_path=this.cfg.dashboard;
    const config=await this.h.callWS({type:"lovelace/config",url_path,force:true});
    const card=config.views.flatMap(v=>v.cards||[]).find(c=>c.type==="custom:boilernaya-home" && c.dashboard===url_path);
    if(!card)throw new Error("Панель обзора недоступна для редактирования.");
    this.checkVersion(card.layout);
    card.layout=layout;
    await this.h.callWS({type:"lovelace/config/save",url_path,config});
  }
}
if(!customElements.get("boilernaya-home")){
  // Lovelace does not load the standalone index.html with its Inter font.
  // Register a private family, downloaded only when the Li 9 card uses it.
  if(document.fonts && window.FontFace)document.fonts.add(new FontFace(
    "BoilernayaLi9",'url("/local/boilernaya/dom/inter.woff2") format("woff2")',
    {weight:"100 900",display:"swap"}
  ));
  customElements.define("boilernaya-home",DashboardHost);
}
