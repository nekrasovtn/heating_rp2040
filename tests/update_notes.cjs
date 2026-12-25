// The same release notes are used by the add-on and embedded Android updates.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const html = read("boilernaya/app/static/index.html");
const section = (start,end) => {
  const offset = html.indexOf(start), limit = html.indexOf(end,offset);
  assert.ok(offset>=0 && limit>offset,start);
  return html.slice(offset,limit);
};
const feed = JSON.parse(read("changelog.json"));
const ui = vm.runInNewContext([
  section("const esc =", "const ZONE_DEF"),
  section("let CL =", "const UPD_STATUS"),
  section("function vcmp(", "function espRows("),
  'let S={app:{channel:"developer"}}, switchingChannel=null, channelLoadError=false;',
  '({whatsNew,versionLabel,set(data){CL=data;}})'
].join("\n"));
ui.set(feed);
const notes = (from,to)=>ui.whatsNew("app",from,to).replace(/ data-notes="[^"]*"/g,"");
const offered = notes("0.29.88","0.29.91");
assert.match(offered,/Что нового в версии 0\.29\.91/);
assert.match(offered,/крытая терраса/);
assert.ok(offered.indexOf("0.29.90")>0 && offered.indexOf("0.29.89")>offered.indexOf("0.29.90"));
assert.doesNotMatch(offered,/0\.29\.(62|88|92)/);
assert.match(notes("0.29.91","0.29.91"),/Изменения в версии 0\.29\.91/);
assert.doesNotMatch(notes("0.29.91","0.29.91"),/ open|0\.29\.90/);
assert.match(notes("0.29.91","0.29.89"),/Версия для отката 0\.29\.89/);
assert.doesNotMatch(notes("0.29.91","0.29.89"),/0\.29\.9/);
assert.doesNotMatch(notes(null,"0.29.89"),/0\.29\.9/);
assert.equal(ui.versionLabel("0.13.27","0.13.27"),"Версия 0.13.27");
ui.set({app:[{version:"0.29.62",items:["unrelated"]}]});
assert.match(notes("0.29.88","0.29.91"),/Описание версии 0\.29\.91 пока недоступно/);
assert.doesNotMatch(notes("0.29.88","0.29.91"),/unrelated|0\.29\.62/);
ui.set({app:["1.6.10","1.6.8","1.6.11","1.6.9"].map(version=>({version,items:["<b>"]}))});
assert.match(notes("1.6.8","1.6.11"),/1\.6\.11.*&lt;b&gt;.*1\.6\.10.*1\.6\.9/);
console.log("Update notes passed");
