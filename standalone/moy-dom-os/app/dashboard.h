// Copyright (c) 2026 nekrasovtn. See LICENSE and NOTICE.
#pragma once
#include <QByteArray>
#include <QCryptographicHash>

// The panel uses the owner's existing Android dashboard, including future
// APK updates. Adapt only known rendering methods, in memory, on the local
// moy:// origin. Never edit the installed APK, release directory or HA.
// If the frontend changes a contract, serve its original JS unchanged.
static bool prepareDashboard(QByteArray &source) {
    enum Part { Scene, Diff, Dashboard, Inspect, Equipment, Dialog };
    struct Method { Part part; const char *begin,*end,*digest; };
    static const Method methods[]={
        {Scene,"function scene(lit,weather,sun,","window.boilernayaSplash=",
         "73ab2ee5c7a5da2ec3838d843b4219f6d97256641c26f0edc98a6d32dd112697"},
        {Diff,"function patchHTML(root,html){","// Prefer device registry",
         "4d3d26862b3d803d5d1910252ec015a779dc3a3ea5bb6979a53ba6547b843ca2"},
        {Dashboard,"  draw(){\n    this.areas=","  widgetIds(w){",
         "5172ef34f0eac6b9ae60c9e9219fe7c9a24e2ec2e38ec882ba6aefd372bc5b2c"},
        {Inspect,"  inspect(id,update=","  measurements(id){",
         "18aa7a1477ced64c1e2441eac39feff87cff0e223118459ffe474432a6c30080"},
        {Equipment,"  showEquipment(key,update=","  tile(w,",
         "6334380a04bf1d2de3b96ec201b72a5723a823ffa55c89d55659af62c0437baf"},
        {Dialog,"  showSheet(kind,title,html){","  async photoUpload(",
         "3ff4f3c9bc61b62e6316999bbdf8439a20404102a74655eddf61de6d784b451c"}
    };
    QByteArray result;
    result.reserve(source.size()+5000);
    qsizetype cursor=0;
    for (const auto &method:methods) {
        const auto first=source.indexOf(method.begin,cursor);
        if(first<0)return false;
        const auto end=source.indexOf(method.end,first);
        if(end<=first)return false;
        auto js=source.sliced(first,end-first);
        if(QCryptographicHash::hash(js,QCryptographicHash::Sha256).toHex()!=method.digest)
            return false;
        result.append(source.constData()+cursor,first-cursor);
        cursor=end;
        switch (method.part) {
        case Scene:
            // Cache one pure drawing, never a bitmap. landscape() still runs
            // and produces current inputs, animations continue on the live SVG.
            js.replace("function scene(lit,weather,sun,",R"JS(
let panelSky;
function scene(...args){
  const key=JSON.stringify([new Date().getMonth(),...args]);
  if(panelSky?.key!==key)panelSky={key,html:paintPanelSky(...args)};
  return panelSky.html;
}
function paintPanelSky(lit,weather,sun,)JS");
            break;
        case Diff:
            // Reuse the frontend's own diff, including its focus and active
            // control handling. Limit only the outer pass to a single node.
            js.replace("function patchHTML(root,html){","function patchHTML(root,html,slot=null){")
              .replace("function patch(parent,source){","function patch(parent,source,at=null){")
              .replace("before=parent.childNodes[i]","before=parent.childNodes[at??i]")
              .replace("while(parent.childNodes.length","if(at===null)while(parent.childNodes.length")
              .replace("patch(root,next.content);",R"JS(if(slot!==null && next.content.childNodes.length!==1)return false;
  patch(root,next.content,slot);
  if(slot!==null)return true;)JS");
            break;
        case Dashboard:
            // Compare the rendered strings, not selected entity IDs. Derived
            // values, changed histories and new plugins must all stay live.
            js.replace("    let body;",R"JS(    const pieces=[];
    const retain=html=>{pieces.push(html);return html;};
    let body;)JS")
              .replace("this.hero()","retain(this.hero())")
              .replace("this.tile(w,false,i)","retain(this.tile(w,false,i))")
              .replace("    const change=key!==this.route;",R"JS(
    const change=key!==this.route;
    // Keep headers, banners, navigation, grid sizing and whitespace in
    // the comparison. Structural edits always use the full renderer.
    const fragments=()=>{
      if(edit || !pieces.length || (this.view!=="home" && this.view!=="rooms"))return null;
      let pos=0;
      const shell=[];
      for(const html of pieces){
        if(!html)return null;
        const at=markup.indexOf(html,pos);
        if(at<0)return null;
        shell.push(markup.slice(pos,at));
        pos=at+html.length;
      }
      shell.push(markup.slice(pos));
      return {shell,pieces};
    };
    const previous=this.panelParts;
    const parts=markup===this.lastMarkup && !change ? previous : fragments();
    let keepPager=false;
    const updateParts=()=>{
      if(!previous || !parts || previous.shell.length!==parts.shell.length ||
         parts.shell.some((s,i)=>s!==previous.shell[i]))return false;
      const nodes=this.main.querySelectorAll(":scope > section.summary, :scope > .grid[data-browse] > article[data-widget]");
      if(nodes.length!==pieces.length)return false;
      const grid=this.main.querySelector(":scope > .grid[data-browse]");
      let slot=0;
      for(let i=0;i<nodes.length;i++){
        const el=nodes[i],parent=el.parentNode;
        const at=parent===grid ? slot++ : Array.prototype.indexOf.call(parent.childNodes,el);
        if(parent.childNodes[at]!==el)return false;
        if(previous.pieces[i]!==pieces[i] && !patchHTML(parent,pieces[i],at))return false;
      }
      keepPager=previous.pieces[0]===pieces[0];
      return true;
    };
    if(!change && markup===this.lastMarkup)keepPager=true;)JS")
              .replace("else if(markup!==this.lastMarkup)patchHTML(this.main,markup);",
                       "else if(markup!==this.lastMarkup && !updateParts())patchHTML(this.main,markup);\n    this.panelParts=parts;")
              .replace("if(strip && strip.nextElementSibling){",
                       "if(strip && strip.nextElementSibling && (!strip.onscroll || !keepPager)){");
            break;
        case Inspect:
        case Equipment: {
            // Assemble the closed dialog synchronously. Opening it before its
            // children exist makes Blink focus and lay out an empty card.
            const auto body=js.indexOf('{');
            const auto close=js.lastIndexOf('}');
            if(body<0 || close<=body)return false;
            const QByteArray kind=method.part==Inspect?"device":"equipment";
            js.insert(close, QByteArray("  }finally{\n      if(openAfter && this.modal===\"")+kind+
                      "\" && !this.sheet.open){this.sheet.showModal();this.sheet.scrollTop=0;}\n    }\n  ");
            js.insert(body+1,"\n    const openAfter=!update && !this.sheet.open;\n    try{");
            break;
        }
        case Dialog:
            js.replace("if(!this.sheet.open)this.sheet.showModal();",
                       "if(!this.sheet.open && (kind===\"device\" || kind===\"equipment\"))return;\n    if(!this.sheet.open)this.sheet.showModal();");
            break;
        }
        result+=js;
    }
    result.append(source.constData()+cursor,source.size()-cursor);
    source.swap(result);
    return true;
}
