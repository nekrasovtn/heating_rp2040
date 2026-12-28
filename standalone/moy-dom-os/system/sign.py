"""Offline developer signing. The private key is deliberately not in the tree."""
import argparse
import base64
import json
from pathlib import Path
import subprocess
import sys
import tempfile

from build import VERSION, BUILD, HERE, sha

sys.path.insert(0,str(HERE/'files'))
import release


def sign(system, key):
    meta=dict(format=1,channel='developer',version=VERSION,build=BUILD,boards=['w2','opi3lts'],
              size=system.stat().st_size,sha256=sha(system))
    msg=json.dumps(meta,separators=(',',':'),sort_keys=True).encode()
    with tempfile.NamedTemporaryFile() as f:
        f.write(msg)
        f.flush()
        sig=subprocess.check_output(['openssl','pkeyutl','-sign','-inkey',key,'-rawin','-in',f.name])
    data=json.dumps(dict(data=base64.b64encode(msg).decode(),signature=base64.b64encode(sig).decode()))
    release.decode(data,'w2')
    (HERE/'developer.json').write_text(data+'\n')


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('system',type=Path)
    p.add_argument('key',type=Path)
    args=p.parse_args()
    sign(args.system,args.key)
