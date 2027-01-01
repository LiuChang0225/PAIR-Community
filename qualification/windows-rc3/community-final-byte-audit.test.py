import importlib.util
import io
import json
import os
import stat
import time
from types import SimpleNamespace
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
 def candidate(self,root,bad=None,canonical=False):
  src='a'*40;data={'upstream/compiled/font.bin':b'wOF2'+b'0'*50,'upstream/renamed.bin':b'MZ'+b'0'*50,'upstream/archive.bin':tdata('package/hidden.bin',b'\0asm')}
  for k in range(5):data[f'seed-{k}.tgz']=tdata('package/index.js',b'// example')
  ar={'sourceRevision':src,'releaseQualified':False,'redistributionAuthorized':False,'runtimePackages':[{'name':'synthetic','version':'0.1','manifest':'never-emit-this-path','manifestSha256':'d'*64,'unresolved':['no-package-local-notice-located'],'noticeFiles':[]}],'embeddedStandardArchives':[{'components':[]} for k in range(5)],'unresolvedPackageCount':1}
  data['release-info/community-binary-notice-audit.json']=encode(ar)
  m={'pair':src,'releaseQualified':False,'files':{k:{'size':len(v),'sha256':a.sha(v)} for k,v in data.items()},'profileStandardBundles':{'packages':[{'archive':f'seed-{k}.tgz'} for k in range(5)]}}
  if canonical:
   names=['@pair/llm-provider-canonical','@pair/document-processing','@pair/kb-lite','@pair/meeting-notes','@pair/skill-center','@pair/llm-provider-models-ui']
   for k in range(5):del data[f'seed-{k}.tgz']
   rows=[]
   for i,name in enumerate(names):
    stem=name[6:];archive=f'pair-standard-seeds/pair-{stem}-1.0.0.tgz';roster=f'pair-standard-seeds/{stem}.members.json'
    data[archive]=tdata('package/index.js',b'// example');data[roster]=encode({'memberCount':1})
    rows.append(dict(name=name,version='1.0.0',archive=archive,sha256=a.sha(data[archive]),bytes=len(data[archive]),platforms=['win32-x64'],memberRoster=roster,memberRosterSha256=a.sha(data[roster]),memberCount=1))
   b,u=rows[0],rows[-1];pair=dict(version=b['version'],backend=b['name'],backendSha256=b['sha256'],ui=u['name'],uiSha256=u['sha256'],uiMemberRosterSha256=u['memberRosterSha256'],uiMemberCount=1,wireSha256=dict(providerAccount='2'*64,azureSetup='3'*64))
   catalog='pair-standard-seeds/catalog.json';data[catalog]=encode(dict(schema=2,packages=rows,modelsPair=pair))
   ar.update(schema='pair-community-candidate-notice-audit/v2',profileSchema=2,embeddedStandardArchives=[dict(name=r['name'],version=r['version'],archive=r['archive'],archiveSha256=r['sha256'],memberRosterSha256=r['memberRosterSha256'],verifiedMembers=1,components=[]) for r in rows])
   if bad=='audit-roster':ar['embeddedStandardArchives'][-1]['memberRosterSha256']='9'*64
   if bad=='wrong-name':rows[-1]['name']=rows[0]['name']
   if bad=='five':rows.pop()
   data['release-info/community-binary-notice-audit.json']=encode(ar)
   m.update(platformScope='win32-x64-canonical-standard-profile-candidate',profileStandardBundles=dict(schema=2,catalog=catalog,catalogSha256=a.sha(data[catalog]),packages=rows,modelsPair=pair),files={k:{'size':len(v),'sha256':a.sha(v)} for k,v in data.items()})
   if bad=='wrong-scope':m['platformScope']='win32-x64-rc3-standard-profile-candidate'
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
 def test_schema2_exact_six_outer_and_nested_audit_remains_HOLD(self):
  with tempfile.TemporaryDirectory() as d:
   result=a.audits(*self.candidate(Path(d).resolve(),canonical=True));self.assertEqual(result['schema'],'pair-community-exact-final-byte-audit/v2');self.assertEqual(result['profileSchema'],2)
   for key in ('releaseQualified','publicTransportAuthorized','redistributionAuthorized'):self.assertFalse(result[key])
   self.assertTrue(result['sourceAndTermsReviewOutstanding'])
  for bad in ('audit-roster','wrong-name','five','wrong-scope','extra','changed'):
   with tempfile.TemporaryDirectory() as d:
    with self.assertRaises(a.Refused):a.audits(*self.candidate(Path(d).resolve(),bad,canonical=True))
 def test_manifest_fails_closed(self):
  for bad in ('extra','changed'):
   with tempfile.TemporaryDirectory() as d:
    with self.assertRaises(a.Refused):a.audits(*self.candidate(Path(d).resolve(),bad))
 def test_original_public_office_encrypted_test_fixture_remains_fatal(self):
  path=p.resolve().parents[2]/'vendor/dsh/packages/skill/skill-office/tests/fixtures/encrypted.xlsx'
  b=path.read_bytes()
  self.assertEqual(len(b),224)
  self.assertEqual(a.sha(b),'c77b1106480e52879f95d446df8f2e901a70ce46cd925e098632383d29b83027')
  with zipfile.ZipFile(io.BytesIO(b)) as z:
   infos=z.infolist()
   self.assertEqual(len(infos),1);self.assertEqual(infos[0].compress_type,zipfile.ZIP_STORED);self.assertTrue(infos[0].flag_bits&1)
  diagnostic=a.AuditDiagnostic()
  with self.assertRaisesRegex(a.Refused,'ZIP_METADATA'):
   a.Scan(lambda *x:False,lambda *x:'sealed-candidate-member',diagnostic).scan('synthetic-sealed-office-fixture',b)
  self.assertEqual(diagnostic.failure(a.Refused('ZIP_METADATA')),{'phase':'nested-archive','code':'ZIP_METADATA','releaseQualified':False,'publicTransportAuthorized':False,'redistributionAuthorized':False,'memberOrdinal':1})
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
 def test_stable_windows_path_and_handle_ctime_views_are_distinct(self):
  # CPython 3.12.10 path stat copies birthtime to ctime, while handle
  # fstat reports the actual metadata ChangeTime.
  common=dict(st_dev=1,st_ino=2,st_size=7,st_mtime_ns=300,st_nlink=1,st_mode=stat.S_IFREG|0o600,st_birthtime_ns=100,st_file_attributes=0)
  def view(ctime,**changes):return SimpleNamespace(**{**common,'st_ctime_ns':ctime,**changes})
  path=view(100);handle=view(250)
  self.assertTrue(a.stable_file_views(path,handle,view(100),view(250),True))
  self.assertFalse(a.stable_file_views(path,handle,view(100),view(250),False),'POSIX must retain cross-view ctime')
  self.assertFalse(a.stable_file_views(path,handle,view(101),view(250),True))
  self.assertFalse(a.stable_file_views(path,handle,view(100),view(251),True))
  for change in ({'st_dev':3},{'st_ino':4},{'st_size':8},{'st_mtime_ns':301},{'st_nlink':2},{'st_birthtime_ns':99},{'st_file_attributes':0x400},{'st_mode':stat.S_IFDIR}):
   self.assertFalse(a.stable_file_views(path,handle,view(100),view(250,**change),True))
   self.assertFalse(a.stable_file_views(path,view(250,**change),view(100),view(250,**change),True))
 @unittest.skipUnless(sys.platform=='win32','Native Windows metadata view')
 def test_native_windows_existing_file_metadata_change_before_stable_read(self):
  with tempfile.TemporaryDirectory() as d:
   f=Path(d).resolve()/'ordinary-synthetic.txt';f.write_bytes(b'initial')
   original=f.lstat()
   # Change only this test-owned ordinary file before auditing it.
   time.sleep(0.05)
   with f.open('r+b') as h:h.write(b'updated');h.flush();os.fsync(h.fileno())
   os.utime(f,ns=(original.st_atime_ns,original.st_mtime_ns-1_000_000_000))
   path=f.lstat()
   with f.open('rb') as h:handle=os.fstat(h.fileno())
   self.assertEqual(path.st_birthtime_ns,original.st_birthtime_ns)
   self.assertTrue(a.stable_file_views(path,handle,path,handle,True))
   if sys.version_info[:3]==(3,12,10):
    self.assertEqual(path.st_ctime_ns,path.st_birthtime_ns)
    self.assertNotEqual(path.st_ctime_ns,handle.st_ctime_ns)
   self.assertEqual(a.bounded_bytes(f),b'updated')
 def test_failure_diagnostics_are_fixed_and_bounded(self):
  diagnostic=a.AuditDiagnostic()
  for fixture,phase,code in (('extra','inner-directory','INNER_CLOSURE'),('changed','inner-members','SEALED_MEMBER_MISMATCH')):
   with tempfile.TemporaryDirectory() as d:
    with self.assertRaises(a.Refused) as error:a.audits(*self.candidate(Path(d).resolve(),fixture),diagnostic)
    proof=diagnostic.failure(error.exception)
    self.assertEqual(proof['phase'],phase);self.assertEqual(proof['code'],code)
    self.assertFalse(proof['publicTransportAuthorized']);self.assertFalse(proof['releaseQualified'])
  diagnostic.mark('private path or secret',999999999999)
  report=diagnostic.failure(a.Refused('private token or secret'))
  self.assertEqual(report,{'phase':'unclassified','code':'UNCLASSIFIED_REFUSAL','releaseQualified':False,'publicTransportAuthorized':False,'redistributionAuthorized':False})
  self.assertNotIn('private',json.dumps(diagnostic.failure(OSError('private content'))))
  with tempfile.TemporaryDirectory() as d:
   root=Path(d).resolve();paths=self.candidate(root);paths[2].write_text('invalid json')
   with self.assertRaises(json.JSONDecodeError) as error:a.audits(*paths,diagnostic)
   report=diagnostic.failure(error.exception);self.assertEqual(report['phase'],'delivery-receipt');self.assertEqual(report['code'],'INVALID_JSON')
if __name__=='__main__':unittest.main()
