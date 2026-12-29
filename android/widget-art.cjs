// Regenerate Android resource layers from the same original SVGs as the phone UI.
// Only needed when changing the artwork. No browser or bitmap IPC at widget runtime.
const fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage();
    await page.addScriptTag({content:'const esc=String,clamp=(x,l,h)=>Math.max(l,Math.min(x,h)),fmt=String;'});
    for(const file of ["art","equipment","family"])await page.addScriptTag({path:path.join(__dirname,"../boilernaya/app/dom/"+file+".js")});
    const layers=await page.evaluate(async()=>{
      const images={};
      async function save(key,svg,w=720,h=338){
        const source=svg.replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" ');
        const obj=new Image();
        obj.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(source);
        await obj.decode();
        const canvas=document.createElement("canvas");
        canvas.width=w;canvas.height=h;
        canvas.getContext("2d").drawImage(obj,0,0);
        if(key.startsWith("sky_")){
          // Frosted left edge behind readings. The launcher cannot blur wallpaper.
          const pane=document.createElement("canvas");
          pane.width=w;pane.height=h;
          const ctx=pane.getContext("2d");
          ctx.filter="blur(13px)";
          ctx.drawImage(obj,-10,-10,w+20,h+20);
          const house=new Image();
          house.src="data:image/webp;base64,"+images[key.slice(4)];
          await house.decode();
          ctx.drawImage(house,0,0);
          ctx.filter="none";
          const fade=ctx.createLinearGradient(0,0,w*.51,0);
          fade.addColorStop(0,"#fff");
          fade.addColorStop(.59,"#fffe");
          fade.addColorStop(1,"#fff0");
          ctx.globalCompositeOperation="destination-in";
          ctx.fillStyle=fade;ctx.fillRect(0,0,w,h);
          images["glass_"+key.slice(4)]=pane.toDataURL("image/webp",.83).split(",")[1];
        }
        images[key]=canvas.toDataURL("image/webp",.92).split(",")[1];
      }
      const root=document.createElement("div");
      // Make generation independent of the build date.
      for(const [season,month,depth] of [["spring",3,0],["summer",6,0],["autumn",9,0],["winter",0,0],["snow",0,.89]]){
        Date.prototype.getMonth=()=>month;
        for(const night of [true,false])for(const lit of [false,true]){
          const time=night?"night":"day";
          root.innerHTML=scene(lit,depth?"snowy":"sunny",{night,x:491,y:48},{depth});
          const svg=root.firstElementChild;
          const backdrop=svg.cloneNode(true);
          for(const node of [...backdrop.children]){
            if(node.tagName==="path")break;
            if(node.tagName!=="defs")node.remove();
          }
          await save(season+"_"+time+(lit?"_lit":""),backdrop.outerHTML);
          if(!lit){
            const clouds=svg.querySelectorAll(".drift");
            const first=clouds[0].parentNode;
            while(first.nextSibling)first.nextSibling.remove();
            first.remove();
            await save("sky_"+season+"_"+time,svg.outerHTML);
            if(season==="summer")await save("preview_home",scene(true,"sunny",{night:false,x:491,y:48}).split("</svg>")[0]+"</svg>");
          }
        }
      }
      // Three independent slots let RemoteViews show the selected household,
      // including a child, with the same coats and poses as the phone.
      for(const cold of [true,false])for(const kid of [false,true])for(let i=0;i<3;i++){
        const canvas=document.createElement("canvas");
        canvas.width=720;canvas.height=338;
        const family=Object.assign(Object.create(GardenFamily.prototype),{
          c:canvas.getContext("2d"),moves:new Map(),time:.7,cold,cast:[{id:i,kid}]
        });
        const x=[501,573,416][i],y=[305,312,319][i];
        family.oval(x,y,26,6,"#12213438");
        family.person(0,x,y,i===1?-1:1,kid?.99:1.23,i===1?"tea":"wave",1);
        images["person_"+(cold?"cold":"warm")+"_"+(kid?"kid":"adult")+i]=canvas.toDataURL("image/webp",.95).split(",")[1];
      }
      for(const [key,color] of Object.entries({heat:"#ffa271",vent:"#4fe1c6",energy:"#ffc464",septic:"#51d2e7",soft:"#7ab9ff",ox:"#ffc064",room:"#efa279"})){
        const svg=key==="room"?objectArt("climate","heat",{},"room"):
          plantArt(key,"art",true,false,{water:true,rooms:false},.56);
        const symbol=key==="room"?svg.replace(/<text .*?<\/text>/,'<path d="M66 64V45a4 4 0 0 1 8 0v19a9 9 0 1 1-8 0Z" fill="none" stroke="#fff" stroke-width="2"/><circle cx="70" cy="72" r="5" fill="#ff9569"/><path d="M70 52V70" stroke="#ff9569" stroke-width="3"/>'):svg;
        await save(key,symbol.replaceAll("var(--machine)",color),320,240);
        if(key==="heat")await save("flame",plantArt(key,"art",true,true,{water:true,rooms:false}).replaceAll("var(--machine)",color),320,240);
      }
      return images;
    });
    for(const [key,base64] of Object.entries(layers))
      fs.writeFileSync(path.join(__dirname,"res/drawable-nodpi/w_"+key+".webp"),Buffer.from(base64,"base64"));
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
