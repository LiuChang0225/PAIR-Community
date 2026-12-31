"""Test actual owned V5 body adapter through native RC1 codec, handle and kernel lease."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

here = Path(__file__).resolve().parent
repo = here.parents[2]
lock = json.loads((repo/'qualification/harness-v03/b2-session-format/donor-lock.json').read_text())
if len(sys.argv) != 4:
    raise SystemExit('usage: run-body-native.py <pinned-node24> <compiled-RC1-donor> <external-scratch-parent>')
node, donor, parent = (Path(x).resolve(strict=True) for x in sys.argv[1:])
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
assert subprocess.check_output(['git','-C',str(donor),'rev-parse','HEAD'],text=True).strip() == lock['sourceRevision']
assert subprocess.check_output([str(node),'--version'],text=True).strip() == 'v'+lock['node']
for package, info in lock['packages'].items():
    original = repo/'vendor/dsh'/package
    files = sorted((original/'src').rglob('*.ts'))+[original/'package.json']
    assert len(files)==info['sourceFiles']
    assert all(f.read_bytes()==(donor/f.relative_to(repo/'vendor/dsh')).read_bytes() for f in files)
    assert sha(donor/package/'lib/index.js')==info['builtEntrySha256']
extra=json.loads((repo/'packages/host-integration/session-metadata/donor-extra-lock.json').read_text())['flock']
for path,pin in extra.items():
    assert sha(donor/path)==pin
    if (repo/'vendor/dsh'/path).is_file(): assert sha(repo/'vendor/dsh'/path)==pin
factory=repo/'packages/agent-factory/factory/src/engine-registry.ts'
print(json.dumps({'nativeFlockPins':len(extra),'sourceSubpaths':['format.ts','storage.ts','lease.ts'],'factoryAdmissionSha256':sha(factory),'sourceFiles':sum(x['sourceFiles'] for x in lock['packages'].values()),'compiledEntries':len(lock['packages']),'donor':lock['sourceRevision']}),flush=True)
with tempfile.TemporaryDirectory(prefix='b21d-body-',dir=parent) as scratch:
    base=Path(scratch)
    for p in ['node_modules/@deepseek-ai','home','temp','fixture']:
        (base/p).mkdir(parents=True)
    for name, target in {
        'cordis':'vendor/cordis',
        'dsh-session':'packages/core/session',
        'dsh-session-persistence-jsonl':'packages/session/session-persistence-jsonl',
        'dsh-session-persistence':'packages/session/session-persistence',
    }.items():
        (base/'node_modules/@deepseek-ai'/name).symlink_to(donor/target,target_is_directory=True)
    for name in ['index.mjs','body.mjs','body.test.mjs','body-child.mjs','receipt.mjs','package.json']:
        shutil.copyfile(here/name,base/name)
    env={'PATH':'/usr/bin:/bin','HOME':str(base/'home'),'TMPDIR':str(base/'temp'),
         'DSH_HOME':str(base/'home'),'DSH_TELEMETRY_DISABLED':'1','DSH_TELEMETRY_MODE':'DISABLED',
         'PAIR_B21D_FIXTURE_ROOT':str(base/'fixture')}
    subprocess.run([str(node),'--experimental-transform-types','--test','body.test.mjs'],cwd=base,env=env,check=True,timeout=120)
