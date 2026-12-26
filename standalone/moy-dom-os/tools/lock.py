"""Generate lock from Debian APT indexes and matching, already verified archives."""
import hashlib
import json
import pathlib
import subprocess
import sys

cache = pathlib.Path(sys.argv[1])
wanted = {hashlib.sha256(p.read_bytes()).hexdigest() for p in (cache / 'archives').glob('*.deb')}
assert wanted
records = []
for index in (cache / 'lists').glob('*_Packages*'):
    data = subprocess.check_output(['/usr/lib/apt/apt-helper', 'cat-file', index])
    for block in data.split(b'\n\n'):
        if b'SHA256: ' not in block:
            continue
        key = block.split(b'SHA256: ',1)[1][:64].decode('ascii', 'ignore')
        if key not in wanted:
            continue
        fields = dict(line.split(': ', 1) for line in block.decode().splitlines() if ': ' in line and not line.startswith(' '))
        records.append(dict(name=fields['Package'], source=fields.get('Source',fields['Package']),
                            version=fields['Version'], path=fields['Filename'], sha256=key))
        wanted.remove(key)
assert not wanted, wanted
print(json.dumps(sorted(records, key=lambda x:x['name']),indent=1))
