import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRegistry } from '../core/registry.mjs'
import { canonicalDir } from '../core/common.mjs'
import { originalCompletion } from '../core/kc-parity-vault.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const owner={principal:'synthetic-owner',project:'synthetic-project'},guard=()=>true
const target='wiki/concepts/calibrator.md',scrub='wiki/patterns/synthetic-private.md',rawPath='raw/synthetic.md',suite='suite.json'
const note=(title,body)=>'---\ntitle: '+title+'\ndescription: Synthetic test.\ntype: concept\nstatus: stable\nupdated: 2026-12-26\nsources: [raw/synthetic.md]\n---\n\n# '+title+'\n\n'+body+'\n'
const corrected='QA Calibrator clearance is 2.35 mm.',old='2.30 mm'
const originalNote=note('QA Calibrator','QA Calibrator clearance is '+old+'.')
const scrubbedNote=note('Synthetic Private Pattern','Synthetic model for [[wiki/entities/AcmeCorp]] and base salary example.')
const raw=Buffer.from('Synthetic source file. The raw-only comparison marker is ORIGINCAL.\n')
async function fixture(t){
  assert.ok(python&&upstream)
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-tools-core-')));t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const original=join(root,'source'),dataRoot=join(root,'data');await fs.mkdir(original);await fs.mkdir(dataRoot)
  const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,command:'vault-init',grant:{writeStage:true}})
  assert.equal(init.ok,true);await init.dispose?.()
  await fs.writeFile(join(original,target),originalNote);await fs.writeFile(join(original,scrub),scrubbedNote)
  await fs.writeFile(join(original,rawPath),raw)
  await fs.writeFile(join(original,suite),JSON.stringify({schema_version:'1.0',suite_name:'synthetic-selected-suite',retrieval_cases:[{id:'no-match',category:'single_hop',query:'ORIGINCAL',expected_any:['wiki/not-present.md'],expected_all:['wiki/not-present.md'],required_facts:[]}],duplicate_cases:[]}))
  const r=await createRegistry({dataRoot,python,upstream}),v=await r.createVault({...owner,label:'Synthetic tools',kcCanonical:true,guard})
  const bind=await v.prepareBindOriginalVault({authorizedDirectory:await canonicalDir(original),guard})
  const publish=async d=>{const r=await v.previewDraft({draftId:d.draftId,guard});assert.equal(r.canApprove,true,JSON.stringify(r.findings));const result=await v.approveDraft({draftId:d.draftId,reviewDigest:r.reviewDigest,reviewer:owner.principal,guard});assert.equal(result.committed,true);return r}
  await publish(bind)
  const view=await v.publishedView({guard}),input={guard,expectedSnapshotId:view.snapshotId}
  const read=(command,options,more={})=>v.runKcRead({...input,command,options,...more})
  const prepare=(command,options,more={})=>v.prepareKcOperation({...input,operation:{kind:'cli',command,options},...more})
  return {original,v,view,read,prepare,publish}
}
test('actual optional original correction discovery/auto plan read-only and explicit stale apply candidate without target',async t=>{
  const f=await fixture(t)
  const plan=await f.read('vault-correct',{fact:corrected,auto:true})
  assert.equal(plan.data.dry_run,true);assert.equal(plan.data.applied,false)
  assert.deepEqual(await fs.readFile(join(f.original,target),'utf8'),originalNote)
  await assert.rejects(f.prepare('vault-correct',{fact:corrected,mode:'apply'}),{code:'KC_CORRECTION_APPLY_REQUIRED'})
  const explicit=await f.read('vault-correct',{fact:corrected,stale:old,auto:true,target:'QA Calibrator'})
  assert.equal(explicit.data.dry_run,true);assert.equal(explicit.data.applied,false)
  const d=await f.prepare('vault-correct',{fact:corrected,stale:old,auto:true,mode:'apply',replacement:'2.35 mm'})
  assert.equal(d.kcOperation.options.target,null);assert.equal(d.kcOperation.options.auto,true)
  assert.equal(d.originalResult.data.applied,true);assert.equal(d.originalResult.data.cas_conflict,false)
  assert.equal(await fs.readFile(join(f.original,target),'utf8'),originalNote)
  await f.publish(d);assert.match(await fs.readFile(join(f.original,target),'utf8'),/2\.35 mm/)
  assert.deepEqual(await fs.readFile(join(f.original,rawPath)),raw)
})
test('actual scoped offline original topology/scale, selected raw-aware retrieval suite threshold failure and read-only sanitizer; no snapshot writes',async t=>{
  const f=await fixture(t)
  const top=await f.read('vault-eval',{topologyOnly:true,scaleNodes:[10,12]})
  assert.equal(top.exitCode,0);assert.ok(top.data.topology&&top.data.synthetic_scale)
  await assert.rejects(f.read('vault-eval',{suite}),{code:'KC_RAW_GRANT_REQUIRED'})
  await assert.rejects(f.read('vault-eval',{suite:'missing.json',topologyOnly:true}),{code:'KC_EVAL_SUITE_REQUIRED'})
  await assert.rejects(f.read('vault-eval',{topologyOnly:true,jsonOut:'result.json'}),{code:'KC_READ_ONLY'})
  const fail=await f.read('vault-eval',{suite,failBelowMrr:1},{allowRaw:true})
  assert.equal(fail.exitCode,1);assert.equal(fail.ok,false)
  assert.equal(fail.data.suite_name,'synthetic-selected-suite');assert.ok(fail.data.retrieval_arms)
  await assert.rejects(f.read('vault-sanitize-check',{targets:['raw'],strict:true}),{code:'KC_RAW_GRANT_REQUIRED'})
  await assert.rejects(f.read('vault-sanitize-check',{targets:['missing.md']}),{code:'KC_SCAN_TARGET_REQUIRED'})
  await assert.rejects(f.read('vault-sanitize-check',{targets:[scrub],fix:true}),{code:'KC_READ_ONLY'})
  const scanned=await f.read('vault-sanitize-check',{targets:[scrub],strict:true})
  assert.equal(scanned.exitCode,1);assert.equal(scanned.data.fix,false);assert.ok(scanned.data.violation_count>0)
  assert.ok(scanned.data.violations.some(v=>v.category==='private_vault_link'))
  assert.equal(await fs.readFile(join(f.original,scrub),'utf8'),scrubbedNote)
  assert.equal((await f.v.publishedView({guard})).snapshotId,f.view.snapshotId)
})
test('actual original selected sanitizer repair with residual findings remains reviewed candidate, only stock fixed file same-root writeback',async t=>{
  const f=await fixture(t)
  const d=await f.prepare('vault-sanitize-check',{targets:[scrub],strict:true,fix:true})
  assert.equal(d.kcOperation.command,'vault-sanitize-check')
  assert.equal(d.kcOperation.completion,'completed-sanitize-findings');assert.equal(d.originalResult.exitCode,1)
  assert.deepEqual(d.kcOperation.fixedFiles,[scrub]);assert.ok(d.kcOperation.residualViolationCount>0)
  assert.equal(await fs.readFile(join(f.original,scrub),'utf8'),scrubbedNote)
  const review=await f.publish(d);assert.ok(review.changes.some(c=>c.path===scrub))
  const text=await fs.readFile(join(f.original,scrub),'utf8')
  assert.doesNotMatch(text,/wiki\/entities\/AcmeCorp/);assert.match(text,/base salary/)
  assert.deepEqual(await fs.readFile(join(f.original,rawPath)),raw)
  assert.equal(await fs.readFile(join(f.original,target),'utf8'),originalNote)
  assert.equal(originalCompletion('vault-sanitize-check',{exitCode:1,ok:false,data:{fix:true,violations:[]}}),null)
  assert.equal(originalCompletion('vault-sanitize-check',{exitCode:77,ok:false,data:d.originalResult.data}),null)
})
