import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,mkdir,readFile,realpath,rm,writeFile} from 'node:fs/promises'
import {windowsPayloadPath,stageWindowsDocumentComponent,verifyWindowsDocumentComponent} from '../apps/pair-web/windows-document-runtime.mjs'
import {WIN_DISTS,WIN_PAYLOAD_ROSTER,WIN_PY,WIN_PY_PREFIX,WIN_SITE,WIN_SIGNED,WIN_W0_LOCK,WIN_W0_ROSTER,sha256,windowsDocumentMetadata} from '../plugins/document-processing/host/windows-runtime-contract.mjs'
const source=fileURLToPath(new URL('../',import.meta.url))
const w0=process.env.PAIR_W0_TEST_STAGE,proof=process.env.PAIR_W0_TEST_STAGE_RECEIPT
test('checked-in Windows lock and stock PAIR paths match official W0 inputs and are disjoint from Mac metadata',async()=>{
 const bytes=await readFile(join(source,'qualification/windows-document-runtime/inputs.lock.json')),lock=JSON.parse(bytes)
 assert.equal(sha256(bytes),WIN_W0_LOCK);assert.equal(lock.pythonVersion,'3.14.11')
 const meta=windowsDocumentMetadata()
 assert.deepEqual(WIN_DISTS,Object.fromEntries(lock.wheels.map(r=>[r.name,r.version])))
 assert.equal(Object.keys(WIN_DISTS).length,10);assert.equal(meta.descriptor.releaseQualified,false)
 assert.deepEqual(meta.stock.pythonPackages,WIN_DISTS);assert.equal(meta.stock.payloadDigest,WIN_PAYLOAD_ROSTER)
 assert.equal(meta.descriptor.source.stageRosterSha256,WIN_W0_ROSTER)
 assert.equal(windowsPayloadPath('python.exe'),WIN_PY)
 assert.equal(windowsPayloadPath('site-packages/x'),WIN_SITE+'/x')
 assert.equal(windowsPayloadPath('scripts/vba_extract.py'),WIN_PY_PREFIX+'Lib/scripts/vba_extract.py')
 assert.equal(meta.manifestSha256,sha256(meta.descriptorBytes))
 for(const [k,v] of Object.entries(WIN_SIGNED))assert.equal(lock.interpreter.originalMembers[k],v.sha256)
 for(const s of ['../x','C:\\test','f:ds','/abs'])assert.throws(()=>windowsPayloadPath(s))
})
test('invalid or incomplete W0 input cannot produce an installable runtime or replace an existing output',async t=>{
 const scratch=await realpath(await mkdtemp(join(tmpdir(),'pair-win-doc-test-')));t.after(()=>rm(scratch,{recursive:true,force:true}))
 const src=join(scratch,'w0'),input=join(scratch,'proof.json'),target=join(scratch,'target')
 await mkdir(src);await writeFile(input,JSON.stringify({schema:'other'}));await mkdir(target);await writeFile(join(target,'existing'),'preserve')
 await assert.rejects(stageWindowsDocumentComponent({w0Root:src,w0Receipt:input,out:target}))
 assert.equal(await readFile(join(target,'existing'),'utf8'),'preserve');await assert.rejects(verifyWindowsDocumentComponent(target))
})
test('Git origin modes for original KC are recoverable without relying on NTFS chmod',async()=>{
 const lock=JSON.parse(await readFile(join(source,'plugins/kb-lite/runtime/kc-original-source-lock.json')))
 const hash=execFileSync('git',['-C',source,'rev-parse','HEAD:plugins/kb-lite/vendor/knowledge-compiler'],{encoding:'utf8'}).trim()
 assert.equal(hash,'97027392376cfc639fc09b6a0ef3d6e7b0e77d05')
 const rows=Object.keys(lock.files).sort().map(p=>[p,lock.files[p].bytes,lock.files[p].sha256,lock.files[p].mode])
 assert.equal(rows.length,165);assert.equal(rows.filter(r=>r[3]==='100755').length,3);assert.equal(sha256(JSON.stringify(rows)),'80478ba7fe165d85a38f4a08d463049f1bd3e9da5e673f13a38c82b369cf5910')
})
test('real 927-member W0 donor is mapped once, verified, and survives independent physical staging',{skip:!(w0&&proof)},async t=>{
 const scratch=await realpath(await mkdtemp(join(process.env.PAIR_DOC_TEST_SCRATCH||tmpdir(),'pair-win-doc-physical-')));t.after(()=>rm(scratch,{recursive:true,force:true}))
 const target=join(scratch,'mapped');const made=await stageWindowsDocumentComponent({w0Root:resolve(w0),w0Receipt:resolve(proof),out:target})
 assert.equal(made.physicalFiles,929);assert.equal(made.descriptor.python.relativeExecutable,WIN_PY)
 assert.equal(made.descriptor.sitePackages,WIN_SITE);assert.deepEqual(await verifyWindowsDocumentComponent(target),made)
 await assert.rejects(stageWindowsDocumentComponent({w0Root:resolve(w0),w0Receipt:resolve(proof),out:target}),{code:'EEXIST'})
 await writeFile(join(target,WIN_PY_PREFIX+'python314._pth'),'wrong');await assert.rejects(verifyWindowsDocumentComponent(target))
})
