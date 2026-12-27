"""Build a standalone optional methods.json for the pinned Wayland 1 runtime."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import tarfile
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
BASE = HERE.parent
FIRST = BASE/'dist/moy-dom-os-wayland.tar.xz'
WAYLAND = '8da7208f39507f954807dae82b0606cc45fd241c733cfe62d7886ed34e6f44a1'
APK = 'd146e9325259d00d5ba0d14a790cbce2296e9edbb550fd230d1818755ec874fa'


def digest(data):
    return sha256(data).hexdigest()


def methods(source):
    if digest(FIRST.read_bytes()) != WAYLAND:
        raise ValueError('Expected Wayland 1')
    with tarfile.open(FIRST) as tar:
        stock = json.load(tar.extractfile('moy-dom-os/methods.json'))
    parts = {r[0]:r for r in stock}

    def guard(name,start,end):
        first = source.index(start)
        region = source[first:source.index(end,first)]
        parts[name] = [name,start,end,digest(region.encode()),[]]

    def change(name,old,new):
        parts[name][4].append([old,new])

    # All edits use the stock loader and exact method hashes. If the APK changes
    # a dependency, the stock loader discards the entire adaptation atomically.
    guard('Format','const fmt = n => Number(n).toLocaleString("ru"', 'const available = s =>')
    guard('Grid','function dimensions(w,cols) {','const gridStyle = p=>')
    guard('Time','function chartTime(t,date=false){','// Reduce long recorder')
    guard('Style','  appearance(layout){','  render(){\n    if(!this.cfg')
    guard('Tiles','  tile(w,preview=false,index=0){','  async loadHistory(){')
    change('Format','const fmt = n => Number(n).toLocaleString("ru",{maximumFractionDigits:1});',
           (HERE/'render.js').read_text()+'\nconst fmt = n => panelNumber.format(Number(n));')
    change('Time','new Date(t).toLocaleString("ru",date?', 'panelDate(new Date(t),date,date?')
    change('Style','    this.page.dataset.theme=skin;', '''    if(panelStyled(this,[css,skin,theme.dark,ui.theme,ui.bg,ui.bg_image,ui.glass,ui.blur,
        ui.menuGlass,ui.menuBlur,ui.sheetGlass,ui.sheetBlur,ui.dim,ui.fit,ui.anim])){
      this.ui=ui;
      return;
    }
    this.page.dataset.theme=skin;''')
    change('Dashboard','this.placed=arrange(this.gridItems(list),this.cols);',
           'this.placed=panelArrange(this,this.gridItems(list));')
    change('Dashboard','retain(this.tile(w,false,i))','retain(panelTile(this,w,i))')
    change('Dashboard','new Date().toLocaleDateString("ru",{weekday:',
           'panelDate(new Date(),"header",{weekday:')
    change('Dashboard','this.dock.hidden=edit;', 'if(this.dock.hidden!==edit)this.dock.hidden=edit;')
    change('Diff','      if(before.isEqualNode(after))continue;', '''      if(before.nodeType===3 && after.nodeType===3){
        if(before.data!==after.data)before.data=after.data;
        continue;
      }
      if(before.isEqualNode(after))continue;''')
    change('Inspect','root.dataset.type=cardKind(this,id);',
           'const kind=cardKind(this,id);if(root.dataset.type!==kind)root.dataset.type=kind;')
    for name in ('Inspect','Equipment'):
        change(name,'patchHTML(root,','panelPatch(root,')
    result = sorted(parts.values(),key=lambda m:source.index(m[1]))
    end = 0
    for name,begin,stop,checksum,_ in result:
        first = source.index(begin,end)
        end = source.index(stop,first)
        if digest(source[first:end].encode())!=checksum:
            raise ValueError('Unrecognized section '+name)
    return json.dumps(result,ensure_ascii=False,indent=2).encode()


def build(apk,output):
    if digest(apk.read_bytes())!=APK:
        raise ValueError('Expected the verified 0.6.28 APK')
    with ZipFile(apk) as z:
        data = methods(z.read('assets/house.js').decode())
    with ZipFile(output,'w') as bundle:
        for name,body in [('__main__.py',(HERE/'install.py').read_bytes()),('methods.json',data),
                          ('LICENSE',(BASE/'LICENSE').read_bytes()),('NOTICE',(BASE/'NOTICE').read_bytes())]:
            bundle.writestr(ZipInfo(name),body,compress_type=ZIP_DEFLATED)
    print(digest(output.read_bytes()),output.name)


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('apk',type=Path)
    parser.add_argument('--output',type=Path,default=BASE/'dist/moy-dom-wayland-dom1.pyz')
    args = parser.parse_args()
    build(args.apk,args.output)
