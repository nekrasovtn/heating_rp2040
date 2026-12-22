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
    const bending=["dig","build","rake","gather","roll"].includes(act);
    const lean=follow("lean",.025+walk*.085+(bending?.45*beat:act==="mow"?.12:0));
    const liftHands=follow("liftHands",act==="photo"?18*beat:act==="tea"?14*beat:act==="throw"?22*beat:0);
    const wave=follow("wave",act==="wave" || act==="jump"?1:0);
    const cross=follow("cross",act==="angry"?1:0);
    const tool=["dig","rake","mow"].includes(act);
    const holding=tool || ["umbrella","build","tea","photo","water","feed","throw","basket","roll","gather"].includes(act);
    const reach=follow("reach",holding?1:0);
    const kick=follow("kick",act==="kick"?1:0,17);
    const prop=holding?act:smooth && reach>.02?prev.prop:"";
    const propSide=prop && smooth && prev.prop===prop?prev.propSide:dir;
    this.moves.set(i,{id,t,x,y,inside,face,phase,walk,lean,wave,cross,reach,kick,prop,propSide,liftHands,act});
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
        level=mix(level,sy+(side>0?12:5)-liftHands,reach);
        if(prop==="feed" && side<0){
          hand+=face*beat*14;level-=beat*9;
        }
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
    if(prop && prop!=="gather" && prop!=="roll"){
      c.save();c.globalAlpha*=reach;c.translate(sx,sy);
      c.scale(propSide,1);
      if(["tea","photo","water","basket","feed","throw"].includes(prop)){
        this.accessory(prop,beat,liftHands);
      }else if(prop==="umbrella"){
        this.stroke(boot,2.6,13,12,13,-46);
        c.fillStyle=trim;c.beginPath();c.arc(13,-32,30,Math.PI,2*Math.PI);c.fill();
        c.fillStyle=coat;c.beginPath();c.ellipse(13,-32,14,30,0,Math.PI,2*Math.PI);c.fill();
      }else if(prop==="build" || prop==="gather" || prop==="roll"){
        if(prop==="build")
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
    if(act==="skip"){
      const offset=-6+58*Math.sin((t-i)*4);
      c.beginPath();c.moveTo(-10,-22);
      c.bezierCurveTo(-40,-22+offset,40,-22+offset,10,-22);
      c.lineWidth=2.3;c.strokeStyle="#f25d44";c.stroke();
    }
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
  accessory(act,beat,lift){
    const c=this.c,t=this.time;
    c.translate(17,8-lift);
    if(act==="tea"){
      this.oval(-6,1,6,6,"#fff6dc");this.oval(-7,1,3,3,"#a25936");
      this.stroke("#f17e43",13,1,-1,1,5);
      this.stroke("#fff6dc",3,-6,-5,7,-5);
      for(let j=0;j<2;j++){
        const f=(t*.67+j*.5)%1,dx=3*Math.sin(f*7);
        this.stroke("rgba(255,255,255,"+(.8*(1-f))+")",2,dx,-8-f*16,dx-2,-12-f*16);
      }
    }else if(act==="photo"){
      this.stroke("#162534",13,-6,0,6,0);
      this.stroke("#374655",4,-4,-7,0,-7);
      this.oval(5,0,7,7,"#d1dddc");this.oval(5,0,5,5,"#213a5a");this.oval(7,-2,2,2,"#a8e8ff");
      if(lift>12 && lift<16 && beat>.95){
        this.stroke("#fff7bb",2,12,-8,22,-8);
        this.stroke("#fff7bb",2,17,-13,17,-3);
      }
    }else if(act==="water"){
      c.rotate(.83*beat-.24);
      this.stroke("#1d5960",3,-10,-1,-12,-12,6,-12,8,-3);
      this.stroke("#338e89",15,-7,4,7,4);
      this.stroke("#63d5bf",5,6,6,23,-9);
      this.stroke("#ffe390",7,20,-11,26,-6);
      if(beat>.55)for(let i=0;i<8;i++){
        const u=(t*1.6+i*.26)%1;
        this.oval(26+u*(8+i)+12*u*u,-10+(i%3-1)*u*6+14*u*u,1.8,2.4,"#9ae6fc");
      }
    }else if(act==="throw"){
      this.oval(1,0,6,6,"#effaff");
    }else{
      this.oval(2,2,11,8,"#9c5529");
      this.stroke("#633429",2,-8,0,-4,-10,5,-10,10,0);
      for(let i=0;i<4;i++)this.oval(i*5-6,-1-i%2*3,3.8,4,act==="feed"?"#ffd284":["#f37924","#ddb13d"][i%2]);
      this.stroke("#efb66a",3,-8,3,12,3);
    }
  }
  birds(t,x,y){
    for(let i=0;i<3;i++){
      const u=t-8-i*.8;
      if(u<0 || u>19)continue;
      const flight=Math.max(0,1-u/3,(u-16)/3);
      const hop=Math.max(0,Math.sin(u*3.1));
      const bx=x+47+i*24+flight*110+7*Math.sin(u*1.55);
      const by=y-6+i%2*9-132*flight-hop*6;
      this.oval(bx,by,9,6,"#475065");
      this.oval(bx-3,by+2,6,4,this.cold?"#e76b42":"#efbd59");
      this.oval(bx-6,by-4+hop*4,5,5,"#233442");
      this.oval(bx-8,by-5+hop*4,1,1,"white");
      this.stroke("#ffc04d",2,bx-11,by-3+hop*4,bx-14,by-2+hop*4);
      this.stroke("#26384b",4,bx+1,by-1,bx+10,by-2+(flight?Math.sin(u*16)*12:0));
    }
    if(t>9 && t<25)for(let j=0;j<9;j++){
      const f=clamp(((t-9)%4-.48-j*.04)/.95,0,1);
      if(f)this.oval(x+26+f*(24+j*6),y-35+37*f-75*f*(1-f),1.9,1.8,"#ce8135");
    }
  }
  flowers(x,y){
    for(let i=0;i<4;i++){
      const bx=x+i*11,by=y-14-i%2*8;
      this.stroke("#286746",3,bx,y,bx,by);
      this.oval(bx+4,by+10,5,2,"#84be65");
      for(let j=0;j<5;j++)this.oval(bx+Math.cos(j*1.257)*4,by+Math.sin(j*1.257)*4,3.4,3.4,i%2?"#f48885":"#fff7dd");
      this.oval(bx,by,2.7,2.7,"#ebac19");
    }
  }
  // Give each visit a stable cast and story. Returning to the card halfway
  // through an outing resumes the same scene instead of drawing a new group.
  outing(visit){
    const key=[visit,this.count,this.children,this.activity,this.sticky].join("/");
    if(this.plan?.key===key)return this.plan;
    const cast=this.residents(visit);
    const mode=[0,1,2,1,2,0,2,0,1][visit%9];
    const adults=cast.filter(a=>a && !a.kid);
    const leader=adults[(visit+Math.floor(visit/3))%adults.length];
    const at=cast.indexOf(leader);
    [cast[0],cast[at]]=[leader,cast[0]];
    if(mode===1)cast.length=1;
    if(mode===2 && cast.length>2){
      const guest=visit%4===0 && cast[1]?1:2;
      cast.length=3;
      cast[3-guest]=null;
    }
    const group=cast.filter(Boolean).length;
    const snow=["shovel","snow","build"].includes(this.activity);
    const task={
      shovel:"clear",snow:"birds",build:"sculpt",mow:"lawn",
      play:"birds",leaves:"rake",splash:"rain"
    }[this.activity];
    const rotation=Math.floor(visit/3);
    const games=snow?"snowballs":"ball";
    let story;
    if(this.activity==="splash")story="rain";
    else if(group===1)story=["birds","tea",task,this.activity==="mow"?"water":"photo"][(rotation+1)%4];
    else if(mode===2)story=[games,"birds","photo",task][rotation%4];
    else story=[task,"birds",games,this.activity==="mow"?"water":"photo",task,games][rotation%6];
    return this.plan={key,cast,story,group,build:this.sticky && !this.garden.snowman};
  }
  yard(t,visit){
    const {cast,story,group,build}=this.outing(visit);
    this.cast=cast;
    const arrive=(a,b)=>clamp((t-a)/(b-a),0,1);
    const ease=(a,b)=>{const u=arrive(a,b);return u*u*(3-2*u);};
    const pulse=(a,b)=>ease(a,a+.6)-ease(b-.6,b);
    const beat=(1-Math.cos(t*2.15))*.5;
    const busy=t>=9 && t<32;
    const partner=cast[2]?2:cast[1]?1:0;
    const playful=cast[2]?.kid;
    const packed=group>3;
    // Each lane has its own timing. Helpers move independently of the lead.
    const crew=[];
    for(const [i,actor] of cast.entries()){
      if(!actor)continue;
      const lane=[352,632,503,686,241,435][i];
      const drift=(packed?9:24)*(ease(9+i,12+i)-ease(20+i,24+i));
      const face=lane<500?1:-1;
      const x=lane+face*drift;
      const cycle=(t+i*2.7)%7;
      const skipping=actor.kid && t>8+i && t<26;
      const gesture=skipping?"skip":(i+visit)%2?"photo":"tea";
      const jump=skipping?Math.max(0,Math.sin((t-i)*4))*13:0;
      crew[i]={x,y:[300,298,321,323,314,295][i],face,gesture,jump,beat:pulse(t-cycle+1,t-cycle+4)};
    }
    const first=crew[0],second=crew[1],third=crew[2],mate=crew[partner];
    const work=(p,x,face,gesture,b=beat)=>Object.assign(p,{x,face,gesture,beat:b,jump:0});
    if(story==="clear"){
      const x=433-ease(10,31)*(packed?88:115);
      work(first,x,-1,"dig");
      if(t>9)this.stroke("#c3ac96",9,x-26,301,442,298);
      if(busy && (packed || !third || t<25 || t>27))for(let j=0;j<10;j++){
        const f=(t*2.15/(2*Math.PI)+.02-j*.011)%1;
        if(f>.53)continue;
        const u=f/.53;
        this.oval(x-39-u*(49+2*j),268-140*u*(1-u)+30*u+j%3*3,2+j%3,2,"#fff");
      }
    }
    if(story==="sculpt" || story==="clear"){
      const builder=story==="sculpt"?first:second;
      const canBuild=builder && build;
      if(canBuild){
        const left=builder===first;
        work(builder,left?535:626,left?1:-1,t<24?"build":"photo",t<24?beat:pulse(25,29));
        if(t<24)this.snowman(580,310,arrive(8,24));
        else if(!this.garden.snowman){
          this.garden.snowman=this.depth;
          saveGarden(this.garden);
          this.snowman(580,310,1);
        }
      }
      if(third && !packed){
        // Roll a snowball up to the builder, then back up for a photograph.
        const u=ease(10,16),v=ease(17,21);
        const x=(story==="clear"?475:405)+u*57-v*53;
        const toss=story==="clear" && t>21 && t<24;
        work(third,x,t>17 && t<24?-1:1,t<17?"roll":toss?"throw":t<24?"gather":"wave",t<17?.82:toss?ease(23,24):beat);
        if(story==="clear" && t>=24 && t<27){
          const f=arrive(24,25);
          if(f<1)this.oval(x-18+(first.x-x+18)*f,281-195*f*(1-f)-20*f,5,5,"#f7fdff");
          else {
            work(first,first.x,1,"angry");
            third.jump=Math.max(0,Math.sin((t-25)*5))*10;
          }
        }
        if(t>9 && t<17){
          const radius=(6+u*9)*(1-ease(16,17));
          this.oval(x+27,321-radius,radius,radius,"#bed5ee");
          this.oval(x+25,320-radius,radius*.85,radius*.82,"#fff");
        }
      }
    }else if(story==="birds"){
      const x=315+ease(8,11)*23-ease(24,28)*29;
      const scatter=(t-9)%4;
      work(first,x,1,"feed",scatter<0?0:Math.sin(Math.PI*clamp(scatter/1.3,0,1)));
      this.birds(t,x,304);
      if(second)work(second,634-27*pulse(11,26),-1,"photo",pulse(12,16)+pulse(20,25));
      if(third){
        const step=ease(11,16)-ease(23,27);
        const scatter=(t-12)%3.2;
        work(third,536-step*49,-1,t>23?"wave":"feed",Math.sin(Math.PI*clamp(scatter/1.2,0,1)));
        if(t>12 && t<23)for(let j=0;j<5;j++){
          const u=clamp(scatter-.45-j*.04,0,1);
          if(u)this.oval(third.x-21-u*(34+j*7),286+16*u-72*u*(1-u),2,2,"#ce8135");
        }
      }
    }else if(story==="photo"){
      work(first,327+32*pulse(10,27),1,"photo",pulse(10,15)+pulse(19,24)+pulse(26,30));
      if(partner){
        const posing=pulse(10,15)+pulse(19,24)+pulse(26,30);
        work(mate,518+32*ease(10,14)-57*ease(16,20),-1,posing>.4?"wave":"");
        if(second && second!==mate)work(second,632-38*ease(10,14)+28*ease(18,23),-1,"tea",pulse(13,16)+pulse(24,28));
        for(const at of [13,22,28]){
          if(t>at-.4 && t<at+.6)mate.jump=17*Math.sin(Math.PI*(t-at+.4));
        }
      }
    }else if(story==="tea"){
      const s=ease(10,16)-ease(22,28);
      work(first,329+100*s,t<20?1:-1,"tea",pulse(9,12)+pulse(16,20)+pulse(28,31));
    }else if(story==="snowballs" || story==="ball"){
      // Pass from one actual player to the next, including adult-only pairs.
      const snowy=story==="snowballs";
      const order=third && second?[first,third,second,third]:[first,mate];
      const age=clamp(t-10,0,20);
      const n=Math.floor(age/3.5),f=age%3.5;
      const sender=order[n%order.length],receiver=order[(n+1)%order.length];
      for(const player of third && second?[first,second,third]:[first,mate]){
        const home=player===first?340:player===third?494:625;
        const x=home+(packed?8:20)*Math.sin(age*1.1+home);
        const face=player===sender?Math.sign(receiver.x-x):Math.sign(sender.x-x);
        work(player,x,face,snowy?"gather":"wave",.45+.4*Math.sin(f*2));
      }
      if(busy){
        const u=clamp((f-1.1)/1.35,0,1);
        const from=sender.x+sender.face*21,to=receiver.x+receiver.face*20;
        if(snowy){
          sender.gesture=f<1.1?"throw":"wave";
          sender.beat=ease(t-f+.36,t-f+1.1);
          receiver.gesture=f<2.45?"wave":"gather";
          if(u>0 && u<1)this.oval(from+(to-from)*u,sender.y-48+(receiver.y-sender.y+13)*u-207*u*(1-u),6,6,"white");
          if(f>2.45 && f<2.95)receiver.jump=10*Math.sin((f-2.45)*Math.PI*2);
        }else{
          sender.gesture=f>.95 && f<1.45?"kick":"";
          const h=sender.y+(receiver.y-sender.y)*u-8-94*u*(1-u);
          const bx=from+(to-from)*u;
          this.oval(bx,h,8,8,"#f85e40");this.oval(bx-2,h-2,3.8,3.7,"#ffdfaa");
        }
      }
    }else if(story==="water" || story==="lawn"){
      if(story==="lawn"){
        const x=383-ease(9,31)*(packed?61:96);
        work(first,x,-1,"mow");
        if(t>9)this.stroke("#a4b968",8,x-35,302,348,302);
        for(let j=0;j<16;j++){
          const at=242+j*7;
          if(at<x-31)this.stroke("#44713a",2,at,301,at-2,294-j%4*2);
        }
        if(busy)for(let j=0;j<7;j++){
          const u=(t*2+j*.24)%1;
          this.stroke("#77b942",2,x-19+u*27,297-u*(1-u)*69,x-15+u*27,295-u*(1-u)*69);
        }
      }
      const gardener=story==="water"?first:second;
      if(gardener){
        const base=gardener===first?324:634;
        const side=gardener===first?1:-1;
        work(gardener,base+side*32*ease(15,20),side,"water",pulse(10,15)+pulse(20,26));
        this.flowers(base+(side>0?42:-78),305);
      }
      if(playful && !packed){
        // The child follows the butterfly, pausing as it settles on a flower.
        const chase=ease(10,14)-ease(17,21)+ease(23,26)-ease(28,31);
        const x=461+chase*61;
        work(third,x,t>17 && t<21 || t>28?-1:1,"wave");
        third.jump=Math.max(0,Math.sin((t-13)*3))*12*(pulse(12,16)+pulse(23,26));
        if(t>8 && t<32){
          const bx=x+29+18*Math.sin(t*1.6),by=252+15*Math.cos(t*2.7);
          const wing=3+3*Math.sin(t*14);
          for(const d of [-1,1])this.oval(bx+d*(wing+.5),by,wing,6,"#ffb22b");
          this.stroke("#754629",2,bx,by-3,bx,by+4);
        }
      }
    }else if(story==="rake"){
      const gag=playful && t>=16 && t<18.6;
      work(first,324+ease(9,15)*24,1,gag?"angry":"rake");
      const scatter=playful?ease(16,17.4):0;
      if(second)work(second,635-(packed?27:74)*pulse(11,28),-1,"basket");
      for(let j=0;j<5;j++){
        const u=(t/6+j*.27)%1;
        this.oval(286+j*59+u*60+Math.sin(u*19)*9,150+149*u,4,2.6,"#ef9834");
      }
      if(playful){
        work(third,517-(packed?56:107)*(ease(13,16)-ease(18,21)),t>17?1:-1,t<15?"gather":"wave");
        if(t>15 && t<16)third.jump=28*Math.sin((t-15)*Math.PI);
      }
      for(let j=0;j<31;j++){
        const f=(j*31%19)/19;
        const dx=(f-.5)*(125-80*arrive(9,15)+scatter*160*(1-ease(19,31)));
        const dy=Math.sin(j*3.14/5)*7-274*scatter*(1-scatter)*f;
        this.oval(397+dx,305+dy,5,2.6,["#bd5428","#ffb433","#e97c31"][j%3]);
      }
    }else if(story==="rain"){
      for(const [i,p] of crew.entries()){
        if(!p)continue;
        const u=ease(9+i,15+i)-ease(20+i,26+i);
        const dir=i===0?1:-1;
        work(p,p.x+dir*(packed?8:38)*u,t<18+i?dir:-dir,"umbrella");
      }
      if(playful){
        const phase=(t*.61)%1;
        work(third,485,1,"jump");
        this.oval(485,321,41,6,"#94d4ed");
        if(t>10 && t<26){
          third.jump=Math.max(0,Math.sin(phase*Math.PI*2))*21;
          if(phase>.5)for(let j=0;j<10;j++){
            const u=(phase-.5)*2;
            this.oval(485+(j%2?1:-1)*(12+(20+j*3)*u),320-u*(1-u)*(65+j*8),2.7,3.8,"#b7eeff");
          }
        }
      }
    }
    const poses=[];
    for(const [i,actor] of this.cast.entries()){
      if(!actor)continue;
      let {x:goal,y,gesture,face,jump,beat:rhythm}=crew[i];
      const start=[1,3.2,5.2,7.3,9.3,11.3][i];
      const end=group===1?29:[34,36.3,32,30,28,26][i];
      const duration=clamp(Math.abs(goal-529)/46+1.3,2.1,5.2);
      const out=ease(start,start+duration),back=ease(end,end+duration);
      const fraction=out-back;
      const strolling=out<1 || back>0;
      const px=529+(goal-529)*fraction,py=265+(y-265)*fraction+Math.sin(fraction*Math.PI)*7;
      if(strolling){
        face=(goal<529?-1:1)*(back>0?-1:1);
        gesture="";
      }else if(t<8 || t>end-.5)gesture=actor.kid?"wave":"";
      if(strolling || t<8)jump=0;
      const door=ease(start-.65,start+.16)-ease(end+duration-.35,end+duration+.42);
      if(!fraction && i<3)this.room(i,door);
      poses.push({i,px,py,face,gesture,fraction,door,actor,jump,rhythm});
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
      this.person(p.i,p.px,p.py,p.face,size,p.gesture,p.rhythm,false,p.jump);
      this.c.restore();
    }
  }
  residents(visit){
    // Up to six figures fit the mobile scene. Alternate larger households.
    const adults=this.count-this.children;
    const people=Array.from({length:this.count},(_,id)=>({id,kid:id>=adults}));
    const rotation=Math.floor(visit/9)*3+(visit%9<5?0:visit%9<7?1:2);
    const shift=this.count>6?rotation*5%(this.count-1):0;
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
