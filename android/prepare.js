const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..', 'boilernaya', 'app');
const out = path.resolve(process.argv[2]);
fs.mkdirSync(out, {recursive:true});
const pub = ['BOILERNAYA-NOTICE.txt','splash.html','haws.js','HAWS-LICENSE.md','inter.woff2','INTER-LICENSE.txt','THIRD-PARTY.txt','mark.svg','icon-192.png','icon-512.png','manifest.webmanifest','connect.js','worker.js','index.html'];
for (const n of pub) if (n !== 'worker.js') fs.copyFileSync(n === 'splash.html' ? path.join(__dirname,n) : path.join(root,'dom',n), path.join(out,n));
const appearance=fs.readFileSync(path.join(root,'static','appearance.js'));
let css=fs.readFileSync(path.join(root,'dom','house.css'));
css=Buffer.concat([css, Buffer.from('\n'), fs.readFileSync(path.join(root,'dom','android-plant.css'))]);
const panel=fs.readFileSync(path.join(root,'integration','www','boilernaya-panel.js'));
const marker=Buffer.from('if (!customElements.get("boilernaya-panel"))');
const idx=panel.indexOf(marker); if(idx<0) throw new Error('Missing panel registration boundary');
const views=panel.subarray(0,idx).toString().replaceAll('import.meta.url','location.href');
const parts=[Buffer.from('(() => {'),appearance,fs.readFileSync(path.join(root,"static","hydraulics.js")),Buffer.from('const STYLE = '+JSON.stringify(css.toString())+';'),fs.readFileSync(path.join(root,'dom','android-plant.js')),Buffer.from('(() => {'),Buffer.from(views),fs.readFileSync(path.join(root,'dom','mobile-panel.js')),Buffer.from('})();')];
for(const n of ['art.js','family.js','equipment.js','vacuum-maps.js','vacuum.js','systems.js','devices.js','service.js','app.js','android-widgets.js']) parts.push(fs.readFileSync(path.join(root,'dom',n)));
const car=path.join(root,'dom','li9');
for(const name of fs.readdirSync(path.join(car,'assets'))) fs.copyFileSync(path.join(car,'assets',name),path.join(out,name));
parts.push(Buffer.from('\nconst LI9_IMAGES = {};\nconst LI9_STYLE = '+JSON.stringify(fs.readFileSync(path.join(car,'card.css'),'utf8'))+';\n'));
for(const name of ['vehicle.js','card.js']) parts.push(fs.readFileSync(path.join(car,name)));
parts.push(Buffer.from('})();'));
fs.writeFileSync(path.join(out,'house.js'),Buffer.concat(parts.map(x=>Buffer.isBuffer(x)?x:Buffer.from(x))));
const index=fs.readFileSync(path.join(out,'index.html'),'utf8').replace('?v=__VERSION__','');
fs.copyFileSync(path.join(__dirname,'notices.js'),path.join(out,'notices.js'));


fs.copyFileSync(path.join(root,'dom','art.js'), path.join(out,'welcome-art.js'));
fs.copyFileSync(path.join(__dirname,'session.js'),path.join(out,'session.js'));
fs.writeFileSync(path.join(out,'index.html'),index.replace('<head>','<head><script src="session.js"></script>'));
