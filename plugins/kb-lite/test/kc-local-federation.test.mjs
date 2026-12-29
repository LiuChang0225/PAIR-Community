import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,posix,win32} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {canonicalDir,kcFederationRootsOverlap} from '../core/common.mjs'
import {createKcLocalFederation} from '../host/kc-local-federation.mjs'
import {createNativeKcDirectoryGrants} from '../host/native-kc-directory.mjs'
const python=process.env.PAIR_KC_PYTHON, kcRoot=fileURLToPath(new URL('../vendor/knowledge-compiler/',import.meta.url))
const sha=x=>createHash('sha256').update(x).digest('hex')
const note=(title,body)=>'---\ntitle: '+title+'\ntype: concept\nstatus: stable\ndescription: Synthetic local federation\n---\n# '+title+'\n\n'+body+'\n'
async function fixture(t){
 const base=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-kc-federation-')))
 const local=join(base,'private-local'),shared=join(base,'approved-shared'),jobs=join(base,'jobs')
 for(const root of [local,shared]){await fs.mkdir(join(root,'wiki','concepts'),{recursive:true});await fs.mkdir(join(root,'wiki','patterns'))}
 await fs.mkdir(jobs)
 const localText=note('Synthetic calibration','SYNTHETIC-BOTH calibration local fixture; [[other]]')
 const sharedText=note('Synthetic calibration','SYNTHETIC-BOTH calibration shared fixture')
 await fs.writeFile(join(local,'wiki','concepts','calibration.md'),localText)
 await fs.writeFile(join(local,'wiki','concepts','other.md'),note('Synthetic other','Local calibration method'))
 await fs.writeFile(join(local,'index.md'),'# Synthetic local index')
 await fs.writeFile(join(shared,'wiki','concepts','calibration.md'),sharedText)
 await fs.writeFile(join(shared,'wiki','patterns','pattern.md'),note('Synthetic pattern','calibration pattern from selected shared root'))
 await fs.mkdir(join(shared,'.git'));await fs.writeFile(join(shared,'.git','config'),'SYNTH_HIDDEN_GIT calibration')
 await fs.mkdir(join(shared,'raw'));await fs.writeFile(join(shared,'raw','secret.md'),'SYNTH_HIDDEN_RAW calibration')
 await fs.mkdir(join(local,'raw'));await fs.writeFile(join(local,'raw','secret.md'),'SYNTH_HIDDEN_LOCAL_RAW calibration')
 await fs.writeFile(join(shared,'notes.txt'),'SYNTH_HIDDEN_OTHER calibration')
 await fs.writeFile(join(local,'denylist.json'),JSON.stringify({denylist:['SynthPrivateCustomerX']}))
 const ctrl=new AbortController(),owner=new AbortController()
 let allowed=true
 const federation=createKcLocalFederation({kcRoot,pythonPath:python,jobRoot:jobs,signal:owner.signal})
 t.after(async()=>{await federation.close();await fs.rm(base,{recursive:true,force:true})})
 const scope={scope:'synthetic-project/task/epoch',snapshotId:'snapshot-1',taskSignal:ctrl.signal,guard:async()=>allowed}
 const picks=createNativeKcDirectoryGrants({getPicker:()=>({kind:'native',pick:async()=>shared}),signal:ctrl.signal,importRuntime:{python,tempRoot:jobs}})
 t.after(()=>picks.close())
 const pickInput={scope:scope.scope,kind:'federation-shared',taskSignal:ctrl.signal,guard:scope.guard}
 const receipt=await picks.pick(pickInput),selected=await picks.take({...pickInput,directoryReceiptId:receipt.directoryReceiptId})
 if(process.platform==='win32'){assert.ok(selected.kcFederationSelection.windows.wiki);assert.equal(selected.kcImportSelection,undefined);assert.equal(selected.kcDocumentSelection,undefined)}
 return {base,local,shared,jobs,localText,sharedText,ctrl,owner,federation,scope,selected,setAllowed:x=>{allowed=x}}
}
test('stock original KC local two-plane query, graph and offline HTML; exact source ref bytes, no raw or .git reads, no egress, revoke and change fail closed',{skip:!python},async t=>{
 const f=await fixture(t),{federation,scope,local,shared,selected}=f
 assert.deepEqual(await federation.status(scope),{connected:false})
 const state=await federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected})
 assert.equal(state.connected,true);assert.equal(state.remoteTierEnabled,false);assert.equal(state.localNoteCount,3);assert.equal(state.sharedNoteCount,2);assert.notEqual(state.localDigest,state.sharedDigest)
 const arg={...scope,grantId:state.grantId}
 const result=await federation.query({...arg,query:'calibration',limit:6})
 const lo=result.results.find(x=>x.id==='wiki/concepts/calibration.md'),sh=result.results.find(x=>x.id==='shared-patterns://wiki/concepts/calibration.md')
 assert.equal(lo.sourcePlane,'local_vault');assert.equal(sh.sourcePlane,'ce_patterns')
 assert.equal(lo.ref.sha256,sha(f.localText));assert.equal(sh.ref.sha256,sha(f.sharedText));assert.ok(result.results.some(x=>x.id==='shared-patterns://wiki/patterns/pattern.md'))
 assert.ok(!JSON.stringify(result).includes('SYNTH_HIDDEN'));assert.ok(!JSON.stringify(result).includes(f.base))
 const redacted=await federation.query({...arg,query:'SynthPrivateCustomerX calibration'})
 assert.equal(redacted.dlpTriggered,true);assert.ok(!JSON.stringify(redacted).includes('SynthPrivateCustomerX'))
 const graph=await federation.graph(arg)
 const sharedNode=graph.data.nodes.find(x=>x.id==='shared-patterns://wiki/concepts/calibration.md'),localNode=graph.data.nodes.find(x=>x.id==='wiki/concepts/calibration.md')
 assert.equal(sharedNode.sourcePlane,'ce_patterns');assert.equal(localNode.sourcePlane,'local_vault')
 assert.deepEqual(sharedNode.ref,sh.ref);assert.deepEqual(localNode.ref,lo.ref)
 assert.ok(graph.data.edges.some(e=>(e.source===sharedNode.id&&e.target===localNode.id)||(e.target===sharedNode.id&&e.source===localNode.id)))
 assert.match(graph.html,/Content-Security-Policy/);assert.match(graph.html,/connect-src 'none'/)
 assert.ok(!JSON.stringify(graph).includes('SYNTH_HIDDEN'));assert.ok(!JSON.stringify(graph).includes(f.base))
 assert.equal(graph.data.hasRemoteTier,false)
 const note=await federation.readNote({...arg,ref:sh.ref,maxBytes:15})
 assert.equal(Buffer.from(note.data,'base64').toString(),f.sharedText.slice(0,15));assert.equal(note.nextOffset,15)
 const tail=await federation.readNote({...arg,ref:sh.ref,offset:15})
 assert.equal(Buffer.concat([Buffer.from(note.data,'base64'),Buffer.from(tail.data,'base64')]).toString(),f.sharedText)
 assert.equal(note.sha256,sha(f.sharedText))
 await assert.rejects(federation.readNote({...arg,ref:{...sh.ref,path:'../notes.txt'}}),{code:'KC_FEDERATION_NOTE_NOT_FOUND'})
 await assert.rejects(federation.readNote({...arg,ref:{...sh.ref,sha256:sha('fake')}}),{code:'KC_FEDERATION_NOTE_NOT_FOUND'})
 assert.deepEqual(await federation.revoke(scope),{connected:false})
 await assert.rejects(federation.query({...arg,query:'calibration'}),{code:'KC_FEDERATION_GRANT_REQUIRED'})
 const again=await federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected})
 await fs.writeFile(join(shared,'wiki','concepts','calibration.md'),f.sharedText+'changed')
 await assert.rejects(federation.query({...scope,grantId:again.grantId,query:'calibration'}),{code:'KC_FEDERATION_SOURCE_CHANGED'})
 assert.deepEqual(await federation.status(scope),{connected:false})
 assert.deepEqual(await fs.readdir(f.jobs),[])
})
test('native full-library guard, overlap and symlink/hardlink boundary, exact task/selection epoch retirement',{skip:!python},async t=>{
 const f=await fixture(t),{federation,scope,local,shared,selected}=f
 f.setAllowed(false)
 await assert.rejects(federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected}),{code:'SCOPE_REVOKED'})
 f.setAllowed(true)
 await assert.rejects(federation.open({...scope,vaultStageRoot:local,sharedDirectory:await canonicalDir(local)}),{code:'KC_FEDERATION_ROOT_OVERLAP'})
 const link=join(shared,'wiki','concepts','bad.md');await fs.symlink(join(local,'wiki','concepts','calibration.md'),link)
 await assert.rejects(federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected}),{code:'KC_FEDERATION_FILE_NOT_ALLOWED'})
 await fs.unlink(link)
 const hard=join(shared,'wiki','concepts','bad.md');await fs.link(join(local,'wiki','concepts','calibration.md'),hard)
 await assert.rejects(federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected}),{code:'KC_FEDERATION_FILE_NOT_ALLOWED'})
 await fs.unlink(hard)
 const r=await federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected})
 await assert.rejects(federation.query({...scope,scope:'different-task',grantId:r.grantId,query:'calibration'}),{code:'KC_FEDERATION_GRANT_REQUIRED'})
 assert.deepEqual(await federation.status({...scope,snapshotId:'snapshot-2'}),{connected:false})
 await assert.rejects(federation.graph({...scope,grantId:r.grantId}),{code:'KC_FEDERATION_GRANT_REQUIRED'})
 const state=await federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected})
 f.ctrl.abort()
 await assert.rejects(federation.query({...scope,grantId:state.grantId,query:'calibration'}),{code:'SCOPE_REVOKED'})
 await federation.close()
 assert.deepEqual(await fs.readdir(f.jobs),[])
})

test('private projection inventory cannot gain an unapproved file or directory before original graph run; status does not scan physical folders',{skip:!python},async t=>{
 const f=await fixture(t),{federation,scope,local,shared,selected,jobs}=f
 const r=await federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected})
 // Synthetic authorized test tampering, not a real profile: even files in
 // the stage outside personal Wiki projection must refuse graph exposure.
 const [privateName]=await fs.readdir(jobs)
 const extra=join(jobs,privateName,'local','raw')
 await fs.mkdir(extra);await fs.writeFile(join(extra,'unapproved.md'),'SYNTH_UNAPPROVED_PRIVATE_EXTRA')
 assert.equal((await federation.status(scope)).connected,true)
 await assert.rejects(federation.graph({...scope,grantId:r.grantId}),{code:'KC_FEDERATION_SOURCE_CHANGED'})
 assert.deepEqual(await federation.status(scope),{connected:false})
 assert.deepEqual(await fs.readdir(jobs),[])
 // An explicit later query against changed physical selected input refuses;
 // status is intentionally just the issued grant, not another live scan.
 const s=await federation.open({...scope,vaultStageRoot:local,sharedDirectory:selected})
 await fs.writeFile(join(shared,'wiki','patterns','new.md'),note('Synthetic new','new'))
 assert.equal((await federation.status(scope)).sharedDigest,s.sharedDigest)
 await assert.rejects(federation.query({...scope,grantId:s.grantId,query:'new'}),{code:'KC_FEDERATION_SOURCE_CHANGED'})
 assert.deepEqual(await federation.status(scope),{connected:false})
})

test('ordinary physical federation source roots stay disjoint on each native path flavor',()=>{
 const lib='D:\\My Libraries\\团队'
 assert.equal(kcFederationRootsOverlap(lib,lib+'\\nested',win32),true)
 assert.equal(kcFederationRootsOverlap('d:\\my libraries\\团队',lib,win32),true)
 assert.equal(kcFederationRootsOverlap(lib,lib+'-other',win32),false)
 assert.equal(kcFederationRootsOverlap(lib,'E:\\My Libraries\\团队',win32),false)
 assert.equal(kcFederationRootsOverlap('/tmp/kb','/tmp/kb/wiki',posix),true)
 assert.equal(kcFederationRootsOverlap('/tmp/kb','/tmp/kb2',posix),false)
})

test('portable page and section contract: hash all bytes, materialize only a cross-chunk note page, never a raw/shared out-of-scope note', {skip:!python},()=>{
 const runtime=fileURLToPath(new URL('../runtime/',import.meta.url))
 const check=spawnSync(python,['-I','-B','-X','utf8','-c',`
import ctypes as c,hashlib,io,sys,types
sys.path.insert(0,sys.argv[1])
from win_local_federation import note_allowed
from win_import_stage import stream_file
sections=('concepts','patterns'); root=('index.md','denylist.json'); policies=(('tables','customers.md'),)
assert note_allowed('shared','wiki/patterns/齿轮.md',sections,root,policies)
assert note_allowed('local','tables/customers.md',sections,root,policies)
assert not any(note_allowed('shared',p,sections,root,policies) for p in ('raw/a.md','wiki/private/a.md','index.md','wiki/patterns/.hidden.md'))
assert not note_allowed('local','denylist.json',sections,root,policies)
body=('制造试验 / 部件'.encode('utf-8')+bytes(range(256)))*21
def read(file,buf,count,received,_):
    data=file.read(count);c.memmove(buf,data,len(data));received._obj.value=len(data);return True
size,sha,page=stream_file(types.SimpleNamespace(U32=c.c_uint32),types.SimpleNamespace(read=read),io.BytesIO(body),len(body),c.create_string_buffer(128),page=(115,250))
assert size==len(body) and sha==hashlib.sha256(body).hexdigest() and page==body[115:365]
`,runtime],{encoding:'utf8',timeout:10000,windowsHide:true})
 assert.equal(check.status,0,check.stderr||check.error?.message)
})
