"""Local UI, OAuth and Home Assistant bridge for a single dedicated screen."""
import asyncio
import base64
import hashlib
import ipaddress
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import time
from urllib.parse import urlsplit, parse_qs, urlencode

from aiohttp import web, ClientError, WSMsgType

APP = Path(__file__).resolve().parent
HOST = '127.0.0.1:17864'
LOCAL = 'http://' + HOST
ENTRY = '/boilernaya-android/index.html'
API = re.compile(r'/api/(config/script/config/[a-z0-9_]+|(?:image|camera)_proxy/[a-z0-9_.]+)')


def store(path, text):
    temp = path.with_suffix('.tmp')
    with temp.open('w') as f:
        os.fchmod(f.fileno(), 0o600)
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp, path)


def dashboard(original):
    """Adapt only known code in memory. An unfamiliar APK uses its own complete renderer."""
    result = []
    pos = 0
    for name,start,end,digest,edits in json.loads((APP/'methods.json').read_text()):
        first = original.find(start,pos)
        last = original.find(end,first)
        part = original[first:last]
        if first < 0 or last <= first or hashlib.sha256(part.encode()).hexdigest() != digest:
            return original
        if name in ('Inspect','Equipment'):
            kind = 'device' if name == 'Inspect' else 'equipment'
            i,j = part.index('{')+1,part.rindex('}')
            part = (part[:i]+'\n    const openAfter=!update && !this.sheet.open;\n    try{'+part[i:j]+
                    '  }finally{\n      if(openAfter && this.modal==="'+kind+
                    '" && !this.sheet.open){this.sheet.showModal();this.sheet.scrollTop=0;}\n    }\n  '+part[j:])
        for old,new in edits:
            if old not in part:
                return original
            part = part.replace(old,new)
        result.extend((original[pos:first],part))
        pos = last
    return ''.join(result)+original[pos:]


class Releases:
    def __init__(self, data, releases=Path('/var/lib/moy-dom-releases')):
        self.data, self.releases = data, releases
        last = self.read(data/'wl-attempt')
        if last and last != self.read(data/'wl-ready'):
            store(data/'wl-rejected',last)
        (data/'wl-attempt').unlink(missing_ok=True)
        self.revision = self.pending()
        self.path = releases/self.revision if self.revision else APP/'assets'
        self.trial = bool(self.revision and self.revision != self.read(data/'wl-ready'))
        self.version = (self.path/'version').read_text().strip()
        if not re.fullmatch(r'\d+\.\d+\.\d+',self.version):
            raise ValueError('Invalid bundle version')

    def read(self, marker):
        if marker.is_file():
            key = marker.read_text().strip()
            if re.fullmatch('[a-f0-9]{64}',key) and (self.releases/key/'index.html').is_file():
                return key
        return ''

    def pending(self):
        current = self.read(self.releases/'current')
        if current and current not in (self.read(self.data/'wl-rejected'),self.read(self.data/'rejected')):
            return current
        for marker in ('wl-ready','ready'):
            candidate = self.read(self.data/marker)
            if candidate and candidate!=self.read(self.data/'wl-rejected'):
                return candidate
        return ''

    def begin(self):
        if self.trial:
            store(self.data/'wl-attempt',self.revision)

    def healthy(self):
        if self.trial:
            store(self.data/'wl-ready',self.revision)
            (self.data/'wl-attempt').unlink(missing_ok=True)
            self.trial = False


def address(raw):
    raw = raw.strip()
    if not raw or len(raw)>1024 or re.search(r'[\s\\@?#%\x00-\x1f]',raw):
        raise ValueError
    implicit = '://' not in raw
    url = urlsplit('https://'+raw if implicit else raw)
    host = url.hostname
    if not host or url.path not in ('','/') or url.port == 0 or url.netloc.endswith(':'):
        raise ValueError
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    local = bool(ip and (ip.is_loopback or (ip.version==4 and any(ip in ipaddress.ip_network(c)
        for c in ('10.0.0.0/8','192.168.0.0/16','172.16.0.0/12'))) or
        (ip.version==6 and ip in ipaddress.ip_network('fc00::/7'))))
    scheme = 'http' if implicit and local else url.scheme
    if scheme != 'https' and not (scheme == 'http' and local):
        raise ValueError
    port = url.port or (8123 if implicit and local else None)
    if ip and ip.version == 6:
        host = '['+str(ip)+']'
    else:
        host = host.encode('idna').decode()
        if not re.fullmatch('[a-z0-9.-]+',host):
            raise ValueError
    if port == (443 if scheme=='https' else 80):
        port = None
    server = scheme+'://'+host+(':'+str(port) if port else '')
    if server == LOCAL:
        raise ValueError
    return server


class Home:
    def __init__(self,data,http):
        self.file,self.http = data/'home.json',http
        self.lock = asyncio.Lock()
        self.server = self.refresh = self.token = self.state = self.verifier = ''
        self.expiry = 0
        self.profile = secrets.token_hex(32)
        if self.file.exists():
            obj = json.loads(self.file.read_text())
            self.server = address(obj['url'])
            if not re.fullmatch('[0-9a-f]{64}',obj['profile']) or not obj['refresh']:
                raise ValueError('Invalid HA session')
            self.profile,self.refresh = obj['profile'],obj['refresh']

    def authorize(self,server):
        self.server = address(server)
        self.state,self.verifier = secrets.token_hex(32),secrets.token_hex(32)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(self.verifier.encode()).digest()).decode().strip('=')
        return self.server+'/auth/authorize?'+urlencode(dict(client_id=self.server+'/',
            redirect_uri=self.server+'/moy-dom-os/callback',response_type='code',state=self.state,
            code_challenge_method='S256',code_challenge=challenge))

    async def accept(self,url):
        parsed = urlsplit(url)
        values = parse_qs(parsed.query,keep_blank_values=True)
        if (not self.state or url.split('?')[0]!=self.server+'/moy-dom-os/callback' or
                values.get('state')!=[self.state] or len(values.get('code',[]))!=1 or not values['code'][0]):
            return False
        self.state = ''
        info = await self.exchange(grant_type='authorization_code',code=values['code'][0],code_verifier=self.verifier)
        return bool(info.get('token'))

    async def exchange(self,**params):
        async with self.http.post(self.server+'/auth/token',data=dict(client_id=self.server+'/',**params),
                                  allow_redirects=False,timeout=18) as response:
            if response.status in (401,403):
                return {'invalid':True}
            if response.status not in (400,200):
                return {}
            payload = await response.json(content_type=None)
            if response.status!=200:
                return {'invalid':payload.get('error')=='invalid_grant'}
        token,ttl = payload.get('access_token'),payload.get('expires_in')
        refresh = payload.get('refresh_token',self.refresh)
        if not token or not refresh or not isinstance(ttl,int) or ttl<=0:
            return {}
        if refresh!=self.refresh:
            store(self.file,json.dumps(dict(url=self.server,profile=self.profile,refresh=refresh)))
            self.refresh = refresh
        self.token,self.expiry = token,time.monotonic()+ttl
        return dict(token=token,ttl=ttl*1000)

    async def session(self):
        async with self.lock:
            if not self.refresh:
                raise web.HTTPForbidden()
            ttl = self.expiry-time.monotonic()
            if ttl>30:
                return dict(token=self.token,ttl=int(1000*ttl))
            return await self.exchange(grant_type='refresh_token',refresh_token=self.refresh)

    async def logout(self):
        async with self.lock:
            self.file.unlink(missing_ok=True)
            token,self.refresh,self.token,self.expiry = self.refresh,'','',0
            try:
                async with self.http.post(self.server+'/auth/revoke',data=dict(token=token),
                                          allow_redirects=False,timeout=4):
                    pass
            except (ClientError,TimeoutError):
                pass


async def relay(src,dst):
    async for msg in src:
        if msg.type==WSMsgType.TEXT:
            await dst.send_str(msg.data)
        elif msg.type==WSMsgType.BINARY:
            await dst.send_bytes(msg.data)
        else:
            break


class Panel:
    def __init__(self,home,release,demo=False):
        self.home,self.release,self.demo = home,release,demo
        self.active = bool(demo or home.refresh)
        self.secret = secrets.token_hex(32)
        self.exit = asyncio.Event()
        self.login = asyncio.Queue(maxsize=1)
        self.stats = {}
        self.house = None
        self.initial = {}
        self.app = web.Application(client_max_size=1024**2)
        self.app.router.add_route('*','/{any:.*}',self.route)
        self.app.on_response_prepare.append(self.headers)

    async def headers(self,req,res):
        res.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
            'X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
            'Content-Security-Policy':"default-src 'self'; connect-src 'self' ws://"+HOST+
            "; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"})

    async def route(self,req):
        if (req.host!=HOST or req.cookies.get('panel')!=self.secret or
            req.headers.get('Sec-Fetch-Site','none') not in ('none','same-origin') or
            req.headers.get('Origin',LOCAL)!=LOCAL or
            ((req.method!='GET' or req.path=='/api/websocket') and req.headers.get('Origin')!=LOCAL)):
            raise web.HTTPForbidden()
        try:
            if not self.active:
                if req.path=='/login' and req.method=='POST' and not self.login.full():
                    try:
                        self.login.put_nowait(address(await req.text()))
                    except (ValueError,UnicodeError):
                        raise web.HTTPBadRequest()
                    return web.json_response({})
                if req.method=='GET' and req.path in ('/','/welcome.js','/keyboard.js'):
                    file = APP/(req.path[1:] or 'welcome.html')
                    return web.Response(body=file.read_bytes(),content_type=mimetypes.guess_type(file)[0])
            elif req.method=='GET' and req.path=='/stats':
                return web.json_response(self.stats)
            elif req.method=='GET' and req.path.startswith('/boilernaya-android/'):
                return self.asset(req.path.split('/',2)[2])
            elif self.home.refresh and not self.demo and not req.query_string:
                if req.path=='/session' and req.method=='GET':
                    return web.json_response(await self.home.session())
                if req.path=='/logout' and req.method=='POST':
                    await self.home.logout()
                    self.exit.set()
                    return web.json_response({})
                if req.path=='/api/websocket' and req.method=='GET':
                    return await self.ws(req)
                if API.fullmatch(req.path) and (req.method=='GET' or
                    (req.method in ('POST','DELETE') and req.path.startswith('/api/config/'))):
                    return await self.api(req)
        except (ClientError,TimeoutError,ValueError):
            if req.path=='/session':
                return web.json_response({})
            raise web.HTTPBadGateway()
        raise web.HTTPNotFound()

    def asset(self,name):
        if not re.fullmatch(r'[\w-]+\.(html|js|css|woff2|svg|png|txt|md|webmanifest|json)',name):
            raise web.HTTPNotFound()
        path = self.release.path/name
        if not path.is_file():
            raise web.HTTPNotFound()
        body = path.read_bytes()
        if name=='index.html':
            body = body.replace(b'</head>', b'<style>html{scrollbar-width:none}</style></head>')
        elif name=='house.js':
            if self.house is None:
                self.house = dashboard(body.decode()).encode()
            body = self.house
        elif name=='session.js':
            initial = json.dumps(self.initial)
            body = ('for (const [k,v] of Object.entries('+initial+')) if(localStorage.getItem(k)===null) localStorage.setItem(k,v);\n').encode()+(APP/'platform.js').read_bytes()
        elif name=='connect.js':
            config = dict(server=self.home.server,demo=self.demo,version=self.release.version)
            if self.demo:
                config['states'] = json.loads((APP/'demo.json').read_text())
                body = b''
            adapter = (APP/'bridge.js').read_text().replace('"ws"+config.server.slice(4)', '"ws://'+HOST+'"')
            if not self.demo:
                change = '''settings.onclick=()=>{
                  if(settings.dataset.confirm==="yes"){
                    document.getElementById("forget").click();
                    return;
                  }
                  settings.dataset.confirm="yes";
                  settings.textContent="Выйти из дома и изменить адрес";
                  setTimeout(()=>{settings.dataset.confirm="";settings.textContent="Изменить адрес сервера";},5000);
                };'''
                body = body.replace(b'settings.onclick=()=>location.assign("./settings");',change.encode())
            body = ('('+adapter+'\n)('+json.dumps(config)+');\n').encode()+body
            body += b'\n;'+(APP/'steady.js').read_bytes()+b'\n;'+(APP/'meter.js').read_bytes()
        return web.Response(body=body,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')

    async def api(self,req):
        headers = {'Authorization':'Bearer '+self.home.token,'Content-Type':'application/json'}
        if not self.home.token or req.headers.get('Authorization')!=headers['Authorization']:
            raise web.HTTPForbidden()
        async with self.home.http.request(req.method,self.home.server+req.path,headers=headers,
                    data=await req.read(),allow_redirects=False,timeout=15) as res:
            if res.status==204:
                return web.Response(status=204)
            if not 200<=res.status<300 or res.content_type not in ('application/json','image/jpeg','image/webp','image/png'):
                raise web.HTTPBadGateway()
            return web.Response(body=await res.read(),content_type=res.content_type)

    async def ws(self,req):
        async with self.home.http.ws_connect(self.home.server+'/api/websocket',max_msg_size=32*1024**2) as upstream:
            ws = web.WebSocketResponse()
            await ws.prepare(req)
            tasks = [asyncio.create_task(relay(a,b)) for a,b in ((upstream,ws),(ws,upstream))]
            try:
                await asyncio.wait(tasks,return_when=asyncio.FIRST_COMPLETED)
            finally:
                for t in tasks:
                    t.cancel()
                await asyncio.gather(*tasks,return_exceptions=True)
                await ws.close()
            return ws
