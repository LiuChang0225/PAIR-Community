"""Test actual single versioned owner, native legacy and WorkspaceRegistry with activated metadata."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
here=Path(__file__).resolve().parent
repo=here.parents[2]
old=json.loads((repo/'qualification/harness-v03/b2-session-format/donor-lock.json').read_text())
extra=json.loads((repo/'qualification/harness-v03/b21-session-authority/donor-extra-lock.json').read_text())
own=json.loads((here/'donor-extra-lock.json').read_text())
if len(sys.argv)!=4:
    raise SystemExit('usage: run-owner-native.py <pinned-node24> <compiled-RC1-donor> <external-scratch-parent>')
node,donor,parent=(Path(x).resolve(strict=True) for x in sys.argv[1:])
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert subprocess.check_output(['git','-C',str(donor),'rev-parse','HEAD'],text=True).strip()==old['sourceRevision']
assert subprocess.check_output([str(node),'--version'],text=True).strip()=='v'+old['node']
packages=old['packages']|extra|own['cache']
for name,info in packages.items():
    base=repo/'vendor/dsh'/name
    files=sorted((base/'src').rglob('*.ts'))+[base/'package.json']
    assert len(files)==info['sourceFiles']
    assert all(f.read_bytes()==(donor/f.relative_to(repo/'vendor/dsh')).read_bytes() for f in files)
    assert sha(donor/name/'lib/index.js')==info['builtEntrySha256']
for path,pin in own['flock'].items():
    assert sha(donor/path)==pin
    if (repo/'vendor/dsh'/path).is_file():assert sha(repo/'vendor/dsh'/path)==pin
print(json.dumps({'donor':old['sourceRevision'],'sourceFiles':sum(a['sourceFiles'] for a in packages.values()),'compiledEntries':len(packages),'flockSourceAndEntryAndNativePins':len(own['flock'])}),flush=True)
links={
 'cordis':'vendor/cordis',
 'dsh-session':'packages/core/session',
 'dsh-session-store':'packages/core/session-store',
 'dsh-session-data-persisted':'packages/session/session-data-persisted',
 'dsh-session-persistence-jsonl':'packages/session/session-persistence-jsonl',
 'dsh-session-persistence':'packages/session/session-persistence',
 'dsh-workspace':'packages/workspace/workspace',
 'dsh-storage':'packages/storage/storage',
 'dsh-storage-json':'packages/storage/storage-json',
 'dsh-storage-domain':'packages/storage/storage-domain',
 'dsh-session-projection-cache':'packages/session/session-projection-cache',
 'node-addon-system':'native/system/packages/entry',
}
with tempfile.TemporaryDirectory(prefix='b21e-owner-',dir=parent) as scratch:
    base=Path(scratch)
    for path in ['node_modules/@deepseek-ai','node_modules/@pair/session-authority','home','temp','fixture']:(base/path).mkdir(parents=True)
    for name,target in links.items():(base/'node_modules/@deepseek-ai'/name).symlink_to(donor/target,target_is_directory=True)
    for f in here.glob('*.mjs'):shutil.copyfile(f,base/f.name)
    authority=repo/'packages/host-integration/session-authority'
    for name in ['index.mjs','body.mjs','owner.mjs','receipt.mjs','package.json']:
        shutil.copyfile(authority/name,base/'node_modules/@pair/session-authority'/name)
    c23=repo/'packages/agent-factory/copilot-engine/src/reconcile-receipts.mjs'
    assert sha(c23)=='c636b1af647879afe60ccb5bf76023ec95ff49a7bb4ce3333654546d14ad91e6'
    shutil.copyfile(c23,base/'c23-reconcile-receipts.mjs')
    phase7='38bf2a5def3ba1670d7967cae36ae8c8cc9a6b48'
    path='packages/host-integration/session-authority/index.mjs'
    previous=subprocess.check_output(['git','-C',str(repo),'show',phase7+':'+path])
    assert hashlib.sha256(previous).hexdigest()=='4ec41bd91f6b5ad60969763fcf90fdda529a47c61e05de66ba52d7f71760d71e'
    (base/'previous-envelope.mjs').write_bytes(previous)
    env={'PATH':'/usr/bin:/bin','HOME':str(base/'home'),'TMPDIR':str(base/'temp'),'DSH_HOME':str(base/'home'),
         'DSH_TELEMETRY_DISABLED':'1','DSH_TELEMETRY_MODE':'DISABLED','PAIR_B21C_FIXTURE_ROOT':str(base/'fixture'),'PAIR_B21E_FIXTURE_ROOT':str(base/'fixture')}
    subprocess.run([str(node),'--experimental-transform-types','--test','owner.test.mjs','receipt-owner.test.mjs','mixed-owner.test.mjs'],cwd=base,env=env,check=True,timeout=120)
