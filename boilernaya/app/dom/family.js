// The canvas covers the yard and path to the trees, in the same 720 × 338
// coordinates as the SVG. Figures are decorative, independent of HA presence.
// Durations include the walk out and back. Keep the longest outing well
// inside the shortest gap (302 s) so the next start never moves.
const outingSeconds={
  repair:40,decorate:72,packTree:65,pile:52,shape:57,slide:54,plant:48,assemble:64,bounce:44,
  inflate:54,swim:60,bike:20,ski:21,sled:17,forest:25,
  clear:34,photo:36,birds:40,rain:42,tea:45,snowballs:46,ball:48,
  water:50,rake:51,sculpt:54,lantern:55,lawn:58,scope:46,grill:105,dinner:120
};
// Smooth approach, optional pause, smooth release.
function gestureAt(t,a,b,r=1){
  const smooth=u=>{u=clamp(u,0,1);return u*u*(3-2*u);};
  return smooth((t-a)/r)*smooth((b-t)/r);
}
function yardEase(value){
  const u=clamp(value,0,1);
  return u*u*(3-2*u);
}
const yardStart=-45*60; // 23:15, preparation starts
const yardDinner=-15*60; // 23:45, guests arrive
// Use the civil time at the house. Some early W2 images always boot in UTC.
// Only the holiday clock uses this offset. The ordinary yard keeps its own time.
function yardZone(app){
  const run=app.familyRun, now=new Date();
  const near=now.getUTCMonth()===11 && now.getUTCDate()>=29 || now.getUTCMonth()===0 && now.getUTCDate()<=2;
  if(!near || !app.h || !run)return;
  const h=app.h,source=h.connection||h.user?.id||h;
  if(source===run.zoneSource){
    if(h.config?.time_zone ? h.config.time_zone===run.zoneName :
       run.zoneClock || Date.now()<run.zoneRetry)return;
  }
  run.zoneSource=source;
  run.zoneRetry=Date.now()+300000;
  run.zoneName=null;
  run.zoneClock=null;
  run.zoneMinute=null;
  const install=cfg=>{
    if(!cfg?.time_zone || app.familyRun!==run || run.zoneSource!==source)return;
    try{
      run.zoneClock=new Intl.DateTimeFormat("en-GB",{timeZone:cfg.time_zone,year:"numeric",
        month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    }catch{return;}
    run.zoneName=cfg.time_zone;
    run.zoneMinute=null;
    app.family?.schedule();
  };
  if(h.config?.time_zone)install(h.config);
  else if(h.callWS)Promise.resolve().then(()=>h.callWS({type:"get_config"})).then(install,()=>{});
}
function yardMidnight(run,ms){
  const minute=Math.floor(ms/60000);
  if(run.zoneMinute!==minute){
    const d=new Date(ms);
    let month=d.getMonth()+1,day=d.getDate(),hour=d.getHours(),min=d.getMinutes();
    if(run.zoneClock){
      const parts={};
      for(const field of run.zoneClock.formatToParts(d))parts[field.type]=+field.value;
      month=parts.month;day=parts.day;hour=parts.hour%24;min=parts.minute;
    }
    run.zoneMinute=minute;
    run.zoneSeconds=month===12 && day===31 || month===1 && day===1?
      (hour*60+min)*60-(month===12?86400:0):null;
  }
  return run.zoneSeconds==null?null:run.zoneSeconds+ms%60000/1000;
}


class GardenFamily {
  constructor(canvas,run){
    this.run=run;
    this.canvas=canvas;
    this.c=canvas.getContext("2d");
    this.moves=new Map();
    this.fall=now=>{
      this.weatherFrame=0;
      const canvas=this.drops;
      if(!canvas?.isConnected || !this.visible || document.hidden || canvas.closest(".in-scroll"))return;
      const dt=this.weatherAt?clamp((now-this.weatherAt)/1000,0,.06):0;
      this.weatherAt=now;
      const c=canvas.getContext("2d");
      c.setTransform(canvas.width/720,0,0,canvas.height/338,0,0);
      c.clearRect(0,0,720,338);
      c.lineCap="round";
      c.strokeStyle=c.fillStyle="#f5fbff";
      const speed=this.soft?.75:1;
      const gust=1+.09*Math.sin(now*.0014)+.05*Math.sin(now*.003);
      this.drift+=(this.crossWind-this.drift)*(1-Math.exp(-dt*1.6));
      for(const p of this.particles){
        const vx=(this.drift*gust*(p.flake?15:21)+(p.flake?11*Math.sin(p.phase+now*.0016):0))*p.z;
        const vy=p.speed*(1+Math.min(this.wind,20)*.012);
        p.x=(p.x+vx*dt*speed+784)%784;
        p.y=(p.y+vy*dt*speed)%390;
        const x=p.x-32,y=p.y-26;
        c.globalAlpha=p.z*.68;
        c.beginPath();
        if(p.flake){
          c.arc(x,y,2.25*p.z,0,2*Math.PI);
          c.fill();
        }else{
          c.lineWidth=1.65*p.z;
          c.moveTo(x,y);
          c.lineTo(x+vx*.031,y+vy*.031);
          c.stroke();
        }
      }
      if(!this.still && !this.motion.matches)this.weatherFrame=requestAnimationFrame(this.fall);
    };
    this.tick=now=>{
      this.frame=0;
      if(!canvas.isConnected)return this.stop();
      if(this.holiday){
        if(!this.last || now-this.last>=(this.soft?48:31)){
          this.last=now;
          const local=yardMidnight(this.run,Date.now());
          if(local==null || local< yardStart || local>=3600)return this.schedule();
          this.holiday.paint(local);
        }
        this.frame=requestAnimationFrame(this.tick);
        return;
      }
      if(!this.last || now-this.last>=(this.soft?31:15)){
        this.last=now;
        const t=this.clock();
        if(t<this.run.delay && !this.life.away){
          this.draw(0,0,true);
          this.next=this.run.delay-t;
        }else this.draw(Math.max(0,t-(this.run.delay||0)),this.run.visit);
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

    this.observer=new IntersectionObserver(([entry])=>{
      this.visible=entry.isIntersecting;
      this.schedule();
    });
    this.observer.observe(canvas);
  }
  // One foreground session survives dashboard redraws, tabs and scrolling.
  clock(){
    return (performance.now()-this.run.start)*this.rate/1000;
  }
  begin(){
    this.moves.clear();
    this.plan=this.run.plan=this.run.trip=null;
    this.calendar();
    this.resumeTask();
    this.run.start=performance.now();
    const key="boilernaya.outing."+(this.activity==="evening"?"night":"day");
    let index=0;
    try{
      index=Number(localStorage.getItem(key));
      if(!Number.isInteger(index) || index<0 || index>=216)index=0;
      localStorage.setItem(key,String((index+1)%216));
    }catch{index=Math.floor(Date.now()/1000)%216;}
    this.run.visit=index;
    // Keep the cadence across cold starts. Two quiet visits guarantee
    // a scene next time. Two active visits guarantee a pause.
    const l=this.life;
    const streak=Number.isInteger(l.streak)?clamp(l.streak,-2,2):0;
    const show=!streak || !!l.away || streak<=-2 || (streak<2 && Math.random()<(streak>0?.36:.64));
    l.streak=show?Math.min(2,Math.max(0,streak)+1):Math.max(-2,Math.min(0,streak)-1);
    this.run.delay=show?0:75+Math.floor(Math.random()*91);
    this.saveLife();
  }
  update(sky,motion,garden){
    const household=document.documentElement.dataset.household||"3,1";
    const [total,kids]=household.split(",").map(Number);
    this.count=Number.isInteger(total)?clamp(total,0,12):3;
    this.children=clamp(Number.isInteger(kids)?kids:1,0,this.count);
    this.garden=garden;
    const d=sky.dataset;
    this.weather=d.weather;
    this.depth=+d.depth;
    this.wind=+d.wind;
    this.crossWind=this.wind*(+d.cross||0);
    this.drift??=this.crossWind;
    this.drops=this.canvas.parentElement.querySelector(".drops");
    if(this.drops && this.precipitation!==this.weather){
      this.precipitation=this.weather;
      this.particles=Array.from({length:this.weather==="pouring"?150:96},(_,i)=>{
        const flake=this.weather.startsWith("snow") && (this.weather!=="snowy-rainy" || i%2);
        const z=.5+Math.random()*.76;
        return {flake,z,phase:Math.random()*6.28,x:Math.random()*784,y:Math.random()*390,
          speed:z*(flake?30+Math.random()*25:this.weather==="pouring"?590:405)};
      });
    }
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
    const dark=this.night || hour<7 || hour>=22;
    const sheltered=extreme || /rain|snow|fog|windy/.test(this.weather) || this.wind>=8 ||
      this.temp!=null && this.temp< -12;
    this.clear=/^(clear-night|sunny|partlycloudy)$/.test(this.weather);
    this.grill=!sheltered && this.temp>=10 && this.wind<6 && this.depth<.05 && this.pool<.15 && hour>=10 && hour<22;
    this.activity=dark && !this.lit?"rest":
      this.count===this.children?"inside":
      dark?sheltered?"inside":"evening":
      extreme || wet && (this.wind>7 || this.cold)?"inside":
      this.depth>.48?"shovel":sticky?"build":
      this.depth>.12?"snow":wet || this.pool>.15?"splash":this.season===3?"leaves":
      (this.season===2 || this.season===1) && this.temp>=12 && this.pool<.06?"mow":"play";
    this.sticky=sticky;
    this.calendar();
    const rate=this.soft?.78:1;
    if(this.run.start!=null && this.rate && this.rate!==rate){
      const now=performance.now();
      this.run.start=now-(now-this.run.start)*this.rate/rate;
    }
    this.rate=rate;
    // A long-running panel can cross the house's date boundary before
    // its own. Also re-arm after a clock correction or a late HA connection.
    const local=yardMidnight(this.run,Date.now());
    const waiting=local!=null && local< yardStart;
    const celebrating=local!=null && local>=yardStart && local<3600;
    const next=[household,this.weather,this.day,waiting,celebrating,this.run.storage,motion,this.activity,this.clear,this.grill,this.cold,this.sticky,this.lit,this.depth,garden.snowman].join("/");
    if(next!==this.state || this.holiday && !this.holiday.fitted()){
      this.state=next;
      this.schedule();
    }
  }
  schedule(){
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.weatherFrame);
    this.weatherAt=0;
    clearTimeout(this.sleep);
    clearTimeout(this.wake);
    this.sleep=this.frame=this.last=0;
    if(!this.visible || this.canvas.closest(".in-scroll") || document.hidden || !this.canvas.isConnected || !this.activity)return;
    if(this.drops)this.weatherFrame=requestAnimationFrame(this.fall);
    // A wall-clock alarm also wakes a sleeping house. Never keep a hidden
    // animation or a background RAF alive just to wait for midnight.
    const ms=Date.now(),local=yardMidnight(this.run,ms);
    const quiet=this.still || this.motion.matches;
    if(this.count && local!=null && local>=yardStart && local<3600){
      this.holiday??=new MidnightYard(this);
      this.holiday.paint(local);
      if(quiet){
        const edge=local<yardDinner?yardDinner:local<0?0:local<120?120:3600;
        this.wake=setTimeout(this.visibility,Math.ceil(Math.min(edge-local,60-ms%60000/1000)*1000));
      }else this.frame=requestAnimationFrame(this.tick);
      return;
    }
    if(this.holiday){
      this.holiday.finish();
      this.holiday=null;
      this.run.start=null;
    }
    if(this.count && local!=null && local< yardStart)
      this.wake=setTimeout(this.visibility,Math.ceil(Math.min(yardStart-local,300)*1000));
    if(quiet || !this.count || this.activity==="rest")this.draw(0,0,true);
    else{
      if(this.run.start==null)this.begin();
      this.frame=requestAnimationFrame(this.tick);
    }
  }
  stop(){
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.weatherFrame);
    this.weatherAt=0;
    clearTimeout(this.sleep);
    clearTimeout(this.wake);
    this.holiday?.finish();
    this.holiday=null;
    this.frame=this.sleep=0;
    this.observer.disconnect();
    this.motion.removeEventListener("change",this.visibility);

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
  person(i,x,y,dir,scale,act="",beat=0,inside=false,jump=0,pose={}){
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
    const face=follow("face",dir,7);
    const gaze=follow("gaze",pose.gaze??dir,11);
    const pitch=follow("pitch",pose.pitch||0,7);
    const crouch=follow("crouch",pose.crouch||0,9);
    const distance=smooth?Math.hypot(x-prev.x,(y-prev.y)*1.24)/scale:0;
    const stride=kid?32:37;
    const phase=smooth?(prev.phase+Math.min(distance/stride,dt*1.92))%1:0;
    const walk=follow("walk",smooth && !pose.glide?clamp(distance/dt/22,0,1):0,14);
    const bending=["dig","build","rake","gather","roll"].includes(act);
    const lean=follow("lean",.025+walk*.085+(pose.bend||0)+(bending?.48*beat:act==="mow"?.12:act==="water"?.2*beat:0));
    const liftHands=follow("liftHands",act==="photo"?19*beat:act==="tea"?16*beat:act==="throw"?22*beat:0);
    const wave=follow("wave",act==="wave" || act==="jump"?1:0);
    const cross=follow("cross",act==="angry"?1:0);
    const tool=["dig","rake","mow"].includes(act);
    const holding=tool || ["umbrella","build","tea","photo","water","feed","throw","basket","roll","gather"].includes(act);
    const reach=follow("reach",holding?1:0);
    const kick=follow("kick",act==="kick"?1:0,17);
    const prop=holding?act:smooth && reach>.02?prev.prop:"";
    const propSide=prop && smooth && prev.prop===prop?prev.propSide:Math.sign(dir)||1;
    const axis=follow("axis",pose.axis??(distance>.01?(x-prev.x)/(distance*scale):dir),15);
    const motion={id,t,x,y,inside,face,gaze,pitch,crouch,phase,walk,lean,wave,cross,reach,kick,prop,propSide,liftHands,act,axis};
    this.moves.set(i,motion);
    const breath=Math.sin(t*2.35+id*1.7);
    const pulse=Math.sin(phase*Math.PI*2);
    // Work in the actor's local frame. Feet stay on the ground during
    // stance. The swing phase clears the toe before the heel lands.
    const facing=pose.track??face;
    const strideAxis=axis;
    const seat=clamp(pose.seat||0,0,1);
    const weight=bending?beat*(1-walk):0;
    const hips=(pose.hips??(21-lean*4-crouch-weight*2.7))+
      walk*(1.55*pulse*pulse-.92)+breath*.29;
    c.save();c.translate(x,y);c.scale(scale,scale);
    if(!inside && !pose.noShadow)this.oval(0,0,Math.max(5,16-jump*.19),3.2,"#15263748");
    c.translate(0,-jump);
    for(const side of [1,-1]){
      const f=(phase+(side===1?.5:0))%1,u=(f-.5)*2;
      const swing=f>.5?Math.sin(u*Math.PI):0;
      const offset=f<=.5?.25-f:-.25+.5*u-Math.sin(u*2*Math.PI)*.145;
      let foot=mix(side*(4+weight*1.6),strideAxis*offset*stride+side*2.5*(1-Math.abs(strideAxis)),walk);
      let lift=walk*swing*swing*6+Math.min(1,jump/18)*(side>0?4:8);
      let ankle=walk*(swing*.42-.27*Math.max(0,1-f*8))*facing;
      if(side<0){foot+=kick*14*facing;lift+=kick*6;}
      foot=mix(foot,facing*(12+side*2),seat);
      const target=pose.feet?.[side>0?0:1];
      if(target){
        const w=target[2]??1;
        foot=mix(foot,target[0],w);lift=mix(lift,target[1],w);
        ankle=mix(ankle,target[3]||0,w);
      }
      const hx=side*(3-1.6*Math.abs(facing)),hy=-hips,fy=-3-lift;
      const length=Math.hypot(foot-hx,fy-hy)||1;
      const knee=facing*Math.sqrt(Math.max(0,10.6**2-length*length/4))/length;
      const kx=mix((hx+foot)/2+(fy-hy)*knee,facing*12+side*2,seat);
      const ky=mix((hy+fy)/2-(foot-hx)*knee,hy+1,seat);
      this.stroke(side===1?"#253047":"#374860",6.5,hx,hy,kx,ky,foot,fy);
      this.stroke(boot,5.5,foot-facing,fy-ankle,foot+facing*4,fy+4*ankle);
    }
    const sway=walk*Math.cos(phase*Math.PI*2)*8;
    const sx=face*(lean*21+cross*3)+sway*(1-Math.abs(face))*.15,sy=-hips-18+lean*5;
    const shoulder=7-3*Math.abs(face);
    const mug=prop==="tea"?liftHands/16:0;
    const arm=side=>{
      const start=sx+side*shoulder;
      let hand=start+side*(2+sway*strideAxis),level=sy+18-walk*(1+side*pulse);
      if(reach){
        hand=mix(hand,sx+face*((side>0?18:10)-mug*4),reach);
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
      // Hand targets are in the yard plane, so grips stay on moving props.
      const target=side<0?pose.hand:pose.farHand;
      if(target){
        const w=target[2]??1;
        hand=mix(hand,(target[0]-x)/scale,w);
        level=mix(level,(target[1]-y+jump)/scale,w);
      }
      // Avoid stretching arms across the scene when a prop is still
      // out of reach, e.g. approaching the table or handing off a tool.
      const limit=Math.min(1,23/Math.max(1,Math.hypot(hand-start,level-sy)));
      hand=start+(hand-start)*limit;level=sy+(level-sy)*limit;
      const dx=hand-start,dy=level-sy,d=Math.hypot(dx,dy)||1;
      const turn=clamp(dx/4,-1,1);
      const bend=Math.sqrt(Math.max(0,11**2-d*d/4))*(.48+.52*Math.min(1,Math.abs(dx)/9));
      const elbow=(start+hand)/2-turn*dy/d*bend;
      const elbowY=(sy+level)/2+Math.abs(dx)/d*bend;
      this.stroke(side>0?"#364450":coat,6.6,start,sy,elbow,elbowY,hand,level);
      this.oval(hand,level,3.6,3.8,winter?boot:skin);
    };
    arm(1);
    this.stroke("#18273499",22,sx,sy,0,-hips-4);
    this.stroke(coat,19,sx,sy,0,-hips-4);
    this.stroke(trim,1.8,sx+4*face,sy,4*face,-hips);
    this.stroke(trim,4,sx-8,sy-5,sx+8,sy-5);
    if(winter)this.stroke(trim,4,sx-6*face,sy-5,sx-14*face,sy+Math.sin(t*4+id));
    const r=kid?14:11;
    const look=gaze;
    c.save();c.translate(sx+2*look,sy-17+breath*.22);
    c.rotate(look*(lean*.61+cross*.15+pitch+.033*Math.sin(t*1.65+id)));
    if(id%3===1)this.oval(-10*look,-2+walk*pulse,7,10,hair);
    this.oval(0,0,r+1,r+1,hair);
    c.save();c.globalAlpha*=1-(pose.away||0);
    this.oval(3*look,1,r-2,r-1,skin);
    const blink=clamp(Math.abs((t+.71*id)%4.9-.11)*11,.1,1);
    for(const side of [-1,1]){
      const eye=4.5*side+look*3;
      if(side*look<-.7)continue;
      this.oval(eye,0,1.55,2.1*blink,boot);
      if(cross>.15)this.stroke(hair,1.8,eye-3*side,-3,eye+2*side,-3-cross*3);
    }
    this.oval(-look,4,2.6,1.8,"#f59075");
    this.oval((r+1)*look,3,2,1.7,"#ffb488");
    this.stroke(hair,4,-7*look,-1-8*(1-Math.abs(look)),-6*look,-8,6*look,-10);
    c.restore();
    if(winter){
      this.oval(-1,-8,r+1,8,coat);
      this.stroke(trim,5,-r,-5,r,-6);
      this.oval(-2,-17,4.6,4.6,trim);
    }else if(kid || prop==="mow"){
      this.oval(-1,-9,r+1,7,coat);
      this.stroke(trim,4,-r,-6,r+4*face,-6);
    }
    c.restore();
    if(pose.away){
      c.save();c.globalAlpha*=pose.away;
      this.stroke("#384561",15,0,sy+4,0,sy+10);
      this.stroke(trim,3,-4,sy+10,4,sy+10);
      c.restore();
    }
    if(cross>.03){
      c.save();c.globalAlpha*=cross;c.translate(sx,-hips-64);c.scale(cross,cross);
      this.stroke("#f44e36",3.3,-7,-4,-1,-2,0,-8,2,-2,8,-4,4,1,7,6,0,3,-4,8,-4,2,-9,2);
      c.restore();
    }
    if(prop && prop!=="gather" && prop!=="roll"){
      c.save();c.globalAlpha*=reach;c.translate(sx,sy);
      c.scale(propSide,1);
      if(["tea","photo","water","basket","feed","throw"].includes(prop)){
        c.translate(-4*mug,0);this.accessory(prop,beat,liftHands);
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
    if(pose.snow){
      const {x,y,r,loose,press}=pose.snow;
      this.oval(x,y,r*(1+.36*loose),r*(1-.5*loose),"#9cc5e9");
      this.oval(x-.4,y-.8,r*.88,r*(.77-.37*loose),"#fff");
      if(press || loose)for(let k=0;k<6;k++){
        const a=(t*2.35+k*.167)%1;
        this.oval(x+(k%2?1:-1)*(3+6*a),y+2+11*a*a,1.42*(1-a),1.42*(1-a),"#ecfaff");
      }
    }
    if(act==="skip"){
      const offset=-14+50*Math.sin((t-i)*4);
      c.beginPath();c.moveTo(-10,-22);
      c.bezierCurveTo(-40,-22+offset,40,-22+offset,10,-22);
      c.lineWidth=2.3;c.strokeStyle="#f25d44";c.stroke();
    }
    c.restore();
  }
  // Feet follow the floor behind the facade, not the bottom of the glass.
  // At the side wall both floor height and perspective vary with x.
  room(i,t,seed,depart=false){
    const c=this.c,actor=this.cast[i];
    const pane=depart?i:actor.kid?1:(i+Math.floor(seed/3))%3;
    const [center,span]=[[467,36],[625,67],[309,50]][pane];
    const dir=depart?(pane===1?-1:1):seed%2?1:-1;
    const smooth=u=>{u=clamp(u,0,1);return u*u*(3-2*u);};
    const pause=1.7+seed%3*.46;
    const stop=center+(pane===2?dir*16:pane===1?dir*5:0);
    const arrive=span/26+.5,leave=arrive+pause;
    // Enter at walking speed, decelerate at the glass, then continue
    // through the opposite jamb. A glance begins before the body turns.
    const delta=depart?t*37:t<arrive?-span*(1-t/arrive)**1.45:
      t>leave?span*((t-leave)/arrive)**1.45:0;
    const x=stop+dir*delta;
    if(Math.abs(x-center)>span+18)return;
    const feet=pane===0?265-(x-center)*.065:pane===1?255-(x-center)*.071:253+(x-center)*.2;
    const size=(pane===0?1.07:pane===1?.92:1.04+(x-center)*.001)*(actor.kid?.77:1);
    const look=depart?0:smooth((t-arrive+.65)/.7)*smooth((leave-t+.18)/.56);
    const sip=smooth((t-arrive)/.68)*smooth((leave-t)/.72);
    const cup=!depart && !actor.kid && seed%3===0;
    const pose={gaze:dir*(1-look)+look*.18*Math.sin(t*2),pitch:-.11*look};
    if(!cup && look>0){
      const angle=Math.sin((t-arrive)*6.8);
      pose.hand=[x-(pane===1?13:6)+angle*3,feet-(pane===1?52:47)*size,look];
    }
    c.save();c.beginPath();
    if(pane===0)c.rect(459.5,181,17,45.5);
    else if(pane===1){
      c.rect(588,180,21,76);c.rect(615,181,28,72);
    }else{
      c.rect(285,179,16,39);c.rect(318,173,15,48);
    }
    c.clip();
    c.globalAlpha=this.lit?.89:.76;
    this.person(i,x,feet,dir*(1-.82*look),size,cup?"tea":"",sip,true,0,pose);
    // Keep glass highlights and the back of the sofa in front of occupants.
    if(pane===1){
      c.fillStyle="#182832aa";c.fillRect(588,241,68,17);
      this.stroke("#fff6e533",5,603,177,586,238);
    }else this.stroke("#fff6e51a",3,center+7,176,center-5,219);
    c.restore();
  }
  snowman(x,y,progress,size=1,missing=""){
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
      for(const sign of [-1,1])if(sign===1 || missing!=="arm")this.stroke("#624631",2.5,sign*11,-33,sign*25,-43);
      this.oval(0,-32,2,2,"#334456");this.oval(0,-24,2,2,"#334456");
    }
    if(progress>.65){
      snow(-53,11*Math.min(1,(progress-.65)*4));
      this.stroke("#d9383d",5,-9,-43,9,-43,11,-32);
    }
    if(progress>.91){
      this.oval(-5,-55,1.8,2,"#263749");this.oval(3,-55,1.8,2,"#263749");
      if(missing!=="nose")this.stroke("#f0882c",3,-2,-51,-12,-50);
      if(missing!=="hat"){
        this.stroke("#20354a",8,-4,-65,5,-65);
        this.stroke("#20354a",4,-11,-62,10,-62);
      }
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
  // Only decorative state is local to this HA profile. No actual presence,
  // GPS data or device events are used to simulate an outing.
  calendar(){
    const now=new Date(),month=now.getMonth(),date=now.getDate(),year=now.getFullYear();
    const day=Math.floor(Date.UTC(year,month,date)/86400000);
    this.festive=month===11 && date>=15 || month===0 && date<=14;
    this.afterHolidays=month===0 && date>14 || month===1;
    const winter=month<6?year-1:year;
    const key=(this.garden.key||"local").split(".garden.")[0]+".yard-v1";
    if(this.run.storage!==key){
      this.run.storage=key;
      this.run.life={};
      this.run.plan=this.run.trip=null;
      try{
        const data=JSON.parse(localStorage.getItem(key));
        if(data && typeof data==="object" && !Array.isArray(data))this.run.life=data;
      }catch{}
    }
    const life=this.life=this.run.life;
    this.day=day;
    if(life.winter!==winter)Object.assign(life,{winter,tree:false,hill:0});
    if(life.tree && !this.festive && !this.afterHolidays)life.tree=false;
    if(life.summer!==year)Object.assign(life,{summer:year,flowers:false,bounce:false,pool:false});
    if(this.depth<.12 && life.hill){
      life.hill=0;
      this.saveLife();
    }
    this.summer=this.season===2 && this.depth<.07;
    if(this.run.trip && this.run.trip.cast.some(a=>a.id>=this.count || a.kid!==(a.id>=this.count-this.children)))
      this.run.trip=null;
    if(life.away && (!["bike","ski","sled","forest"].includes(life.away.kind) ||
       life.away.household!==this.count+"/"+this.children || !Number.isFinite(life.away.at) ||
       !Array.isArray(life.away.ids) || !life.away.ids.length || life.away.ids.length>2 ||
       life.away.ids.some(id=>!Number.isInteger(id) || id<0 || id>=this.count))){
      delete life.away;
      this.run.trip=null;
      this.saveLife();
    }
  }
  saveLife(){
    try{localStorage.setItem(this.run.storage,JSON.stringify(this.life));}catch{}
  }
  project(){
    const l=this.life;
    if(this.afterHolidays && l.tree)return "packTree";
    if(this.festive && !l.tree)return "decorate";
    if(this.activity==="evening" || this.activity==="splash")return;
    if(this.depth>=.2 && l.snowDay!==this.day){
      if(!this.garden.snowman && (this.sticky || l.hill===2))return "sculpt";
      if(!l.hill)return "pile";
      if(l.hill===1)return "shape";
    }
    if(this.summer && this.temp>=12 && l.warmDay!==this.day){
      if(!l.flowers)return "plant";
      if(!l.watered || l.watered<l.planted)return "water";
      if(this.children && !l.bounce)return "assemble";
      if(this.temp>=20 && !l.pool)return "inflate";
    }
  }
  // A short visit is enough to start a project. Finish it off screen
  // on the next launch, but credit the day work actually began.
  resumeTask(){
    const job=this.life.started;
    if(!job || Date.now()<job.until)return;
    delete this.life.started;
    if(job.day>=this.day-90 && job.day<=this.day && (
      job.story==="decorate" && (this.festive || this.afterHolidays) ||
      job.story==="packTree" && this.afterHolidays ||
      ["pile","shape","sculpt"].includes(job.story) && this.depth>=.2 ||
      ["plant","water","assemble","inflate"].includes(job.story) && this.summer))
      this.finishTask(job.story,job.day);
    else this.saveLife();
  }
  finishTask(story,day=this.day){
    const l=this.life;
    if(story==="decorate" || story==="packTree")l.tree=story==="decorate";
    else if(["pile","shape","sculpt"].includes(story)){
      l.snowDay=day;
      if(story==="sculpt"){
        this.garden.snowman=this.depth;
        saveGarden(this.garden);
      }else l.hill=story==="shape"?2:1;
    }else if(["plant","water","assemble","inflate"].includes(story)){
      l.warmDay=day;
      if(story==="plant"){l.flowers=true;l.planted=day;}
      if(story==="water")l.watered=day;
      if(story==="assemble")l.bounce=true;
      if(story==="inflate")l.pool=true;
    }else return;
    delete l.started;
    this.saveLife();
  }
  outing(visit){
    const key=[visit,this.count,this.children,this.activity,this.run.storage].join("/");
    if(this.run.plan?.key===key && (this.run.plan.story!=="repair" || this.garden.snowman))return this.plan=this.run.plan;
    const l=this.life;
    const plan=this.routine(visit,key);
    const night=this.activity==="evening";
    const snow=this.depth>=.2;
    const project=this.project();
    const trip=!night && this.activity!=="splash" && this.wind<9 && visit%5===3;
    const nextTrip=snow?(l.ride==="ski"?"sled":"ski"):
      this.season===3 || this.summer && l.ride==="bike"?"forest":this.temp>=9?"bike":null;
    const games=[];
    if(l.hill===2 && this.depth>=.12)games.push("slide");
    if(this.summer && l.bounce && this.children)games.push("bounce");
    if(this.summer && l.pool && this.temp>=20)games.push("swim");
    if(this.summer && l.flowers && this.day>l.planted)games.push("water");
    const fresh=games.filter(g=>g!==l.last);
    let task;
    if(project==="packTree" || project && l.last!==project && (visit%2 || l.projectDay!==this.day)){
      task=project;
      l.projectDay=this.day;
    }
    else if(trip && nextTrip)task=nextTrip;
    else if(!night && this.garden.snowman && this.depth>=.2 && visit%3===1 && l.last!=="repair")task="repair";
    else if(!night && this.activity!=="splash" && fresh.length && (visit%2 || !l.last || l.last==="return"))
      task=fresh[Math.floor(visit/2)%fresh.length];
    if(task){
      plan.story=task;
      plan.project=task===project;
      plan.cast=night?plan.cast:this.residents(visit).slice(0,3);
      if(task==="repair")plan.cast=plan.cast.slice(0,1);
      if(["bike","ski","sled","forest"].includes(task)){
        plan.cast=plan.cast.filter(Boolean).slice(0,task==="sled"?1:2);
        plan.travel=true;
      }
    }else if(plan.story===l.last && this.activity!=="splash"){
      plan.story=night?(this.clear && l.last!=="scope"?"scope":l.last==="tea"?"photo":"tea"):
        l.last==="birds"?"photo":"birds";
    }
    plan.group=plan.cast.filter(Boolean).length;
    if(plan.group===1 && ["ball","snowballs"].includes(plan.story))plan.story="tea";
    plan.build=plan.story==="sculpt";
    this.run.plan=this.plan=plan;
    l.last=plan.story;
    this.saveLife();
    return plan;
  }
  routine(visit,key){
    const cast=this.residents(visit);
    // Night walks only cast adults. A single resident can stargaze alone.
    if(this.activity==="evening"){
      const n=this.count-this.children;
      const pair=Array.from({length:Math.min(2,n)},(_,i)=>({id:(visit+i)%n,kid:false}));
      const story=[pair.length===2?"dinner":"tea","lantern",this.clear?"scope":"photo",
        this.grill?"grill":"tea","photo",this.clear?"scope":"tea",pair.length===2?"dinner":"photo",
        this.grill?"grill":"tea"][visit%8];
      return {key,cast:pair,story,group:pair.length};
    }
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
      shovel:"clear",snow:"birds",build:"snowballs",mow:"lawn",
      play:"birds",leaves:"rake",splash:"rain"
    }[this.activity];
    const rotation=Math.floor(visit/3);
    const games=snow?"snowballs":"ball";
    let story;
    if(this.activity==="splash")story="rain";
    else if(group===1)story=["birds","tea",task,"photo"][(rotation+1)%4];
    else if(mode===2)story=[games,"birds","photo",task][rotation%4];
    else story=[task,"birds",games,"photo",task,games][rotation%6];
    if(this.grill && [2,5,6].includes(visit%9) && ["mow","play","leaves"].includes(this.activity))story="grill";
    return {key,cast,story,group};
  }
  // The barrel rotates about the fork. The eyepiece is also the actor's target.
  telescope(t,angle){
    const c=this.c;
    c.save();c.translate(327,239);
    this.oval(1,75,46,6,"#14213255");
    for(const [x,y] of [[5,68],[-31,76],[26,78]]){
      this.stroke("#182738",6,0,9,x,y);
      this.stroke("#9daac0",3,0,9,x*.72,y*.76);
      this.stroke("#273443",6,x-2,y,x+2,y);
    }
    this.stroke("#7186a1",3,-15,36,13,37);
    this.stroke("#21324a",11,0,15,0,-1);
    c.rotate(angle);
    this.stroke("#233548",10,8,0,36,0);
    this.stroke("#d8e1e9",6,24,0,36,0);
    this.stroke("#182433",7,35,-4,35,4);
    this.stroke("#26374b",5,-13,-5,-11,-13,4,-13);
    this.stroke("#21314a",20,-31,0,11,0);
    this.stroke("#d9e8ef",16,-29,0,12,0);
    this.stroke("#fbfbff",3,-30,-4,9,-4);
    this.stroke("#344c66",8,-32,-9,-32,9);
    this.oval(-36,0,3.8,11,"#74e3ff");
    this.stroke("#f4ae59",4,-23,-7,-23,7);
    this.oval(0,0,7.5,7.5,"#29425a");this.oval(0,0,3.5,3.5,"#97b4c6");
    this.oval(21,6,4,4,"#e39851");
    c.restore();
  }
  heart(x,y,u){
    if(u<=0 || u>=1)return;
    const c=this.c;
    c.save();c.translate(x+Math.sin(5*u)*3,y-17*u);
    const s=Math.min(1,6*u,5*(1-u))*(1+.1*Math.sin(u*13));
    c.scale(s,s);c.globalAlpha*=Math.min(1,4*(1-u));
    c.fillStyle="#ff796c";c.beginPath();c.moveTo(0,7);
    c.bezierCurveTo(-20,-6,-6,-14,0,-6);
    c.bezierCurveTo(6,-14,20,-6,0,7);c.fill();
    this.oval(-4,-5,2,1.3,"#ffe5cf");c.restore();
  }
  glow(x,y,r,alpha){
    const c=this.c,g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,"#ffdd8e");g.addColorStop(1,"#ff932500");
    c.save();c.globalAlpha*=alpha;this.oval(x,y,r,r,g);c.restore();
  }
  lantern(x,y){
    this.glow(x,y+15,42,.53);
    this.stroke("#363340",2.5,x-7,y+9,x,y,x+7,y+9);
    this.stroke("#283647",16,x,y+12,x,y+23);
    this.stroke("#ffbe53",12,x,y+12,x,y+22);
    this.stroke("#fff7be",6,x,y+15,x,y+20);
    for(const dy of [9,26])this.stroke("#473546",4,x-8,y+dy,x+8,y+dy);
  }
  // Evening furniture is drawn behind the couple. Glasses are drawn after
  // their hands, sharing the same stem coordinates as the arm targets.
  supperTable(t){
    const c=this.c;
    c.save();c.translate(406,287);
    this.oval(0,30,65,7,"#131a295e");
    for(const d of [-1,1]){
      const x=d*39;
      for(const k of [-8,8])this.stroke("#2a2736",3,x+k,15,x+k*1.3,30);
      this.stroke("#754734",5,x+10*d,13,x+14*d,-13);
      this.stroke("#c07c50",2,x+10*d,13,x+14*d,-13);
      this.stroke("#724332",6,x-10,15,x+10,15);
      this.stroke("#e39b69",2,x-10,13,x+10,13);
    }
    this.stroke("#332637",7,0,9,0,29);
    this.stroke("#744839",4,-16,30,16,30);
    c.fillStyle="#982e4b";c.beginPath();c.moveTo(-29,0);c.lineTo(29,0);
    c.lineTo(31,13);c.quadraticCurveTo(23,18,16,12);
    c.quadraticCurveTo(0,23,-16,12);c.quadraticCurveTo(-23,18,-31,13);c.fill();
    this.oval(0,0,30,6,"#ecad91");
    this.oval(0,-1,29,5,"#ffd7af");
    // Green champagne bottle with gold foil and a cream label.
    this.stroke("#193d36",7,12,-16,12,-5);
    this.stroke("#173831",3.8,12,-23,12,-15);
    this.stroke("#ffd477",4,12,-24,12,-21);
    this.stroke("#fff0b0",6,12,-10,12,-8);
    this.oval(12,-10,1.6,1.7,"#bc5a41");
    for(const [x,h] of [[-7,14],[1,19]]){
      const a=t*7+x;
      const flame=h+6+.6*Math.sin(a)+.33*Math.sin(a*2.35);
      this.glow(x,-flame,32,.56+.07*Math.sin(a));
      this.stroke("#a96232",5,x-2,-3,x+2,-3);
      this.stroke("#fff1cc",3.8,x,-5,x,-h);
      this.stroke("#ff9d39",3,x,-h-3,x+.8*Math.sin(a),-flame-1);
      this.oval(x,-h-4,1.4,2.2,"#fffde2");
    }
    c.restore();
  }
  flute(t,x,y,tilt){
    const c=this.c;
    c.save();c.translate(x,y);c.rotate(tilt);
    this.stroke("#e7f8ff",1.3,0,4,0,-4);
    this.stroke("#e7f8ff",1.5,-3,4,3,4);
    c.beginPath();c.moveTo(-3.7,-13);c.lineTo(-2.8,-6);
    c.quadraticCurveTo(0,0,2.8,-6);c.lineTo(3.7,-13);c.closePath();
    c.fillStyle="#ffe9ad77";c.fill();
    c.strokeStyle="#fff6ec";c.lineWidth=1.2;c.stroke();
    this.oval(0,-8,2.4,3.8,"#f8ba41");
    for(let i=0;i<3;i++)this.oval(i-1,-5-(t*4+i*2)%6,.58,.72,"#fff9ce");
    c.restore();
  }
  dinner(t,crew,equipment){
    const hold=(a,b,r)=>gestureAt(t,a,b,r);
    const toast=hold(11,17,1.65)+hold(93,99,1.65);
    const reach=hold(12.4,15.2,1.12)+hold(94.4,97.2,1.12);
    const together=hold(54,63,2);
    equipment(()=>this.supperTable(t));
    const glasses=[];
    for(const [i,p] of crew.entries()){
      const d=i?-1:1;
      const sit=hold(7.5+i*.82,105-i*.87,1.35);
      const sip=hold(16+i*.7,21+i*.7,1.6)+hold(i?37:41,i?42:46,1.6)+
        hold(i?78:73,i?83:78,1.6)+hold(98+i*.6,103+i*.6,1.6);
      const lift=Math.max(toast,sip);
      const speaking=hold(i?22:30,i?30:37)+hold(i?46:63,i?53:72)+hold(i?83:88,i?88:93);
      const nod=hold(i?33:26,i?36:29)+hold(i?68:50,i?71:53)+hold(i?89:85,i?92:87);
      const gesture=speaking*(.48+.36*Math.sin(2.6*t)+.13*Math.sin(4.3*t));
      const lean=.4*reach+.28*together+.08*speaking;
      const x=406-d*(40-3*reach-5*together);
      const hx=406-d*(21-13.8*reach-5*sip);
      const hy=281-12*lift-5*reach+(2.6+1.4*i)*sip;
      const grip=hold(9.8,22.7,1)+hold(i?35.8:39.8,i?43:47,1)+hold(i?76.8:71.8,i?84:79,1)+hold(91.8,104,1);
      const talkX=x+d*(14+5*gesture),talkY=293-21*gesture;
      p.x=x;p.y=317;p.face=d;p.gesture=sip?"sip":reach?"toast":"talk";
      p.pose={seat:sit,crouch:5*sit,bend:lean,
        pitch:-.24*sip-.32*reach+.17*nod*Math.sin(t*5)+.1*gesture-.11*together,
        hand:[talkX+(hx-talkX)*grip+(406-talkX)*together,
          talkY+(hy-talkY)*grip+(289-talkY)*together,sit],
        farHand:[x+d*15,285-7*gesture,sit]};
      const glass=[hx,hy,d*(.25*reach-.81*sip)];
      if(grip)glasses.push(glass);
      else equipment(()=>this.flute(t,...glass));
    }
    return ()=>equipment(()=>{
      for(const glass of glasses)this.flute(t,...glass);
      this.heart(406,243,(t-55)/6);
      this.heart(406,244,(t-95)/4);
    });
  }
  barbecue(t,flip,serve,done,flame=1,skewers=1){
    const cooked=clamp((t-11)/61,0,1);
    const heatLevel=(1-.7*done)*flame;
    const c=this.c;
    c.save();c.translate(388,313);
    this.oval(0,0,45,6,"#18263166");
    for(const i of [-1,1]){
      this.stroke("#283747",5,i*19,-24,i*24,-2);
      this.stroke("#546579",2,i*18,-19,i*22,-4);
      this.oval(i*24,-2,4,3,"#172a38");
    }
    this.stroke("#354957",4,-22,-9,22,-9);
    this.glow(0,-37,43,heatLevel*(.38+.1*Math.sin(7*t)));
    c.fillStyle="#2a3545";c.fillRect(-32,-37,64,17);
    this.stroke("#101f32",5,-33,-37,33,-37);
    for(let i=0;i<7;i++){
      const x=-25+8*i;
      this.oval(x,-25,2,2,flame?(i%2?"#ff8b38":"#ea5531"):"#303744");
      const heat=(t*1.35+i*.47)%1;
      this.oval(x,-35-4*heat,4,heatLevel*(4+heat*3),"#ff7629");
      this.oval(x,-37,2,heatLevel*(2+heat*4),"#ffd252");
    }
    c.save();c.globalAlpha*=skewers;
    // The nearest skewer rolls and rises with the cook's hand.
    for(let i=0;i<3;i++){
      const turn=i===2?flip:0;
      const y=-50+i*6-turn*10;
      this.stroke("#c9d2d7",2.4,-35,y,36,y);
      this.stroke("#914f2f",4,-42,y,-30,y);
      for(let j=0;j<5;j++){
        this.oval(-20+j*10,y,5,4,j%2?"#f19845":"#e87462");
        c.save();c.globalAlpha*=cooked;
        this.oval(-20+j*10,y,5,4,j%2?"#cb6231":"#873623");c.restore();
        this.oval(-21+j*10,y-2+4*turn,3,1.5,j%2?"#f7d064":"#723c29");
      }
    }
    c.restore();
    for(let j=0;j<4;j++){
      const life=(t*.42+j*.25)%1,dx=Math.sin(t+j)*8+life*(7+this.wind);
      c.save();c.globalAlpha*=.38*heatLevel*Math.sin(life*Math.PI);
      this.oval(dx-12+j*6,-52-56*life,4+life*9,6+life*8,"#fdf6e3");c.restore();
    }
    if(serve>0){
      const x=58,y=-38;
      for(const side of [-1,1])this.stroke("#473546",3,x+side*9,y+3,x+side*12,-1);
      this.stroke("#98633d",5,x-17,y+4,x+17,y+4);
      this.oval(x,y,16,5,"#eef1e6");
      this.oval(x-6,y-3,6,2.7,"#87b64a");
      this.oval(x+4,y-3,5,2,"#f39351");
      for(let i=0;i<3;i++){
        const u=clamp(done*3-i,0,1);
        if(u>0)this.oval(x-8+i*8,y-4-u*3,5*u,3*u,"#943d28");
      }
    }
    c.restore();
  }
  // Scenery lives in the same world coordinates as the performers.
  // Scoop from the ground, press the snow between both mittens, then
  // separate the hands for an overarm throw. All points use body units.
  packSnow(actor,size,q){
    const face=actor.face;
    const down=gestureAt(q,0,1.56,.62);
    const scoop=yardEase((q-.47)/.48);
    const lift=yardEase((q-.89)/.73);
    const press=gestureAt(q,1.37,2.44,.22);
    const squeeze=press*Math.sin((q-1.42)*16);
    const aim=yardEase((q-2.28)/.44);
    const cast=yardEase((q-2.68)/.34);
    const relax=yardEase((q-3.04)/.63);
    const throwArm=aim*(1-cast);
    const x=face*(14+down*4-27*throwArm+7*cast);
    const h=23+7*lift-19*down+2*squeeze+16*aim;
    const gx=actor.x+size*x,gy=actor.y-size*h;
    const gap=4+squeeze*1.65+3*(1-scoop);
    const split=1-yardEase((q-2.25)/.29);
    actor.pose={
      pitch:.41*down+.14*press-.18*aim,
      crouch:12*down+2*press,bend:.69*down+.14*press-.16*throwArm+.26*cast*(1-relax),
      hand:[gx-face*size*gap*split,gy+size*(2+press)*split,1-relax],
      farHand:[gx+face*size*gap,gy-2*size,split]
    };
    if(q>.47 && q<3.02)actor.pose.snow={x,y:-h,r:scoop*(5.65+.54*squeeze),loose:1-lift,press};
  }

  // Mirror the same hill and its rider into the snow behind the forecast.
  // Leave the porch, path and the barbecue clear, including between visits.
  hillX(x){return 178-(x-210)*.68;}
  hillY(y){return 309+(y-310)*.94;}
  // A lap goes up the steps, down the chute, then across
  // the flat foreground. Only the sliding part follows the hill profile.
  slide(actor,elapsed){
    const repeat=elapsed>=26.2;
    const u=Math.max(0,elapsed-(repeat?26.2:11));
    const step=clamp(u/.74,0,5);
    const n=Math.floor(step),q=step-n;
    const rise=n+yardEase((q-.14)/.8);
    const ready=yardEase((u-3.7)/.74);
    const sit=gestureAt(u,4.35,8.85,.75);
    const board=gestureAt(u,3.8,9.3,.73);
    const push=gestureAt(u,4.65,5.65,.43);
    const brake=gestureAt(u,6.85,8.25,.44);
    // Ease downhill under gravity, then coast and stop on the runout.
    const slide=clamp((u-5.3)/2.54,0,1);
    const travel=slide<.64?slide*slide/.64:1-(1-slide)**2/.36;
    const loop=repeat?0:yardEase((u-9.75)/5.35);
    const right=1-2*gestureAt(u,9.35,15.2,.52);
    const x=210+11*step+9*ready+155*travel-219*loop;
    const y=310-9.4*rise-3*ready+(this.hill(x)-262)*gestureAt(u,5.2,9.7,.3)
      +50*yardEase((u-9.4)/.3)+15*Math.sin(Math.PI*loop);
    const slope=Math.atan((this.hill(x+6)-this.hill(x-6))/12)*sit;
    const pose={glide:step<5 || board>.15,axis:right,seat:sit,
      hips:21-13*sit-2*Math.sin(Math.PI*q),pitch:.33*(1-ready)+.16*brake,
      bend:.19*(1-ready)+.34*push-.2*sit+.41*brake,
      disc:{flat:board,angle:slope}};
    if(step<5){
      // The trailing foot pushes off while the other clears the next tread.
      pose.feet=[1,-1].map(side=>{
        const lifts=(n%2?1:-1)===side;
        const across=lifts?yardEase(q):0;
        const ahead=lifts?2*across-1:0;
        return [11*(ahead-q),9.4*(ahead+n-rise)+1.4+(lifts?5*Math.sin(Math.PI*q):0),1];
      });
    }else if(sit){
      pose.feet=[1,-1].map(side=>[16+side*2,4+side-3*brake-14*Math.sin(slope),sit,.16*brake]);
    }
    pose.axis=-right;
    pose.disc.angle=-slope;
    if(pose.feet)for(const foot of pose.feet)foot[0]*=-1;
    Object.assign(actor,{x:this.hillX(x),y:this.hillY(y),face:-right,gesture:sit?"ride":"climb",jump:0,pose});
  }
  saucer(p,size){
    const c=this.c,{px:x,py:y,face}=p;
    const {flat,angle}=p.pose.disc;
    const dx=face*14*(1-flat),dy=-19+17*flat;
    const hx=x+(dx+flat*face*6)*size,hy=y+(dy-6)*size;
    p.pose.hand=[hx,hy];
    p.pose.farHand=[x-face*9*size,y-8*size,flat];
    c.save();c.translate(x+dx*size,y+dy*size);c.scale(size,size);
    c.rotate(angle+(1-flat)*face*.25);
    this.oval(0,0,6+14*flat,14-10*flat,"#ae3540");
    this.oval(0,-2,5+15*flat,13-10*flat,"#ff6c48");
    this.stroke("#ffe49a",1.9,-4,-4,4,-4);
    c.restore();
  }
  hill(x){
    const u=clamp((x-274)/126,0,1);
    return 308-46*(1-u*u*(3-2*u));
  }
  yardProps(plan,t=0,l=this.life,depth=this.depth,summer=this.summer){
    const c=this.c,s=plan?.story;
    const advance=clamp((t-8)/16,0,1);
    const progress=(name,done)=>s===name?advance:done?1:0;
    const hill=s==="pile"?advance:s==="shape"?1+advance:l.hill;
    if(hill && depth>=.12){
      c.save();c.translate(this.hillX(0),this.hillY(0));c.scale(-.68,.94);
      c.translate(0,308);c.scale(1,Math.min(1,hill)*Math.min(1,depth/.2));c.translate(0,-308);
      this.oval(307,308,99,8,"#52769455");
      c.fillStyle="#a6c8e0";c.beginPath();c.moveTo(207,309);
      c.quadraticCurveTo(235,257,269,262);
      c.bezierCurveTo(322,262,340,307,407,307);c.lineTo(407,312);c.closePath();c.fill();
      c.strokeStyle="#f6fcff";c.lineWidth=9;c.beginPath();c.moveTo(211,305);
      c.quadraticCurveTo(238,260,271,262);c.bezierCurveTo(323,262,342,308,404,308);c.stroke();
      if(hill>1){
        c.globalAlpha=hill-1;
        for(let i=0;i<4;i++)this.stroke("#6485a9",3,219+i*11,300-i*9,230+i*11,300-i*9);
        this.stroke("#83d5ee",4,269,261,288,263,309,269,347,293,376,305,400,307);
        this.stroke("#bf684c",3,264,260,264,232,281,237,264,241);
      }
      c.restore();
    }
    const packing=s==="packTree";
    const lights=packing?1-yardEase((t-9)/12):progress("decorate",l.tree);
    if((this.festive || this.afterHolidays || l.celebration) && l.tree || packing || s==="decorate"){
      const trunk=packing?1-yardEase((t-26)/.85):s==="decorate"?yardEase((t-5)/.9):1;
      if(trunk)this.stroke("#633e33",9,641,300-22*trunk,641,300);
      for(let j=0;j<3;j++){
        // Lift each section free, fold its branches and stack by the base.
        const fold=packing?yardEase((t-21-j*1.73)/1.62):
          s==="decorate"?1-yardEase((t-5.3-(2-j)*.94)/.94):0;
        if(fold===1)continue;
        const w=23+j*7,y=203+j*22;
        c.save();c.translate(641-23*fold,y+22+(265-y)*fold-9*Math.sin(Math.PI*fold));
        c.rotate(-1.54*fold);c.scale(1-.9*fold,1-.42*fold);c.translate(-641,-y-22);
        c.fillStyle=["#245352","#276961","#30816b"][2-j];
        c.beginPath();c.moveTo(641,y);c.lineTo(641+w,y+44);c.quadraticCurveTo(641,y+51,641-w,y+44);c.fill();
        const count=Math.floor(lights*18)-6*(2-j);
        for(let i=0;i<Math.min(6,count);i++){
          const x=641+(i-2.5)*w*.31,by=y+41-1.2*(i-2.5)**2;
          const color=["#ffd472","#ff826f","#80ede3"][(i+j)%3];
          this.oval(x,by,6+Math.sin(this.time*2+i*1.7),6,color+"40");
          this.oval(x,by,3,3,color);
        }
        c.restore();
      }
      if(lights>.94){
        c.fillStyle="#ffda66";c.beginPath();
        for(let i=0;i<10;i++){
          const a=i*Math.PI/5,r=i%2?5:12;c.lineTo(641+Math.sin(a)*r,204-Math.cos(a)*r);
        }
        c.fill();
      }
    }
    if(!summer)return;
    const plant=progress("plant",l.flowers);
    if(plant){
      this.oval(383,305,29,6,"#76462f");
      c.save();c.translate(366,305);c.scale(1,plant*(l.watered?1:.65));this.flowers(0,0);c.restore();
    }
    const bed=progress("assemble",l.bounce && this.children);
    if(bed){
      this.oval(276,309,51,7,"#232e3f40");
      for(const x of [234,255,296,318])this.stroke("#526176",4,x,309,x,309-18*bed);
      this.oval(276,310-18*bed,52,10,"#1586ad");
      this.oval(276,306-18*bed,52,10,"#60e4e6");
      this.oval(276,306-18*bed,44,7,"#283653");
    }
    const pool=progress("inflate",l.pool);
    if(pool){
      this.oval(592,311,65,10,"#17395355");
      for(let i=0;i<3;i++)this.oval(592,306-i*7*pool,61,11,["#357dc3","#6adbdc","#e7faff"][i]);
      this.oval(592,306-14*pool,54,8,"#37bbee");
      for(let i=0;i<4;i++){
        const x=552+i*21+Math.sin(this.time*2+i)*4;
        this.stroke("#bcf4ff",1.6,x,304+i%2*4-14*pool,x+9,304+i%2*4-14*pool);
      }
    }
  }
  // Departure and return share a path. Once out of view, wake only for
  // the return. A foreground event starts the return immediately.
  journey(time){
    const l=this.life;
    let trip=this.run.trip;
    if(!trip && l.away){
      const {kind,ids}=l.away;
      const cast=ids.map(id=>({id,kid:id>=this.count-this.children}));
      trip=this.run.trip={kind,cast,start:time,back:true};
    }
    if(!trip)return false;
    const {cast,kind}=trip;
    this.cast=cast;
    const duration=outingSeconds[kind];
    let age=time-trip.start;
    if(age>=duration && !trip.back){
      if(!l.away){
        l.ride=kind;
        l.away={kind,ids:cast.map(a=>a.id),at:Date.now(),household:this.count+"/"+this.children};
        this.saveLife();
      }
      const wait=Math.min(900-(age-duration)/this.rate,900-(Date.now()-l.away.at)/1000);
      if(wait>0){this.next=wait*this.rate;return true;}
      trip.back=true;trip.start=time;age=0;
    }
    if(age>=duration){
      delete l.away;
      l.last="return";
      this.run.trip=null;
      this.saveLife();
      return false;
    }
    this.time=age;
    const c=this.c,sign=trip.back?-1:1;
    const trail=trip.trail??=this.trail();
    // Stagger the doors and parking positions. Return in reverse order so
    // nobody rides through a parked bicycle or through the front door.
    const actors=cast.map((actor,i)=>{
      const u=(trip.back?duration-age:age)-2.55*i;
      const span=duration-2.55*(cast.length-1)-.35;
      const hiking=kind==="forest",start=hiking?2.8:4.15;
      const dock=i?0:72;
      const progress=clamp((u-start)/(span-start),0,1);
      const ramp=hiking?progress:progress<.18?progress**2/.3276:(progress-.09)/.91;
      const distance=(trail.length-1-dock)*ramp;
      const index=Math.min(trail.length-1,dock+distance),v=index%1;
      const a=trail[Math.floor(index)],b=trail[Math.ceil(index)];
      const y=a.y+(b.y-a.y)*v,scale=a.scale+(b.scale-a.scale)*v;
      const heading=a.heading+(b.heading-a.heading)*v;
      const ride=yardEase((u-2.85)/1.17);
      const walk=yardEase((u-.24)/2.75);
      const path=yardEase((u-.77)/2.25);
      const px=529+(a.x+(b.x-a.x)*v-529)*path;
      const py=265+16*yardEase((u-.24)/.76)+(y-281)*walk;
      const factor=actor.kid?.81:1;
      const near=.8+.2*walk;
      const size=factor*scale*near;
      const turn=heading*sign;
      const away=trip.back?0:1-Math.abs(turn);
      const side=turn<0?-1:1;
      const ratio=.08+.92*Math.abs(turn);
      const face=sign*(-.12-.88*yardEase((u-.35)/1.1))*(1-ride)+turn*ride;
      return {actor,i,u,span,ride,hiking,px,py,size,face,away,side,ratio,
        x:a.x+(b.x-a.x)*v,y,factor,scale,distance};
    });
    this.door(Math.max(...actors.map(p=>gestureAt(p.u,-.23,1.42,.51))));
    for(const p of actors.sort((a,b)=>a.py-b.py)){
      const {i,u,span,ride,hiking,px,py,size,face,away,side,ratio,x,y,factor,scale,distance}=p;
      const r=factor*scale;
      const phase=sign*distance/factor;
      const fade=yardEase((span-u)/.65);
      const pose={away,glide:!hiking && ride>.25,axis:face,pitch:.16*(1-ride)};
      const ski=kind==="ski";
      const cycle=phase*(2*Math.PI/79);
      const stride=yardEase(distance/31);
      const crank=phase/18;
      const roller=kind==="bike";
      const height=ride*(roller?6:ski?1:7);
      const point=(dx,dy)=>[x+side*ratio*r*dx,y+r*dy,ride];
      c.save();c.globalAlpha=fade;
      if(!hiking){
        c.save();c.translate(x,y);c.scale(r*side*ratio,r);
        this.oval(0,0,35,3.8,"#162b4440");
        if(roller){
          for(const j of [-20,22]){
            this.oval(j,-13,13,13,"#172a43");this.oval(j,-13,10.6,10.6,"#b5ced7");
            for(let k=0;k<4;k++){
              const angle=distance/factor/13+k*Math.PI/4;
              const dx=10*Math.cos(angle),dy=10*Math.sin(angle);
              this.stroke("#f5ffff",1,j-dx,-13-dy,j+dx,-13+dy);
            }
            this.oval(j,-13,2,2,"#263950");
          }
          this.stroke("#ff8045",3,-20,-13,-4,-27,4,-12,-20,-13);
          this.stroke("#ff8045",3,-4,-27,17,-28,4,-12);
          this.stroke("#182c40",3,22,-13,16,-38,20,-38);
          this.stroke("#182c40",4,-10,-27,1,-27);
          const cx=6*Math.cos(crank),cy=6*Math.sin(crank);
          this.stroke("#2a4256",2,4-cx,-12-cy,4+cx,-12+cy);
          for(const j of [-1,1])this.stroke("#25384b",2,1+j*cx,-12+j*cy,7+j*cx,-12+j*cy);
          pose.feet=[1,-1].map(j=>[side*ratio*(4+j*cx),6-j*cy,ride,.12*j*side*Math.cos(crank)]);
          pose.bend=ride*(.28+.035*Math.sin(crank*2));
          pose.hips=21+ride*(.4*Math.cos(crank*2)-.5);
          pose.pitch=-pose.bend*.6;
          pose.hand=point(20,-38);pose.farHand=point(17,-38);
        }else if(ski){
          // Alternate a planted ski with a forward glide. During each
          // push the pole tip stays fixed on the snow behind the hand.
          const feet=[];
          const press=Math.sin(cycle*2-.5)*stride;
          pose.bend=ride*(.16+.1*press);
          pose.hips=20-1.6*press;
          for(const j of [1,-1]){
            const a=cycle+(j===1?0:Math.PI);
            const reach=Math.sin(a)*stride;
            const lift=2.3*Math.max(0,Math.cos(a))*stride;
            const foot=12*reach;
            this.stroke(j>0?"#e36745":"#146091",2.7,foot-24,j-lift,foot+24,j-lift,foot+30,-4-lift);
            feet.push([side*ratio*foot,lift-j,ride,side*lift*.05]);
            const hx=6-13*reach,hy=-34+5*reach-2*press;
            const plant=((a/(2*Math.PI)+.25)%1+1)%1;
            const tip=plant<.49?14-79*plant:-24.71+38.71*yardEase((plant-.49)/.51);
            const ty=plant<.49?0:-7*Math.sin(Math.PI*(plant-.49)/.51);
            const tx=-11+(tip+11)*stride;
            this.stroke("#384561",1.9,tx,ty,hx,hy,hx+1,hy-3);
            this.stroke("#eb704a",2.3,tx-2,ty-2,tx+2,ty-2);
            pose[j>0?"farHand":"hand"]=point(hx,hy);
          }
          pose.feet=feet;
        }else{
          this.stroke("#223a4d",14,-30,-8,6,-8);
          for(let j=0;j<6;j++){
            const a=-31+((j*7+distance)%42);this.stroke("#8997aa",2,a,-4,a+2,-9);
          }
          this.stroke("#243348",4,10,-2,40,-2,46,-7);
          this.stroke("#ee5544",13,-31,-18,18,-18,32,-23);
          this.stroke("#243348",8,-19,-25,2,-25);
          this.stroke("#243348",3,25,-20,17,-37,12,-37);
          this.oval(33,-23,6,3,"#ffeaaa");
          if(distance>1)for(let j=0;j<6;j++){
            const a=(distance/26+j*.17)%1;this.oval(-34-a*31,-6-12*a,3+3*a,3,"#fff9");
          }
          pose.seat=ride;pose.bend=ride*(.21+.034*Math.sin(phase*.35));
          pose.hand=point(15,-37);pose.farHand=point(17,-37);
        }
        c.restore();
      }
      if(u>.22 && u<span){
        c.globalAlpha*=yardEase((u-.22)/.46);
        if(hiking)pose.hand=[px+face*15*size,py-24*size];
        if(trip.back)pose.away=1-yardEase((u-.3)/.95);
        this.person(i,px,py-height*size,face,size,kind,0,false,0,pose);
        if(hiking){
          c.save();c.translate(px+face*15*size,py-16*size);c.scale(size,size);
          c.rotate(Math.sin(phase/6)*.12);
          c.strokeStyle="#78402a";c.lineWidth=2;c.beginPath();c.arc(0,0,10,Math.PI,0);c.stroke();
          if(trip.back)for(const j of [-7,1,7]){
            this.stroke("#ffe5b1",4,j,0,j,-6);this.oval(j,-6,5,3,j===1?"#ff8b38":"#a54b20");
          }
          this.stroke("#bd763d",10,-7,3,7,3);this.stroke("#f5bc63",3,-11,-1,11,-1);
          c.restore();
        }
      }
      c.restore();
    }
    return true;
  }
  // Sample the projected trail once per trip. One step through this
  // table corresponds to one unit on the ground, even near the horizon.
  trail(){
    const out=[];
    let prev,length=0;
    const segment=(ax,ay,bx,by,cx,cy,dx,dy)=>{
      for(let j=0;j<=640;j++){
        const u=j/640,v=1-u;
        const x=v**3*ax+3*v*v*u*bx+3*v*u*u*cx+u**3*dx;
        const y=v**3*ay+3*v*v*u*by+3*v*u*u*cy+u**3*dy;
        const tx=v*v*(bx-ax)+2*v*u*(cx-bx)+u*u*(dx-cx);
        const ty=v*v*(by-ay)+2*v*u*(cy-by)+u*u*(dy-cy);
        const scale=1-.81*yardEase((321-y)/80);
        if(prev)length+=Math.hypot(x-prev.x,(y-prev.y)*1.5)/scale;
        prev={x,y,scale,heading:tx/Math.hypot(tx,2.1*ty)};
        while(out.length<=length)out.push(prev);
      }
    };
    segment(480,319,333,331,102,326,102,282);
    segment(102,282,102,256,172,251,224,242);
    return out;
  }
  door(open){
    if(open<=0)return;
    const c=this.c;
    c.fillStyle=this.lit?"#ffdb98":"#647481";c.fillRect(518,192,22*open,71);
    this.stroke("#5e493e",2,518+22*open,193,518+22*open,262);
  }
  duration(plan){
    // Leave the last resident a few seconds to do something before returning.
    return Math.max(outingSeconds[plan.story],plan.group>3?41:0);
  }
  yard(elapsed,visit,plan){
    const {cast,story,group,build}=plan;
    const seconds=this.duration(plan);
    this.time=elapsed;
    // Map only the central span onto the shared blocking. Walks, hand
    // movements, cooking and conversation use their own real-time cues.
    const t=elapsed<8?elapsed:elapsed>=seconds-14?46+elapsed-seconds:
      8+(elapsed-8)*24/(seconds-22);
    this.cast=cast;
    const arrive=(a,b)=>clamp((t-a)/(b-a),0,1);
    const ease=(a,b)=>{const u=arrive(a,b);return u*u*(3-2*u);};
    const pulse=(a,b)=>ease(a,a+.6)-ease(b-.6,b);
    const beat=(1-Math.cos(elapsed*2.15))*.5;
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
      const jump=skipping?Math.max(0,Math.sin((elapsed-i)*4))*13:0;
      crew[i]={x,y:[300,298,321,323,314,295][i],face,gesture,jump,beat:pulse(t-cycle+1,t-cycle+4)};
    }
    const first=crew[0],second=crew[1],third=crew[2],mate=crew[partner];
    const work=(p,x,face,gesture,b=beat)=>Object.assign(p,{x,face,gesture,beat:b,jump:0});
    const c=this.c;
    const equipment=draw=>{
      c.save();c.globalAlpha=ease(0,.8)-ease(40,44);draw();c.restore();
    };
    let foreground;
    this.yardProps(plan,t);
    if(plan.project && !plan.started && t>=5 && t<24){
      plan.started=true;
      this.life.started={story,day:this.day,until:Date.now()+1000*(seconds-elapsed)/this.rate};
      this.saveLife();
    }
    if(!plan.completed && t>=24){
      plan.completed=true;
      this.finishTask(story);
    }
    if(story==="repair"){
      // A loose carrot, then a twig. Sometimes a gust takes the hat instead.
      const hat=visit%2===0;
      const size=Math.sqrt(Math.min(1,this.depth/(this.garden.snowman||1)));
      const part=hat?"hat":t<17?"nose":"arm";
      const [dx,dy]=hat?[0,-64]:part==="nose"?[-7,-51]:[-18,-38];
      const originX=580+dx*size,originY=310+dy*size;
      const start=part==="arm"?17:0,grab=hat?18:start?23:11;
      const fall=arrive(start,start+1.25),lift=ease(grab,grab+2.6);
      const x=originX+(552-originX)*fall*(1-lift)-Math.sin(fall*Math.PI)*(hat?32:4);
      const y=originY+(306-originY)*fall*fall*(1-lift)-Math.sin(lift*Math.PI)*4;
      this.snowman(580,310,1,size,part);
      const think=pulse(5,9)+pulse(19,22);
      const angry=visit%4===1?t>17:!hat && t<17;
      work(first,535+15*lift,1,think && angry?"angry":t>28?"wave":"watch");
      first.y=310;
      const bend=pulse(grab-1.6,grab+1.6);
      first.pose={crouch:13*bend,bend:.82*bend,pitch:.42*(bend+think)-.2*lift,
        hand:[x,y,pulse(grab-1,grab+3.6)]};
      foreground=()=>{
        c.save();c.translate(x,y);c.rotate(fall*(1-lift)*(hat?5.8:3.6));c.scale(size,size);
        if(hat){
          this.stroke("#20354a",8,-4,-1,5,-1);
          this.stroke("#20354a",4,-11,2,10,2);
        }else if(part==="nose")this.stroke("#f0882c",3,5,-1,-5,0);
        else this.stroke("#624631",2.5,7,5,-7,-5);
        c.restore();
        if(think && !angry){
          for(let j=0;j<3;j++)this.oval(518-j*6,242-j*6,(2+j)*think,(2+j)*think,"#fff");
        }
      };
    }else if(story==="decorate" || story==="packTree"){
      const pack=story==="packTree",rise=pack?1-ease(9,21):ease(9,24);
      const turn=(elapsed-8)/3.45;
      for(const [j,p] of [first,second].entries())if(p){
        const d=j?-1:1,cycle=turn+j*.44;
        const reach=gestureAt(cycle%1,.14,.95,.32)*pulse(9,25);
        const load=gestureAt(cycle%1,0,.42,.18)*pulse(9,25);
        const x=641-d*(51-26*rise);
        work(p,x,d,"hang");
        p.y=298;
        const raise=rise*reach;
        p.pose={pitch:.3*load-.41*raise,bend:.39*load+.22*reach,
          crouch:9*load+6*(1-rise)*reach,hand:[x+d*19,280-46*rise,reach],
          farHand:[x+d*12,282,load]};
        if(pack && t>=20.5){
          const join=ease(20.5,21.5),bend=join-ease(26.5,28);
          p.x+=d*join*16;
          const fold=clamp((t-21)/1.73,0,3);
          const pull=Math.sin(Math.PI*(fold%1));
          p.pose={pitch:.25*bend,bend:(.37+.2*pull)*bend,crouch:7*bend,
            hand:[p.x+d*16,251+31*ease(21,26)-9*pull,bend]};
        }
        if(!j && pack)p.pose.bundle=ease(22,26.8);
      }
      if(third)work(third,506+36*ease(10,15),1,t<23?"basket":"wave");
      equipment(()=>{
        this.stroke("#824632",13,566,298,589,298);
        this.stroke("#e5a667",5,562,291,593,291);
        for(let i=0;i<Math.ceil((1-rise)*4);i++)this.oval(566+i*7,289,3,3,i%2?"#ed7865":"#ffdc76");
      });
    }else if(story==="pile" || story==="shape" || story==="plant" || story==="assemble" || story==="inflate"){
      const x={pile:this.hillX(304),shape:this.hillX(304),plant:384,assemble:276,inflate:592}[story];
      const width={pile:54,shape:54,plant:37,assemble:55,inflate:62}[story];
      const side=story==="plant" || story==="inflate"?1:-1;
      const tool=story==="pile"?"dig":story==="shape"?"rake":"gather";
      for(const [p,d] of [[first,side],[second,-side]])if(p){
        const lift=p===first?beat:1-beat;
        work(p,x-d*(width+26-10*ease(10,23)),d,t>25?"photo":tool,t>25?pulse(26,30):lift);
        p.y=310;
        p.pose={crouch:busy?lift*8:0,pitch:.25};
        if(tool==="gather")p.pose.hand=[p.x+18*d,295-8*lift,pulse(10,24)];
      }
      if(third)work(third,story==="inflate"?440:488,side,t>24?"wave":"basket");
    }else if(story==="bounce" || story==="slide" || story==="swim"){
      const actor=third && playful?third:first;
      const wave=pulse(10,30);
      if(actor!==first)work(first,story==="swim"?481:450,story==="swim"?1:-1,"photo",pulse(12,16)+pulse(21,26));
      if(second)work(second,story==="swim"?685:548,-1,"wave");
      if(story==="bounce"){
        const age=Math.max(0,elapsed-11);
        const u=(age/1.26)%1;
        const lift=clamp((u-.22)/.78,0,1);
        const spring=age>0 && u<.22?Math.sin(Math.PI*u/.22):0;
        const flight=4*lift*(1-lift);
        const high=wave*(37+8*Math.sin(.93*age));
        work(actor,276,1,"jump");
        actor.y=289+spring*3;actor.jump=flight*high;
        const arms=wave*yardEase((u-.07)/.32)*(1-yardEase((u-.69)/.31));
        actor.pose={glide:true,crouch:spring*9*wave,bend:.28*spring,pitch:-.15*arms,
          hand:[257,263-25*arms-flight*high],farHand:[294,263-25*arms-flight*high]};
      }else if(story==="slide"){
        this.slide(actor,elapsed);
        if(actor!==first)work(first,262,-1,"photo",pulse(12,17)+pulse(23,28));
        if(second)work(second,334,-1,"wave");
      }else{
        const stroke=elapsed*3.2;
        const x=592+30*Math.sin(elapsed*.75)*wave;
        work(actor,x,Math.cos(elapsed*.75)>0?1:-1,"splash");
        actor.y=313;
        actor.pose={glide:true,crouch:5+2.7*Math.sin(stroke),pitch:.15*Math.cos(stroke),
          hand:[x+14+6*Math.cos(stroke),276-13*Math.sin(stroke)],
          farHand:[x-14+6*Math.cos(stroke),276+13*Math.sin(stroke)]};
        foreground=()=>{
          c.beginPath();c.ellipse(592,292,61,11,0,0,Math.PI);c.fillStyle="#41c9ee";c.fill();
          this.stroke("#77dbe8",12,538,304,561,309,621,309,646,304);
          c.beginPath();c.ellipse(592,292,59,11,0,0,Math.PI);c.lineWidth=5;c.strokeStyle="#e7faff";c.stroke();
          if(busy)for(let i=0;i<8;i++){
            const f=(elapsed*1.6+i*.13)%1;
            this.oval(x+(i%2?1:-1)*(12+24*f),288-82*f*(1-f),2,3,"#b6f8ff");
          }
        };
      }
    }else if(story==="dinner"){
      foreground=this.dinner(elapsed,crew,equipment);
    }else if(story==="scope"){
      // Take turns at the eyepiece. The first observer steps behind the
      // second on the way round, then they meet on the path back.
      const tilt=ease(8.7,10.6)-ease(13,14.4)+.48*(ease(21,22.3)-ease(24,25.4));
      const angle=.38+.14*tilt;
      const ex=327+35*Math.cos(angle),ey=239+35*Math.sin(angle);
      equipment(()=>this.telescope(t,angle));
      const swap=second?ease(15.6,19.5):0,meet=ease(26.5,29.3);
      const touch=second?ease(28.7,29.7)-ease(31.3,32.4):0;
      const observer=(p,x,y,focus,point,face)=>{
        work(p,x,face,focus?"focus":"watch");
        p.y=y;
        const scale=p===first?1.11:1.04;
        const sink=Math.max(0,(ey-y)/scale+52);
        p.pose={bend:.55*focus,crouch:sink*focus,pitch:-.94*focus-.49*point,
          hand:focus?[ex,ey+7,focus]:touch?[430,279,touch]:[x-24,y-55,point],
          farHand:[ex+7,ey+12,focus]};
      };
      const a=ease(7.5,9)-ease(13.9,15.2),b=ease(19.8,21.5)-ease(24.8,26.2);
      const x=388+90*swap;
      observer(first,x+(second?447-x:52)*meet,311-(second?24*(ease(15,16.3)-ease(18.9,20.2)):0),
        a+(second?0:b),second?pulse(20.3,23.2):pulse(16,18.3),second && t>15.5 && t<19?1:-1);
      if(second){
        observer(second,476-89*ease(16.6,19.8)+26*meet,315-5*ease(19,20)+2*meet,b,
          pulse(10,12.6)+pulse(14,15.6),t>26.4?1:-1);
        this.heart(430,229,arrive(29,33));
      }
    }else if(story==="lantern"){
      const walk=ease(9,16.4),back=ease(23.4,31.8);
      const x=379-112*walk+186*back;
      const pause=ease(16.1,17.4)-ease(22,23.3);
      const join=second?pause:0;
      work(first,x,t<17.3 || !second && t<22?-1:1,"lantern");
      first.y=312+Math.sin(walk*Math.PI)*6;
      first.pose={pitch:-.32*pause,gaze:t<16.8 || !second && t<21?-1:1,
        hand:[x+19,first.y-31,join]};
      if(second){
        const xx=x+56-18*pause-9*back;
        work(second,xx,t<23.4?-1:1,"watch");
        second.y=first.y+3;
        second.pose={pitch:-.23*pulse(18.5,21),hand:[x+19,first.y-31,join]};
        this.heart(x+19,229,arrive(18.1,22.1));
      }
      if(!this.cold)for(let k=0;k<6;k++){
        const life=(t*.33+k*.41)%1;
        const fx=230+k*47+14*Math.sin(k+t*.9),fy=266+16*Math.sin(2*k+t*1.35);
        const light=Math.sin(life*Math.PI)**2*(ease(6,9)-ease(29,33));
        this.glow(fx,fy,10,.5*light);
        this.oval(fx,fy,2*light,2*light,"#fff9a6");
      }
    }else if(story==="grill"){
      const u=elapsed;
      const hold=(a,b,r)=>gestureAt(u,a,b,r);
      // Turn the skewers in uneven batches, step back from the heat, then
      // serve. Smoke, charcoal and the colour of the food use elapsed time.
      let turn=0,flip=0;
      for(const at of [10,17,28,36,49,61,68,78,84]){
        turn+=hold(at-2,at+3.8,1.3);
        flip+=hold(at,at+2.2,.9);
      }
      const serve=second && !cast[1].kid;
      const ready=clamp((u-78)/9,0,1);
      const rest=hold(21,25)+hold(40,46)+hold(53,58)+hold(72,76);
      equipment(()=>this.barbecue(u,flip,serve,ready));
      work(first,315+10*turn-16*rest,1,"grill");
      first.y=313;
      first.pose={pitch:.22*turn-.1*rest,bend:.2*turn,crouch:2*turn,
        hand:[346,275-flip*10,turn],farHand:[342,269,.6*turn]};
      if(rest)first.pose.hand=[first.x+14,254,rest];
      if(serve){
        const offer=hold(11,17,2)+hold(31,37,2)+hold(57,63,2)+hold(76,90,2);
        const wave=hold(9,11,.6)+hold(20,23)+hold(42,45)+hold(70,73);
        work(second,504-32*offer,-1,"serve");
        second.y=315;
        second.pose={bend:.27*offer,pitch:.3*offer,hand:[453,273-8*ready,offer],
          farHand:[480,250,wave]};
      }
      if(third){
        const skip=hold(11,26,5)+hold(43,60,6)+hold(68,79,5);
        const play=hold(12,23)+hold(44,57)+hold(69,78);
        const wave=hold(29,34)+hold(60,64)+hold(82,88);
        const right=u>11 && u<18 || u>43 && u<51 || u>68 && u<73;
        work(third,553+53*skip,right?1:-1,playful?(play?"skip":wave?"wave":"watch"):"photo",wave);
        if(playful)third.jump=14*Math.max(0,Math.sin((u-2)*4))*play;
      }
      if(crew[5])work(crew[5],186,1,"tea",pulse(16,20));
    }else if(story==="clear"){
      const x=433-ease(10,31)*(packed?88:115);
      work(first,x,-1,"dig");
      if(t>9)this.stroke("#c3ac96",9,x-26,301,442,298);
      if(busy && (packed || !third || t<25 || t>27))for(let j=0;j<10;j++){
        const f=(elapsed*2.15/(2*Math.PI)+.02-j*.011)%1;
        if(f>.53)continue;
        const u=f/.53;
        this.oval(x-39-u*(49+2*j),268-140*u*(1-u)+30*u+j%3*3,2+j%3,2,"#fff");
      }
    }
    if(story==="sculpt" || story==="clear"){
      if(build){
        work(first,535,1,t<24?"build":"photo",t<24?beat:pulse(25,29));
        if(t<24)this.snowman(580,310,arrive(8,24));
        else this.snowman(580,310,1);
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
      // One cheeky bird ignores the crumbs and lands on the feeder's head.
      if(visit%2 && t>11 && t<25){
        const perch=ease(11,15)-ease(21,25);
        const bx=x+136*(1-perch),by=(this.cold?209:218)+74*(1-perch)-42*Math.sin(Math.PI*perch);
        if(t>16 && t<21){work(first,x,1,"watch");first.pose={pitch:-.48};}
        foreground=()=>{
          this.oval(bx,by,9,6,"#314963");
          this.oval(bx-5,by+2,5,4,"#ed9236");
          this.oval(bx-6,by-2,1.5,1.5,"white");
          this.stroke("#d9993a",2,bx-9,by,bx-13,by+1);
          this.stroke("#6786a8",5,bx,by,bx+9,by-3+10*(1-perch)*Math.sin(22*elapsed));
        };
      }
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
      const turn=snowy?4.78:3.5;
      const n=Math.floor(age/turn),f=age%turn;
      const sender=order[n%order.length],receiver=order[(n+1)%order.length];
      for(const player of third && second?[first,second,third]:[first,mate]){
        const home=player===first?340:player===third?494:625;
        const x=home+(packed?8:20)*Math.sin(age*1.1+home);
        const face=player===sender?Math.sign(receiver.x-x):Math.sign(sender.x-x);
        work(player,x,face,snowy?"watch":"wave",.45+.4*Math.sin(f*2));
      }
      if(busy){
        const u=clamp((f-1.1)/1.35,0,1);
        const from=sender.x+sender.face*21,to=receiver.x+receiver.face*20;
        const aim=gestureAt(f,.1,1.52,.38);
        const catchBall=gestureAt(f,1.93,3.35,.48);
        sender.pose={bend:.26*aim,crouch:3*aim,pitch:-.24*aim};
        receiver.pose={bend:.29*catchBall,crouch:6*catchBall,pitch:.16*catchBall};
        if(snowy){
          const size=cast[crew.indexOf(sender)].kid?.83:sender===first?1.11:1.04;
          sender.face=Math.sign(receiver.x-sender.x);
          receiver.face=-sender.face;
          sender.gesture="pack";receiver.gesture="dodge";
          this.packSnow(sender,size,f);
          const ball=(f-3.02)/.98,edge=sender.x+sender.face*21*size;
          const impact=gestureAt(f,3.8,4.7,.35);
          receiver.pose={bend:-.14*impact,pitch:-.13*impact};
          receiver.jump=impact*7;
          if(ball>=0 && ball<1){
            const x=edge+(receiver.x-edge)*ball;
            const y=(sender.y-46*size)*(1-ball)+(receiver.y-41)*ball-174*ball*(1-ball);
            foreground=()=>this.oval(x,y,5.3,5.3,"#f7fdff");
          }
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
      const gardener=story==="water"?first:null;
      if(gardener){
        const base=gardener===first?324:634;
        const side=gardener===first?1:-1;
        work(gardener,base+side*32*ease(15,20),side,"water",pulse(10,15)+pulse(20,26));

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
      let {x:goal,y,gesture,face,jump,beat:rhythm,pose}=crew[i];
      const start=[1,3.2,5.2,7.3,9.3,11.3][i];
      const length=Math.hypot(goal-529,(y-265)*1.32);
      const duration=clamp(length/(actor.kid?60:56)+.83,2.15,5.8);
      const leave=story==="dinner"?(i?33:36):group===1?33:[34,36.3,32,30,28,26][i];
      const end=Math.max(start+duration+1,seconds-46+leave);
      const travelTime=at=>clamp((elapsed-at)/duration,0,1);
      // Step off the porch before turning along the path. Accelerate
      // over the first stride and slow down again over the last one.
      const travel=u=>u<.2?u*u/.32:u>.8?1-(1-u)**2/.32:(u-.1)/.8;
      const out=travel(travelTime(start)),back=travel(travelTime(end));
      const fraction=out-back;
      const strolling=out<1 || back>0;
      const path=clamp((fraction-.09)/.91,0,1);
      const turn=yardEase(path/.23);
      const threshold=yardEase(fraction/.24);
      const step=clamp(fraction/.22,0,1);
      const px=529+(goal-529)*path*(.64+.36*turn);
      const around=(story==="dinner" || story==="grill") && !i;
      const skirt=story==="slide" && goal<300?23:around?22:6;
      const py=265+16*threshold+(y-281)*path+Math.sin(path*Math.PI)*skirt;
      const disc=pose?.disc,bundle=pose?.bundle;
      if(strolling){
        const sign=(goal<529?-1:1)*(back>0?-1:1);
        face=sign*(.1+.9*turn);
        gesture="";
        pose={pitch:.26*(1-step),away:back>0?1-turn:0,disc,bundle,
          axis:sign*turn,gaze:sign*yardEase(path/.13)};
      }else if(elapsed<7.5 || elapsed>end-.5)gesture=actor.kid?"wave":"";
      if(strolling || t<8)jump=0;
      if(!strolling && actor.kid && gesture==="skip"){
        // The feet land before the next rope pass.
        const load=Math.max(0,-Math.sin((elapsed-i)*4));
        pose={...pose,crouch:load*4.5,bend:.14*load};
      }
      const door=gestureAt(elapsed,start-.65,end+duration+.42,.8);
      if(elapsed<start && i<3)this.room(i,elapsed-start+[.91,2,2.6][i],visit,true);
      poses.push({i,px,py,face,gesture,fraction,door,actor,jump,rhythm,pose});
    }
    const aperture=Math.max(...poses.map(p=>Math.max(0,p.door-Math.min(1,p.fraction*3))));
    this.door(aperture);
    for(const p of poses.sort((a,b)=>a.py-b.py)){
      if(!p.fraction)continue;
      this.c.save();
      const f=clamp(p.fraction*5,0,1);
      this.c.globalAlpha=f*f*(3-2*f);
      const size=(p.actor.kid?.83:p.i===0?1.11:1.04)*(.78+.22*p.fraction);
      if(p.fraction<.1){
        this.c.beginPath();this.c.rect(516-p.fraction*110,182,26+p.fraction*220,156);this.c.clip();
      }
      if(p.pose?.disc)this.saucer(p,size);
      if(p.pose?.bundle){
        const lift=ease(26,28),d=p.face;
        const x=p.px+d*18*size,y=p.py-9-24*size*lift;
        p.pose.hand=[x,y+3,p.pose.bundle];
        p.pose.farHand=[x-6*d,y,p.pose.bundle];
        const c=this.c;
        c.save();c.translate(x,y);c.scale(size*(d<0?-1:1),size*p.pose.bundle);
        this.stroke("#264e40",11,-16,0,16,0);
        for(let i=-2;i<3;i++)this.stroke("#31725a",5,5*i-7,-7,5*i,0,5*i-7,7);
        this.stroke("#e3be80",3,5,-7,5,7);
        c.restore();
      }
      const lamp=story==="lantern" && !p.i;
      const hx=p.px-16*size+1.6*Math.sin(t*5),hy=p.py-33*size;
      if(lamp)p.pose.farHand=[hx,hy];
      this.person(p.i,p.px,p.py,p.face,size,p.gesture,p.rhythm,false,p.jump,p.pose);
      if(lamp){
        this.c.translate(hx,hy);
        this.c.scale(size,size);
        this.lantern(0,0);
      }
      this.c.restore();
    }
    foreground?.();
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
  draw(t,offset=0,still=false){
    const c=this.c;
    c.setTransform(2,0,0,2,0,-292);
    c.clearRect(0,146,720,192);
    c.lineJoin="round";c.lineCap="round";
    this.time=t;
    this.next=0;
    const snowman=()=>{
      if(this.garden.snowman && this.depth>=.12)
        this.snowman(580,310,1,Math.sqrt(Math.min(1,this.depth/this.garden.snowman)));
    };
    if(still || !this.count || this.activity==="rest"){snowman();this.yardProps();return;}
    if(this.run.trip || this.life.away){
      snowman();this.yardProps();
      if(this.journey(t))return;
    }
    // Three outings per 18 minutes with different breaks. During the gaps,
    // a single silhouette sometimes crosses a window. No idle animation loop.
    const cycle=t%1080;
    const index=cycle<302?0:cycle<721?1:2;
    const visit=Math.floor(t/1080)*3+index+offset;
    const local=cycle-[0,302,721][index];
    const end=[302,419,359][index];
    const outside=this.activity!=="inside";
    const plan=outside && local<=120?this.outing(visit):null;
    const duration=plan?this.duration(plan):0;
    if(local>=duration || plan.story!=="repair")snowman();
    if(local<duration){
      if(plan.travel){
        this.run.trip={kind:plan.story,cast:plan.cast,start:t-local};
        this.yardProps();
        this.journey(t);
        return;
      }
      this.yard(local,visit,plan);
      return;
    }
    this.yardProps();
    const windows=[0,Math.max(duration+22,104+visit%31),221+visit%41];
    for(const [j,start] of windows.entries()){
      if(outside && !j)continue;
      if(local<start){this.next=start-local;return;}
      if(local>=start+9)continue;
      this.cast=this.residents(visit);
      const slots=this.cast.flatMap((actor,i)=>actor && i<3?[i]:[]);
      const i=slots[(visit+j)%slots.length];
      this.room(i,local-start,visit+j);
      return;
    }
    this.next=end-local;
  }

}
// An independent, seekable performance. Time is signed seconds from midnight,
// so switching tabs or reconnecting in the middle never replays the countdown.
class MidnightYard {
  constructor(family){
    this.f=Object.create(family);
    this.f.moves=new Map();
    this.f.cold=true;
    this.f.festive=true;
    this.bulbs=[];
    this.strand(271,167,331,153,5,7);
    this.strand(333,154,417,135,7,10);
    this.strand(417,135,563,152,12,16);
    this.strand(567,158,675,172,8,10);
    this.rays=Array.from({length:44},(_,j)=>{
      const a=j*2.399963,reach=.47+.53*Math.sqrt((j*37%43)/43);
      return [Math.cos(a)*reach,Math.sin(a)*reach];
    });
  }
  fitted(){
    const a=this.f.canvas;
    return a.height===676 && a.style.top==="0px" && a.style.height==="100%";
  }
  finish(){
    const a=this.f.canvas;
    a.style.removeProperty("top");
    a.style.removeProperty("height");
    if(a.height!==384)a.height=384;
  }
  paint(t){
    const f=this.f,c=f.c,canvas=f.canvas;
    if(!this.fitted()){
      if(canvas.height!==676)canvas.height=676;
      canvas.style.top="0px";canvas.style.height="100%";
    }
    const key=f.count+"/"+f.children;
    if(this.key!==key){
      this.key=key;
      f.moves.clear();
      f.cast=Array.from({length:f.count+2},(_,id)=>({
        id,kid:id<f.count && id>=f.count-f.children,guest:id>=f.count
      }));
      this.child=f.children?f.count-1:f.count;
      this.host=f.children===f.count?f.count:0;
    }
    this.t=t;
    this.returning=false;
    f.time=t-yardStart;
    this.c=c;
    c.setTransform(2,0,0,2,0,0);
    c.clearRect(0,0,720,338);
    c.save();
    c.lineJoin="round";c.lineCap="round";
    this.sky();
    this.lodge();
    this.crew=f.cast.map((a,i)=>this.seat(a,i));
    this.front=[];
    if(t<yardDinner)this.prepare();
    else if(t<0)this.welcome();
    else if(t>=120 && t<435)this.launch();
    else if(t>=435 && t<3570)this.play();
    if(t>=3570)this.goodnight();
    this.crew.sort((a,b)=>a.y-b.y);
    for(const p of this.crew)if(p.y<=300)this.actor(p);
    this.feast();
    for(const p of this.crew)if(p.y>300)this.actor(p);
    for(const item of this.front)item();
    this.twinkle();
    c.restore();
  }
  // Diffuse, local light. Do not flash the rest of the dashboard.
  halo(x,y,r,color,strength){
    const c=this.c,g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,color+"00");
    c.save();c.globalAlpha*=strength;
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);c.restore();
  }
  star(x,y,r,color,turn=0){
    const c=this.c;
    c.save();c.translate(x,y);c.rotate(turn);
    c.fillStyle=color;c.beginPath();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,d=i%2?r*.25:r;
      c.lineTo(Math.cos(a)*d,Math.sin(a)*d);
    }
    c.fill();c.restore();
  }
  burst(x,y,age,seed,r,near=false){
    if(age<0 || age>=2.95)return;
    const c=this.c,f=this.f;
    const palette=[["#ffd568","#ff8156"],["#ff83ba","#ffc36f"],["#50f3de","#a0dfff"],
      ["#c590ff","#ff8ac6"],["#ffb554","#fff0ab"],["#7cbcfe","#a5fff6"]];
    const [main,second]=palette[seed%palette.length];
    const willow=seed%4===0,ring=seed%5===1;
    const count=f.soft?24:near?44:36;
    const size=r*(1-Math.exp(-2.2*age));
    const fall=age*age*(willow?9:5);
    c.save();
    c.globalAlpha*=clamp((2.8-age)/1.4,0,1);
    this.halo(x,y,r*1.35,main,.48*Math.exp(-age*1.45));
    this.halo(x,y,18,main,.93*Math.exp(-age*3.2));
    this.star(x,y,11*Math.exp(-age*3.6),"#fff5ce",age*.7);
    const strength=c.globalAlpha;
    for(let j=0;j<count;j++){
      let [dx,dy]=this.rays[(j+seed*3)%44];
      if(ring && j%3){
        const angle=j*Math.PI*2/count;
        dx=Math.cos(angle);dy=Math.sin(angle)*.87;
      }
      const px=x+dx*size+age*2,py=y+dy*size+fall;
      const color=j%3===0?second:main;
      const delay=.17+.27*((j*13%9)/9);
      const tail=Math.max(0,age-delay);
      const back=r*(1-Math.exp(-2.2*tail));
      const bx=x+dx*back+2*tail,by=y+dy*back+tail*tail*(willow?9:5);
      const alpha=strength*(.72+.28*Math.sin(j+age*11));
      c.globalAlpha=alpha*.42;
      f.stroke(color,near?2.4:1.75,bx,by,px,py);
      c.globalAlpha=alpha;
      f.stroke(color,near?1.8:1.35,(bx+px)*.5,(by+py)*.5,px,py);
      f.oval(px,py,near?1.8:1.4,near?1.8:1.4,"#fff5d5");
      if(j%6===0)this.star(px,py,3.8,main,j);
      if(near && j%2===0)f.oval(bx,by,1,1,second);
    }
    c.restore();
  }
  sky(){
    const t=this.t,c=this.c;
    if(t<0 || t>903)return;
    c.save();
    // Occlude the distant shells with the roof and the tree line.
    c.beginPath();c.moveTo(132,0);c.lineTo(685,0);c.lineTo(670,125);
    for(const [x,y] of [[565,123],[565,105],[417,85],[330,108],[330,119],
      [267,135],[251,129],[215,178],[132,178]])c.lineTo(x,y);
    c.clip();
    for(const [start,end,interval] of [[0,25,1.15],[25,120,3.5],[120,435,5],[435,900,12]]){
      if(t<start || t>end+3.4)continue;
      const n=Math.floor((t-start)/interval);
      for(let i=Math.max(0,n-3);i<=n && start+i*interval<end;i++){
        const seed=i+start,age=t-start-i*interval;
        const hit=start===0 || seed%5===0;
        const x=[215,465,355,543,258,397,184][seed%7];
        const y=x<300?103+seed%15:62+seed%18;
        this.burst(x,y,age,seed,hit?67:44);
        if(hit)this.burst(x<330?487:204,x<330?71:98,age-.38,seed+2,49);
      }
    }
    c.restore();
  }
  strand(x,y,xx,yy,n,sag){
    let a=x,b=y;
    for(let i=1;i<=n;i++){
      const u=i/n,px=x+(xx-x)*u,py=y+(yy-y)*u+sag*4*u*(1-u);
      this.bulbs.push({a,b,x:px,y:py});
      a=px;b=py;
    }
  }
  garland(){
    const f=this.f,t=f.time;
    const count=Math.floor(t/75)*4+4*yardEase((t%75-23)/30);
    this.tip=null;
    for(let i=0;i<this.bulbs.length && i<count;i++){
      const {x,y,a,b}=this.bulbs[i];
      const progress=Math.min(1,count-i);
      const px=a+(x-a)*progress,py=b+(y-b)*progress;
      f.stroke("#1d263b",1.75,a,b,px,py);
      this.tip={x:px,y:py};
      if(progress<1)break;
      const color=["#ffd966","#ff7162","#6affe0","#ffe7b0"][i%4];
      const light=.68+.32*Math.sin(i*1.6+t*2.2);
      f.stroke("#2d3542",1.7,x,y,x,y+4);
      this.halo(x,y+5,10,color,.57*light);
      f.oval(x,y+5,2.4,3.1,color);
      f.oval(x,y+4.4,1.3,1.6,"#fffbe1");
    }
  }
  wreath(x,y,alpha=1){
    const c=this.c,f=this.f;
    c.save();c.globalAlpha*=alpha;c.translate(x,y);
    for(let i=0;i<14;i++){
      const a=i*.449;
      f.oval(10*Math.cos(a),10*Math.sin(a),4,4,i%2?"#246456":"#378660");
      if(i%2)f.oval(9*Math.cos(a),9*Math.sin(a),1.6,1.6,"#ffcf68");
    }
    f.stroke("#e6443e",4,-5,-14,5,-8,5,-14,-5,-8,-5,-14);
    c.restore();
  }
  lodge(){
    const c=this.c,f=this.f,t=f.time;
    this.garland();
    if(t>=623)this.wreath(530,208);
    // An event-only snowy strip, independent of the stored weather history.
    const frost=c.createLinearGradient(177,0,716,0);
    frost.addColorStop(0,"#bad5f200");frost.addColorStop(.14,"#b3cde8ed");
    frost.addColorStop(.86,"#b8d2e8eb");frost.addColorStop(1,"#b3cce100");
    c.fillStyle=frost;c.beginPath();c.moveTo(177,312);
    c.quadraticCurveTo(235,280,354,297);c.quadraticCurveTo(505,311,590,281);
    c.quadraticCurveTo(678,266,717,288);c.lineTo(717,338);c.lineTo(177,338);c.fill();
    if(t>=731 || f.life.tree){
      this.halo(640,233,65,"#ffbd55",.27*yardEase((t-743)/124));
      const newTree=!f.life.tree && t<944;
      f.yardProps(newTree?{story:"decorate"}:null,5+(t-731)*.09,{tree:true,celebration:true,hill:0},1,false);
      if(t>=944)this.star(641,204,16,"#fff5b4",.15*Math.sin(t));
    }
    for(let i=0;i<3;i++)if(t>=978+60*i)this.present(i,615+i*25,305+(i%2)*7);
    if(t>1140){
      const u=t-1140,roll=yardEase(u/16);
      c.save();c.globalAlpha*=yardEase(u/3);
      c.translate(494-285*roll,264+46*roll+13*Math.sin(Math.PI*roll));
      c.scale(.74,.74);c.translate(-388,-313);
      f.barbecue(Math.max(0,u-39),.5+.5*Math.sin(u*1.35),0,yardEase((this.t-450)/1500),yardEase((u-24)/4),yardEase((u-48)/9));
      c.restore();
    }
    if(t>=1320){
      const carry=yardEase((t-1320)/21);
      this.table=[529-195*carry,244+42*carry-9*Math.sin(carry*Math.PI)];
    }else this.table=null;
    f.lantern(691,281);
  }
  twinkle(){
    const f=this.f,t=f.time;
    if(!this.f.drops)for(let i=0;i<38;i++){
      const z=1+i%3*.45;
      const x=180+(i*153+7*t+Math.sin(.9*t+i)*8)%524;
      const y=(i*41+t*(7+i%6)*z)%337;
      f.oval(x,y,z,z,"#f1f8ffac");
    }
  }

  feast(){
    if(!this.table)return;
    const f=this.f,c=this.c,s=f.time;
    c.save();c.translate(...this.table);
    c.globalAlpha*=yardEase((s-1320)/6);
    c.scale(.28+.72*yardEase((s-1320)/13),1);
    f.oval(0,29,92,8,"#28395146");
    for(const side of [-1,1]){
      f.stroke("#543443",6,side*54,5,side*57,29);
      f.stroke("#af7154",2,side*54,5,side*57,28);
    }
    f.oval(0,0,73,9,"#ae7343");
    c.save();c.beginPath();c.rect(-78,-10,156*yardEase((s-1364)/22),40);c.clip();
    c.fillStyle="#982442";c.beginPath();c.moveTo(-72,-1);c.lineTo(72,-1);
    c.lineTo(76,17);c.quadraticCurveTo(0,25,-76,17);c.closePath();c.fill();
    f.stroke("#f6ac5a",2,-74,15,-42,18,0,19,42,18,74,15);
    for(let i=-3;i<=3;i++)this.star(i*19,12,3.8,"#ffdf95");
    f.oval(0,0,73,9,"#f1bc8a");f.oval(0,-1,71,7,"#ffebc7");
    c.restore();
    // Evergreen runner, oranges, a roast, gingerbread and candles.
    c.save();c.globalAlpha*=yardEase((s-1445)/21);
    f.stroke("#317064",4,-32,4,0,6,34,4);
    for(let i=0;i<9;i++)f.oval(-29+i*7,4+Math.sin(i),1.9,1.9,i%2?"#f85838":"#ffd28d");
    c.restore();
    for(const sign of [-1,1]){
      if(s<(sign<0?1517:1577))continue;
      const x=sign*54;
      f.oval(x,-2,10,3,"#a2bdc7");
      f.oval(x,-3,10,2,"#f6fcff");
      for(let j=0;j<3;j++)f.oval(x+4*(j-1),-6-(j%2)*4,3.8,3.6,j===1?"#ffba30":"#ef7520");
      f.stroke("#257249",2,x,-12,x+4,-13);
      if(s<(sign<0?1697:1705))continue;
      const k=sign*28;
      f.stroke("#a75425",7,k-2,0,k+2,0);
      f.stroke("#fff7d3",4,k,-13,k,-2);
      this.halo(k,-17,21,"#ffbe46",.75);
      f.oval(k+.5*Math.sin(6*f.time),-17,2,4,"#fff9ce");
    }
    if(s<1637){c.restore();return;}
    f.oval(0,-1,19,4,"#649581");f.oval(0,-3,17,3,"#fff");
    f.oval(0,-7,11,6,"#a9462a");f.oval(-2,-9,8,4,"#e17d3d");
    for(const sign of [-1,1])f.stroke("#ffecad",2,sign*8,-7,sign*14,-12);
    c.restore();
  }
  seat(a,i){
    const t=this.t,f=this.f,n=f.cast.length;
    const cols=n>7?Math.ceil(n/2):n;
    const back=n>7 && i>=cols;
    const col=back?i-cols:i;
    const q=(col+(back?.5:0))/Math.max(1,cols-1);
    const x=334+(q-.5)*Math.min(145,(cols-1)*36);
    const y=back?256:299-8*Math.sin(q*Math.PI);
    const size=(n>7?.72:cols>5?.83:.96)*(a.kid?.83:1);
    const face=col%2 || col===cols-1?-1:1;
    const chatter=gestureAt((f.time+i*7)%21,1,7,1);
    const nod=Math.sin(f.time*4+i);
    const cheer=gestureAt(t,0,5.4,1.27);
    const sip=gestureAt(t,4.1+(i%3)*.26,9.3+(i%3)*.39,1.75);
    const small=t>15 || t< -16?gestureAt((f.time+i*21)%46,7,11,1.35):0;
    const drink=Math.max(sip,small);
    const lookUp=gestureAt(t,9+i*.3,23,2)+gestureAt(t,136,427,3);
    const lift=cheer*(1-drink);
    const dx=face*(14+5*lift-2*drink+chatter*1.6);
    const level=-34-24*lift-6*drink+2*nod*chatter;
    const gx=x+dx*size,gy=y+level*size;
    return {i,x,y,size,face,seat:true,action:"",
      glass:[gx,gy,face*(.22*lift-.89*drink)],
      pose:{seat:1,hips:15,bend:.06+.14*lift,pitch:-.27*drink-.53*lookUp+.09*nod*chatter,
        gaze:face*(1-.46*chatter),hand:[gx,gy],farHand:[x+face*size*11,y-size*(21+6*nod*chatter)]}};
  }
  actor(p){
    if(p.hide)return;
    const f=this.f,c=this.c,{i,x,y,size,face}=p;
    const guest=f.cast[i].guest;
    c.save();
    c.globalAlpha*=p.alpha??1;
    if(p.seat){
      f.stroke("#6c4543",3,x-8*face,y-27,x-10*face,y);
      f.stroke("#b77558",5,x-9*face,y-12,x+9*face,y-12);
    }
    if(p.pose.disc)f.saucer({px:x,py:y,face,pose:p.pose},size);
    f.person(i,x,y,face,size,p.action,p.beat||0,false,p.jump||0,p.pose);
    if(p.glass){
      const [gx,gy,angle]=p.glass;
      c.save();c.translate(gx,gy);c.scale(size,size);
      if(f.cast[i].kid){
        c.rotate(angle*.73);
        f.stroke("#a33843",9,0,-6,0,0);
        f.stroke("#fff3e1",2.5,-4,-7,4,-7);
        f.stroke("#ffd982",1.8,0,-7,0,-13,-4,-14);
      }else f.flute(f.time,0,0,angle);
      c.restore();
      if(this.t>1.3 && this.t<4.2)this.star(gx,gy-16,3+1.6*Math.cos(8*this.t+i),"#fff5b4",.7*this.t);
    }
    if(p.gift){
      const gx=x+face*11,gy=y-28*size;
      c.fillStyle=i%2?"#d03b4e":"#4d6cd4";
      c.fillRect(gx-10,gy-7,20,16);
      f.stroke("#ffde77",3.4,gx,gy-8,gx,gy+8);
      f.stroke("#ffde77",2,gx-10,gy-4,gx+10,gy-4);
    }
    if(guest && p.seat && p.size>.7){
      const h=y-62*size;
      this.star(x-7,h,4.2,"#ffeab0",.33);
    }
    if(p.spark)this.spark(p.spark[0],p.spark[1],i);
    c.restore();
  }
  // Walk from a seat to an activity, round the front edge of the table.
  go(p,x,y,d,u=1){
    const v=yardEase(u);
    if(v<=0)return false;
    const from=p.x;
    p.x+=(x-p.x)*v;p.y+=(y-p.y)*v+Math.sin(v*Math.PI)*(from<385?21:12);
    p.glass=null;p.seat=false;p.pose={};p.action="";
    p.face=v===1?d:Math.sign(x-from)*(this.returning?-1:1);
    p.size+=((this.f.cast[p.i].kid?.8:.96)-p.size)*v;
    return v===1;
  }
  // Everything behind the party can be reconstructed from house time.
  // No persistent garden projects are completed by these temporary helpers.
  prepare(){
    const f=this.f,c=this.c,s=f.time;
    const host=this.crew[this.host];
    const helper=f.count>1?this.crew[s<600 || s>=1320?1:f.count-1]:null;
    for(const p of this.crew)p.hide=true;
    const walk=(p,x,y,face,progress,back=false)=>{
      if(!p || progress<=0)return;
      const r=yardEase(progress);
      p.hide=false;p.seat=false;p.glass=null;p.pose={};p.action="";
      p.x=529+(x-529)*r;p.y=265+(y-265)*r+13*Math.sin(Math.PI*r);
      p.size=(f.cast[p.i].kid?.8:.96)*(.84+.16*r);
      p.face=r===1?face:(Math.sign(x-529)||1)*(back?-1:1);
      p.alpha=yardEase(r*5);
    };
    if(s<600){
      // Move the ladder eight times. The strand ends at the installer's
      // mitten as each new lamp is clipped to the eaves.
      const k=Math.floor(s/75),u=s%75;
      const from=this.bulbs[k*4],to=this.bulbs[k*4+3];
      const first=this.bulbs[Math.max(0,k*4-1)];
      const left=k?first.x-4:529;
      const v=yardEase(u/10),putAway=k===7?yardEase((u-67)/8):0;
      const base=left+(from.x-4-left)*v;
      const target=base+(529-base)*putAway;
      const reach=clamp((u-23)/30,0,1);
      const hand=u<23?from:this.tip||to;
      const x=target+(to.x-from.x)*reach*(1-putAway);
      const high=gestureAt(u,12,65,10);
      const y=276-(276-hand.y-47)*high;
      const turn=gestureAt(u,5,71,4);
      const show=yardEase(s/3)*(1-putAway);
      f.door(gestureAt(s,0,4,.9)+gestureAt(s,595,600,1));
      c.save();c.globalAlpha*=show;c.translate(x,276);c.rotate(-1.25*(1-turn));c.scale(1,.75+.25*turn);
      for(const d of [-1,1])f.stroke("#ba7447",4,d*14,0,d*10,-106);
      for(let j=0;j<9;j++)f.stroke("#f3c28a",3,-12,-j*12-5,12,-j*12-5);
      c.restore();
      walk(host,x,y,1,1);
      host.alpha=show;
      host.pose={gaze:1,pitch:-.39,glide:high>0,hand:[x+10,y-49],farHand:[x-7,y-42]};
      if(high>0 && high<1){
        const lift=Math.sin(high*7*Math.PI);
        host.pose.feet=[[5,6+6*lift,1],[-5,6-6*lift,1]];
      }
      if(high===1){
        const fix=Math.sin(u*.84)*3;
        host.pose.hand=[hand.x,hand.y+fix];
        host.pose.farHand=[x-6,y-37];
        f.stroke("#304657",1.3,hand.x,hand.y+2,x+18,y-25,x+16,y-10);
      }
      if(helper){
        walk(helper,x-25,288,1,1);
        helper.alpha=show;
        helper.pose={pitch:-.49,hand:[x-13,254],farHand:[x-9,261]};
      }
    }else if(s<720){
      const u=s-600,hang=yardEase((u-16)/7);
      walk(host,507,266,1,gestureAt(u,0,120,7),u>113);
      const x=host.x+16+7*hang,y=host.y-30-28*hang;
      if(u<23)this.wreath(x,y,host.alpha||0);
      if(u<35)host.pose={pitch:-.37,hand:[x-4,y+4],farHand:[x,y+8]};
      else{host.pose.pitch=-.62;host.action=u%11<3?"wave":"";}
      walk(helper,435+28*Math.sin(.11*u),291,1,gestureAt(u,7,111,8),u>103);
      if(helper){helper.pose.pitch=-.53;helper.action="photo";helper.beat=gestureAt(u%24,6,12,2);}
    }else if(s<960){
      const u=s-720;
      walk(host,614,300,1,gestureAt(u,0,240,7),u>233);
      walk(helper,673,311,-1,gestureAt(u,6,237,7),u>230);
      for(const [j,p] of [host,helper].entries())if(p && !p.hide){
        const reach=.5+.5*Math.sin(.47*u+j*2.7);
        p.pose={hand:[p.x+p.face*18,p.y-25-24*reach],bend:.25*(1-reach),pitch:-.34*reach};
        if(u>12 && u<216)this.star(...p.pose.hand,5,["#fd8851","#ffe495","#52efcb"][Math.floor(u/13+j)%3]);
        if(u>=216){p.pose={pitch:-.52};p.action="wave";}
      }
    }else if(s<1140){
      const i=Math.floor((s-960)/60),u=s%60;
      const p=this.crew[i%f.count],x=615+i*25,y=305+(i%2)*7;
      const bend=gestureAt(u,13,23,4);
      walk(p,x-19,y,1,gestureAt(u,0,56,12),u>44);
      const gx=p.x+13+6*bend,gy=p.y-(20-20*bend)*p.size;
      p.pose={hand:[gx-4,gy-6],farHand:[gx,gy-13],crouch:12*bend,bend:.66*bend,pitch:.42*bend};
      if(u>=18)p.pose={pitch:.22};
      if(u<18 && !p.hide)this.front.push(()=>this.present(i,gx,gy,p.alpha));
      if(u>24 && u<43){p.action="photo";p.beat=gestureAt(u,25,40,4);}
    }else if(s<1320){
      const u=s-1140;
      walk(host,244,311,-1,gestureAt(u,0,180,16),u>164);
      const cook=.5+.5*Math.sin(u*1.35);
      host.pose={pitch:.29,bend:.21,hand:[host.x-17,host.y-31-5*cook]};
      if(u<16)host.pose.farHand=[host.x-19,host.y-26];
      walk(helper,278,297,-1,gestureAt(u,30,167,10),u>157);
      if(helper){helper.action="basket";helper.pose.pitch=.23;}
    }else if(s<1500){
      const u=s-1320;
      const [x,y]=this.table;
      for(const [j,p] of [host,helper].entries())if(p){
        const d=j?-1:1;
        walk(p,x-d*76,y+27,d,1);
        p.alpha=gestureAt(u,0,180,6);
        p.x+=(529-p.x)*yardEase((u-173)/7);
        p.pose={bend:.17,pitch:.27,hand:[x-d*64,y],farHand:[x-d*62,y-5]};
        if(u>35){
          p.x+=d*(11+7*Math.cos(u*.17));
          p.pose.hand=[p.x+12*d,286+6*Math.cos(u*.85)];
        }
      }
    }else if(s<1740){
      const i=Math.floor((s-1500)/60),u=s%60;
      const p=this.crew[i%f.count],x=[280,388,334,306][i];
      walk(p,x-17,301,1,gestureAt(u,0,55,11),u>44);
      const bend=gestureAt(u,12,21,4);
      const hx=p.x+17,hy=p.y-(32-16*bend);
      p.pose={hand:[hx-6,hy],farHand:[hx+3,hy],bend:.39*bend,crouch:8*bend,pitch:.26};
      if(!p.hide && u<17)this.front.push(()=>{
        f.oval(hx,hy,14,3,"#fffcf0");
        if(i===3)f.stroke("#fff5d4",4,hx,hy,hx,hy-13);
        else f.oval(hx,hy-5,i===2?10:8,5,i===2?"#b84826":"#ffac34");
      });
      if(u>21){p.pose={pitch:.23};p.action=u<39?"wave":"";}
    }else{
      const u=s-1740;
      f.door(gestureAt(u,0,46,2));
      for(let i=0;i<f.count;i++){
        const p=this.crew[i],v=(u-37*i/f.count)/10;
        if(v<=0)continue;
        p.hide=false;
        if(v<1){
          this.go(p,529,264,-1,1-v);
          p.face=-1;
          p.alpha=yardEase(v*4);
        }
      }
    }
  }
  present(i,x,y,alpha=1){
    const c=this.c,f=this.f;
    c.save();c.globalAlpha*=alpha;
    c.fillStyle=["#cc3c51","#15797a","#d8562e"][i];
    c.fillRect(x-11,y-16,22,17);
    f.stroke("#ffdb79",4,x,y-16,x,y);
    f.stroke("#ffd485",3,x-11,y-12,x+11,y-12);
    f.stroke("#ffeec2",2,x-6,y-19,x,y-16,x+6,y-19,x+6,y-15,x-6,y-15,x-6,y-19);
    c.restore();
  }
  welcome(){
    const f=this.f,seconds=this.t-yardDinner;
    for(const p of this.crew){
      const a=f.cast[p.i];
      if(a.guest && seconds<23){
        const age=seconds-(p.i-f.count)*3.2;
        if(age<0){p.hide=true;continue;}
        this.go(p,731,318,-1,1-age/16);
        p.face=-1;
        if(age<13){
          p.pose.hand=[p.x-13,p.y-25];
          p.pose.farHand=[p.x-15,p.y-32];
          p.gift=true;
        }
      }
    }
    const p=this.crew[this.host];
    const u=seconds%78;
    this.returning=u>49;
    if(seconds>27 && this.t< -34 && this.go(p,245,315,-1,gestureAt(u,28,58,4.4))){
      p.pose.bend=.22+.09*Math.sin(u*2);
      p.pose.hand=[228,282+4*Math.sin(u*1.35)];
      p.pose.pitch=.26;
    }
    if(this.t>=-10){
      for(const a of this.crew)a.pose.pitch=-.25+.08*Math.cos(this.t*6.28+a.i);
    }
  }
  spark(x,y,i){
    const c=this.c,t=this.f.time,f=this.f;
    f.stroke("#e5c28a",1.7,x,y,x+5,y-14);
    x+=5;y-=14;
    this.halo(x,y,16,"#ffad40",.84);
    for(let n=0;n<10;n++){
      const a=n*2.4+i,u=(n*.61+t*2)%1,r=u*12;
      c.save();c.globalAlpha*=1-u*u;
      f.stroke(n%2?"#fff1c5":"#ffad48",1.4,x+Math.sin(a)*r,y+Math.cos(a)*r+u*u*5,
        x+Math.sin(a)*(r+2),y+Math.cos(a)*(r+2)+u*u*6);c.restore();
    }
    this.star(x,y,6,"#fffef1",t*3);
  }
  launch(){
    const f=this.f,c=this.c,t=this.t-120;
    const p=this.crew[this.host],helper=this.crew[this.crew.length-1];
    const walk=gestureAt(t,0,314,7);
    this.returning=t>307;
    const retreat=yardEase((t-9)/4.3);
    const bend=gestureAt(t,6.6,10.5,1.4);
    const firing=t-15;
    const period=5.6;
    const cue=gestureAt((firing+.85+period*4)%period,0,1.3,.36);
    if(this.go(p,529-87*retreat,312,1,walk)){
      p.pose={crouch:9*bend,bend:.6*bend,pitch:.6*bend-.55*retreat,hand:[p.x+17,p.y-32+17*bend-6*cue]};
      if(retreat===1){
        const x=p.x+17,y=p.y-32-6*cue;
        this.front.push(()=>{
          f.stroke("#151a32",7,x,y-5,x,y+4);
          f.oval(x,y-4,2,2,cue>.5?"#ffbb36":"#ff5553");
        });
      }
    }
    const side=gestureAt(t,1.3,312,5);
    if(this.go(helper,477,285,1,side)){
      helper.action=cue>.25?"wave":"";
      helper.pose.pitch=-.5;
    }
    if(t>0 && t<310){
      const x=t<9?p.x+19:548,y=t<9?p.y-26+26*yardEase((t-7)/2):312;
      c.save();c.globalAlpha*=gestureAt(t,0,310,1.3);
      c.fillStyle="#bc3846";c.fillRect(x-13,y-17,26,17);
      f.stroke("#702539",3,x-13,y,x+13,y);
      for(const k of [-8,0,8])f.stroke("#413449",5,x+k,y-18,x+k,y-15);
      this.star(x,y-8,6,"#ffdd72");c.restore();
    }
    if(firing<0 || firing>292)return;
    const volley=firing>265?1.32:period;
    const a=firing>265?firing-265:firing;
    const num=Math.floor(a/volley);
    for(let j=Math.max(0,num-3);j<=num;j++){
      const age=a-j*volley,seed=j+(volley===period?0:60);
      this.rocket(age,seed,548,[447,324,515,226,392][seed%5],69+seed%4*8);
      if(seed%3===1 && volley===period)this.rocket(age-1.42,seed+7,556,517,69);
    }
  }
  rocket(age,seed,sx,x,y){
    if(age<0 || age>4.45)return;
    const f=this.f,c=this.c;
    const life=1.38;
    if(age<life+.37){
      for(let n=20;n>=0;n--){
        const u=(age-n*.018)/life;
        if(u<0 || u>1)continue;
        const px=sx+(x-sx)*u*u,py=294-(294-y)*(1.56*u-.56*u*u);
        c.save();c.globalAlpha*=1-n/21;
        if(n===0)this.halo(px,py,22,"#ff9b35",.75);
        f.oval(px+Math.sin(n*2)*n*.14,py+n*.3,2.1,3,n<4?"#fffbd7":"#ffb142");c.restore();
      }
      this.halo(sx,293,33,"#ff9b34",Math.max(0,.68-age));
    }
    this.burst(x,y,age-life,seed+4,79,true);
  }

  snowFight(u,duration,game){
    const f=this.f;
    // Rotate pairs between short bouts. The other guests keep their seats.
    const turns=Math.floor(duration/34),span=duration/turns;
    const shift=Math.floor(u/span),age=u-shift*span;
    const walk=gestureAt(age,0,span,5);
    this.returning=age>span-5;
    const n=this.crew.length;
    const first=(this.child+2*shift+game)%n;
    const team=[this.crew[first],this.crew[(first+1+game%(n-1))%n]];
    const round=Math.floor((age-5)/4.78),q=age-5-round*4.78;
    const thrower=round&1,victim=1-thrower;
    const dodge=(round+shift+game)%3===2;
    const duck=gestureAt(q,3.54,4.69,.41);
    for(const [j,p] of team.entries()){
      const face=j?-1:1;
      const x=(j?584:448)+6*Math.sin(age*.87+j*2);
      if(!this.go(p,x,317-j*8,face,walk))continue;
      if(j===thrower)this.f.packSnow(p,p.size,q);
      else{
        p.pose.crouch=dodge?12*duck:0;
        p.pose.bend=dodge?.65*duck:-.25*duck;
        p.jump=dodge?0:8*gestureAt(q,3.93,4.69,.37);
        if(!dodge && q>3.9)p.action="wave";
      }
    }
    if(walk!==1 || q<3.02)return;
    const ball=(q-3.02)/.98,from=team[thrower],to=team[victim];
    const edge=from.x+from.face*21*from.size;
    const x=edge+(to.x-edge)*ball;
    const y=(from.y-46*from.size)*(1-ball)+(to.y-50*to.size)*ball-133*ball*(1-ball);
    this.front.push(()=>{
      if(ball<1 || dodge && y<318){
        f.oval(x,y,5.6,5.5,"#abd7f4");f.oval(x-.3,y-1,4.7,4.7,"#fff");
      }else if(!dodge && ball<1.6){
        const r=ball-1;
        for(let i=0;i<13;i++)f.oval(to.x+Math.sin(i*2.4)*r*38,to.y-50*to.size+Math.cos(i*2.4)*r*31+r*r*47,
          Math.max(.1,2.9-4.7*r),Math.max(.1,2.9-4.7*r),"#fff");
      }
    });
  }

  // Guests take turns with the family. Leave places at the fire occupied.
  play(){
    const t=this.t,f=this.f;
    const schedule=[
      [435,"snow"],[560,"slide"],[685,"snow"],[820,"build"],[940,"slide"],
      [1070,"sparks"],[1170,"snow"],[1320,"slide"],[1470,"photo"],[1570,"dance"],
      [1710,"snow"],[1850,"sparks"],[1990,"slide"],[2120,"dance"],[2250,"photo"],
      [2340,"snow"],[2490,"slide"],[2640,"sparks"],[2790,"snow"],[2940,"dance"],
      [3090,"slide"],[3240,"photo"],[3330,"sparks"],[3480,"cocoa"],[3570,"end"]
    ];
    const index=schedule.findIndex(([end])=>end>t)-1;
    const [start,kind]=schedule[index],duration=schedule[index+1][0]-start;
    const u=t-start,walk=gestureAt(u,0,duration,6);
    this.returning=u>=duration-6;
    if(t>=940)this.f.snowman(635,326,1,.77);
    if(kind==="cocoa"){
      f.heart(337,213,(u%18)/6);
      return;
    }
    const a=this.crew[this.child];
    const other=this.crew.filter(p=>p!==a);
    const b=other[(index*3+1)%other.length];
    const d=other[(index*3+2)%other.length];
    if(kind==="slide"){
      const c=this.c;
      c.save();
      const built=gestureAt(u,0,duration,3.8);
      c.translate(0,309*(1-built));c.scale(1,built||.001);
      f.yardProps(null,0,{hill:2,tree:false},1,false);c.restore();
      const rider=index%3===0?b:a;
      const watcher=rider===a?b:a;
      if(this.go(watcher,248,316,-1,walk)){
        watcher.pose.pitch=.19*Math.sin(u*.75);
        watcher.action=(u-6)%15.2<7?"":"wave";
        watcher.jump=Math.max(0,Math.sin(5*u))*6*gestureAt((u-6)%15.2,6,9,.5);
      }
      // Fit complete rides into each turn, so the rider walks home from the steps.
      const laps=Math.round((duration-12)/15.2);
      const lap=((u-6)*laps/(duration-12)%1)*15.2;
      if(this.go(rider,f.hillX(210),f.hillY(310),-1,walk)){
        f.slide(rider,11+lap);
        const dust=gestureAt(lap,6.6,8.25,.4);
        if(dust)for(let k=0;k<11;k++){
          const phase=(lap*2+k*.184)%1;
          f.oval(rider.x-13-phase*19,rider.y-5-phase*(8+k%5*4),dust*1.7,dust*1.7,"#fbfeff");
        }
      }
      return;
    }
    if(kind==="snow")return this.snowFight(u,duration,index);
    if(kind==="build"){
      const progress=clamp((u-10)/77,0,1);
      f.snowman(635,326,progress,.77);
      if(this.go(a,598+9*Math.sin(u*.9),319,1,walk) && u<91){
        a.action="build";a.beat=.5+.5*Math.sin(2*u);
      }
      if(this.go(b,673+7*Math.sin(u*.6),319,-1,walk)){
        b.action=u<87?"gather":"wave";b.beat=.5+.5*Math.cos(u*1.4);
      }
      return;
    }
    if(kind==="photo"){
      for(const [j,p] of [a,b].entries())if(this.go(p,506+j*33,311-j*5,j?-1:1,walk)){
        p.pose.gaze=-.55;p.pose.bend=.16;
        p.action="wave";
        p.jump=10*gestureAt(u%10,4.2,5,.36);
      }
      if(f.count>1 && this.go(d,440,319,1,walk)){
        d.action="photo";d.beat=gestureAt(u%10,2,7,.8);
        const flash=gestureAt(u%10,4.44,4.98,.23);
        if(flash)this.front.push(()=>this.star(457,275,14*flash,"#fff5cd"));
      }
      if(walk===1)f.heart(523,226,(u%10-5)/4);
      return;
    }
    if(kind==="dance"){
      const angle=(u-6)*.91;
      for(const [j,p] of [a,b].entries()){
        const sign=j?-1:1,cos=Math.cos(angle)*sign;
        const x=516-cos*22,y=305+Math.sin(angle)*sign*14;
        if(this.go(p,x,y,cos,walk)){
          p.pose.hand=[516,269+Math.sin(angle*4)*4];
          p.pose.farHand=[x-17*cos,y-44+4*Math.cos(angle*3)];
          p.jump=5*Math.max(0,Math.sin(u*5));
          p.pose.bend=-.1;p.pose.gaze=cos;
        }
      }
      for(let j=0;j<3;j++){
        const phase=(u*.46+j/3)%1;
        const x=489+j*29+6*Math.cos(phase*8),y=236-phase*43;
        const r=Math.sin(phase*Math.PI)*3.2;
        f.oval(x,y,r,r,"#ffe7a2");f.stroke("#ffe7a2",1.3,x+r,y,x+r,y-4*r,x+2*r,y-r*3);
      }
      return;
    }
    for(const [j,p] of [a,b].entries()){
      const x=465+96*j+9*Math.sin(u*1.04+j),y=315-8*j;
      const dir=j?-1:1,angle=u*2.45+j*2;
      if(this.go(p,x,y,dir,walk)){
        const hx=x+dir*(14+6*Math.cos(angle)),hy=y-(47+10*Math.sin(angle))*p.size;
        p.spark=p.pose.hand=[hx,hy];p.pose.pitch=-.22+.1*Math.sin(angle);
        p.jump=7*Math.max(0,Math.sin(4*u+j));
      }
    }
  }
  goodnight(){
    const t=this.t-3570,f=this.f;
    f.door(gestureAt(t,4,29,1.3));
    f.snowman(635,326,1,.77);
    const order=[...this.crew.filter(p=>f.cast[p.i].guest),...this.crew.filter(p=>!f.cast[p.i].guest)];
    for(const [j,p] of order.entries()){
      const u=t-17*j/(order.length-1);
      if(u<0)continue;
      if(u>10){p.hide=true;continue;}
      this.go(p,529,264,1,u/9.6);
      p.alpha=1-yardEase((u-9)/1);
      if(u>5 && u<7.5)p.action="wave";
    }
  }
}

function syncFamily(app){
  const canvas=app.main.querySelector(".family-film canvas");
  if(canvas)yardZone(app);
  if(app.family?.canvas!==canvas){
    app.family?.stop();
    app.family=canvas?new GardenFamily(canvas,app.familyRun):null;
  }
  if(canvas)app.family.update(app.main.querySelector(".sky"),app.page.dataset.motion,app.garden);
}
