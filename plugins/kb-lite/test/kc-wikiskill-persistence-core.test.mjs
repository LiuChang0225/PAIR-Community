import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRegistry } from '../core/registry.mjs'
import { canonicalDir,jsonBytes,sha256 } from '../core/common.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
import { loadQualifiedNativeMaskScanner } from '../host/native-mask-scanner.mjs'
import { createNativeWikiSkill } from '../host/kc-wikiskill-native.mjs'
import { prepareWikiSkillPersistence } from '../host/kc-wikiskill-persistence.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM,prefix=process.env.PAIR_LITE_NATIVE_PREFIX
const owner={principal:'synthetic-owner',project:'synthetic-project'},task='synthetic-wikiskill-task'
const ledger='wiki/skill-impact.md',pattern='wiki/patterns/timeout.md',source='raw/synthetic.md'
const trace=Buffer.from([
  {type:'ACTION',status:'ERROR',content:'Synthetic fixture timed out.'},
  {type:'ACTION',status:'ERROR',content:'Synthetic fixture timed out.'},
  {type:'USER_INPUT',source:'USER_EXPLICIT',content:'No, preserve previous calibration instead.'}
].map(x=>JSON.stringify(x)).join('\n')+'\n')
const baseline=Buffer.from('---\nname: synthetic-calibration\ndescription: Synthetic evaluation fixture.\n---\nAllow nominal timing.\n')
const good=Buffer.concat([baseline,Buffer.from('Review the variant.\n')])
const bad=Buffer.from(baseline.toString().replace('nominal timing','partial readings'))
const suite=Buffer.from(JSON.stringify({cases:[{id:'previous',required_patterns:['nominal timing']},{id:'new',required_patterns:['Review the variant.']}]}))
const originalLedger=Buffer.from('# Impact History\n\n## [2026-11-01] Accepted | existing\n- Prior durable stock history.\n')
const raw=Buffer.from('Actual synthetic source bytes unchanged.\n')
async function complete(fn){const pages=[];let offset=0;for(;;){const r=await fn({offset,maxBytes:64*1024});pages.push(Buffer.from(r.data,'base64'));if(r.nextOffset===null)break;offset=r.nextOffset}return Buffer.concat(pages)}
async function fixture(t){
  assert.ok(python&&upstream&&prefix)
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'kc-wikiskill-core-')))
  const original=join(root,'original'),jobs=join(root,'jobs'),native=join(root,'native'),dataRoot=join(root,'data')
  for(const p of [original,jobs,native,dataRoot])await fs.mkdir(p)
  const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:original,command:'vault-init',grant:{writeStage:true}});assert.equal(init.ok,true);await init.dispose?.()
  await fs.writeFile(join(original,ledger),originalLedger);await fs.writeFile(join(original,source),raw)
  const ctrl={allowed:true,approved:true,receipts:true,source:true},guard=()=>ctrl.allowed
  const registry=await createRegistry({dataRoot,python,upstream}),v=await registry.createVault({...owner,label:'Synthetic WikiSkill library',kcCanonical:true,guard})
  const bind=await v.prepareBindOriginalVault({authorizedDirectory:await canonicalDir(original),guard})
  const bReview=await v.previewDraft({draftId:bind.draftId,guard});assert.equal(bReview.canApprove,true)
  await v.approveDraft({draftId:bind.draftId,reviewDigest:bReview.reviewDigest,reviewer:owner.principal,guard})
  const scanner=await loadQualifiedNativeMaskScanner(prefix);assert.equal(typeof scanner,'function')
  const life=new AbortController(),svc=createNativeWikiSkill({kcRoot:upstream,pythonPath:python,jobRoot:native,signal:life.signal,scanner})
  t.after(async()=>{await svc.close();await fs.rm(root,{recursive:true,force:true})})
  const common={scope:task,taskSignal:life.signal,guard}
  const upload=(role,fileName,bytes)=>svc.selectFile({...common,role,fileName,bytes,confirmedRedacted:true,authorizeSelection:()=>true})
  const traceId=await upload('transcript','selected-redacted.jsonl',trace)
  const diagnosis=await svc.diagnose({...common,transcriptId:traceId.selectionId,authorizeDiagnosis:()=>true})
  const report=JSON.parse((await complete(p=>svc.readReport({...common,candidateId:diagnosis.candidateId,...p}))).toString('utf8'))
  const selectedProposalIds=[report.proposals[0].proposal_id]
  const b=await upload('baseline','baseline.md',baseline),s=await upload('suite','suite.json',suite)
  async function plan(variant,extra={}){
    const view=await v.publishedShareView({guard})
    const c=await upload('candidate','candidate.md',variant)
    const evaluation=await svc.evaluate({...common,baselineId:b.selectionId,candidateId:c.selectionId,suiteId:s.selectionId,diagnosisId:diagnosis.candidateId,authorizeEvaluation:()=>true})
    const lease=await svc.preparePersistenceInputs({...common,diagnosisId:diagnosis.candidateId,evaluationId:evaluation.candidateId,expectedDiagnosisDigest:diagnosis.reviewDigest,expectedEvaluationDigest:evaluation.reviewDigest,selectedProposalIds,authorizePersistence:()=>true})
    const dossierChanges=[{path:pattern,markdown:'---\ntitle: Pattern Timeout\ntype: concept\ntags: [skill-evolution/pattern]\nstatus: stable\n---\n\n# Observed Failure Trace\n\nSynthetic timeout.\n\n# Root Cause\n\nUncertain timing.\n\n# Corrective Strategy\n\nRetain verified timing.\n'},
      {path:'index.md',markdown:(await fs.readFile(join(original,'index.md'),'utf8'))+'\n- [[wiki/patterns/timeout]]\n'},
      {path:'log.md',markdown:'## 2026-12-26\n\n- **evolve** | '+evaluation.decision+' synthetic reviewed proposal.\n\n'+await fs.readFile(join(original,'log.md'),'utf8')}]
    const dossierProof={kind:'native-agent',proposalId:'synthetic-agent-proposal',diagnosisReviewDigest:diagnosis.reviewDigest,changeDigest:sha256(jsonBytes(dossierChanges))}
    const params={kcRoot:upstream,pythonPath:python,jobRoot:jobs,
      dossierChanges,dossierProof,scanner,verifyCurrentSource:proof=>ctrl.source&&proof.snapshotId===view.snapshotId&&proof.snapshotDigest===view.sourceDigest,
      authorizePersistence:()=>ctrl.approved,...extra}
    const prepareOriginalCandidate=async x=>{
      assert.equal(x.principal,owner.principal);assert.equal(x.project,owner.project);assert.equal(x.ownerTask,task)
      assert.equal(x.sourceSnapshotId,view.snapshotId);assert.equal(x.sourceDigest,view.sourceDigest)
      const actual=await lease.recheck({guard:x.guard,signal:x.signal})
      return prepareWikiSkillPersistence({...params,...actual,vaultStageRoot:x.sourceRoot,expectedSnapshotId:x.sourceSnapshotId,expectedSnapshotDigest:x.sourceDigest,guard:x.guard,signal:x.signal,verifyReceipts:proof=>ctrl.receipts&&actual.verifyReceipts(proof,{guard:x.guard,signal:x.signal})})
    }
    const input={expectedSnapshotId:view.snapshotId,ownerTask:task,guard,signal:life.signal,prepareOriginalCandidate}
    return {view,evaluation,input,selection:{selectedProposalIds,selectedProposalsSha256:lease.selectedProposalsSha256,instructionSha256:lease.instructionSha256},prepare:more=>v.prepareWikiSkillPersistence({...input,...more})}
  }
  return {root,original,jobs,dataRoot,registry,v,ctrl,guard,plan,life}
}
test('Actual KC WikiSkill accepted then rejected stock ledger append persists same original root after separate exact native review; no raw trace/activation',async t=>{
  const f=await fixture(t)
  for(const [variant,decision,match] of [[good,'ACCEPTED',/Accepted.*synthetic-calibration/],[bad,'REJECTED',/Rejected.*synthetic-calibration/]]){
    const p=await f.plan(variant)
    const before=await fs.readFile(join(f.original,ledger))
    assert.equal(p.evaluation.decision,decision)
    const candidate=await p.prepare()
    assert.equal(candidate.kcOperation.kind,'wikiskill-persistence')
    const proof=candidate.kcOperation.provenance;assert.equal(proof.evaluation.decision,decision);assert.equal(proof.activated,false)
    assert.equal(proof.ledger.beforeSha256,sha256(before));assert.equal(sha256(jsonBytes(proof)),candidate.kcOperation.proposalDigest)
    assert.ok(!JSON.stringify(proof).includes(trace.toString()))
    for(const key of Object.keys(p.selection))assert.deepEqual(proof.dossier[key],p.selection[key])
    assert.deepEqual(await fs.readFile(join(f.original,ledger)),before)
    const review=await f.v.previewDraft({draftId:candidate.draftId,guard:f.guard})
    assert.equal(review.canApprove,true,JSON.stringify(review.findings));assert.ok(review.changes.some(c=>c.path===ledger&&c.afterSha===proof.ledger.afterSha256))
    await assert.rejects(f.v.approveDraft({draftId:candidate.draftId,reviewDigest:'wrong',reviewer:owner.principal,guard:f.guard}),{code:'APPROVAL_STALE'})
    const committed=await f.v.approveDraft({draftId:candidate.draftId,reviewDigest:review.reviewDigest,reviewer:owner.principal,guard:f.guard})
    assert.equal(committed.committed,true)
    const after=await fs.readFile(join(f.original,ledger))
    assert.match(after.toString(),match);assert.equal(sha256(after),proof.ledger.afterSha256)
    assert.match(after.toString(),/Prior durable stock history/)
    assert.deepEqual(await fs.readFile(join(f.original,source)),raw)
    assert.deepEqual(await fs.readdir(join(f.original,'raw')),(await fs.readdir(join(f.original,'raw'))).filter(n=>!n.endsWith('.jsonl')))
    await assert.rejects(fs.access(join(f.original,'baseline.md')),{code:'ENOENT'})
    const history=await f.v.history({guard:f.guard});assert.equal(history[0].event.kcOperation.provenance.evaluation.decision,decision)
  }
  const after=await fs.readFile(join(f.original,ledger),'utf8')
  assert.match(after,/Accepted.*synthetic-calibration/);assert.match(after,/Rejected.*synthetic-calibration/)
  assert.deepEqual(await fs.readdir(f.jobs),[])
})
test('Trusted WikiSkill prepare denies generic model path, stale snapshot, missing human prep and forged exact helper change; no candidate or physical write',async t=>{
  const f=await fixture(t),p=await f.plan(good),draftRoot=join(f.dataRoot,'vaults',p.view.vaultId,'drafts'),count=(await fs.readdir(draftRoot)).length
  await assert.rejects(f.v.prepareKcOperation({operation:{kind:'wikiskill-persistence'},guard:f.guard}),{code:'KC_FULL_LIBRARY_GRANT_REQUIRED'})
  let calls=0
  await assert.rejects(p.prepare({expectedSnapshotId:'snap_stale',prepareOriginalCandidate:()=>{calls++}}),{code:'STATE_CHANGED'});assert.equal(calls,0)
  f.ctrl.approved=false;await assert.rejects(p.prepare(),{code:'KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED'});f.ctrl.approved=true
  await assert.rejects(p.prepare({prepareOriginalCandidate:async x=>{
    const exact=await p.input.prepareOriginalCandidate(x)
    return {...exact,verifyCandidate:async()=>{const r=await exact.verifyCandidate();return {...r,changes:r.changes.map(c=>c.path===ledger?{...c,markdown:c.markdown+'Forged ledger content.'}:c)}}}
  }}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
  assert.equal((await fs.readdir(draftRoot)).length,count)
  assert.deepEqual(await fs.readFile(join(f.original,ledger)),originalLedger)
  assert.deepEqual(await fs.readdir(f.jobs),[])
})
