import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { canonicalDir } from '../core/common.mjs'
import { canonicalDigest, readCanonicalTree } from '../core/kc-parity-vault.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
import { createKcShareCandidates } from '../host/kc-share-candidates.mjs'

const kcRoot=fileURLToPath(new URL('../vendor/knowledge-compiler/',import.meta.url))
const pythonPath=process.env.PAIR_KC_PYTHON,skip=!pythonPath||process.platform!=='darwin'
const sha=b=>createHash('sha256').update(b).digest('hex')
const digest=async(root,opts={})=>canonicalDigest(await readCanonicalTree(root,opts))
const note=(name,body)=>'---\ntitle: "'+name+'"\ntype: concept\nupdated: 2026-12-26\nsources: ["https://example.invalid/reference"]\n---\n\n# '+name+'\n\n'+body+'\n'
const path='wiki/concepts/method.md',retained='wiki/patterns/existing.md'
async function fixture(t){
 const root=await fs.realpath(await fs.mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT??tmpdir(),'kc-share-proof-')))
 const vault=join(root,'vault'),shared=join(root,'shared'),out=join(root,'output'),jobs=join(root,'jobs')
 for(const p of [vault,shared,out,jobs])await fs.mkdir(p,{mode:0o700})
 const run=(command,options,grant)=>runOriginalKc({kcRoot,pythonPath,stageRoot:vault,sharedStageRoot:shared,command,options,grant})
 assert.equal((await run('vault-init',{},{writeStage:true,shared:true})).ok,true)
 assert.equal((await run('vault-sync-patterns',{operation:'init-repo'},{shared:true,writeSharedStage:true})).ok,true)
 await fs.writeFile(join(vault,path),note('Method','Synthetic calibration [[wiki/entities/AcmeCorp]] and /Users/fixture/project/sample. 2.35 mm.'))
 await fs.writeFile(join(vault,'wiki/concepts/blocked.md'),note('Blocked','Synthetic base salary details.'))
 await fs.writeFile(join(shared,retained),note('Existing','Retained shared reference.'))
 await fs.writeFile(join(shared,'EXISTING-BINARY.dat'),Buffer.from([0,1,2,3,255]))
 // Synthetic metadata must remain unchanged and must not be copied.
 await fs.mkdir(join(shared,'.git'));await fs.writeFile(join(shared,'.git','HEAD'),'synthetic not a real repository\n')
 const ac=new AbortController(),task=new AbortController(),control={current:true,authorized:true,approvals:0}
 const service=createKcShareCandidates({kcRoot,pythonPath,jobRoot:jobs,signal:ac.signal})
 t.after(async()=>{await service.close();await fs.rm(root,{recursive:true,force:true})})
 const snapshotDigest=await digest(vault)
 const common={scope:'owner-synthetic',taskSignal:task.signal,guard:()=>control.authorized,
  verifySourceCurrent:({sourceSnapshotId,sourceDigest})=>control.current&&sourceSnapshotId==='snap-synthetic'&&sourceDigest===snapshotDigest,
  sourceSnapshotId:'snap-synthetic',vaultStageRoot:vault,sharedDirectoryPin:await canonicalDir(shared),destinationDirectoryPin:await canonicalDir(out)}
 const prep=(newName,additional={})=>service.prepare({...common,newName,operation:{kind:'share',file:path},...additional})
 const req=(r,more={})=>({candidateId:r.candidateId,scope:common.scope,guard:common.guard,...more})
 const approve=(r,more={})=>service.approve(req(r,{reviewDigest:r.reviewDigest,confirmedWholeCopy:true,humanApproval:async proof=>{
  control.approvals++;assert.equal(proof.reviewDigest,r.reviewDigest);assert.equal(proof.inventorySha256,r.inventorySha256)
  assert.equal(proof.copyIncludesExistingSharedData,true);assert.equal(proof.outputDirectoryPath,out)
  return true
 },...more}))
 return {root,vault,shared,out,jobs,service,prep,req,approve,common,ac,task,control,snapshotDigest}
}
async function allBytes(fn,pageSize=31){
 const buf=[];let offset=0
 for(;;){const p=await fn({offset,maxBytes:pageSize});buf.push(Buffer.from(p.data,'base64'));if(p.nextOffset===null)break;offset=p.nextOffset}
 return Buffer.concat(buf)
}
test('actual original share, complete output inventory, exact human-approved new local copy through stock identity-pinned exporter; existing repo and source unchanged', {skip,timeout:90000},async t=>{
 const f=await fixture(t),before=await digest(f.shared,{excludeGit:true}),original=await digest(f.vault)
 const audit=await f.service.audit({scope:f.common.scope,taskSignal:f.task.signal,guard:f.common.guard,vaultStageRoot:f.vault})
 assert.ok(audit.report.scrub_needed.some(x=>x.file===path));assert.ok(audit.report.blocked.some(x=>x.file==='wiki/concepts/blocked.md'));await audit.dispose()
 const r=await f.prep('ReviewedExchange')
 assert.equal(r.mode,'new-local-exchange-copy');assert.equal(r.existingRootUpdateAvailable,false);assert.equal(r.published,false)
 assert.equal(r.onlyChangedPatternsSanitized,true);assert.equal(r.copyIncludesExistingSharedData,true);assert.equal(r.requiresWholeCopyConfirmation,true)
 assert.ok(r.excluded.includes('.git'));assert.ok(r.retainedFileCount>0)
 await assert.rejects(fs.access(join(f.out,'ReviewedExchange')))
 assert.equal(await digest(f.shared,{excludeGit:true}),before);assert.equal(await digest(f.vault),original)
 let items=[],offset=0
 for(;;){const p=await f.service.readInventory(f.req(r,{offset,limit:2}));items.push(...p.items);if(p.nextOffset===null)break;offset=p.nextOffset}
 assert.equal(items.length,r.inventoryCount);assert.equal(sha(Buffer.from(JSON.stringify(items,null,2)+'\n')),r.inventorySha256)
 assert.ok(items.some(x=>x.path===retained&&x.origin==='retained-from-selected-shared-directory'))
 assert.ok(items.some(x=>x.path===path&&x.origin==='changed-by-original-share'))
 assert.ok(!items.some(x=>x.path.startsWith('.git/')))
 const artifact=await allBytes(args=>f.service.readOutput(f.req(r,{path,...args})))
 assert.doesNotMatch(artifact.toString(),/AcmeCorp|\/Users\/fixture/);assert.match(artifact.toString(),/2\.35 mm/)
 assert.equal(sha(artifact),items.find(x=>x.path===path).sha256)
 const binary=await allBytes(args=>f.service.readOutput(f.req(r,{path:'EXISTING-BINARY.dat',...args})),2)
 assert.deepEqual(binary,Buffer.from([0,1,2,3,255]))
 await assert.rejects(f.approve(r,{reviewDigest:'wrong'}),{code:'KC_SHARE_HUMAN_APPROVAL_REQUIRED'})
 await assert.rejects(f.approve(r,{confirmedWholeCopy:false}),{code:'KC_SHARE_HUMAN_APPROVAL_REQUIRED'})
 await assert.rejects(f.approve(r,{humanApproval:()=>false}),{code:'KC_SHARE_HUMAN_APPROVAL_REQUIRED'})
 await assert.rejects(fs.access(join(f.out,'ReviewedExchange')))
 const result=await f.approve(r)
 assert.equal(result.status,'published-new-local-copy');assert.equal(result.published,true);assert.equal(result.existingRootUpdated,false)
 assert.equal(f.control.approvals,1)
 const exported=join(f.out,'ReviewedExchange')
 assert.equal(await digest(exported),r.outputSnapshotDigest)
 assert.equal(sha(await fs.readFile(join(exported,path))),sha(artifact))
 assert.equal(await fs.readFile(join(exported,retained),'utf8'),await fs.readFile(join(f.shared,retained),'utf8'))
 assert.deepEqual(await fs.readFile(join(exported,'EXISTING-BINARY.dat')),binary)
 await assert.rejects(fs.access(join(exported,'.git')));await assert.rejects(fs.access(join(exported,'PAIR-EXPORT-INCOMPLETE.txt')))
 assert.equal(await fs.readFile(join(f.shared,'.git','HEAD'),'utf8'),'synthetic not a real repository\n')
 assert.equal(await digest(f.shared,{excludeGit:true}),before);assert.equal(await digest(f.vault),original)
 await assert.rejects(f.approve(r),{code:'KC_SHARE_CANDIDATE_UNAVAILABLE'})
 await assert.rejects(f.prep('ReviewedExchange'),{code:'KC_SHARE_OUTPUT_EXISTS'})
 assert.deepEqual(await fs.readdir(f.jobs),[])
})
test('actual selected root pins, wrong scope, stale source/current shared snapshot and colliding destination fail without overwrites; cancellation closes private stage', {skip,timeout:90000},async t=>{
 const f=await fixture(t)
 await assert.rejects(f.prep('BadPin',{sharedDirectoryPin:{...f.common.sharedDirectoryPin,identity:['0','1']}}),{code:'KC_SHARE_DIRECTORY_GRANT_REQUIRED'})
 await assert.rejects(f.prep('Overlap',{destinationDirectoryPin:f.common.sharedDirectoryPin}),{code:'KC_SHARE_DIRECTORY_OVERLAP'})
 await assert.rejects(f.prep('Blocked',{operation:{kind:'share',file:'wiki/concepts/blocked.md'}}),{code:'KC_SHARE_BLOCKED'})
 let r=await f.prep('Collision')
 await assert.rejects(f.service.preview(f.req(r,{scope:'other'})),{code:'KC_SHARE_CANDIDATE_UNAVAILABLE'})
 await fs.mkdir(join(f.out,'Collision'));await fs.writeFile(join(f.out,'Collision','keep.txt'),'existing')
 await assert.rejects(f.approve(r),{code:'KC_SHARE_OUTPUT_EXISTS'})
 assert.equal(await fs.readFile(join(f.out,'Collision','keep.txt'),'utf8'),'existing')
 await f.service.cancel(f.req(r));assert.deepEqual(await fs.readdir(f.jobs),[])
 r=await f.prep('StaleShared')
 await fs.appendFile(join(f.shared,retained),'\nA later external change.\n')
 await assert.rejects(f.approve(r),{code:'KC_SHARE_SHARED_CHANGED'})
 await assert.rejects(fs.access(join(f.out,'StaleShared')))
 await f.service.cancel(f.req(r))
 r=await f.prep('StaleSource')
 f.control.current=false
 await assert.rejects(f.approve(r),{code:'KC_SHARE_SOURCE_CHANGED'})
 await assert.rejects(fs.access(join(f.out,'StaleSource')))
 f.control.current=true
 await f.service.cancel(f.req(r))
 assert.deepEqual(await fs.readdir(f.jobs),[])
})
test('revoked owner guard and overlapping approval attempts do not publish twice or read candidate under another task', {skip,timeout:90000},async t=>{
 const f=await fixture(t)
 const r=await f.prep('OnlyOne')
 f.control.authorized=false
 await assert.rejects(f.service.readInventory(f.req(r)),{code:'SCOPE_REVOKED'})
 await assert.rejects(f.approve(r),{code:'SCOPE_REVOKED'})
 f.control.authorized=true
 let release,entered
 const wait=new Promise(ok=>{release=ok}),claim=new Promise(ok=>{entered=ok})
 const first=f.approve(r,{humanApproval:async()=>{entered();await wait;return true}})
 await claim
 await assert.rejects(f.approve(r),{code:'KC_SHARE_CANDIDATE_UNAVAILABLE'})
 // Actual task revoke while approval pending, before any destination writes.
 f.task.abort();release()
 await assert.rejects(first,{code:'OPERATION_CANCELLED'})
 await assert.rejects(fs.access(join(f.out,'OnlyOne')))
 assert.deepEqual(await fs.readdir(f.jobs),[])
})

test('revocation after actual copy begins retains core incomplete marker, reports uncertain result and forbids retry; no existing-root writes', {skip,timeout:90000},async t=>{
 const f=await fixture(t),before=await digest(f.shared,{excludeGit:true})
 const r=await f.prep('InterruptedCopy')
 const output=join(f.out,'InterruptedCopy')
 const guard=async()=>{try{await fs.lstat(output);return false}catch(e){if(e.code==='ENOENT')return true;throw e}}
 const result=await f.approve(r,{guard})
 assert.equal(result.status,'publication-uncertain');assert.equal(result.published,null);assert.equal(result.inspectSelectedOutput,true)
 assert.equal(await digest(f.shared,{excludeGit:true}),before)
 assert.equal(await fs.readFile(join(f.shared,'.git','HEAD'),'utf8'),'synthetic not a real repository\n')
 const marker=await fs.readFile(join(output,'PAIR-EXPORT-INCOMPLETE.txt'),'utf8')
 assert.match(marker,/export incomplete/)
 await assert.rejects(f.approve(r),{code:'KC_SHARE_CANDIDATE_UNAVAILABLE'})
 await assert.rejects(f.prep('InterruptedCopy'),{code:'KC_SHARE_OUTPUT_EXISTS'})
 assert.deepEqual(await fs.readdir(f.jobs),[])
})
