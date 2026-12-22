// The canvas covers only the lower front of the villa, in the same 720 × 338
// coordinates as the SVG. Figures are decorative, independent of HA presence.
class GardenFamily {
  constructor(canvas){
    this.canvas=canvas;
    this.c=canvas.getContext("2d");
    this.moves=new Map();
    this.tick=now=>{
      this.frame=0;
      if(!canvas.isConnected)return this.stop();
      if(!this.last || now-this.last>=(this.soft?31:15)){
        this.last=now;
        const t=this.clock();
        this.draw(t);
        if(this.next>0){
          this.sleep=setTimeout(()=>this.schedule(),this.next*1000/this.rate);
          return;
        }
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
  // An absolute timeline avoids starting an outing on every return to Home.
  clock(){return (Date.now()/1000*this.rate)%2073600;}
  update(sky,motion,garden){
    const household=document.documentElement.dataset.household||"3,1";
    const [total,kids]=household.split(",").map(Number);
    this.count=Number.isInteger(total)?clamp(total,0,12):3;
    this.children=Number.isInteger(kids)?clamp(kids,0,Math.max(0,this.count-1)):1;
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
    this.rate=this.soft?.78:1;
    const next=[household,motion,this.activity,this.cold,this.sticky,this.lit,this.depth,garden.snowman].join("/");
    if(next!==this.state){
      this.state=next;
      this.schedule();
    }
  }
  schedule(){
    cancelAnimationFrame(this.frame);
    clearTimeout(this.sleep);
    this.sleep=this.frame=this.last=0;
    if(!this.visible || document.hidden || !this.canvas.isConnected || !this.activity)return;
    if(this.still || this.motion.matches || !this.count || this.activity==="rest")this.draw(109);
    else this.frame=requestAnimationFrame(this.tick);
  }
  stop(){
    cancelAnimationFrame(this.frame);
    clearTimeout(this.sleep);
    this.frame=this.sleep=0;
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
  // A planted foot travels backwards in body space at walking speed. Its
  // partner swings clear of the ground, heel first, before exchanging roles.
  person(i,x,y,dir,scale,act="",beat=0,inside=false,jump=0){
    const c=this.c,t=this.time,{id,kid}=this.cast[i];
    const coat=["#137e94","#db4b3b","#f7ae29","#73559f","#39815c","#336ca8"][id%6];
    const trim=["#92e2da","#ffbf6d","#fff2b7","#ffcfce","#bcf2b1","#a4dffc"][id%6];
    const boot="#202a3f",hair=["#3c2a2a","#773a2b","#653821"][id%3],skin="#ffd09a";
    const winter=this.cold && !inside;
    const prev=this.moves.get(i);
    const dt=prev && prev.inside===inside && prev.id===id?t-prev.t:0;
    const smooth=dt>0 && dt<.25;
    const mix=(a,b,s)=>a+(b-a)*s;
    const follow=(key,value,speed=10)=>smooth?mix(prev[key],value,1-Math.exp(-dt*speed)):value;
    const face=follow("face",dir,8);
    const distance=smooth?Math.hypot(x-prev.x,(y-prev.y)*1.24)/scale:0;
    const stride=kid?32:38;
    const phase=smooth?(prev.phase+distance/stride)%1:0;
    const walk=follow("walk",smooth?clamp(distance/dt/22,0,1):0,14);
    const lean=follow("lean",.025+walk*.085+(act==="dig" || act==="build" || act==="rake"?.39*beat:act==="mow"?.12:0));
    const wave=follow("wave",act==="wave" || act==="jump"?1:0);
    const cross=follow("cross",act==="angry"?1:0);
    const tool=["dig","rake","mow"].includes(act);
    const reach=follow("reach",tool || act==="build" || act==="umbrella"?1:0);
    const kick=follow("kick",act==="kick"?1:0,17);
    const prop=tool || act==="build" || act==="umbrella"?act:smooth && reach>.02?prev.prop:"";
    const propSide=prop && smooth && prev.prop===prop?prev.propSide:dir;
    this.moves.set(i,{id,t,x,y,inside,face,phase,walk,lean,wave,cross,reach,kick,prop,propSide});
    const breath=Math.sin(t*2.35+id*1.7);
    const pulse=Math.sin(phase*Math.PI*2);
    const hips=21+walk*(1.9*pulse*pulse-.8)-lean*5+breath*.38;
    c.save();c.translate(x,y);c.scale(scale,scale);
    if(!inside)this.oval(0,0,17-jump*.19,3.8,"#15263748");
    c.translate(0,-jump);
    for(const side of [1,-1]){
      const f=(phase+(side===1?.5:0))%1,u=(f-.5)*2;
      const swing=f>.5?Math.sin(u*Math.PI):0;
      const offset=f<=.5?.25-f:-.25+.5*u-Math.sin(u*2*Math.PI)*.145;
      const foot=mix(side*4,face*offset*stride+side*2*(1-Math.abs(face)),walk)+(side<0?kick*14*face:0);
      const lift=walk*swing*swing*7+Math.min(1,jump/15)*(side>0?4:8)+(side<0?kick*6:0);
      const hx=side*3,hy=-hips,fy=-3-lift;
      const bend=Math.sqrt(Math.max(0,10.2**2-((foot-hx)**2+(fy-hy)**2)/4));
      this.stroke(side===1?"#253047":"#374860",6.5,hx,hy,(hx+foot)/2+face*bend*.78,(hy+fy)/2,foot,fy);
      this.stroke(boot,5.5,foot-face,fy,foot+face*4,fy+walk*swing);
    }
    const sx=face*(lean*21+cross*3),sy=-hips-18+lean*5;
    const shoulder=7-3*Math.abs(face),sway=walk*Math.cos(phase*Math.PI*2)*9;
    const arm=side=>{
      const start=sx+side*shoulder;
      let hand=start+side*(2+sway*face),level=sy+17-walk*2;
      if(reach){
        hand=mix(hand,sx+face*(side>0?18:10),reach);
        level=mix(level,sy+(side>0?12:5),reach);
      }
      if(side<0){
        hand=mix(hand,sx-15*face+3*Math.sin(t*6),wave);
        level=mix(level,sy-13+2*Math.cos(t*6),wave);
        hand=mix(hand,sx+face*14,cross);
        level=mix(level,sy-7+2*Math.sin(t*9),cross);
      }
      const elbow=(start+hand)/2-face*(3+wave*3+reach*2);
      this.stroke(side>0?"#364450":coat,6.6,start,sy,elbow,(sy+level)/2+3+5*(wave+cross),hand,level);
      this.oval(hand,level,3.6,3.8,winter?boot:skin);
    };
    arm(1);
    this.stroke("#18273499",22,sx,sy,0,-hips-4);
    this.stroke(coat,19,sx,sy,0,-hips-4);
    this.stroke(trim,1.8,sx+4*face,sy,4*face,-hips);
    this.stroke(trim,4,sx-8,sy-5,sx+8,sy-5);
    if(winter)this.stroke(trim,4,sx-6*face,sy-5,sx-14*face,sy+Math.sin(t*4+id));
    const r=kid?14:11;
    c.save();c.translate(sx+2*face,sy-17+breath*.22);
    c.rotate(face*(lean*.61+cross*.15+.04*Math.sin(t*1.65+id)));
    if(id%3===1)this.oval(-10*face,-2+walk*pulse,7,10,hair);
    this.oval(0,0,r+1,r+1,hair);
    this.oval(3*face,1,r-2,r-1,skin);
    const blink=clamp(Math.abs((t+.71*id)%4.9-.11)*11,.1,1);
    for(const side of [-1,1]){
      const eye=4.5*side+face*3;
      if(side*face<-.7)continue;
      this.oval(eye,0,1.55,2.1*blink,boot);
      if(cross>.15)this.stroke(hair,1.8,eye-3*side,-3,eye+2*side,-3-cross*3);
    }
    this.oval(-face,4,2.6,1.8,"#f59075");
    this.oval((r+1)*face,3,2,1.7,"#ffb488");
    this.stroke(hair,4,-7*face,-1,-6*face,-6,6*face,-10);
    if(winter){
      this.oval(-1,-8,r+1,8,coat);
      this.stroke(trim,5,-r,-5,r,-6);
      this.oval(-2,-17,4.6,4.6,trim);
    }else if(kid || prop==="mow"){
      this.oval(-1,-9,r+1,7,coat);
      this.stroke(trim,4,-r,-6,r+4*face,-6);
    }
    c.restore();
    if(cross>.03){
      c.save();c.globalAlpha*=cross;c.translate(sx,-hips-64);c.scale(cross,cross);
      this.stroke("#f44e36",3.3,-7,-4,-1,-2,0,-8,2,-2,8,-4,4,1,7,6,0,3,-4,8,-4,2,-9,2);
      c.restore();
    }
    if(prop){
      c.save();c.globalAlpha*=reach;c.translate(sx,sy);
      c.scale(propSide,1);
      if(prop==="umbrella"){
        this.stroke(boot,2.6,13,12,13,-46);
        c.fillStyle=trim;c.beginPath();c.arc(13,-32,30,Math.PI,2*Math.PI);c.fill();
        c.fillStyle=coat;c.beginPath();c.ellipse(13,-32,14,30,0,Math.PI,2*Math.PI);c.fill();
      }else if(prop==="build"){
        this.oval(20,10,8,8,"#f5fcff");
      }else{
        const blade=(prop==="mow"?35:28+beat*11)-Math.abs(sx);
        const by=-sy-4-(prop==="dig"?36*(1-beat):0);
        this.stroke("#4b342e",3.6,9,4,blade,by);
        c.translate(blade,by);
        if(prop==="mow"){
          this.stroke(boot,9,-9,-3,17,-3);
          this.stroke("#dc4936",10,-6,-7,14,-7);
          this.stroke(boot,6,0,-14,8,-14);
          for(const z of [-8,16]){
            this.oval(z,0,5,5,boot);this.oval(z,0,2,2,"#d1dce4");
          }
        }else if(prop==="rake"){
          this.stroke("#74462c",4,-9,-4,9,-4);
          for(let j=-2;j<=2;j++)this.stroke("#f19a36",2,j*4,-4,j*4,2);
        }else{
          this.stroke("#243b55",6,-3,-6,3,3,14,0);
          this.stroke("#a8cbdf",3,3,3,14,0);
          this.oval(7,-3,9,4,"#fff");
        }
      }
      c.restore();
    }
    arm(-1);
    c.restore();
  }
  room(i,leaving){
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
    const phase=t*.69+i*2;
    const x=center+Math.sin(phase)*span-leaving*65;
    c.globalAlpha=this.lit?.88:this.night?.46:.75;
    this.person(i,x,feet,Math.cos(phase)>0?1:-1,this.cast[i].kid?.62:.87,"",0,true);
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
  yard(t,visit){
    const kind=this.activity;
    const snow=kind==="shovel" || kind==="snow" || kind==="build";
    const chores=t>=9 && t<34;
    const playful=this.cast[2]?.kid;
    const prank=playful && visit%2===0;
    const soloBuild=!this.cast[1] && this.sticky && kind!=="shovel";
    const gag=t>=16 && t<18.6 && (snow && prank && !soloBuild || playful && kind==="leaves");
    const arrive=(a,b)=>clamp((t-a)/(b-a),0,1);
    const ease=(a,b)=>{const u=arrive(a,b);return u*u*(3-2*u);};
    const beat=(1-Math.cos(t*2.15))*.5;
    let x=393,x2=630,kid=506,ky=322,ax=300;
    let act=t>10 && t<11.6?"wave":"",other="",child="",jump=0;
    if(kind==="shovel"){
      const travel=arrive(10,31)*91;
      x=433-travel;act="dig";
      // Freshly cleared strip and a short arc of powder from the blade.
      if(t>9)this.stroke("#c3ac96",9,x-26,301,442,298);
      if(chores && !gag)for(let j=0;j<10;j++){
        const f=(t*2.15/(2*Math.PI)+.02-j*.011)%1;
        if(f>.53)continue;
        const u=f/.53;
        this.oval(x-39-u*(49+2*j),282-140*u*(1-u)+18*u+j%3*3,2+j%3,2,"#ffffff");
      }
    }
    if(snow){
      kid=soloBuild?462:519;
      if(soloBuild)x=538;
      if(this.sticky && !this.garden.snowman && (this.cast[1] || soloBuild)){
        if(soloBuild)act="build";
        else other="build";
        this.snowman(580,310,arrive(8,24));
        if(t>=24){
          this.garden.snowman=this.depth;
          saveGarden(this.garden);
        }
      }else if(t>25 && t<26.8)other="wave";
      if(prank && !soloBuild && t>=14.8 && t<16){
        const u=arrive(14.8,16);
        child="wave";
        this.oval(kid-(kid-x)*u,291-208*u*(1-u)-34*u,5,5,"#fcfeff");
      }
      if(gag)act="angry";
    }else if(kind==="mow"){
      const path=arrive(9,31)*96;
      x=383-path;act="mow";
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
      const scatter=playful?ease(16,17.4):0;
      if(playful)kid=517-107*(ease(13,16)-ease(18,21));
      if(playful && t>15 && t<16){jump=28*Math.sin((t-15)*Math.PI);child="jump";}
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
      if(chores && playful && t<18){
        jump=Math.max(0,Math.sin(splash*Math.PI*2))*25;
        child="jump";
        if(splash>.5)for(let j=0;j<10;j++){
          const u=(splash-.5)*2;
          this.oval(kid+(j%2?1:-1)*(12+(20+j*3)*u),310-u*(1-u)*(65+j*8),2.7,3.8,"#b7eeff");
        }
      }
    }
    if(chores && this.cast[1] && playful && (kind==="mow" || kind==="play")){
      const phase=t*1.65,u=(1-Math.cos(phase))*.5;
      const bx=kid+10+u*(x2-kid-20),by=307-49*Math.abs(Math.sin(phase))-10*u;
      this.oval(bx,by,8,8,"#f85e40");this.oval(bx-2,by-2,3.7,3.7,"#ffdfaa");
      child=u<.06?"kick":"";
      other=u>.94?"kick":"";
    }
    // Ease in and out at the doorstep and follow a shallow arc down the steps.
    const crew=[
      [x,ax,act,kind==="leaves"||kind==="play"||gag||soloBuild?1:-1],
      [x2,299,other,-1],
      [kid,ky,child,kind==="leaves" && t>17 || kind==="play"||kind==="mow"?1:-1],
      [678,321,"", -1],[245,306,"",1],[464,295,"",1]
    ];
    const poses=[];
    for(const [i,actor] of this.cast.entries()){
      if(!actor)continue;
      let [goal,y,gesture,face]=crew[i];
      const start=[1,3.2,5.2,7.3,9.3,11.3][i],end=[36,38,34,32,30,28][i];
      const duration=clamp(Math.abs(goal-529)/46+1.3,2.1,5.2);
      const out=ease(start,start+duration),back=ease(end,end+duration);
      const fraction=out-back;
      const strolling=out<1 || back>0;
      const px=529+(goal-529)*fraction,py=265+(y-265)*fraction+Math.sin(fraction*Math.PI)*7;
      if(strolling){
        face=(goal<529?-1:1)*(back>0?-1:1);
        gesture="";
      }else if(!chores)gesture="";
      const door=ease(start-.65,start+.16)-ease(end+duration-.35,end+duration+.42);
      if(!fraction && i<3)this.room(i,door);
      poses.push({i,px,py,face,gesture,fraction,door,actor});
    }
    const aperture=Math.max(...poses.map(p=>Math.max(0,p.door-Math.min(1,p.fraction*3))));
    if(aperture>0){
      this.c.fillStyle=this.lit?"#ffdb98":"#647481";
      this.c.fillRect(518,192,22*aperture,71);
    }
    for(const p of poses){
      if(!p.fraction)continue;
      this.c.save();
      const f=clamp(p.fraction*5,0,1);
      this.c.globalAlpha=f*f*(3-2*f);
      const size=(p.actor.kid?.83:p.i===0?1.11:1.04)*(.73+.27*p.fraction);
      this.person(p.i,p.px,p.py,p.face,size,p.gesture,beat,false,p.i===2?jump:0);
      this.c.restore();
    }
  }
  residents(visit){
    // Up to six figures fit the mobile scene. Alternate larger households.
    const adults=this.count-this.children;
    const people=Array.from({length:this.count},(_,id)=>({id,kid:id>=adults}));
    const shift=this.count>6?Math.floor(visit/3)*5%(this.count-1):0;
    const rest=people.slice(1);
    const group=[people[0],...rest.slice(shift),...rest.slice(0,shift)].slice(0,6);
    // Keep a child in the play role when present. A single parent can go
    // out with their child without inventing a second adult.
    const firstKid=group.findIndex(p=>p.kid);
    if(firstKid>0 && firstKid!==2)[group[2],group[firstKid]]=[group[firstKid],group[2]];
    return group;
  }
  draw(t){
    const c=this.c;
    c.setTransform(2,0,0,2,-320,-292);
    c.clearRect(160,146,560,192);
    c.lineJoin="round";c.lineCap="round";
    this.time=t;
    this.next=0;
    if(this.garden.snowman && this.depth>=.12){
      const size=Math.sqrt(Math.min(1,this.depth/this.garden.snowman));
      this.snowman(580,310,1,size);
    }
    if(!this.count || this.activity==="rest")return;
    // Three outings per 18 minutes with different breaks. During the gaps,
    // a single silhouette sometimes crosses a window. No idle animation loop.
    const cycle=t%1080;
    const index=cycle<302?0:cycle<721?1:2;
    const visit=Math.floor(t/1080)*3+index;
    const local=cycle-[0,302,721][index];
    const end=[302,419,359][index];
    const windows=[0,104+visit%31,221+visit%41];
    const outside=this.activity!=="inside";
    if(outside && local<46){
      this.cast=this.residents(visit);
      // Alternate a family outing with solo chores and a walk in pairs.
      if(visit%3===1)this.cast=this.cast.slice(0,1);
      if(visit%3===2 && this.cast.length>2)this.cast=[this.cast[0],undefined,this.cast[2]];
      this.yard(local,visit);
      return;
    }
    for(const [j,start] of windows.entries()){
      if(outside && !j)continue;
      if(local<start){this.next=start-local;return;}
      if(local>=start+9)continue;
      this.cast=this.residents(visit);
      const slots=this.cast.flatMap((actor,i)=>actor && i<3?[i]:[]);
      const i=slots[(visit+j)%slots.length];
      this.room(i,Math.max(0,1-Math.min(local-start,start+9-local)));
      return;
    }
    this.next=end-local;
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
