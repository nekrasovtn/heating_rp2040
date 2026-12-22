// The canvas covers only the lower front of the villa, in the same 720 × 338
// coordinates as the SVG. Figures are decorative, independent of HA presence.
class GardenFamily {
  constructor(canvas){
    this.canvas=canvas;
    this.c=canvas.getContext("2d");
    this.elapsed=12;
    this.tick=now=>{
      this.frame=0;
      if(!canvas.isConnected)return this.stop();
      const dt=(now-this.last)/1000;
      if(!this.last || dt>=(this.activity==="rest"?1/8:1/32)){
        if(this.last)this.elapsed+=Math.min(.1,dt)*(this.soft?.7:1);
        this.last=now;
        this.draw(this.elapsed);
      }
      this.frame=requestAnimationFrame(this.tick);
    };
    this.visibility=()=>this.schedule();
    this.motion=matchMedia("(prefers-reduced-motion: reduce)");
    this.motion.addEventListener("change",this.visibility);
    document.addEventListener("visibilitychange",this.visibility);
    this.observer=new IntersectionObserver(([entry])=>{
      this.visible=entry.isIntersecting;
      this.schedule();
    });
    this.observer.observe(canvas);
  }
  update(sky,motion,garden){
    this.garden=garden;
    const d=sky.dataset;
    this.weather=d.weather;
    this.depth=+d.depth;
    this.wind=+d.wind;
    this.pool=+d.water;
    this.night=d.night==="true";
    this.lit=d.lit==="true";
    this.season=+d.season;
    this.temp=d.temp===""?null:+d.temp;
    this.soft=motion==="soft";
    this.still=motion==="off";
    this.cold=this.depth>.07 || (this.temp??(this.season===0?0:15))<9;
    const hour=new Date().getHours();
    const extreme=this.wind>=13 || /pouring|lightning|hail|exceptional/.test(this.weather) ||
      this.temp!=null && (this.temp< -22 || this.temp>35);
    const wet=/rain/.test(this.weather);
    const sticky=this.depth>=.2 && this.temp!=null && this.temp>=-5 && this.temp<=2;
    this.activity=hour<7 || hour>=22?"rest":
      this.night || extreme || wet && (this.wind>7 || this.cold)?"inside":
      this.depth>.48?"shovel":sticky?"build":
      this.depth>.12?"snow":wet || this.pool>.15?"splash":this.season===3?"leaves":
      (this.season===2 || this.season===1) && this.temp>=12 && this.pool<.06?"mow":"play";
    this.sticky=sticky;

    if(!this.frame || this.still || this.motion.matches)this.schedule();
  }
  schedule(){
    cancelAnimationFrame(this.frame);
    this.frame=0;
    this.last=0;
    if(!this.visible || document.hidden || !this.canvas.isConnected || !this.activity)return;
    if(this.still || this.motion.matches)this.draw(21);
    else this.frame=requestAnimationFrame(this.tick);
  }
  stop(){
    cancelAnimationFrame(this.frame);
    this.frame=0;
    this.observer.disconnect();
    this.motion.removeEventListener("change",this.visibility);
    document.removeEventListener("visibilitychange",this.visibility);
    this.visible=false;
  }
  oval(x,y,rx,ry,color){
    const c=this.c;
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();
  }
  stroke(color,width,...xy){
    const c=this.c;
    c.beginPath();c.moveTo(xy[0],xy[1]);
    for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
    c.lineWidth=width;c.strokeStyle=color;c.stroke();
  }
  // Facing right in local coordinates. The two legs alternate between a planted
  // foot and a bent knee, with stride phase derived from distance travelled.
  person(i,x,y,dir,scale,walk,act="",beat=0,inside=false){
    const c=this.c,t=this.time,coat=["#137e94","#db4b3b","#f7ae29"][i];
    const trim=["#92e2da","#ffbf6d","#fff2b7"][i],boot="#202a3f",hair=["#3c2a2a","#773a2b","#653821"][i];
    const winter=this.cold && !inside,skin="#ffd09a",kid=i===2;
    const step=walk==null?0:Math.sin(walk);
    const bounce=walk==null?Math.sin(3*t+i)*.65:Math.abs(step)*2.2;
    const bend=act==="dig" || act==="rake" || act==="build"?beat:0;
    const angry=act==="angry";
    c.save();c.translate(x,y);c.scale(dir*scale,scale);
    if(!inside)this.oval(0,0,19,4,"#15263748");
    for(const sign of [-1,1]){
      const stride=step*sign,lift=walk==null?0:Math.max(0,Math.cos(walk)*sign)*7;
      const foot=sign*4+stride*9;
      this.stroke(sign===1?"#35455b":"#243048",7,sign*4,-23-bounce,foot*.5+lift*.8,-13-lift*.3,foot,-4-lift);
      this.stroke(boot,6,foot-1,-3-lift,foot+4,-3-lift);
    }
    c.translate(0,-21-bounce);
    const lean=.05+.38*bend+(angry?.18:0);
    c.rotate(lean);
    const arm=(side,handX,handY)=>{
      const x=side*7;
      this.stroke(side<0?"#364450":coat,7,x,-19,(x+handX)/2-3,Math.max(-10,handY+6),handX,handY);
      this.oval(handX,handY,3.8,4,winter?boot:skin);
    };
    const tool=["dig","rake","mow"].includes(act);
    arm(1,tool?17:10+step*8,tool?-9:-3);
    if(i===1)this.oval(-10,-36,7,10,hair);
    this.stroke("#18273499",23,0,-18,0,-5);
    this.stroke(coat,20,0,-18,0,-5);
    this.stroke(trim,1.8,4,-19,4,0);
    this.stroke(trim,4,-9,-24,8,-24);
    if(winter)this.stroke(trim,4,-7,-24,-14,-19+Math.sin(t*5));
    const r=kid?14:11;
    c.save();c.translate(1,-36);c.rotate(angry?.13:Math.sin(t*2+i)*.06);
    this.oval(-1,0,r+1,r+1,hair);
    this.oval(3,1,r-2,r-1,skin);
    this.oval(-1,4,2.7,1.9,"#f59075");
    this.oval(7,0,1.6,(t+.63*i)%4.7<.15?.3:2.1,boot);
    this.oval(r+1,3,2,1.7,"#ffb488");
    this.stroke(hair,4,-7,-1,-6,-6,6,-10);
    if(winter){
      this.oval(-1,-8,r+1,8,coat);
      this.stroke(trim,5,-r,-5,r,-6);
      this.oval(-2,-17,4.6,4.6,trim);
    }else if(kid || act==="mow"){
      this.oval(-1,-9,r+1,7,coat);
      this.stroke(trim,4,-r,-6,r+4,-6);
    }
    if(angry)this.stroke(hair,2,3,-6,10,-3);
    c.restore();
    if(angry){
      arm(-1,13,-30+4*Math.sin(t*19));
      c.translate(-3,-64);
      c.rotate(Math.sin(t*12)*.17);
      this.stroke("#f44e36",3.3,-7,-4,-1,-2,0,-8,2,-2,8,-4,4,1,7,6,0,3,-4,8,-4,2,-9,2);
    }else if(act==="wave" || act==="jump"){
      arm(-1,-17+5*Math.sin(t*10),-35);
    }else if(act==="umbrella"){
      this.stroke(boot,2.6,13,-8,13,-67);
      c.fillStyle=trim;c.beginPath();c.arc(13,-52,30,Math.PI,2*Math.PI);c.fill();
      c.fillStyle=coat;c.beginPath();c.ellipse(13,-52,14,30,0,Math.PI,2*Math.PI);c.fill();
      arm(-1,12,-11);
    }else if(act==="build"){
      arm(-1,19,-13);
      this.oval(21,-16,8,8,"#f5fcff");
    }else if(tool){
      const reach=act==="mow"?35:28+beat*11;
      const height=act==="dig"?18-38*(1-beat):18;
      const blade=reach*Math.cos(lean)+height*Math.sin(lean);
      const by=height*Math.cos(lean)-reach*Math.sin(lean);
      this.stroke("#4b342e",3.6,9,-15,blade,by);
      arm(-1,11,-14);
      if(act==="mow"){
        this.stroke(boot,9,blade-9,15,blade+17,15);
        this.stroke("#dc4936",10,blade-6,11,blade+14,11);
        this.stroke(boot,6,blade,4,blade+8,4);
        for(const z of [-8,16]){
          this.oval(blade+z,17,5,5,boot);this.oval(blade+z,17,2,2,"#d1dce4");
        }
      }else if(act==="rake"){
        this.stroke("#74462c",4,blade-9,by-4,blade+9,by-4);
        for(let j=-2;j<=2;j++)this.stroke("#f19a36",2,blade+j*4,by-4,blade+j*4,by+2);
      }else{
        this.stroke("#243b55",6,blade-3,by-6,blade+3,by+3,blade+14,by);
        this.stroke("#a8cbdf",3,blade+3,by+3,blade+14,by);
        this.oval(blade+7,by-3,9,4,"#fff");
      }
    }else arm(-1,-7-step*9,-3+Math.abs(step)*-4);
    c.restore();
  }
  room(i,leaving,rest){
    const c=this.c,t=this.time;
    // Clip to individual panes, leaving the facade and window frames in front.
    c.save();c.beginPath();
    if(i===0)c.rect(458,181,19,46);
    else if(i===1){
      c.rect(588,180,21,76);c.rect(615,181,28,72);c.rect(649,182,7,70);
    }else{
      c.rect(285,179,16,39);c.rect(318,173,15,48);
    }
    c.clip();
    const [center,feet,span]=[[467,237,10],[623,254,32],[310,226,25]][i];
    const phase=t*(rest?.13:.61)+i*2;
    const x=center+Math.sin(phase)*span-leaving*65;
    c.globalAlpha=this.lit?.88:this.night?.46:.75;
    this.person(i,x,feet,Math.cos(phase)>0?1:-1,i===2?.62:.87,rest?null:x*.29,rest?"":i===2?"wave":"",0,true);
    c.restore();
  }
  snowman(x,y,progress,size=1){
    const c=this.c;
    if(progress<=0)return;
    c.save();c.translate(x,y);c.scale(size,size);
    this.oval(0,0,24,4,"#26427651");
    const snow=(y,r)=>{
      this.oval(0,y,r,r,"#a6c6d9");
      this.oval(-r*.15,y-r*.12,r*.88,r*.84,"#f8fdff");
    };
    snow(-15,17*Math.min(1,progress*3));
    if(progress>.32){
      snow(-35,13*Math.min(1,(progress-.32)*3.2));
      for(const sign of [-1,1])this.stroke("#624631",2.5,sign*11,-33,sign*25,-43);
      this.oval(0,-32,2,2,"#334456");this.oval(0,-24,2,2,"#334456");
    }
    if(progress>.65){
      snow(-53,11*Math.min(1,(progress-.65)*4));
      this.stroke("#d9383d",5,-9,-43,9,-43,11,-32);
    }
    if(progress>.91){
      this.oval(-5,-55,1.8,2,"#263749");this.oval(3,-55,1.8,2,"#263749");
      this.stroke("#f0882c",3,-2,-51,-12,-50);
      this.stroke("#20354a",8,-4,-65,5,-65);
      this.stroke("#20354a",4,-11,-62,10,-62);
    }
    c.restore();
  }
  yard(t){
    const kind=this.activity;
    const snow=kind==="shovel" || kind==="snow" || kind==="build";
    const chores=t>=9 && t<34;
    const prank=Math.floor(this.time/48)%2===0;
    const gag=t>=16 && t<18.6 && (snow && prank || kind==="leaves");
    const arrive=(a,b)=>clamp((t-a)/(b-a),0,1);
    const beat=(1-Math.cos(t*3.1))*.5;
    let x=393,x2=630,kid=506,ky=322,ax=300;
    let act="wave",other="",child="",pace=null,run=null;
    if(kind==="shovel"){
      const travel=arrive(10,31)*91;
      x=433-travel;act="dig";pace=travel*.28;
      // Freshly cleared strip and a short arc of powder from the blade.
      if(t>9)this.stroke("#c3ac96",9,x-26,301,442,298);
      if(chores && !gag)for(let j=0;j<10;j++){
        const f=(t*3.1/(2*Math.PI)+.25-j*.011)%1;
        if(f>.53)continue;
        const u=f/.53;
        this.oval(x-39-u*(49+2*j),282-140*u*(1-u)+18*u+j%3*3,2+j%3,2,"#ffffff");
      }
    }
    if(snow){
      kid=519;
      if(this.sticky && !this.garden.snowman){
        other="build";
        this.snowman(580,310,arrive(8,24));
        if(t>=24){
          this.garden.snowman=this.depth;
          saveGarden(this.garden);
        }
      }else other="wave";
      if(prank && t>=14.8 && t<16){
        const u=arrive(14.8,16);
        child="wave";
        this.oval(kid-(kid-x)*u,291-208*u*(1-u)-34*u,5,5,"#fcfeff");
      }
      if(gag)act="angry";
    }else if(kind==="mow"){
      const path=arrive(9,31)*96;
      x=383-path;act="mow";pace=path*.2;
      if(t>9)this.stroke("#a4b968",8,x-35,302,348,302);
      for(let j=0;j<16;j++){
        const at=242+j*7;
        if(at<x-31)this.stroke("#44713a",2,at,301,at-2,294-j%4*2);
      }
      if(chores)for(let j=0;j<7;j++){
        const u=(t*2+j*.24)%1;
        this.stroke("#77b942",2,x-19+u*27,297-u*(1-u)*69,x-15+u*27,295-u*(1-u)*69);
      }
    }else if(kind==="leaves"){
      x=340;act=gag?"angry":"rake";
      const scatter=arrive(16,17.4);
      kid=517-107*(arrive(13,16)-arrive(18,21));
      if(t>13 && t<21)run=kid*.21;
      if(t>15 && t<16){ky-=28*Math.sin((t-15)*Math.PI);child="jump";}
      for(let j=0;j<31;j++){
        const f=(j*31%19)/19;
        const dx=(f-.5)*(125-80*arrive(9,15)+scatter*160);
        const dy=Math.sin(j*3.14/5)*7-274*scatter*(1-scatter)*f;
        this.oval(397+dx,305+dy,5,2.6,["#bd5428","#ffb433","#e97c31"][j%3]);
      }
      for(let j=0;j<5;j++){
        const u=(t/6+j*.27)%1;
        this.oval(286+j*59+u*60+Math.sin(u*19)*9,150+149*u,4,2.6,"#ef9834");
      }
    }else if(kind==="splash"){
      x=347;kid=423;ky=311;act="umbrella";other="umbrella";
      const splash=(t*.63)%1;
      this.oval(kid,ky,41,6,"#94d4ed");
      if(chores){
        ky-=Math.max(0,Math.sin(splash*Math.PI*2))*25;
        child="jump";
        if(splash>.5)for(let j=0;j<10;j++){
          const u=(splash-.5)*2;
          this.oval(kid+(j%2?1:-1)*(12+(20+j*3)*u),310-u*(1-u)*(65+j*8),2.7,3.8,"#b7eeff");
        }
      }
    }
    if(chores && (kind==="mow" || kind==="play")){
      const phase=t*1.65,u=(1-Math.cos(phase))*.5;
      const bx=kid+10+u*(x2-kid-20),by=307-49*Math.abs(Math.sin(phase))-10*u;
      this.oval(bx,by,8,8,"#f85e40");this.oval(bx-2,by-2,3.7,3.7,"#ffdfaa");
      child=u<.3?"jump":"";
      other=u>.7?"wave":"";
    }
    // Stagger crossing the doorstep. A child runs, adults slow down on the steps.
    const crew=[
      [0,x,ax,act,pace,kind==="leaves"||kind==="play"||gag?1:-1],
      [1,x2,299,other,null,-1],
      [2,kid,ky,child,run,kind==="leaves" && t>17 || kind==="play"||kind==="mow"?1:-1]
    ];
    const poses=crew.map(([i,goal,y,gesture,stride,face])=>{
      const start=[1,3.2,5.2][i],end=[36,38,34][i];
      const out=arrive(start,start+3.4),back=arrive(end,end+3.4);
      const fraction=out-back;
      const strolling=out<1 || back>0;
      const px=529+(goal-529)*fraction,py=265+(y-265)*fraction;
      if(strolling){
        face=(goal<529?-1:1)*(back>0?-1:1);
        gesture="";stride=Math.hypot(px-529,py-265)*.19;
      }else if(!chores){gesture="";stride=null;}
      const door=arrive(start-.48,start+.28)-arrive(end+3.05,end+3.75);
      if(!fraction)this.room(i,door,false);
      return {i,px,py,face,gesture,stride,fraction,door};
    });
    const aperture=Math.max(...poses.map(p=>Math.max(0,p.door-Math.min(1,p.fraction*3))));
    if(aperture>0){
      this.c.fillStyle=this.lit?"#ffdb98":"#647481";
      this.c.fillRect(518,192,22*aperture,71);
    }
    for(const p of poses){
      if(!p.fraction)continue;
      this.c.save();
      const f=clamp(p.fraction*5,0,1);
      this.c.globalAlpha=f;
      const size=[1.11,1.06,.83][p.i]*(.73+.27*p.fraction);
      this.person(p.i,p.px,p.py,p.face,size,p.stride,p.gesture,beat);
      this.c.restore();
    }
  }
  draw(t){
    const c=this.c;
    c.setTransform(2,0,0,2,-320,-292);
    c.clearRect(160,146,560,192);
    c.lineJoin="round";c.lineCap="round";
    this.time=t;
    if(this.garden.snowman && this.depth>=.12){
      const size=Math.sqrt(Math.min(1,this.depth/this.garden.snowman));
      this.snowman(580,310,1,size);
    }
    if(["inside","rest"].includes(this.activity)){
      for(let i=0;i<3;i++)this.room(i,0,this.activity==="rest");
    }else this.yard(t%48);
  }
}
function syncFamily(app){
  const canvas=app.main.querySelector(".family-film canvas");
  if(app.family?.canvas!==canvas){
    app.family?.stop();
    app.family=canvas?new GardenFamily(canvas):null;
  }
  if(canvas)app.family.update(app.main.querySelector(".sky"),app.page.dataset.motion,app.garden);
}
