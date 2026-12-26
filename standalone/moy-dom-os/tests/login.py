"""Offscreen OAuth integration check. Run with the path to a native Qt build + assets."""
import asyncio
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
from urllib.parse import urlencode

from aiohttp import web


async def check(folder, binary):
    seen=[]
    challenge=None
    bad_state=True

    async def authorize(req):
        nonlocal challenge
        q=req.query
        assert q['client_id']==address+'/' and q['code_challenge_method']=='S256'
        challenge=q['code_challenge']
        callback=q['redirect_uri']+'?'+urlencode(dict(code='sample',state='wrong' if bad_state else q['state']))
        seen.append('login')
        return web.Response(content_type='text/html',text=(
            '<input type=password autofocus><script>document.onkeydown=e=>{'
            'if(e.key==="Enter" && document.querySelector("input").value==="Ab:я1!")'
            'location.href='+json.dumps(callback)+'}</script>'))

    async def token(req):
        data=await req.post()
        assert data['client_id']==address+'/'
        if data['grant_type']=='refresh_token':
            assert data['refresh_token']=='refresh+key'
            seen.append('refresh')
            return web.json_response(dict(access_token='short',expires_in=1800))
        digest=hashlib.sha256(data['code_verifier'].encode()).digest()
        assert base64.urlsafe_b64encode(digest).decode().rstrip('=')==challenge
        assert data['code']=='sample'
        seen.append('exchange')
        return web.json_response(dict(access_token='short',refresh_token='refresh+key',expires_in=1800))

    async def revoke(req):
        assert (await req.post())['token']=='refresh+key'
        seen.append('revoke')
        return web.Response()

    async def socket(req):
        ws=web.WebSocketResponse()
        await ws.prepare(req)
        await ws.send_json(dict(type='auth_required',ha_version='2026.1'))
        assert (await ws.receive_json())['access_token']=='short'
        seen.append('ws')
        await ws.send_json(dict(type='auth_ok',ha_version='2026.1'))
        async for message in ws:
            m=message.json()
            result={'auth/current_user':dict(id='tester',name='Test'),'get_config':{},
                    'frontend/get_user_data':{'value':None},'get_services':{}}.get(m['type'],[])
            await ws.send_json(dict(id=m['id'],type='result',success=True,result=result))
            if m['type']=='subscribe_entities':
                await ws.send_json(dict(id=m['id'],type='event',event={'a':{'light.test':dict(s='on',a={'friendly_name':'Test'},c='a',lc=1700000000)}}))
        return ws

    site=web.Application()
    site.add_routes([web.get('/auth/authorize',authorize),web.post('/auth/token',token),
                     web.post('/auth/revoke',revoke),web.get('/api/websocket',socket)])
    server=web.AppRunner(site,access_log=None)
    await server.setup()
    await web.TCPSite(server,'127.0.0.1',0).start()
    address='http://127.0.0.1:'+str(server.addresses[0][1])
    data=folder/'session'
    account=data/'home.json'
    env=dict(os.environ,MOY_DATA=str(data),MOY_RELEASES=str(folder/'unused'),HOME=str(folder),
             QT_QPA_PLATFORM='offscreen',QT_QUICK_BACKEND='software',MOY_SIZE='1152x720')
    shutil.copy(binary,folder/'moy-dom')
    shutil.copytree(binary.parent/'assets',folder/'assets')
    src=Path(__file__).resolve().parents[1]/'app'
    for ext in ('*.qml','*.js'):
        for f in src.glob(ext):
            shutil.copy(f,folder)
    def inject(file,qml):
        path=folder/file
        path.write_text(path.read_text().rstrip()[:-1]+qml+'\n}\n')
    inject('SignIn.qml','''
    Timer {interval:150;running:true;onTriggered:{
        for(let url of ["https://foo:pass@home","http://8.8.8.8:8123","file:///etc","https://a/#x"])
            if(osHost.signIn(url))Qt.exit(9)
        for(let k of "ADDRESS")keys.pressed(k)
        keys.pressed("↵")
    }}
    Timer {interval:950;running:true;onTriggered:{
        for(let k of "Ab:я1!")keys.pressed(k)
        keys.pressed("↵")
    }}
    '''.replace('ADDRESS',address[7:]))

    async def run(code):
        client=await asyncio.create_subprocess_exec(str(folder/'moy-dom'),'--capture',cwd=folder,env=env)
        try:
            assert await asyncio.wait_for(client.wait(),18)==code
        finally:
            if client.returncode is None:
                client.kill()
                await client.wait()

    try:
        await run(0)
        assert seen==['login'] and not account.exists(),seen
        bad_state=False
        await run(0)
        assert seen==['login','login','exchange','ws'],seen
        assert account.stat().st_mode & 0o777==0o600
        assert set(json.loads(account.read_text()))=={'url','refresh','profile'}
        assert (data/'screen-ready').exists()
        inject('Main.qml','''Timer {interval:3400;running:true;onTriggered:
            view.runJavaScript("document.getElementById('forget').click()")}''')
        await run(42)
        assert seen[4:]==['refresh','ws','revoke'] and not account.exists(),seen
        print('OAuth OK',seen)
    finally:
        await server.cleanup()


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as work:
        asyncio.run(check(Path(work),Path(sys.argv[1]).resolve()))
