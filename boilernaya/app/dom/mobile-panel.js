// Shares the HA panel views and controls. Navigation and styling stay local to this app.
class HomeSystems extends BoilernayaPanel {
  constructor(){
    super();
    this._page="";
    this.local={};
    const style=document.createElement("style");
    style.textContent=`
      :host{min-height:0;min-width:0;font:inherit;font-size:14px;line-height:1.4}
      .wrap{min-height:0;display:flex;flex-direction:column;background:none;--card:var(--paper)!important}
      .wrap .top{position:static;background:none;padding:0 0 12px;border:0;box-shadow:none;backdrop-filter:none}
      .top h1,.top>.ib,.top>.sp,.top:has(.chipsT:empty){display:none}
      .top .chipsT{display:flex;gap:6px;max-width:100%;overflow:auto;scrollbar-width:none;flex-wrap:nowrap}
      .chipsT .chip{font-size:11px;background:var(--chip);padding:4px 8px}
      .tabs{order:-1;width:100%;padding:0 0 12px;gap:16px}
      .tabs .tab{font-size:14px;border:0;box-shadow:none;border-radius:0;padding:6px 0 8px;background:none;border-bottom:2px solid transparent}
      .tabs .on{color:var(--ink);border-color:var(--pop)}
      .pg{padding:0;width:100%}
      .wrap .card,.wrap .tile{border-radius:calc(var(--radius) * .83);background-color:var(--paper);box-shadow:var(--shade)}
      .grid{gap:10px}.g-hero .tile{padding:12px}.wrap .sec{font-size:17px;font-weight:650;letter-spacing:-.03em;text-transform:none;color:var(--ink)}
      .cm{padding:12px;z-index:40}
      :host([data-detail]) :is(.wrap>.top,.tabs){display:none}
      :host([data-detail]) .pg{padding:0}
      @media(max-width:430px){.grid:not(.g-hero){grid-template-columns:minmax(0,1fr)}.vc{gap:10px}.card{padding:14px}.g-hero .val{font-size:20px}}
    `;
    this.shadowRoot.append(style);
  }
  bind(app){
    const kind=this.dataset.kind,cfg=app.plantConfig;
    const detail=this.dataset.detail;
    const changed=this.detail!==detail || this.kind!==kind || this.owner!==app.h.user?.id || this.config!==cfg;
    if(changed){
      this._resetForecast();
      this._chart=null;
      this.detail=detail;
      this._page=PAGES[kind].some(([id])=>id===detail)?detail:PAGES[kind][0][0];
      this._pend={};
      this._unlocked=0;
      this._panel={config:{kind}};
      this.config=cfg;
      this.owner=app.h.user?.id;
      this._hist=new History();
    }
    const ui={...cfg.ui,...app.ui,...this.local,bg:"plain",bg_image:null};
    this._cfg={...cfg,ui};
    this._hass={states:app.h.states,themes:app.h.themes, user:app.h.user,callWS:msg=>app.h.callWS(msg),
      connection:app.h.connection && {subscribeMessage:async(callback,request)=>{
        const token=this.forecastKey;
        const stop=await app.h.connection.subscribeMessage(msg=>{
          if(this.isConnected && this.forecastKey===token)callback(msg);
        },request);
        if(!this.isConnected || this.forecastKey!==token)stop();
        else this.stopForecast=stop;
      }},
      callService:async(...args)=>{
        if(app.offline || this.owner!==app.h.user?.id)return app.note("Нет связи с домом");
        try{return await app.h.callService(...args);}catch(e){app.note(e.message||"Не удалось выполнить команду");}
      }};
    this.allowed=new Set(PAGES[kind].filter(([id])=>androidPlant.allows(app,id)).map(([id])=>id));
    if(!this.allowed.has(this._page))this._page=PAGES[kind][0][0];
    this.inert=!!app.offline;
    if(changed || !this._ctx){
      this._render();
      const tabs=this._root.querySelector(".tabs");
      if(tabs)tabs.scrollLeft=0;
    }
    else this._queue();
  }
  _render(){
    if(!this.isConnected || !this._hass)return;
    this._hist.want.clear();
    super._render();
    for(const tab of this.shadowRoot.querySelectorAll(".tabs [data-page]")){
      if(!this.allowed.has(tab.dataset.page))tab.remove();
    }
  }
  _go(page){
    if(!this.allowed.has(page))return;
    if(this.detail && PAGES[this.kind].some(([id])=>id===page)){
      this.dispatchEvent(new CustomEvent("plant-open",{detail:page,bubbles:true,composed:true}));
      return;
    }
    this._page=page;
    this._render();
    const tab=this._root.querySelector(".tab.on");
    if(tab)tab.parentElement.scrollLeft=tab.offsetLeft-14;
    this.closest(".inner")?.scrollIntoView({block:"start"});
  }
  _saveUi(patch){
    Object.assign(this.local,patch);
    Object.assign(this._cfg.ui,patch);
    this._render();
  }
  back(){
    if(this._chart)this._closeChart();
    else if(this.detail)return false;
    else if(this._page!==PAGES[this.kind][0][0])this._go(PAGES[this.kind][0][0]);
    else return false;
    return true;
  }
  _resetForecast(){
    this.forecastKey={};
    this.stopForecast?.();
    this.stopForecast=null;
    this._fcSub=false;
    this._fc=[];
  }
  disconnectedCallback(){
    this._resetForecast();
    super.disconnectedCallback();
    clearTimeout(this._raf);this._raf=null;
  }
}
HomeSystems.pages=PAGES;
HomeSystems.curves={linePath,thin,chartSummary,recorderBatch};
if(!customElements.get("dom-home-systems"))customElements.define("dom-home-systems",HomeSystems);
