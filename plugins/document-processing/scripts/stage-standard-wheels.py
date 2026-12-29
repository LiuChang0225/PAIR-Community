"""Build-time only: turn two owner-provided official, pinned wheels into read-only toolbox modules.
No network, pip, imports, system interpreter writes or wheel installation. The package ships notices intact.
"""
import hashlib,json,pathlib,sys,zipfile
SOURCE={
 'pyyaml-cp312':('pyyaml-6.0.3-cp312-cp312-macosx_11_0_arm64.whl','fc09d0aa354569bc501d4e787133afc08552722d3ab34836a80547331bb5d4a0','https://pypi.org/project/PyYAML/6.0.3/'),
 'pypdf':('pypdf-7.2.0-py3-none-any.whl','5edb9b033dd55cecead9303370e6854c1a3b979669bde1c46024cde0228405b1','https://pypi.org/project/pypdf/7.2.0/'),
}
cache=pathlib.Path(sys.argv[1]);dest=pathlib.Path(__file__).resolve().parents[1]/'vendor'/'standard-runtime'
roster={}
for sub,(filename,digest,url) in SOURCE.items():
 wheel=cache/filename
 if hashlib.sha256(wheel.read_bytes()).hexdigest()!=digest:raise SystemExit('wheel SHA-256 mismatch: '+filename)
 with zipfile.ZipFile(wheel) as z:
  for i in z.infolist():
   n=i.filename
   if n.startswith('/') or '..' in n.split('/') or '\\' in n or (i.external_attr>>16)&0o170000 not in (0,0o100000,0o040000):raise SystemExit('unexpected published path')
   if i.is_dir():continue
   key=sub+'/'+n;b=z.read(i);t=dest/key;t.parent.mkdir(parents=True,exist_ok=True)
   if t.is_symlink():raise SystemExit('refusing linked target')
   t.write_bytes(b);t.chmod(0o644);roster[key]={'size':len(b),'sha256':hashlib.sha256(b).hexdigest()}
manifest={'schema':1,'platform':'darwin-arm64','wheelSource':{sub:{'name':f,'sha256':h,'url':url} for sub,(f,h,url) in SOURCE.items()},'files':dict(sorted(roster.items()))}
p=dest/'manifest.json';p.write_text(json.dumps(manifest,sort_keys=True,indent=2)+'\n')
print(hashlib.sha256(p.read_bytes()).hexdigest(), len(roster),sum(len((dest/k).read_bytes()) for k in roster))
