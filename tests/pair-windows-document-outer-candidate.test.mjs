// Data-only integration proof. Never execute Windows binaries on another OS,
// launch a PAIR Host, change Windows policy, or create a user delivery artifact.
import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,realpathSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {verifyWindowsDocumentOuterManifest,physicalWindows} from '../scripts/pair-runtime-prototype.mjs'
import {addWindowsDocumentCandidate} from '../scripts/pair-runtime-delivery.mjs'
import {makeCarrierPins} from '../scripts/pair-delivery-pins.mjs'
import {windowsDocumentMetadata} from '../plugins/document-processing/host/windows-runtime-contract.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const root='native/document-processing/'
const actualComponent=process.env.PAIR_WIN_OUTER_COMPONENT_TEST
const scratch=process.env.PAIR_WIN_OUTER_SCRATCH
const python=process.env.PAIR_WIN_OUTER_ARCHIVE_TEST_PYTHON
function base(){
 return {schema:1,kind:'PAIR-Web-Pi-runtime-prototype',platform:'win32',arch:'x64',node:'24.22.3',pair:'a'.repeat(40),
   dsh:'b'.repeat(40),provider:'c'.repeat(40),provenance:{dshTree:'d'.repeat(40)},files:{},links:{},linkTypes:{},packages:[]}
}
test('ordinary core remains unchanged; passive payload must be explicitly registered',()=>{
 assert.equal(verifyWindowsDocumentOuterManifest(base()),false)
 const m=base()
 m.platformScope='win32-x64-core-only-private-qualification';m.releaseQualified=false
 assert.equal(verifyWindowsDocumentOuterManifest(m),false)
 const {descriptor,manifestSha256}=windowsDocumentMetadata()
 assert.equal(descriptor.kind,'PAIR-native-document-processing-Windows-internal-candidate')
 assert.equal(manifestSha256,'777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595')
 for(const change of [
   x=>x.files[root+'runtime.json']={size:1,sha256:'0'.repeat(64)},
   x=>x.files['Native/Document-Processing/runtime.json']={size:1,sha256:'0'.repeat(64)},
   x=>x.links['alternate']=root+'dependencies/python/python.exe',
   x=>x.nativeComponents={documentProcessing:{kind:descriptor.kind}},
   x=>x.platformScope='win32-x64-core-plus-document-private-qualification'
 ]){
   const bad=structuredClone(m);change(bad)
   assert.throws(()=>verifyWindowsDocumentOuterManifest(bad))
 }
})
test('actual sealed component closure, all parser notices and ordinary archive bytes; not native Windows acceptance',
 {skip:!actualComponent||!scratch||!python?'requires explicit retained physical W0-derived test component and scratch paths':false},
 async t=>{
  const fixture=realpathSync(mkdtempSync(join(realpathSync(scratch),'wdo-')))
  t.after(()=>rmSync(fixture,{recursive:true,force:true}))
  const stage=join(fixture,'s'),relocated=join(fixture,'r')
  mkdirSync(stage)
  const m=base(),sbom={components:[]}
  const core=Buffer.from('synthetic ordinary host file')
  writeFileSync(join(stage,'host-fixture.txt'),core,{flag:'wx'})
  m.files['host-fixture.txt']={size:core.length,sha256:sha(core),mode:0o644}
  const component=await addWindowsDocumentCandidate(stage,m,actualComponent,sbom)
  assert.equal(verifyWindowsDocumentOuterManifest(m),true)
  assert.equal(component.physicalFiles,929);assert.equal(component.activation,'none');assert.equal(component.releaseQualified,false)
  assert.equal(Object.keys(m.files).length,930);assert.equal(sbom.components.length,11)
  for(const c of sbom.components){
    const paths=JSON.parse(c.properties.find(p=>p.name==='pair:license.notice.paths').value)
    assert(paths.length>0&&paths.every(p=>m.files[p]))
    assert(m.files[c['bom-ref']])
  }
  for(const change of [
    x=>x.nativeComponents.documentProcessing.activation='active',
    x=>x.nativeComponents.documentProcessing.adHocDonor=true,
    x=>x.nativeComponents.kbLite={},
    x=>x.packages.push({name:'@pair/kb-lite'}),
    x=>x.releaseQualified=true,
    x=>delete x.files[root+'runtime.json'],
    x=>x.files[root+'dependencies/python/python.exe'].sha256='0'.repeat(64),
  ]){
    const bad=structuredClone(m);change(bad)
    assert.throws(()=>verifyWindowsDocumentOuterManifest(bad))
  }
  const identity={pairCommit:m.pair,upstream:{commit:m.dsh,tree:m.provenance.dshTree},provider:{revision:m.provider}}
 assert.throws(()=>makeCarrierPins(identity,m,{},{}),/Passive Windows document qualification cannot be an installer/)
 assert.throws(()=>makeCarrierPins(identity,{...m,platformScope:'incorrectly relabeled'}, {},{}),/Passive Windows document qualification cannot be an installer/)
  m.logicalBytes=Object.values(m.files).reduce((n,r)=>n+r.size,0)
  writeFileSync(join(stage,'pair-runtime-prototype.json'),JSON.stringify(m,null,2)+'\n',{flag:'wx'})
  // The same full inventory walk is used by the real Windows verifier. Here
  // the filesystem and archive contain only a synthetic core file and genuine
  // dependency bytes; no native runtime, user package or install is built.
  await physicalWindows(stage,m,false)
  const verifier=fileURLToPath(new URL('../scripts/pair-runtime-win-archive.py',import.meta.url))
  const archive=join(fixture,'fixture.zip')
  execFileSync(python,['-B','-c',
   'import runpy,sys;from pathlib import Path;mod=runpy.run_path(sys.argv[1]);mod["pack"](Path(sys.argv[2]),Path(sys.argv[3]))',
   verifier,stage,archive],{stdio:'pipe'})
  const archiveSha=sha(readFileSync(archive))
  execFileSync(python,['-B','-c',
   'import runpy,sys;from pathlib import Path;mod=runpy.run_path(sys.argv[1]);mod["extract"](Path(sys.argv[2]),Path(sys.argv[3]),sys.argv[4])',
   verifier,archive,relocated,archiveSha],{stdio:'pipe'})
  assert.deepEqual(JSON.parse(readFileSync(join(relocated,'pair-runtime-prototype.json'),'utf8')),m)
  await physicalWindows(relocated,m,false)
  // The full physical scan still rejects changed metadata bytes, even when
  // length and the outer manifest are unchanged. This touches only our copy.
  const metadata=join(relocated,root,'runtime.json')
  const original=readFileSync(metadata),changed=Buffer.from(original)
  changed[0]=0x20
  writeFileSync(metadata,changed)
  await assert.rejects(()=>physicalWindows(relocated,m,false),/hash drift/)
  writeFileSync(metadata,original)
  await physicalWindows(relocated,m,false)
 })
