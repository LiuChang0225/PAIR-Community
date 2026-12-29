"""Build the standard npm/DSH .tgz using the exact source allowlist.

npm-packlist drops a nested .gitignore, which is part of the upstream Git
tree. Do not rename it, skip its integrity check or include local test data.
Usage: python3 scripts/pack-standard.py --out DIR
"""
import argparse
from hashlib import sha256
from io import BytesIO
import gzip
import json
from pathlib import Path, PurePosixPath
import tarfile
import tempfile
import os

def pack(root, out):
    root, out = root.resolve(), out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    pkg = json.loads((root/'package.json').read_bytes())
    lock = json.loads((root/'runtime/kc-original-source-lock.json').read_bytes())
    base = 'vendor/knowledge-compiler/'
    files = ['package.json', *pkg['files']]
    if len(set(files)) != len(files) or set(x[len(base):] for x in files if x.startswith(base)) != set(lock['files']):
        raise ValueError('wrong source roster')
    target = out / ('pair-kb-lite-' + pkg['version'] + '.tgz')
    with tempfile.NamedTemporaryFile(dir=out, delete=False) as f:
        tmp = Path(f.name)
    try:
        with tmp.open('wb') as raw, gzip.GzipFile(fileobj=raw, mode='wb', filename='', mtime=0, compresslevel=9) as gz, tarfile.open(fileobj=gz, mode='w', format=tarfile.PAX_FORMAT) as tar:
            total = 0
            for rel in sorted(files):
                parts = PurePosixPath(rel).parts
                if not parts or rel.startswith('/') or '\\' in rel or any(v in ('', '.', '..', 'node_modules','__pycache__') for v in rel.split('/')):
                    raise ValueError('unsafe package member')
                path = root / rel
                if not path.is_file() or path.is_symlink() or path.resolve() != path:
                    raise ValueError('nonphysical package member: ' + rel)
                blob = path.read_bytes()
                mode = 0o755 if path.stat().st_mode & 0o111 else 0o644
                if rel.startswith(base):
                    row = lock['files'][rel[len(base):]]
                    if row['type']!='file' or row['bytes']!=len(blob) or sha256(blob).hexdigest()!=row['sha256']:
                        raise ValueError('KC source bytes differ: '+rel)
                    if os.name != 'nt' and row['mode'] != '100'+format(mode,'o'):
                        raise ValueError('KC mode differs: '+rel)
                    mode = int(row['mode'][-3:],8)
                entry = tarfile.TarInfo('package/'+rel)
                entry.size, entry.mode, entry.mtime = len(blob), mode, 0
                tar.addfile(entry, BytesIO(blob)); total += len(blob)
        if target.is_symlink() or target.exists() and sha256(target.read_bytes()).digest()!=sha256(tmp.read_bytes()).digest():
            raise FileExistsError('refusing to overwrite different package bytes for an existing version')
        tmp.chmod(0o644)
        if not target.exists(): os.link(tmp, target)
        print(json.dumps({'file':str(target),'files':len(files),'unpackedBytes':total,'bytes':target.stat().st_size,
                          'sha256':sha256(target.read_bytes()).hexdigest()},ensure_ascii=False))
    finally:
        tmp.unlink(missing_ok=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',required=True,type=Path)
    pack(Path(__file__).resolve().parents[1], parser.parse_args().out)
