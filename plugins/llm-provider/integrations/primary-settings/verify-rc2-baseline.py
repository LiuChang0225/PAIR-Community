#!/usr/bin/env python3
"""Read only: verify the pinned original PAIR settings-source files inside the sealed RC2 Windows carrier.
This does not execute the release. Input: preexisting Release ZIP + optional already-composed SDK tree.
"""
import hashlib, json, shutil, sys, tempfile, zipfile
from pathlib import Path
here=Path(__file__).resolve().parent
lock=json.loads((here/'source-lock.json').read_text())
def digest(data): return hashlib.sha256(data).hexdigest()
if len(sys.argv) not in (2,3): sys.exit('Usage: verify-rc2-baseline.py downloaded-RC2.zip [composed-sdk-source]')
prefix='upstream/packages/client/ui-settings-models/src/client/'
zip_path=Path(sys.argv[1])
with zip_path.open('rb') as f:
    if hashlib.file_digest(f,'sha256').hexdigest()!='b3dbfc93b0cfd27822d1018de6393ce1b8b6167e25c11645f177b5738fa1d67d': sys.exit('Not the exact approved RC2 ZIP')
with zipfile.ZipFile(zip_path) as outer, tempfile.TemporaryFile() as temp:
    c=json.loads(outer.read('carrier.json'))
    assert c['release']['pair']==lock['productSource']
    with outer.open('payload.zip') as src: shutil.copyfileobj(src,temp)
    temp.seek(0); assert hashlib.file_digest(temp,'sha256').hexdigest()==c['release']['archiveSha256']
    temp.seek(0)
    with zipfile.ZipFile(temp) as inner:
        for n,entry in lock['files'].items():
            assert digest(inner.read(prefix+n))==entry['inputSha256'],n
            if len(sys.argv)==3: assert digest((Path(sys.argv[2])/prefix.removeprefix('upstream/')/n).read_bytes())==entry['inputSha256'],n
print(json.dumps({'productSource':c['release']['pair'],'matchedComposedSourceFiles':len(lock['files']),'executedPackage':False}))
