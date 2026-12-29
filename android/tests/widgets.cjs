// Execute the actual APK logic with HA payloads. No connection or device needed.
const {execFileSync}=require("node:child_process"),vm=require("node:vm"),path=require("node:path");
const assert=require("node:assert/strict");
const apk=process.argv[2]||path.join(__dirname,"../build/moy-dom.apk");
const bundle=execFileSync("unzip",["-p",apk,"assets/house.js"],{encoding:"utf8",maxBuffer:8e6});
const entries=new Set(execFileSync("unzip",["-Z1",apk],{encoding:"utf8"}).split("\n"));
const art=name=>assert(entries.has("res/drawable-nodpi-v4/w_"+name+".webp") || entries.has("res/drawable-nodpi/w_"+name+".webp"),name);
for(const period of ["day","night"]){
  for(const season of ["winter","spring","summer","autumn","snow"]){
    for(const suffix of ["","_lit"])art(season+"_"+period+suffix);
    art("sky_"+season+"_"+period);
  }
  art("glass_snow_"+period);
}
for(const coat of ["cold","warm"])for(const person of ["adult","kid"])for(let i=0;i<3;i++)art("person_"+coat+"_"+person+i);
for(const layer of ["snow","rain","clouds"])assert([...entries].some(n=>n.endsWith("/widget_"+layer+".xml")),layer);
for(const arch of ["armeabi-v7a","arm64-v8a","x86","x86_64"])assert(entries.has("lib/"+arch+"/libzxingcpp_android.so"));
const parts=["degreesC","equipmentFor","plantReading","utilitySummary","plantView","loadFraction","widgetReadings"].map(name=>{
  const start=bundle.indexOf("function "+name+"(");
  assert(start>=0,name);
  return bundle.slice(start,bundle.indexOf("\n}",start)+2);
});
const context={window:{}};
vm.runInNewContext(bundle.slice(bundle.indexOf("const domainOf ="),bundle.indexOf("const symbols ="))+parts.join("\n"),context);
const h={};
const state=(id,value,attributes={})=>h[id]={entity_id:id,state:value,attributes};
const config={maps:{H:{"sensor/K8 Дом: средняя температура":"sensor.house","climate/Boiler Бойлер":"climate.tank",
  "binary_sensor/BOIL6 Котёл: пламя":"binary_sensor.flame"},
  B:{house_power:"sensor.power",house_kwh_day:"sensor.today"},V:{"sensor/V12 test":"sensor.flow"},
  W:{"sensor/Septic today":"sensor.septic","sensor/Oxidizer resource":"sensor.ox","sensor/Softener resource":"sensor.soft"}}};
const read=(room,lights)=>context.widgetReadings(h,config,room,lights).cards;
assert.equal(read().home.value,"—");
state("sensor.indoor","21.83",{device_class:"temperature"});
assert.equal(read().home.value,"21,8°");
state("weather.yard","snowy",{temperature:14,temperature_unit:"°F",secret:"never copy attributes"});
state("sun.sun","below_horizon");
state("switch.kitchen","on");
state("climate.tank","heat",{current_temperature:58});
state("climate.room","heat",{current_temperature:22,temperature:23,hvac_action:"heating"});
state("climate.office","off",{current_temperature:20});
state("binary_sensor.flame","on");
for(const [id,val] of Object.entries({power:2.1,today:8.6,house:21.6,flow:90,septic:415,ox:76,soft:62}))state("sensor."+id,String(val));
const cards=read("",["switch.kitchen"]);
for(const name of ["home","heat","energy","septic","room","vent","ox","soft"]){
  assert(entries.has("res/xml/widget_"+name+".xml"));
  assert(cards[name]?.value && cards[name].value!=="—",name);
  if(name!=="home")art(name);
}
assert.equal(cards.home.night,true);
assert.equal(cards.home.lit,true);
assert.equal(cards.home.weather,"snowy");
assert.match(cards.home.detail,/-10°/);
assert.equal(cards.room.value,"22°");
assert.equal(cards.heat.flame,true);
assert.equal(cards.soft.progress,62);
assert.equal(cards.ox.progress,76);
assert.equal(cards.home.value,"21,6°");
assert.equal(read("climate.office").room.value,"20°");
assert.equal(read("climate.absent").room,undefined);
assert.equal(read().home.lit,false);
state("light.hall","on");
assert.equal(read().home.lit,true);
assert.equal(read("",[]).home.lit,false);
assert.equal(read("",["switch.unavailable"]).home.lit,false);
state("climate.room","unavailable",{current_temperature:26});
assert.equal(read("climate.room").room.value,"—");
assert(!JSON.stringify(cards).includes("secret"));
console.log("Eight widget providers, artwork and sensor mapping passed");
