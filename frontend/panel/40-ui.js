/* ================================================================== стили */
const STYLE = `
:host{display:block;min-height:100vh;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
*{box-sizing:border-box}
.wrap{--glass2:color-mix(in srgb,var(--solid) 62%,transparent);min-height:100vh;background:var(--bgimg);background-attachment:fixed;color:var(--ink)}
.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;padding:12px 20px;backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px);background:color-mix(in srgb,var(--bg) 55%,transparent);border-bottom:1px solid var(--line)}
.top h1{font-size:19px;margin:0;font-weight:750;letter-spacing:-.01em}
.top .sp{flex:1}
.ib{width:38px;height:38px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);display:grid;place-items:center;cursor:pointer;transition:background .2s,transform .15s}
.ib:hover{background:var(--chip)}.ib:active{transform:scale(.95)}
.chipsT{display:flex;gap:6px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--chip);font-size:12.5px;color:var(--muted);white-space:nowrap}
.chip b{color:var(--ink);font-weight:650}.chip .d{width:7px;height:7px;border-radius:50%;background:var(--muted)}
.chip.ok .d{background:var(--ok)}.chip.bad{background:color-mix(in srgb,var(--bad) 14%,transparent);color:var(--bad)}.chip.bad .d{background:var(--bad)}
.chip.heat .d{background:var(--heat)}.chip.cold .d{background:var(--cold)}
.tabs{display:flex;gap:4px;padding:10px 20px 0;overflow-x:auto;scrollbar-width:none;max-width:1320px;margin:0 auto;position:relative}
.tabs::-webkit-scrollbar{display:none}
.tab{border:1px solid transparent;background:transparent;color:var(--muted);font:inherit;font-weight:650;padding:8px 14px;border-radius:12px;cursor:pointer;white-space:nowrap;transition:color .2s,background .25s,border-color .25s}
.tab:hover{color:var(--ink)}
.tab.on{background:var(--card);color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.05);border-color:var(--line)}
main{max-width:1320px;margin:0 auto;padding:14px 20px 60px}
.pg{animation:pgin .32s cubic-bezier(.2,.7,.2,1) both}
@keyframes pgin{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.anim-soft .pg{animation-duration:.18s}.anim-soft .pg{animation-name:pgfade}@keyframes pgfade{from{opacity:0}}
.anim-off *,.anim-off *:before,.anim-off *:after{animation:none!important;transition:none!important}
.grid{display:grid;gap:14px}
.g-hero{grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}
.g-overview{grid-template-columns:repeat(3,minmax(0,1fr))}
@media(min-width:1350px){.g-overview{grid-template-columns:repeat(6,minmax(0,1fr))}}
.g-hero .val{overflow-wrap:anywhere}
.g-z{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.g-2{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
.g-3{grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:16px;backdrop-filter:blur(var(--blur)) saturate(1.15);-webkit-backdrop-filter:blur(var(--blur)) saturate(1.15);box-shadow:0 1px 2px rgba(0,0,0,.03),0 8px 24px -16px rgba(0,0,0,.18);transition:border-color .4s,box-shadow .3s,transform .2s}
.card h3{margin:0 0 10px;font-size:14px;font-weight:700;display:flex;align-items:center;gap:8px}
.card h3 .muted{font-weight:500}.card h3 .sp{flex:1}
.click{cursor:pointer}.click:hover{box-shadow:0 1px 2px rgba(0,0,0,.04),0 12px 28px -14px rgba(0,0,0,.25)}
.click:active{transform:scale(.99)}
.sec{margin:22px 0 10px;font-size:12.5px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.07em}
.sec:first-child{margin-top:4px}
.muted{color:var(--muted)}
.tile{display:flex;flex-direction:column;gap:2px;padding:14px 14px 10px;position:relative;overflow:hidden}
.tile .lbl{display:flex;align-items:center;gap:7px;color:var(--muted);font-size:12.5px;font-weight:600}
.tile .lbl .i{width:16px;height:16px}
.tile .val{font-size:24px;font-weight:780;letter-spacing:-.02em;line-height:1.15}
.tile .val small{font-size:13px;font-weight:600;color:var(--muted);margin-left:3px}
.tile .sub{font-size:12px;color:var(--muted);min-height:16px}
.tile .spark{width:100%;height:38px;display:block;margin-top:6px}
.tile.hot .val{color:var(--heat)}.tile.cold .val{color:var(--cold)}.tile.alarm{border-color:color-mix(in srgb,var(--bad) 45%,var(--line))}
.zc{padding:14px;display:flex;flex-direction:column;gap:8px}
.zc.on{border-color:color-mix(in srgb,var(--heat) 45%,var(--line))}
.zc.off{opacity:.62}
.zt{display:flex;align-items:center;gap:8px}.zt b{font-size:15px}.zt .sp{flex:1}
.badge{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--chip);color:var(--muted);white-space:nowrap;transition:background .4s,color .4s}
.badge.on{background:color-mix(in srgb,var(--heat) 16%,transparent);color:var(--heat)}
.badge.cold{background:color-mix(in srgb,var(--cold) 16%,transparent);color:var(--cold)}
.badge.bad{background:color-mix(in srgb,var(--bad) 15%,transparent);color:var(--bad)}
.badge.ok{background:color-mix(in srgb,var(--ok) 15%,transparent);color:var(--ok)}
.badge.warn{background:color-mix(in srgb,var(--warn) 18%,transparent);color:color-mix(in srgb,var(--warn) 80%,var(--ink))}
.zm{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}.zm .zn{min-width:0}.zm .zd{font-size:12px;margin-top:3px;white-space:nowrap}.zm .stepper{flex:0 0 auto;margin-left:auto}
.zm .now{font-size:34px;font-weight:800;letter-spacing:-.03em;line-height:1}
.zm .now small{font-size:16px;color:var(--muted);font-weight:600}
.zm .sp{flex:1}
.stepper{display:flex;align-items:center;gap:4px;background:var(--chip);border-radius:14px;padding:3px}
.stepper button{width:32px;height:32px;border:0;border-radius:11px;background:var(--glass2);color:var(--ink);cursor:pointer;display:grid;place-items:center;transition:transform .12s,background .2s}
.stepper button:hover{background:color-mix(in srgb,var(--accent) 12%,var(--solid))}
.stepper button:active{transform:scale(.9)}
.stepper button .i{width:16px;height:16px}
.stepper .sv{min-width:50px;text-align:center;font-weight:750;font-size:15px;transition:color .3s}
.stepper .sv.pend{color:var(--accent)}
.spark{width:100%;display:block}
.chartable{cursor:zoom-in;border-radius:8px;transition:background .2s}.chartable:hover{background:color-mix(in srgb,var(--chip) 60%,transparent)}
.zfoot{display:flex;gap:10px;font-size:12px;color:var(--muted);flex-wrap:wrap}
.bar{height:4px;border-radius:9px;background:var(--line);overflow:hidden}.bar i{display:block;height:100%;background:var(--heat);border-radius:9px;transition:width .6s}
.bar.big{height:8px}
.banner{display:flex;gap:12px;align-items:flex-start;padding:12px 16px;border-radius:16px;background:color-mix(in srgb,var(--bad) 12%,var(--card));border:1px solid color-mix(in srgb,var(--bad) 35%,transparent);margin-bottom:14px}
.banner .i{color:var(--bad)}.banner.info{background:color-mix(in srgb,var(--warn) 12%,var(--card));border-color:color-mix(in srgb,var(--warn) 35%,transparent)}.banner.info .i{color:var(--warn)}
.vstat{margin-bottom:14px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}.vstat .vs{display:flex;align-items:center;gap:10px}
.rng{display:flex;align-items:center;gap:10px;font-size:12px}.rng input{flex:1;min-width:0}
.schcard{padding:10px}.schcard.cmp>svg{display:block;max-width:500px;margin:0 auto}
.rows .r{display:flex;align-items:center;gap:12px;padding:10px 2px;border-bottom:1px solid var(--line)}
.rows .r:last-child{border-bottom:0}.rows .r .k{flex:1;min-width:0}.rows .r .k small{display:block;color:var(--muted);font-size:12px}
.rows .r .v{font-weight:650;text-align:right}
input[type=range]{accent-color:var(--accent)}
select,input[type=time],input[type=number]{font:inherit;color:var(--ink);background:var(--glass2);border:1px solid var(--line);border-radius:10px;padding:6px 9px}
.tg{position:relative;width:44px;height:26px;flex:none;display:inline-block}.tg input{opacity:0;width:0;height:0}
.tg i{position:absolute;inset:0;background:color-mix(in srgb,var(--muted) 35%,transparent);border-radius:999px;transition:.25s;cursor:pointer}
.tg i:before{content:"";position:absolute;width:20px;height:20px;left:3px;top:3px;background:#fff;border-radius:50%;transition:.25s cubic-bezier(.3,.7,.3,1.3);box-shadow:0 1px 2px rgba(0,0,0,.2)}
.tg input:checked+i{background:var(--accent)}.tg input:checked+i:before{transform:translateX(18px)}
.tg input:disabled+i{opacity:.5;cursor:default}
.btn{font:inherit;font-weight:650;border:1px solid var(--line);background:var(--glass2);color:var(--ink);border-radius:12px;padding:7px 14px;cursor:pointer;transition:background .2s,transform .12s;display:inline-flex;align-items:center;gap:6px}
.btn:hover{background:color-mix(in srgb,var(--accent) 10%,var(--solid))}.btn:active{transform:scale(.97)}
.btn.pri{background:var(--accent);color:#fff;border-color:transparent}.btn.pri:hover{background:color-mix(in srgb,var(--accent) 88%,#000)}
.btn.warn{color:var(--bad)}
.btn:disabled{opacity:.5;cursor:default}
.btn .i{width:16px;height:16px}
.pills{display:flex;gap:6px;flex-wrap:wrap}
.pill{font:inherit;font-size:12.5px;font-weight:650;border:1px solid var(--line);background:var(--glass2);color:var(--ink);border-radius:999px;padding:5px 12px;cursor:pointer;transition:background .2s,color .2s,border-color .2s}
.pill.on{background:var(--accent);border-color:transparent;color:#fff}
.lockbar{display:flex;align-items:center;gap:12px;padding:12px 16px;margin-bottom:14px}.lockbar .sp{flex:1}
.ov{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.18);display:flex;justify-content:flex-end;animation:ovin .2s both}
@keyframes ovin{from{background:rgba(0,0,0,0)}}
.drawer{width:min(440px,100%);height:100%;overflow:auto;background:var(--card);backdrop-filter:blur(calc(var(--blur) + 14px)) saturate(1.2);-webkit-backdrop-filter:blur(calc(var(--blur) + 14px)) saturate(1.2);border-left:1px solid var(--line);padding:18px 18px 40px;box-shadow:-10px 0 40px rgba(0,0,0,.12);animation:drin .3s cubic-bezier(.2,.7,.2,1) both}
@keyframes drin{from{transform:translateX(40px);opacity:0}}
.drawer h2{margin:0 0 4px;font-size:18px;display:flex;align-items:center}.drawer h2 .sp{flex:1}
.opt{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:8px 0 6px}
.opt.o3{grid-template-columns:repeat(3,1fr)}
.sw{border:2px solid var(--line);border-radius:16px;overflow:hidden;cursor:pointer;background:var(--glass2);transition:border-color .2s,transform .15s}
.sw:hover{transform:translateY(-1px)}.sw.on{border-color:var(--accent)}
.sw .pv{height:64px;position:relative}
.sw .pv i{position:absolute;left:10px;right:10px;bottom:10px;height:20px;border-radius:8px;background:var(--card);border:1px solid var(--line)}
.sw span{display:block;padding:6px 10px;font-size:12.5px;font-weight:650}
button.sw{color:var(--ink);font:inherit;text-align:center;padding:8px;min-height:58px}
button.sw:disabled{opacity:.5;cursor:default;transform:none}
.dots{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}
.dot{width:34px;height:34px;border-radius:50%;border:3px solid var(--solid);box-shadow:0 0 0 1px var(--line);cursor:pointer;transition:transform .15s,box-shadow .2s;position:relative}
.dot.on{box-shadow:0 0 0 2px var(--ink)}.dot:hover{transform:scale(1.08)}
.dot.theme{background:conic-gradient(var(--accent) 0 50%,var(--chip) 50%)}
.pal{display:flex;height:18px;border-radius:6px;overflow:hidden;margin:8px 10px 0}.pal i{flex:1}
.empty{padding:40px;text-align:center;color:var(--muted)}
/* увеличенный график */
.cm{position:fixed;inset:0;z-index:30;background:rgba(0,0,0,.2);display:grid;place-items:center;padding:16px;animation:ovin .22s both}
.cmc{width:min(980px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--card);backdrop-filter:blur(calc(var(--blur) + 14px)) saturate(1.2);-webkit-backdrop-filter:blur(calc(var(--blur) + 14px)) saturate(1.2);border:1px solid var(--line);border-radius:24px;padding:18px 18px 14px;box-shadow:0 30px 80px -30px rgba(0,0,0,.45);transform-origin:top left}
.cmh{display:flex;align-items:flex-start;gap:12px;margin-bottom:8px}.cmh .sp{flex:1}
.cmh .t{font-size:13px;color:var(--muted);font-weight:650}.cmh .v{font-size:30px;font-weight:800;letter-spacing:-.02em}
.cmb{position:relative}
.cmb svg.big{width:100%;height:auto;display:block;touch-action:pan-y}
.cmb .gl{stroke:var(--line);stroke-width:1}.cmb .ax{font-size:11px;fill:var(--muted)}
.cmb{transition:opacity .2s}.cmb.busy{opacity:.45}
.cmb .line{animation:drawln .7s ease-out both}.cmb .area{animation:ovin .6s both;animation-name:fadein}
@keyframes drawln{from{stroke-dasharray:3000;stroke-dashoffset:3000}to{stroke-dasharray:3000;stroke-dashoffset:0}}
@keyframes fadein{from{opacity:0}}
.tip{position:absolute;left:0;top:0;pointer-events:none;background:color-mix(in srgb,var(--ink) 82%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:var(--solid);padding:6px 10px;border-radius:10px;font-size:12px;opacity:0;transition:opacity .15s;width:120px;text-align:center}
.tip b{display:block;font-size:14px}.tip span{opacity:.8}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-top:10px}
.stats div{background:var(--chip);border-radius:12px;padding:8px 12px}.stats small{display:block;color:var(--muted);font-size:11.5px;font-weight:650}.stats b{font-size:15px}

/* септик */
.sept{padding:10px 4px 8px;margin:0 -4px;border-radius:12px}
.sept+.sept{border-top:1px solid var(--line)}
.sept .sh{display:flex;align-items:flex-end;gap:10px}.sept .sh .sp{flex:1}.sept .sh .muted{font-size:11.5px;margin-top:1px}
.sept .sv{white-space:nowrap}.sept .sv b{font-size:20px;letter-spacing:-.02em}
.sbar{position:relative;height:10px;border-radius:9px;background:var(--line);margin-top:8px}
.sbar i{position:absolute;left:0;top:0;bottom:0;border-radius:9px;transition:width .8s}
.sbar em{position:absolute;top:-4px;bottom:-4px;width:3px;border-radius:2px;transform:translateX(-1.5px);box-shadow:0 0 0 2px var(--card-solid,var(--solid))}
.sbar em.w{background:var(--warn)}.sbar em.m{background:var(--bad)}
.slab{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:7px;font-size:11.5px;color:var(--muted)}
.slab span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.slab i{width:8px;height:8px;border-radius:3px;display:inline-block}.slab .dw{background:var(--warn)}.slab .dm{background:var(--bad)}
/* погода */
.wx{display:grid;grid-template-columns:170px 1fr;gap:12px;align-items:center}
.wx svg.art{width:170px;height:127px}
.wx .wt{font-size:40px;font-weight:800;letter-spacing:-.03em;line-height:1}
.wx .wd{color:var(--muted);margin:4px 0 10px;font-weight:600}
.fc{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line);text-align:center}
.fc div{display:flex;flex-direction:column;align-items:center;gap:2px}.fc small{color:var(--muted);font-size:11.5px}.fc b{font-size:14px}
.fc svg.art.mini{width:46px;height:34px}
.wx .wf{display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;color:var(--muted)}.wx .wf b{color:var(--ink)}
.art .cl{animation:cldrift 9s ease-in-out infinite alternate}.art .cl2{animation:cldrift 12s ease-in-out infinite alternate-reverse}
@keyframes cldrift{to{transform:translateX(10px)}}
.art .rays{transform-box:fill-box;transform-origin:center;animation:bnspin 40s linear infinite}
.art .rain{animation:rain 1.1s linear infinite}.art .rain:nth-child(2n){animation-delay:.35s}.art .rain:nth-child(3n){animation-delay:.7s}
@keyframes rain{0%{transform:translate(0,-6px);opacity:0}20%{opacity:.9}100%{transform:translate(-4px,26px);opacity:0}}
.art .snow{animation:snow 3.2s linear infinite}.art .snow:nth-child(2n){animation-delay:1s}.art .snow:nth-child(3n){animation-delay:2s}
@keyframes snow{0%{transform:translate(0,-6px);opacity:0}20%{opacity:.95}100%{transform:translate(6px,30px);opacity:0}}
.art .fog{animation:cldrift 6s ease-in-out infinite alternate}
.art .flash{animation:flash 4s infinite}@keyframes flash{0%,88%,100%{opacity:0}90%,94%{opacity:1}}
.art .tw{animation:tw 3s ease-in-out infinite}.art .tw:nth-child(2n){animation-delay:1.4s}@keyframes tw{50%{opacity:.2}}
.art .gust{stroke-dasharray:30 60;animation:gust 2.4s linear infinite}@keyframes gust{to{stroke-dashoffset:-90}}
@keyframes bnspin{to{transform:rotate(360deg)}}
/* бойлер */
.boil{display:grid;grid-template-columns:170px 1fr;gap:18px;align-items:center}
.boil svg{width:170px;height:250px}
.boil .bt{font-size:44px;font-weight:800;letter-spacing:-.03em;line-height:1}
.boil .bwave{animation:bnwave2 5s linear infinite}@keyframes bnwave2{to{transform:translateX(-56px)}}
.boil .bub{animation:bub2 3s ease-in infinite;opacity:0}.boil .bub:nth-child(2){animation-delay:1s}.boil .bub:nth-child(3){animation-delay:2s}
@keyframes bub2{0%{transform:translateY(0);opacity:0}20%{opacity:.7}100%{transform:translateY(-120px);opacity:0}}
/* клапан водоочистки */
.lcd{background:#1d2a22;border-radius:12px;padding:12px 14px;font:700 22px ui-monospace,Menlo,Consolas,monospace;color:#b9f5c8;letter-spacing:.08em;text-align:center;box-shadow:inset 0 2px 8px rgba(0,0,0,.4);min-height:52px;display:flex;align-items:center;justify-content:center;gap:10px}
.lcd small{font-size:11px;opacity:.7;letter-spacing:.04em}
.keys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}
.keys .btn{justify-content:center;padding:10px 6px;font-size:13px}
.ring{width:120px;height:120px}
.vc{display:grid;grid-template-columns:120px 1fr;gap:16px;align-items:center}
@media (max-width:700px){
  .top{padding:10px 12px}.tabs{padding:8px 12px 0}main{padding:12px 12px 60px}
  .g-hero{grid-template-columns:repeat(2,1fr)}.tile .val{font-size:21px}.top .chipsT{display:none}
  .card{border-radius:18px}.cmc{padding:14px 12px;border-radius:20px}.cmh .v{font-size:24px}
  .wx{grid-template-columns:110px 1fr}.wx svg.art{width:110px;height:84px}.wx .wt{font-size:32px}
  .boil{grid-template-columns:120px 1fr}.boil svg{width:120px;height:180px}.boil .bt{font-size:34px}
  .vc{grid-template-columns:96px 1fr}.ring{width:96px;height:96px}
}`;

/* ================================================================== погода: анимированная картинка */
const WX_RU = {"clear-night": "Ясно", cloudy: "Облачно", exceptional: "Непогода", fog: "Туман", hail: "Град", lightning: "Гроза",
  "lightning-rainy": "Гроза с дождём", partlycloudy: "Переменная облачность", pouring: "Ливень", rainy: "Дождь", snowy: "Снег",
  "snowy-rainy": "Мокрый снег", sunny: "Солнечно", windy: "Ветрено", "windy-variant": "Ветрено, облачно"};
function weatherArt(cond, night) {
  const cloud = (x, y, s, cls, op = 1) => `<g class="${cls}" opacity="${op}"><path transform="translate(${x},${y}) scale(${s})" d="M14 40h44a14 14 0 0 0 2-27.9A20 20 0 0 0 22 16 12 12 0 0 0 14 40Z" fill="color-mix(in srgb,var(--muted) 30%,var(--solid))" stroke="color-mix(in srgb,var(--ink) 10%,transparent)"/></g>`;
  const sun = (x, y, r) => `<g><g class="rays" stroke="var(--warn)" stroke-width="2.5" stroke-linecap="round" opacity=".8">${[...Array(8)].map((_, i) => { const a = i * Math.PI / 4; return `<line x1="${x + Math.cos(a) * (r + 6)}" y1="${y + Math.sin(a) * (r + 6)}" x2="${x + Math.cos(a) * (r + 12)}" y2="${y + Math.sin(a) * (r + 12)}"/>`; }).join("")}</g>
    <circle cx="${x}" cy="${y}" r="${r}" fill="var(--warn)" opacity=".9"/></g>`;
  const moon = (x, y) => `<g><path d="M${x + 6} ${y - 18}a18 18 0 1 0 14 28a14 14 0 1 1 -14 -28Z" fill="color-mix(in srgb,var(--warn) 55%,var(--solid))"/><g fill="var(--muted)"><circle class="tw" cx="${x + 40}" cy="${y - 14}" r="1.6"/><circle class="tw" cx="${x + 52}" cy="${y + 6}" r="1.2"/><circle class="tw" cx="${x - 22}" cy="${y - 20}" r="1.3"/></g></g>`;
  const drops = (n, cls, ch) => `<g>${[...Array(n)].map((_, i) => cls === "snow" ? `<circle class="snow" cx="${44 + i * 13}" cy="${80 + (i % 2) * 6}" r="2.2" fill="var(--cold)" style="animation-delay:${(i * .45).toFixed(2)}s"/>` :
    `<line class="rain" x1="${46 + i * 12}" y1="${78 + (i % 2) * 5}" x2="${43 + i * 12}" y2="${87 + (i % 2) * 5}" stroke="var(--cold)" stroke-width="2.4" stroke-linecap="round" style="animation-delay:${(i * .22).toFixed(2)}s"/>`).join("")}</g>`;
  let body = "";
  const big = (op = 1) => cloud(22, 22, 1.25, "cl", op);
  switch (cond) {
    case "sunny": body = sun(75, 52, 22); break;
    case "clear-night": body = moon(70, 52); break;
    case "partlycloudy": body = (night ? moon(58, 38) : sun(56, 38, 16)) + cloud(36, 38, 1.05, "cl"); break;
    case "cloudy": body = cloud(8, 18, .9, "cl2", .7) + big(); break;
    case "rainy": body = big() + drops(5, "rain"); break;
    case "pouring": body = big() + drops(7, "rain"); break;
    case "snowy": body = big() + drops(5, "snow"); break;
    case "snowy-rainy": body = big() + drops(3, "rain") + `<g transform="translate(6,0)">${drops(3, "snow")}</g>`; break;
    case "hail": body = big() + drops(5, "snow"); break;
    case "lightning": case "lightning-rainy": body = big() + `<path class="flash" d="M78 72l-10 16h9l-5 14 14-20h-9l6-10z" fill="var(--warn)"/>` + (cond === "lightning-rainy" ? drops(4, "rain") : ""); break;
    case "fog": body = cloud(22, 14, 1.1, "cl", .8) + [0, 1, 2].map(i => `<line class="fog" x1="${30 + i * 6}" x2="${120 - i * 8}" y1="${78 + i * 9}" y2="${78 + i * 9}" stroke="var(--muted)" stroke-width="3" stroke-linecap="round" opacity=".5" style="animation-delay:${i * .8}s"/>`).join(""); break;
    case "windy": case "windy-variant": body = (cond === "windy-variant" ? cloud(40, 10, .9, "cl", .8) : "") + [0, 1, 2].map(i => `<path class="gust" d="M20 ${50 + i * 16} h70 a10 10 0 1 0 -10 -10" fill="none" stroke="var(--muted)" stroke-width="3" stroke-linecap="round" style="animation-delay:${i * .5}s"/>`).join(""); break;
    default: body = big(.9);
  }
  return `<svg class="art" viewBox="0 0 150 112">${body}</svg>`;
}

/* ================================================================== общие куски интерфейса */
function tileHtml(ctx, hist, o) {
  // o: {eid, label, icon, unit, d, color, cls, sub, ref, val, spans, nav, chart(true)}
  if (o.eid) hist.need(o.eid);
  const v = o.val != null ? o.val : ctx.num(o.eid);
  const u = o.unit ?? (o.eid ? ctx.unit(o.eid) : "");
  const pts = o.eid ? hist.series(o.eid, ctx.hass) : null;
  const act = o.nav ? `data-nav="${o.nav}"` : o.eid && o.chart !== false ? `data-chart="${o.eid}" data-color="${o.color || "acc"}" data-title="${esc(o.label)}"${o.ref != null ? ` data-ref="${o.ref}"` : ""}${o.spansEid ? ` data-spans="${o.spansEid}"` : ""}` : "";
  return `<div class="card tile ${o.cls || ""} ${act ? "click" : ""}" ${act}>
    <div class="lbl">${o.icon ? ico(o.icon) : ""}${esc(o.label)}</div>
    <div class="val">${typeof v === "string" ? esc(v) : fmt(v, o.d ?? 1)}<small>${esc(u)}</small></div>
    <div class="sub">${o.sub || ""}</div>
    ${o.eid ? spark(pts, {color: o.color || "acc", ref: o.ref, spans: o.spans}) : ""}
  </div>`;
}
function zoneCardHtml(ctx, hist, z, {big = false, pend = null} = {}) {
  const byFloor = z.floorV != null && (z.airV == null || /^(по )?пол(у)?$/i.test(z.applied || z.preset || ""));
  const t = byFloor ? z.floor : z.air;
  const reading = Number.isFinite(z.cur) ? z.cur : byFloor ? z.floorV : z.airV;
  const fallback = reading != null && !Number.isFinite(z.cur);
  hist.need(t); if (z.heatEid) hist.need(z.heatEid);
  const setv = pend != null ? pend : z.set, off = z.mode === "off";
  const state = off ? "off" : z.real ? "on" : "idle";
  const diff = Number.isFinite(z.cur) && z.set != null ? z.cur - z.set : null;
  return `<div class="card zc ${state}" data-k="z${z.n}">
    <div class="zt"><b>${esc(z.name)}</b><span class="sp"></span>
      ${z.fault ? `<span class="badge bad">неисправность</span>` : ""}
      <span class="badge ${state === "on" ? "on" : ""}">${off ? "выключена" : z.real ? "греет" : "ожидание"}</span></div>
    <div class="zm"><div class="zn"><div class="now">${reading == null ? "—" : fmt(reading, 1)+"<small>°</small>"}</div>
      <div class="muted zd">${fallback ? (byFloor ? "датчик пола" : "датчик воздуха") : diff == null || off ? "&nbsp;" : Math.abs(diff) < 0.15 ? "в норме" : diff > 0 ? `+${fmt(diff, 1)}° к цели` : `${fmt(diff, 1)}° к цели`}</div></div>
      <span class="sp"></span>
      ${off ? `<button class="btn" data-act="hvac" data-eid="${z.clim}" data-mode="heat">${ico("power")}Включить</button>` :
        `<div class="stepper"><button data-act="step" data-eid="${z.clim}" data-d="-1">${ico("minus")}</button><div class="sv ${pend != null ? "pend" : ""}">${fmt(setv, 1)}°</div><button data-act="step" data-eid="${z.clim}" data-d="1">${ico("plus")}</button></div>`}
    </div>
    <div class="chartable" data-chart="${t || ""}" data-color="heat" data-title="${esc(z.name)}" data-ref="${z.set ?? ""}" data-spans="${z.heatEid || ""}">
      ${spark(hist.series(t, ctx.hass), {h: big ? 100 : 42, color: "heat", ref: z.set, spans: z.heatEid ? hist.onSpans(z.heatEid, ctx.hass) : null})}</div>
    <div class="bar"><i style="width:${clamp(z.pow || 0, 0, 100)}%"></i></div>
    <div class="zfoot">${z.airV != null ? `<span>воздух ${fmt(z.airV, 1)}°${z.airHeld ? " (последнее)" : ""}</span>` : ""}${z.floorV != null ? `<span>пол ${fmt(z.floorV, 1)}°${z.floorHeld ? " (последнее)" : ""}</span>` : ""}
      <span>мощность ${fmt(z.pow, 0)} %</span>${z.preset ? `<span>по: ${esc(z.preset.toLowerCase())}</span>` : ""}</div>
    ${big ? `<div class="zt" style="margin-top:4px"><div class="pills">${z.presets.map(p => `<button class="pill ${p === z.preset ? "on" : ""}" data-act="preset" data-eid="${z.clim}" data-v="${esc(p)}">${esc(p)}</button>`).join("")}</div><span class="sp"></span>
      <label class="tg" title="Вкл/выкл"><input type="checkbox" data-act="hvacT" data-eid="${z.clim}" ${off ? "" : "checked"}><i></i></label></div>` : ""}
  </div>`;
}
/** Кольцо ресурса (водоочистка). */
function ringSvg(pct, color, label) {
  const r = 50, c = 2 * Math.PI * r, f = clamp((pct ?? 0) / 100, 0, 1);
  return `<svg class="ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--line)" stroke-width="10"/>
    <circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 60 60)" style="transition:stroke-dasharray .8s"/>
    <text x="60" y="62" text-anchor="middle" style="font-size:24px;font-weight:800;fill:var(--ink)">${pct == null ? "—" : fmt(pct, 0)}<tspan style="font-size:13px;fill:var(--muted)">%</tspan></text>
    <text x="60" y="80" text-anchor="middle" style="font-size:10.5px;fill:var(--muted)">${esc(label || "")}</text></svg>`;
}
