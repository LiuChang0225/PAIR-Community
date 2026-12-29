import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRegistry } from '../core/registry.mjs'
import { canonicalDir,sha256 } from '../core/common.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const owner={principal:'synthetic-owner',project:'synthetic-project'},guard=()=>true
const a='wiki/concepts/Vector Search.md',b='wiki/concepts/Vector Search Engine.md',c='wiki/concepts/Timing Calibration.md',d='wiki/concepts/Timing Calibration Fixture.md',caller='wiki/concepts/Caller.md'
const source='wiki/sources/Deck.md',rawPath='raw/synthetic.txt',skill='SKILL.md',manifestPath='dedup-review.json'
const note=(title,body,alias)=>'---\ntitle: '+title+'\ntype: concept\nstatus: stable\ncreated: 2026-10-01\nupdated: 2026-10-10\n'+(alias?'aliases:\n  - '+alias+'\n':'')+'tags: [synthetic]\n---\n# '+title+'\n\n'+body+'\n'
const originalRaw=Buffer.from('Raw [[Vector Search Engine]] provenance.\n')
const originalSource=Buffer.from('---\ntitle: Deck\ntype: source\nstatus: stable\n---\n# Deck\nOriginal [[Vector Search Engine]].\n')
const originalSkill=Buffer.from('---\nname: local-synthetic\ndescription: Synthetic Skill.\n---\nKeep [[Vector Search Engine]].\n')
async function fixture(t){
  assert.ok(python&&upstream)
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-dedup-native-')));t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const original=join(root,'original'),dataRoot=join(root,'data');await fs.mkdir(original);await fs.mkdir(dataRoot)
  const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,command:'vault-init',grant:{writeStage:true}});assert.equal(init.ok,true);await init.dispose?.()
  for(const [p,text] of [[a,note('Vector Search','Core retrieval note.')],[b,note('Vector Search Engine','Synthetic 15 ms measurement.','Vector Search')],[c,note('Timing Calibration','Timing main note.')],[d,note('Timing Calibration Fixture','Synthetic fixture note.','Timing Calibration')],[caller,note('Caller','Uses [[Vector Search Engine|VSE]], [[Vector Search]], [[Vector Search|ANN]], [[Vector Search|Near]], [[Timing Calibration Fixture]], [[Timing Calibration]] and `[[Vector Search Engine]]`.')],[source,originalSource],[rawPath,originalRaw],[skill,originalSkill]])await fs.writeFile(join(original,p),text)
  await fs.appendFile(join(original,'index.md'),'\n'+[a,b,c,d,caller].map(p=>'* [['+p.replace(/\.md$/,'')+']]').join('\n')+'\n')
  const r=await createRegistry({dataRoot,python,upstream}),v=await r.createVault({...owner,label:'Synthetic dedup',kcCanonical:true,guard})
  const publish=async draft=>{
    const preview=await v.previewDraft({draftId:draft.draftId,guard});assert.equal(preview.canApprove,true,JSON.stringify(preview.findings))
    const result=await v.approveDraft({draftId:draft.draftId,reviewDigest:preview.reviewDigest,reviewer:owner.principal,guard});assert.equal(result.committed,true)
    return {preview,result}
  }
  await publish(await v.prepareBindOriginalVault({authorizedDirectory:await canonicalDir(original),guard}))
  const view=await v.publishedView({guard})
  const gen=()=>v.prepareKcOperation({expectedSnapshotId:view.snapshotId,operation:{kind:'cli',command:'vault-lint',options:{dedupManifest:manifestPath}},guard})
  const draft=await gen()
  assert.ok(draft.kcOperation.dedupManifest.proposalCount>=2)
  await assert.rejects(fs.access(join(original,manifestPath)),{code:'ENOENT'})
  await publish(draft)
  const current=await v.publishedView({guard}),bytes=await fs.readFile(join(original,manifestPath)),sha=sha256(bytes)
  assert.equal(sha,draft.kcOperation.dedupManifest.manifestSha256)
  assert.equal(JSON.parse(bytes).vault_path,'<selected-vault>')
  const read=(more={})=>v.readKcDedupManifest({manifestPath,expectedSnapshotId:current.snapshotId,guard,...more})
  const list=[]
  for(let offset=0;offset!==null;){const page=await read({offset,limit:1});assert.equal(page.sha256,sha);list.push(...page.items);offset=page.nextOffset}
  const selected=list.find(p=>[a,b].includes(p.keep_target)&&[a,b].includes(p.merge_source))
  const unselected=list.find(p=>[c,d].includes(p.keep_target)&&[c,d].includes(p.merge_source))
  assert.ok(selected,JSON.stringify(list));assert.ok(unselected)
  const args={manifestPath,expectedSnapshotId:current.snapshotId,expectedManifestSha256:sha,approvedProposalIds:[selected.id],reviewer:owner.principal,ownerTask:'synthetic-dedup-task',guard}
  const prepare=(more={})=>v.prepareKcDedupApply({...args,authorizeHuman:()=>true,...more})
  return {original,dataRoot,v,view,current,publish,read,selected,unselected,prepare,args,bytes,sha}
}
test('actual original dedup generate portable artifact, paged exact proposals and explicit selected-only CAS apply in same physical KC directory',async t=>{
  const f=await fixture(t)
  assert.equal(f.selected.approved,false);assert.equal(f.selected.current,true)
  await assert.rejects(f.v.prepareKcOperation({expectedSnapshotId:f.current.snapshotId,operation:{kind:'cli',command:'vault-lint',options:{applyManifest:manifestPath}},guard}),{code:'KC_DEDUP_HUMAN_SELECTION_REQUIRED'})
  await assert.rejects(f.v.prepareKcOperation({expectedSnapshotId:f.current.snapshotId,operation:{kind:'cli',command:'vault-lint',options:{dedupManifest:manifestPath}},guard}),{code:'KC_DEDUP_NEW_MANIFEST_REQUIRED'})
  await assert.rejects(f.prepare({approvedProposalIds:[]}),{code:'HUMAN_APPROVAL_REQUIRED'})
  await assert.rejects(f.prepare({approvedProposalIds:['dedup-missing']}),{code:'KC_DEDUP_STALE_PROPOSAL'})
  await assert.rejects(f.prepare({expectedManifestSha256:'0'.repeat(64)}),{code:'STATE_CHANGED'})
  await assert.rejects(f.prepare({authorizeHuman:()=>false}),{code:'HUMAN_APPROVAL_REQUIRED'})
  assert.deepEqual(await fs.readFile(join(f.original,manifestPath)),f.bytes);await fs.access(join(f.original,f.selected.merge_source))
  let explicit=0
  const draft=await f.prepare({authorizeHuman:proof=>{
    explicit++;assert.deepEqual(proof.approvedProposalIds,[f.selected.id]);assert.equal(proof.manifestSha256,f.sha)
    assert.equal(proof.selectedProposals[0].keep_target,f.selected.keep_target);assert.equal(proof.selectedProposals[0].merge_source,f.selected.merge_source)
    return true
  }})
  assert.equal(explicit,1);assert.equal(draft.originalResult.data.applied_count,1)
  assert.deepEqual(draft.kcOperation.dedupApproval.approvedProposalIds,[f.selected.id])
  assert.deepEqual(await fs.readFile(join(f.original,manifestPath)),f.bytes);await fs.access(join(f.original,f.selected.merge_source))
  const {preview}=await f.publish(draft)
  assert.ok(preview.changes.some(x=>x.path===f.selected.merge_source&&x.kind==='deleted'));assert.ok(!preview.changes.some(x=>x.path===manifestPath))
  await assert.rejects(fs.access(join(f.original,f.selected.merge_source)),{code:'ENOENT'})
  await fs.access(join(f.original,f.unselected.keep_target));await fs.access(join(f.original,f.unselected.merge_source))
  assert.match(await fs.readFile(join(f.original,f.selected.keep_target),'utf8'),/15 ms measurement/)
  assert.match(await fs.readFile(join(f.original,f.selected.keep_target),'utf8'),/Core retrieval note/)
  assert.ok((await fs.readFile(join(f.original,caller),'utf8')).includes(f.selected.keep_target===a?'[[Vector Search|VSE]]':'[[Vector Search Engine|VSE]]'))
  assert.deepEqual(await fs.readFile(join(f.original,manifestPath)),f.bytes)
  for(const [path,bytes] of [[source,originalSource],[rawPath,originalRaw],[skill,originalSkill]])assert.deepEqual(await fs.readFile(join(f.original,path)),bytes)
  assert.match(await fs.readFile(join(f.original,'log.md'),'utf8'),/dedup/)
})
test('actual canonical manifest stale selected note SHA refuses a later human merge; no silent rebasing or model approval',async t=>{
  const f=await fixture(t),changed=(await fs.readFile(join(f.original,f.selected.merge_source),'utf8'))+'\nLater approved content.\n'
  await f.publish(await f.v.prepareKcOperation({expectedSnapshotId:f.current.snapshotId,operation:{kind:'skill-draft',changes:[{path:f.selected.merge_source,markdown:changed}]},guard}))
  const now=await f.v.publishedView({guard}),read=await f.read({expectedSnapshotId:now.snapshotId})
  assert.equal(read.sha256,f.sha);assert.equal(read.items.find(x=>x.id===f.selected.id).current,false)
  let invoked=0
  await assert.rejects(f.prepare({expectedSnapshotId:now.snapshotId,authorizeHuman:()=>{invoked++;return true}}),{code:'KC_DEDUP_STALE_PROPOSAL'})
  assert.equal(invoked,0);assert.equal(await fs.readFile(join(f.original,f.selected.merge_source),'utf8'),changed)
  assert.deepEqual(await fs.readFile(join(f.original,manifestPath)),f.bytes)
})
