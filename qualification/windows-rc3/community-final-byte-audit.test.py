import importlib.util
import io
import json
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

p=Path(__file__).with_name('community-final-byte-audit.py')
spec=importlib.util.spec_from_file_location('audit',p);a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)

def encode(x):return json.dumps(x,separators=(',',':')).encode()
def zdata(rows):
 f=io.BytesIO()
 with zipfile.ZipFile(f,'w',compression=zipfile.ZIP_DEFLATED) as z:
  for name,b in rows.items():z.writestr(name,b)
 return f.getvalue()
def tdata(name,b,link=False):
 f=io.BytesIO()
 with tarfile.open(fileobj=f,mode='w:gz') as t:
  m=tarfile.TarInfo(name);m.size=len(b)
  if link:m.type=tarfile.SYMTYPE;m.linkname='target';m.size=0
  t.addfile(m,io.BytesIO(b))
 return f.getvalue()

class Tests(unittest.TestCase):
 def candidate(self,root,bad=None):
  src='a'*40;data={'upstream/compiled/font.bin':b'wOF2'+b'0'*50,'upstream/renamed.bin':b'MZ'+b'0'*50,'upstream/archive.bin':tdata('package/hidden.bin',b'\0asm')}
  for k in range(5):data[f'seed-{k}.tgz']=tdata('package/index.js',b'// example')
  ar={'sourceRevision':src,'releaseQualified':False,'redistributionAuthorized':False,'runtimePackages':[{'name':'synthetic','version':'0.1','manifest':'never-emit-this-path','manifestSha256':'d'*64,'unresolved':['no-package-local-notice-located'],'noticeFiles':[]}],'embeddedStandardArchives':[{'components':[]} for k in range(5)],'unresolvedPackageCount':1}
  data['release-info/community-binary-notice-audit.json']=encode(ar)
  m={'pair':src,'releaseQualified':False,'files':{k:{'size':len(v),'sha256':a.sha(v)} for k,v in data.items()},'profileStandardBundles':{'packages':[{'archive':f'seed-{k}.tgz'} for k in range(5)]}}
  if bad=='manifest-marker':m['fixtureMarker']='-----BEGIN PRIVATE KEY-----'
  mb=encode(m);data['pair-runtime-prototype.json']=mb
  if bad=='extra':data['not-in-manifest']=b'no'
  if bad=='changed':data['upstream/renamed.bin']=b'MZbad'
  inner=zdata(data);outer={'payload.zip':inner,'node.exe':b'MZ synthetic'}
  desc={'carrierSourceRevision':src,'release':{'manifestSha256':a.sha(mb),'archiveSha256':a.sha(inner)},'files':{k:{'bytes':len(v),'sha256':a.sha(v)} for k,v in outer.items()}}
  outer['carrier.json']=encode(desc);raw=zdata(outer)
  rc={'sourceRevision':src,'release':desc['release'],'files':desc['files'],'delivery':{'bytes':len(raw),'sha256':a.sha(raw)}}
  paths=[root/'outer.zip',root/'manifest.json',root/'receipt.json']
  for path,b in zip(paths,(raw,mb,encode(rc))):path.write_bytes(b)
  return paths+[src]
 def test_exact_outer_and_nested_magic(self):
  with tempfile.TemporaryDirectory() as d:
   result=a.audits(*self.candidate(Path(d).resolve()))
   self.assertFalse(result['releaseQualified']);self.assertFalse(result['publicTransportAuthorized']);self.assertFalse(result['redistributionAuthorized'])
   self.assertEqual(result['magicCounts']['wasm'],1);self.assertEqual(result['magicCounts']['font'],1)
   self.assertEqual(result['packageUnresolved'][0]['reasonCodes'],['no-package-local-notice-located'])
   raw=json.dumps(result);self.assertNotIn('never-emit-this-path',raw);self.assertNotIn('renamed.bin',raw)
 def test_manifest_fails_closed(self):
  for bad in ('extra','changed'):
   with tempfile.TemporaryDirectory() as d:
    with self.assertRaises(a.Refused):a.audits(*self.candidate(Path(d).resolve(),bad))
 def test_recursive_link_and_path_rejected(self):
  for b in (tdata('package/link',b'',True),tdata('../escape',b'test')):
   with self.assertRaises(a.Refused):a.Scan(lambda *x:False,lambda *x:'synthetic').scan('container',b)
 def test_privacy_values_never_reported(self):
  scan=a.Scan(lambda *x:False,lambda *x:'synthetic');test=b'-----BEGIN PRIVATE KEY-----'
  scan.scan('sample.txt',test);self.assertEqual(scan.flags['private-key-marker'],1);self.assertNotIn(test.decode(),json.dumps(scan.rows))
 def test_duplicate_case_and_forbidden_nested(self):
  for data in (zdata({'a':b'x','A':b'x'}),zdata({'codex.exe':b'MZ'})):
   with self.assertRaises(a.Refused):a.Scan(lambda *x:False,lambda *x:'synthetic').scan('container',data)
 def test_manifest_is_scanned_and_never_reported_raw(self):
  with tempfile.TemporaryDirectory() as d:
   result=a.audits(*self.candidate(Path(d).resolve(),'manifest-marker'))
   rows=[r for r in result['findings'] if r['reason']=='private-key-marker']
   self.assertEqual(len(rows),1)
   self.assertEqual(rows[0]['id'],a.sha(b'payload.zip!/pair-runtime-prototype.json'))
   self.assertNotIn('BEGIN PRIVATE KEY',json.dumps(result))
 def test_canonical_parent_roster(self):
  for rows in ([('Alpha/a',False),('alpha/b',False)],[('Alpha',False),('Alpha/b',False)],[('Alpha/b',False),('Alpha',False)]):
   roster=a.PathRoster()
   with self.assertRaises(a.Refused):
    for path,directory in rows:roster.add(path,directory)
  for name in ('CONIN$','CONOUT$.txt'):
   with self.assertRaises(a.Refused):a.path_key(name)
  roster=a.PathRoster();roster.add('Alpha/a',False);roster.add('Alpha',True);roster.add('Alpha/b',False)
  for b in (zdata({'Alpha/a':b'x','alpha/b':b'y'}),zdata({'Alpha':b'x','Alpha/b':b'y'})):
   with self.assertRaises(a.Refused):a.Scan(lambda *x:False,lambda *x:'synthetic').scan('container',b)
  raw=io.BytesIO()
  with tarfile.open(fileobj=raw,mode='w') as t:
   for name in ('package/Alpha/a','package/alpha/b'):
    m=tarfile.TarInfo(name);m.size=1;t.addfile(m,io.BytesIO(b'x'))
  with self.assertRaises(a.Refused):a.Scan(lambda *x:False,lambda *x:'synthetic').scan('container',raw.getvalue())
 def test_explicit_metadata_remains_visible_and_value_omitted(self):
  f=io.BytesIO()
  with zipfile.ZipFile(f,'w') as z:z.writestr('file',b'body');z.comment=b'synthetic metadata'
  scan=a.Scan(lambda *x:False,lambda *x:'synthetic');scan.scan('fixture',f.getvalue())
  self.assertEqual(scan.flags['container-metadata-review'],1)
  self.assertNotIn('synthetic metadata',json.dumps(scan.rows))
  with zipfile.ZipFile(io.BytesIO(f.getvalue())) as z:
   with self.assertRaises(a.Refused):a.zlist(z,strict_metadata=True)
  raw=io.BytesIO()
  with tarfile.open(fileobj=raw,mode='w') as t:
   m=tarfile.TarInfo('package/file');m.size=4;t.addfile(m,io.BytesIO(b'data'))
  scan=a.Scan(lambda *x:False,lambda *x:'synthetic');scan.scan('fixture',raw.getvalue()+b'synthetic trailer')
  self.assertEqual(scan.flags['container-metadata-review'],1);self.assertNotIn('synthetic trailer',json.dumps(scan.rows))
 def test_bounded_physical_reads(self):
  with tempfile.TemporaryDirectory() as d:
   root=Path(d).resolve();f=root/'valid';f.write_bytes(b'abcd')
   self.assertEqual(a.bounded_bytes(f,4),b'abcd')
   with self.assertRaises(a.Refused):a.bounded_bytes(f,3)
   linked=root/'alias';linked.symlink_to(f)
   with self.assertRaises(a.Refused):a.bounded_bytes(linked)
   linked.unlink();os.link(f,linked)
   with self.assertRaises(a.Refused):a.bounded_bytes(f)
   linked.unlink()
   with self.assertRaises(a.Refused):
    with a.physical_file(f,8) as handle:
     self.assertEqual(handle.read(),b'abcd');f.write_bytes(b'changed')
 def test_wrong_digest_not_labelled_as_verified_source(self):
  with tempfile.TemporaryDirectory() as d:
   result=a.audits(*self.candidate(Path(d).resolve()))
   rows=[r for r in result['findings'] if r['id']==a.sha(b'node.exe')]
   self.assertEqual(len(rows),1);self.assertEqual(rows[0]['provenance'],'node-path-scope')
   self.assertEqual(rows[0]['reason'],'unclassified-binary-or-document')
 def test_cli_only_safe_summary_and_new_local_receipt(self):
  with tempfile.TemporaryDirectory() as d:
   root=Path(d).resolve();paths=self.candidate(root,'manifest-marker');out=root/'audit.json'
   proc=subprocess.run([sys.executable,'-B',str(p),*map(str,paths),str(out)],capture_output=True,text=True)
   self.assertEqual(proc.returncode,0);self.assertEqual(proc.stderr,'')
   self.assertNotIn(str(root),proc.stdout);self.assertNotIn('BEGIN PRIVATE KEY',proc.stdout)
   result=json.loads(out.read_text());self.assertFalse(result['publicTransportAuthorized']);self.assertTrue(result['nonFileArchiveMetadataReviewOutstanding'])
   proc=subprocess.run([sys.executable,'-B',str(p),*map(str,paths),str(out)],capture_output=True,text=True)
   self.assertNotEqual(proc.returncode,0);self.assertNotIn(str(root),proc.stderr);self.assertNotIn('BEGIN PRIVATE KEY',proc.stderr)
if __name__=='__main__':unittest.main()
