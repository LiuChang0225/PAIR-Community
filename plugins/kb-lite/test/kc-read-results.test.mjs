import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRegistry } from '../core/registry.mjs'
import { canonicalDir,sha256 } from '../core/common.mjs'
import { canonicalDigest,readCanonicalTree } from '../core/kc-parity-vault.mjs'
import { createKcOutputStore } from '../core/kc-read-results.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'

const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const owner={principal:'synthetic-owner',project:'synthetic-project'},ownerTask='synthetic-output-task',guard=()=>true
const note=(title,body)=>'---\ntitle: '+title+'\ndescription: Synthetic test.\ntype: concept\nstatus: stable\nupdated: 2026-12-26\n---\n\n# '+title+'\n\n'+body+'\n'
async function fixture(t,{large=false,plainExtract=false}={}){
  assert.ok(python&&upstream)
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-output-native-')))
  const original=join(root,'original'),shared=join(root,'shared'),dataRoot=join(root,'data')
  for(const p of [original,shared,dataRoot])await fs.mkdir(p)
  const run=(command,options,grant)=>runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,sharedStageRoot:shared,command,options,grant})
  const init=await run('vault-init',{}, {writeStage:true,shared:true});assert.equal(init.ok,true);await init.dispose?.()
  const sharedInit=await run('vault-sync-patterns',{operation:'init-repo'},{shared:true,writeSharedStage:true});assert.equal(sharedInit.ok,true);await sharedInit.dispose?.()
  if(large){
    // Genuine stock broken-link diagnostics, not fabricated tool output.
    for(let batch=0;batch<4;batch++){
      const refs=Array.from({length:2500},(_,i)=>'[[missing-synthetic-'+batch+'-'+i+'-'+'reference-'.repeat(7)+'测试]]').join('\n')
      await fs.writeFile(join(original,'wiki','concepts','synthetic-'+batch+'.md'),note('Synthetic '+batch,refs))
    }
  }else if(plainExtract){
    // Actual stock rebuild-cache emits one long plain progress line per
    // raw Markdown file. Long ASCII names stay within filesystem NAME_MAX.
    for(let start=0;start<4000;start+=64){
      await Promise.all(Array.from({length:Math.min(64,4000-start)},(_,i)=>fs.writeFile(
        join(original,'raw','synthetic-cache-'+String(start+i).padStart(4,'0')+'-'+'x'.repeat(216)+'.md'),'Synthetic original.\n')))
    }
  }else{
    await fs.writeFile(join(shared,'wiki','concepts','synthetic-method.md'),note('Synthetic Method','Reusable synthetic calibration.'))
  }
  await fs.writeFile(join(original,'raw','retained.md'),'Synthetic exact raw source.\n')
  const registry=await createRegistry({dataRoot,python,upstream}),v=await registry.createVault({...owner,label:'Synthetic original output',kcCanonical:true,guard})
  const publish=async draft=>{
    const preview=await v.previewDraft({draftId:draft.draftId,guard})
    assert.equal(preview.canApprove,true,JSON.stringify(preview.findings))
    const r=await v.approveDraft({draftId:draft.draftId,reviewDigest:preview.reviewDigest,reviewer:owner.principal,guard});assert.equal(r.committed,true)
  }
  await publish(await v.prepareBindOriginalVault({authorizedDirectory:await canonicalDir(original),guard}))
  const lifetime=new AbortController()
  t.after(async()=>{lifetime.abort();await registry.closeKcOutputs();await fs.rm(root,{recursive:true,force:true})})
  const view=await v.publishedView({guard}),lease={ownerTask,taskSignal:lifetime.signal,guard}
  const request=(receipt,field,more={})=>({receiptId:receipt.receiptId,field,ownerTask,expectedSnapshotId:receipt.snapshotId,expectedSha256:receipt.fields.find(f=>f.field===field).sha256,guard,...more})
  const readWhole=async (receipt,field,instance=v)=>{
    const pages=[];let offset=0,expected=receipt.fields.find(x=>x.field===field)
    for(;;){
      const page=await instance.readKcOutput(request(receipt,field,{offset,maxBytes:65536}))
      assert.equal(page.totalBytes,expected.bytes);assert.equal(page.sha256,expected.sha256);assert.equal(page.offset,offset)
      const bytes=Buffer.from(page.data,'base64');pages.push(bytes)
      if(page.nextOffset===null)break
      assert.equal(page.nextOffset,offset+bytes.length);offset=page.nextOffset
    }
    const bytes=Buffer.concat(pages);assert.equal(bytes.length,expected.bytes);assert.equal(sha256(bytes),expected.sha256);return bytes
  }
  return {root,original,shared,dataRoot,registry,v,view,publish,lifetime,lease,request,readWhole}
}
test('genuine >1MiB original KC lint read and true no-op repair: full receipt paging with exact SHA, no change/draft and task revocation', {timeout:180000},async t=>{
  const f=await fixture(t,{large:true}),before=await f.v.getState({guard})
  const args={command:'vault-lint',options:{strict:true},expectedSnapshotId:f.view.snapshotId}
  const sourceBefore=canonicalDigest(await readCanonicalTree(f.original))
  await assert.rejects(f.v.runKcRead({...args,guard}),{code:'KC_RESULT_SCOPE_REQUIRED'})
  const result=await f.v.runKcRead({...args,...f.lease})
  assert.equal(result.outputOverflow,true);assert.equal(result.data,null)
  assert.ok(result.stdoutBytes>1024*1024,'actual stock stdout bytes: '+result.stdoutBytes)
  assert.equal(result.exitCode,1);assert.equal(result.ok,false)
  const receipt=result.outputReceipt
  assert.equal(receipt.kind,'original-cli');assert.equal(typeof receipt.expiresAt,'number');assert.equal(receipt.snapshotId,f.view.snapshotId)
  assert.deepEqual(receipt.fields.map(x=>x.field),['stdout','stderr'])
  assert.equal(receipt.fields[0].originalBytes,result.stdoutBytes);assert.match(receipt.fields[0].originalSha256,/^[a-f0-9]{64}$/)
  const reopened=await f.registry.getVault({vaultId:f.view.vaultId,...owner,guard})
  const out=await f.readWhole(receipt,'stdout',reopened),parsed=JSON.parse(out.toString('utf8'))
  assert.equal(parsed.success,true);assert.ok(parsed.broken_links.length>=10000,JSON.stringify({broken:parsed.broken_links.length}))
  assert.ok(parsed.broken_links.some(x=>x.target.endsWith('测试')))
  assert.equal((await f.readWhole(receipt,'stderr')).length,receipt.fields[1].bytes)
  await assert.rejects(reopened.readKcOutput(f.request(receipt,'stdout',{ownerTask:'other-task'})),{code:'KC_RESULT_MISMATCH'})
  await assert.rejects(reopened.readKcOutput(f.request(receipt,'stdout',{expectedSha256:'0'.repeat(64)})),{code:'KC_RESULT_MISMATCH'})
  const draftCount=before.pendingDrafts.length
  const noOp=await f.v.prepareKcOperation({operation:{kind:'cli',command:'vault-lint',options:{fix:true,strict:true}},expectedSnapshotId:f.view.snapshotId,...f.lease})
  assert.equal(noOp.unchanged,true);assert.equal(noOp.committed,false);assert.equal(noOp.draftId,undefined)
  assert.equal(noOp.originalResult.outputOverflow,true);assert.equal(noOp.originalResult.data,null)
  const next=noOp.originalResult.outputReceipt
  assert.ok(next.receiptId!==receipt.receiptId)
  await assert.rejects(f.v.readKcOutput(f.request(receipt,'stdout')),{code:'KC_RESULT_EXPIRED'})
  const full=JSON.parse((await f.readWhole(next,'stdout')).toString('utf8'))
  assert.equal(full.success,true);assert.ok(full.broken_links.length>=10000)
  const after=await f.v.getState({guard});assert.equal(after.generation,before.generation);assert.equal(after.pendingDrafts.length,draftCount)
  assert.equal(canonicalDigest(await readCanonicalTree(f.original)),sourceBefore)
  f.lifetime.abort()
  await assert.rejects(f.v.readKcOutput(f.request(next,'stdout')),{code:'KC_RESULT_EXPIRED'})
  await f.registry.closeKcOutputs()
  assert.deepEqual(await fs.readdir(join(f.dataRoot,'kc-read-results')),[])
  console.log('Actual stock lint JSON: '+result.stdoutBytes+' bytes, '+parsed.broken_links.length+' broken link records; no-op JSON '+noOp.originalResult.stdoutBytes+' bytes')
})
test('actual original pattern-pull true no-op preserves full normalized plan/applied output without draft or generation, explicit disposal', {timeout:90000},async t=>{
  const f=await fixture(t)
  const shared=await canonicalDir(f.shared)
  const first=await f.v.prepareKcOperation({operation:{kind:'pattern-pull',overwrite:false},authorizedDirectory:shared,expectedSnapshotId:f.view.snapshotId,...f.lease})
  assert.equal(first.kcOperation.kind,'pattern-pull');await f.publish(first)
  const view=await f.v.publishedView({guard}),before=await f.v.getState({guard}),digest=canonicalDigest(await readCanonicalTree(f.original))
  const noOp=await f.v.prepareKcOperation({operation:{kind:'pattern-pull',overwrite:false},authorizedDirectory:shared,expectedSnapshotId:view.snapshotId,...f.lease})
  assert.equal(noOp.unchanged,true);assert.equal(noOp.draftId,undefined)
  const receipt=noOp.originalResult.outputReceipt
  assert.equal(receipt.kind,'pattern-pull');assert.deepEqual(receipt.fields.map(x=>x.field),['plan','applied'])
  for(const key of ['plan','applied']){
    const fmeta=receipt.fields.find(x=>x.field===key),bytes=await f.readWhole(receipt,key)
    assert.equal(fmeta.originalSha256,fmeta.sha256);assert.equal(fmeta.originalBytes,fmeta.bytes)
    assert.equal(fmeta.sha256,noOp.kcOperation.receipts[key].sha256)
    assert.equal(JSON.parse(bytes.toString('utf8')).success,true)
  }
  const after=await f.v.getState({guard});assert.equal(after.generation,before.generation);assert.equal(after.pendingDrafts.length,before.pendingDrafts.length)
  assert.equal(canonicalDigest(await readCanonicalTree(f.original)),digest)
  assert.deepEqual(await f.v.disposeKcOutput({receiptId:receipt.receiptId,expectedSnapshotId:receipt.snapshotId,ownerTask,guard}),{disposed:true})
  await assert.rejects(f.v.readKcOutput(f.request(receipt,'plan')),{code:'KC_RESULT_EXPIRED'})
  assert.deepEqual(await fs.readdir(join(f.dataRoot,'kc-read-results')),[])
  const second=await f.v.prepareKcOperation({operation:{kind:'pattern-pull',overwrite:false},authorizedDirectory:shared,expectedSnapshotId:view.snapshotId,...f.lease})
  const staleReceipt=second.originalResult.outputReceipt
  await f.publish(await f.v.prepareKcOperation({operation:{kind:'skill-draft',changes:[{path:'purpose.md',markdown:'# Purpose\n\nNew reviewed synthetic purpose.\n'}]},expectedSnapshotId:view.snapshotId,...f.lease}))
  await assert.rejects(f.v.readKcOutput(f.request(staleReceipt,'plan')),{code:'KC_RESULT_MISMATCH'})
})
test('transient receipt raw/normalized exact byte hashes across split Unicode/internal path, expiry and scope invalidation',async t=>{
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-output-store-')));t.after(()=>fs.rm(root,{recursive:true,force:true}))
  let time=Date.now()
  const store=createKcOutputStore(await canonicalDir(root),{ttlMs:1000,now:()=>time})
  t.after(()=>store.close())
  const scope={...owner,ownerTask,vaultId:'synthetic-vault',snapshotId:'snap-a',manifestId:'m-a'},task=new AbortController()
  const secret='/internal/private/operation';const raw=Buffer.from('测试 '+secret+' 🎯 '+secret+'末')
  async function* chunks(){for(const byte of raw)yield Buffer.from([byte])}
  const capture=()=>store.capture({scope,taskSignal:task.signal,kind:'original-cli',streams:[{field:'stdout',source:chunks}],normalizePaths:[[secret,'<selected-vault>']],guard})
  const r=await capture(),meta=r.fields[0],expected=Buffer.from('测试 <selected-vault> 🎯 <selected-vault>末')
  assert.equal(meta.originalSha256,sha256(raw));assert.equal(meta.sha256,sha256(expected));assert.equal(meta.originalBytes,raw.length);assert.equal(meta.bytes,expected.length)
  const input={scope,receiptId:r.receiptId,field:'stdout',expectedSha256:meta.sha256,guard}
  let offset=0;const pages=[]
  while(offset!==null){const p=await store.read({...input,offset,maxBytes:1});pages.push(Buffer.from(p.data,'base64'));offset=p.nextOffset}
  assert.deepEqual(Buffer.concat(pages),expected)
  await assert.rejects(store.read({...input,scope:{...scope,ownerTask:'different'}}),{code:'KC_RESULT_MISMATCH'})
  time+=1001;await assert.rejects(store.read(input),{code:'KC_RESULT_EXPIRED'})
  const latest=await capture()
  await store.invalidate({...scope,manifestId:'m-b'})
  await assert.rejects(store.read({...input,receiptId:latest.receiptId,expectedSha256:latest.fields[0].sha256}),{code:'KC_RESULT_EXPIRED'})
  await store.close();assert.deepEqual(await fs.readdir(join(root,'kc-read-results')),[])
})


test('genuine oversized original stock plain extract rebuild-cache succeeds with complete raw output receipt and private reviewed cache delta', {timeout:240000},async t=>{
  const f=await fixture(t,{plainExtract:true}),before=await f.v.getState({guard})
  const sourceBefore=canonicalDigest(await readCanonicalTree(f.original))
  const draft=await f.v.prepareKcOperation({operation:{kind:'cli',command:'vault-extract',options:{ref:'all',rebuildCache:true}},expectedSnapshotId:f.view.snapshotId,...f.lease})
  const result=draft.originalResult
  assert.equal(result.exitCode,0);assert.equal(result.ok,true);assert.equal(result.data,null)
  assert.equal(result.outputOverflow,true);assert.ok(result.stdoutBytes>1024*1024, 'actual stock extract stdout bytes '+result.stdoutBytes)
  const receipt=result.outputReceipt
  const text=(await f.readWhole(receipt,'stdout')).toString('utf8')
  assert.match(text,/Rebuilding SHA-256 cache across all raw files/)
  assert.equal((text.match(/Markdown source:/g)||[]).length,4001)
  assert.match(text,/Successfully rebuilt cache with 4001 raw source entries/)
  assert.equal(canonicalDigest(await readCanonicalTree(f.original)),sourceBefore)
  const state=await f.v.getState({guard})
  assert.equal(state.generation,before.generation);assert.equal(state.pendingDrafts.length,before.pendingDrafts.length+1)
  const preview=await f.v.previewDraft({draftId:draft.draftId,guard})
  assert.equal(preview.canApprove,true,JSON.stringify(preview.findings));assert.deepEqual(preview.changes.map(x=>x.path),['.ingest_cache.json'])
  const committed=await f.v.approveDraft({draftId:draft.draftId,reviewDigest:preview.reviewDigest,reviewer:owner.principal,guard})
  assert.equal(committed.committed,true)
  assert.equal(Object.keys(JSON.parse(await fs.readFile(join(f.original,'.ingest_cache.json'),'utf8'))).length,4001)
  assert.equal(await fs.readFile(join(f.original,'raw','retained.md'),'utf8'),'Synthetic exact raw source.\n')
  console.log('Actual original extract plain-text progress: '+result.stdoutBytes+' bytes / 4001 source lines')
})
