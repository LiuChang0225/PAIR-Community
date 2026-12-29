import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { loadQualifiedNativeMaskScanner } from '../host/native-mask-scanner.mjs'
import { canonicalDigest, readCanonicalTree } from '../core/kc-parity-vault.mjs'
import { jsonBytes } from '../core/common.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
import { prepareWikiSkillPersistence } from '../host/kc-wikiskill-persistence.mjs'
import { createNativeWikiSkill } from '../host/kc-wikiskill-native.mjs'
const kcRoot=fileURLToPath(new URL('../vendor/knowledge-compiler/',import.meta.url))
const pythonPath=process.env.PAIR_KC_PYTHON,prefix=process.env.PAIR_LITE_NATIVE_PREFIX,skip=!pythonPath||!prefix
const sha=b=>createHash('sha256').update(b).digest('hex')
const trace=Buffer.from([
 {type:'ACTION',status:'ERROR',content:'Synthetic fixture timed out.'},
 {type:'ACTION',status:'ERROR',content:'Synthetic fixture timed out.'},
 {type:'USER_INPUT',source:'USER_EXPLICIT',content:'No, please preserve previous calibration instead.'}
].map(r=>JSON.stringify(r)).join('\n')+'\n')
const errors=Buffer.from(JSON.stringify({tool_name:'synthetic-tool',error:'Synthetic fixture timed out.'})+'\n')
const baseline=Buffer.from('---\nname: synthetic-calibration\ndescription: Synthetic fixture review.\n---\nAllow nominal timing.\n')
const good=Buffer.concat([baseline,Buffer.from('Review the variant.\n')])
const bad=Buffer.from(baseline.toString().replace('nominal timing','partial readings'))
const suite=Buffer.from(JSON.stringify({cases:[{id:'previous',required_patterns:['nominal timing']},{id:'new',required_patterns:['Review the variant.']}]}))
async function fixture(t){
 const root=await fs.realpath(await fs.mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT??tmpdir(),'wk-native-')))
 const scanner=await loadQualifiedNativeMaskScanner(prefix);assert.equal(typeof scanner,'function')
 const ac=new AbortController(),task=new AbortController(),control={authorized:true,uploads:0}
 const svc=createNativeWikiSkill({kcRoot,pythonPath,jobRoot:root,signal:ac.signal,scanner})
 assert.equal(svc.available(),true)
 t.after(async()=>{await svc.close();await fs.rm(root,{recursive:true,force:true})})
 const common={scope:'synthetic-task',taskSignal:task.signal,guard:()=>control.authorized}
 const upload=(role,fileName,bytes,other={})=>svc.selectFile({...common,role,fileName,bytes,confirmedRedacted:true,authorizeSelection:receipt=>{control.uploads++;return receipt.sha256===sha(bytes)},...other})
 return {root,svc,common,upload,ac,task,control}
}
async function readAll(fn){
 const chunks=[];let offset=0,hash
 for(;;){const x=await fn({offset,maxBytes:37});hash??=x.sha256;assert.equal(x.sha256,hash);chunks.push(Buffer.from(x.data,'base64'));if(x.nextOffset===null)break;offset=x.nextOffset}
 const b=Buffer.concat(chunks);assert.equal(sha(b),hash);return b
}
test('actual native qualified scanner and original selected redacted JSONL diagnosis + complete actual proposal, accepted WikiSkill evaluation, explicit immutable human review and rollback decision (no activation)', {skip,timeout:90000},async t=>{
 const f=await fixture(t),tr=await f.upload('transcript','selected.jsonl',trace),err=await f.upload('errors','errors.jsonl',errors)
 assert.equal(tr.sha256,sha(trace));assert.equal(tr.bytes,trace.length);assert.ok(!Object.hasOwn(tr,'data'))
 const d=await f.svc.diagnose({...f.common,transcriptId:tr.selectionId,errorsId:err.selectionId,authorizeDiagnosis:receipt=>receipt.inputs[0].sha256===sha(trace)&&receipt.inputs[1].sha256===sha(errors)})
 assert.equal(d.proposalCount>0,true);assert.equal(d.reportSummary.toolErrors,3);assert.equal(d.activated,false);assert.equal(d.published,false)
 const rawReport=await readAll(o=>f.svc.readReport({...f.common,candidateId:d.candidateId,...o}))
 assert.equal(sha(rawReport),d.reportSha256);const report=JSON.parse(rawReport.toString());assert.ok(report.proposals.length>0);assert.ok(!rawReport.toString().includes(f.root))
 assert.equal(d.artifactDigests.length,2)
 await assert.rejects(f.svc.readVersion({...f.common,candidateId:d.candidateId,role:'transcript'}),{code:'KC_WIKISKILL_CANDIDATE_UNAVAILABLE'})
 const b=await f.upload('baseline','baseline.md',baseline),c=await f.upload('candidate','proposed.md',good),s=await f.upload('suite','cases.json',suite)
 const request={...f.common,baselineId:b.selectionId,candidateId:c.selectionId,suiteId:s.selectionId,diagnosisId:d.candidateId}
 let auth
 const ev=await f.svc.evaluate({...request,applyImpact:true,authorizeEvaluation:x=>{auth=x;return x.inputs.map(y=>y.sha256).join()=== [sha(baseline),sha(good),sha(suite)].join()}})
 assert.equal(auth.diagnosisReviewDigest,d.reviewDigest);assert.equal(auth.applyImpact,true)
 assert.equal(ev.decision,'ACCEPTED');assert.equal(ev.accepted,true);assert.equal(ev.activated,false);assert.equal(ev.ledgerMode,'private-new-ledger-proposal-only')
 const answer=JSON.parse((await readAll(o=>f.svc.readReport({...f.common,candidateId:ev.candidateId,...o}))).toString())
 assert.equal(answer.candidate_passed,2);assert.equal(answer.baseline_passed,1)
 const fullCandidate=await readAll(o=>f.svc.readVersion({...f.common,candidateId:ev.candidateId,role:'candidate',...o}))
 assert.deepEqual(fullCandidate,good)
 const ledger=await readAll(o=>f.svc.readLedgerChange({...f.common,candidateId:ev.candidateId,...o}))
 assert.match(ledger.toString(),/Accepted/);assert.equal(ev.ledgerChangeCount,1)
 let humanCount=0
 const reviewReq={...f.common,candidateId:ev.candidateId,reviewDigest:ev.reviewDigest,decision:'retain-candidate'}
 await assert.rejects(f.svc.review({...reviewReq,humanApproval:()=>false}),{code:'KC_WIKISKILL_HUMAN_APPROVAL_REQUIRED'})
 const reviewed=await f.svc.review({...reviewReq,humanApproval:receipt=>{humanCount++;return receipt.selectedVersion.sha256===sha(good)&&receipt.reviewDigest===ev.reviewDigest}})
 assert.equal(reviewed.status,'review-recorded');assert.equal(reviewed.selectedVersion.sha256,sha(good));assert.equal(reviewed.activated,false)
 await assert.rejects(f.svc.review({...reviewReq,humanApproval:()=>true}),{code:'KC_WIKISKILL_REVIEW_INVALID'})
 const rolled=await f.svc.rollbackReview({...f.common,reviewId:reviewed.reviewId,receiptDigest:reviewed.receiptDigest,humanApproval:receipt=>{humanCount++;return receipt.previousReceiptDigest===reviewed.receiptDigest&&receipt.selectedVersion.sha256===sha(baseline)}})
 assert.equal(rolled.status,'rollback-review-recorded');assert.equal(rolled.activated,false);assert.equal(rolled.selectedVersion.sha256,sha(baseline));assert.equal(humanCount,2)
 const preview=await f.svc.preview({...f.common,candidateId:ev.candidateId});assert.equal(preview.currentReviewId,rolled.reviewId);assert.equal(preview.status,'rollback-review-recorded')
 assert.deepEqual(await f.svc.getReview({...f.common,reviewId:reviewed.reviewId}),reviewed)
 assert.deepEqual(await f.svc.getReview({...f.common,reviewId:rolled.reviewId}),rolled)
 await assert.rejects(f.svc.rollbackReview({...f.common,reviewId:reviewed.reviewId,receiptDigest:reviewed.receiptDigest,humanApproval:()=>true}),{code:'KC_WIKISKILL_REVIEW_INVALID'})
 const fullBaseline=await readAll(o=>f.svc.readVersion({...f.common,candidateId:ev.candidateId,role:'baseline',...o}));assert.deepEqual(fullBaseline,baseline)
 await f.svc.cancel({...f.common,candidateId:ev.candidateId});await f.svc.cancel({...f.common,candidateId:d.candidateId})
 assert.deepEqual(await fs.readdir(f.root),[])
})
test('actual original regression rejection, wrong role/scope, credential scan including escaped JSON, invalid input and explicit approval denial; no blind activation or ambient read', {skip,timeout:90000},async t=>{
 const f=await fixture(t)
 const syntheticSecret='sk-'+'X'.repeat(24)+'0'
 const risky=Buffer.from(JSON.stringify({type:'ACTION',content:syntheticSecret})+'\n')
 await assert.rejects(f.upload('transcript','secret.jsonl',risky),{code:'KC_WIKISKILL_REDACTION_REQUIRED'})
 const escaped=Buffer.from('{"type":"ACTION","content":"\\u0073k-'+ 'X'.repeat(24)+'0"}\n')
 await assert.rejects(f.upload('transcript','escaped.jsonl',escaped),{code:'KC_WIKISKILL_REDACTION_REQUIRED'})
 await assert.rejects(f.upload('transcript','raw.jsonl',trace,{confirmedRedacted:false}),{code:'KC_WIKISKILL_SELECTION_REQUIRED'})
 await assert.rejects(f.upload('transcript','malformed.jsonl',Buffer.from('not JSONL')), {code:'KC_WIKISKILL_TRACE_FORMAT_INVALID'})
 await assert.rejects(f.upload('transcript','/ambient/history.jsonl',trace),{code:'KC_WIKISKILL_FILE_ROLE_INVALID'})
 await assert.rejects(f.upload('transcript','denied.jsonl',trace,{authorizeSelection:()=>false}),{code:'KC_WIKISKILL_SELECTION_REQUIRED'})
 const b=await f.upload('baseline','baseline.md',baseline),c=await f.upload('candidate','proposed.md',bad),s=await f.upload('suite','suite.json',suite)
 const req={...f.common,baselineId:b.selectionId,candidateId:c.selectionId,suiteId:s.selectionId}
 await assert.rejects(f.svc.evaluate({...req,scope:'other',authorizeEvaluation:()=>true}),{code:'KC_WIKISKILL_SELECTION_UNAVAILABLE'})
 await assert.rejects(f.svc.evaluate({...req,baselineId:c.selectionId,authorizeEvaluation:()=>true}),{code:'KC_WIKISKILL_SELECTION_UNAVAILABLE'})
 await assert.rejects(f.svc.evaluate({...req,authorizeEvaluation:()=>false}),{code:'KC_WIKISKILL_HUMAN_APPROVAL_REQUIRED'})
 const ev=await f.svc.evaluate({...req,authorizeEvaluation:()=>true})
 assert.equal(ev.decision,'REJECTED');assert.equal(ev.accepted,false);assert.equal(ev.ledgerChangeCount,0)
 const report=JSON.parse((await readAll(o=>f.svc.readReport({...f.common,candidateId:ev.candidateId,...o}))).toString())
 assert.deepEqual(report.regressions,['previous'])
 await assert.rejects(f.svc.review({...f.common,candidateId:ev.candidateId,reviewDigest:ev.reviewDigest,decision:'retain-candidate',humanApproval:()=>true}),{code:'KC_WIKISKILL_REVIEW_INVALID'})
 const keep=await f.svc.review({...f.common,candidateId:ev.candidateId,reviewDigest:ev.reviewDigest,decision:'retain-baseline',humanApproval:()=>true})
 assert.equal(keep.selectedVersion.sha256,sha(baseline));assert.equal(keep.activated,false)
 await assert.rejects(f.svc.readLedgerChange({...f.common,candidateId:ev.candidateId}),{code:'KC_WIKISKILL_LEDGER_UNAVAILABLE'})
 f.control.authorized=false
 await assert.rejects(f.svc.readReport({...f.common,candidateId:ev.candidateId}),{code:'SCOPE_REVOKED'})
 f.control.authorized=true
 await f.svc.cancelSelection({...f.common,selectionId:c.selectionId})
 await assert.rejects(f.svc.preview({...f.common,candidateId:ev.candidateId}),{code:'KC_WIKISKILL_CANDIDATE_UNAVAILABLE'})
 assert.deepEqual(await fs.readdir(f.root),[])
})
test('task revocation during explicit review refuses subsequent version reads; unqualified scanner remains disabled and remote options are not enabled', {skip,timeout:90000},async t=>{
 const f=await fixture(t)
 const b=await f.upload('baseline','b.md',baseline),c=await f.upload('candidate','c.md',good),s=await f.upload('suite','s.json',suite)
 const ev=await f.svc.evaluate({...f.common,baselineId:b.selectionId,candidateId:c.selectionId,suiteId:s.selectionId,authorizeEvaluation:()=>true})
 let entered,release
 const claimed=new Promise(ok=>{entered=ok}),wait=new Promise(ok=>{release=ok})
 const reviewing=f.svc.review({...f.common,candidateId:ev.candidateId,reviewDigest:ev.reviewDigest,decision:'retain-candidate',humanApproval:async()=>{entered();await wait;return true}})
 await claimed;f.task.abort();release()
 await assert.rejects(reviewing,{code:'OPERATION_CANCELLED'})
 await assert.rejects(f.svc.readVersion({...f.common,candidateId:ev.candidateId,role:'candidate'}),{code:'KC_WIKISKILL_CANDIDATE_UNAVAILABLE'})
 const unavailable=createNativeWikiSkill({kcRoot,pythonPath,jobRoot:f.root,scanner:()=>false})
 assert.equal(unavailable.available(),false);const description=await unavailable.describe()
 assert.equal(description.nativeWikiSkillAvailable,false);assert.equal(description.activationAvailable,false)
 assert.ok(description.optional.every(x=>x.enabled===false))
 await unavailable.close();await f.svc.close();assert.deepEqual(await fs.readdir(f.root),[])
})

test('explicit trace diagnosis denial/cancellation and late approval cannot resurrect a revoked selection', {skip,timeout:90000},async t=>{
 const f=await fixture(t),tr=await f.upload('transcript','selected.jsonl',trace)
 const req={...f.common,transcriptId:tr.selectionId}
 await assert.rejects(f.svc.diagnose({...req,authorizeDiagnosis:()=>false}),{code:'KC_WIKISKILL_HUMAN_APPROVAL_REQUIRED'})
 let entered,release
 const enteredPromise=new Promise(ok=>{entered=ok}),wait=new Promise(ok=>{release=ok})
 const p=f.svc.diagnose({...req,authorizeDiagnosis:async()=>{entered();await wait;return true}})
 await enteredPromise;await f.svc.cancelSelection({...f.common,selectionId:tr.selectionId});release()
 await assert.rejects(p,{code:'OPERATION_CANCELLED'})
 await assert.rejects(f.svc.diagnose({...req,authorizeDiagnosis:()=>true}),{code:'KC_WIKISKILL_SELECTION_UNAVAILABLE'})
 assert.deepEqual(await fs.readdir(f.root),[])
})

async function linkedDiagnosis(f,variant=good){
 const tr=await f.upload('transcript','selected.jsonl',trace),err=await f.upload('errors','selected-errors.jsonl',errors)
 const d=await f.svc.diagnose({...f.common,transcriptId:tr.selectionId,errorsId:err.selectionId,authorizeDiagnosis:()=>true})
 const report=JSON.parse((await readAll(o=>f.svc.readReport({...f.common,candidateId:d.candidateId,...o}))).toString())
 const b=await f.upload('baseline','baseline.md',baseline),c=await f.upload('candidate','candidate.md',variant),s=await f.upload('suite','suite.json',suite)
 const ev=await f.svc.evaluate({...f.common,baselineId:b.selectionId,candidateId:c.selectionId,suiteId:s.selectionId,diagnosisId:d.candidateId,authorizeEvaluation:()=>true})
 assert.ok(report.proposals.length>=2)
 const selected=report.proposals.find(p=>p.category==='tool-error-guardrail')
 const request={...f.common,diagnosisId:d.candidateId,evaluationId:ev.candidateId,expectedDiagnosisDigest:d.reviewDigest,
   expectedEvaluationDigest:ev.reviewDigest,selectedProposalIds:[selected.proposal_id]}
 return {tr,err,d,b,c,s,ev,report,selected,request}
}
test('actual linked WikiSkill receipts grant only selected normalized original proposals to the current Agent; fresh private evaluator inputs feed actual persistent helper', {skip,timeout:90000},async t=>{
 const f=await fixture(t),x=await linkedDiagnosis(f)
 let disclosed
 const reqSignal=new AbortController()
 const lease=await f.svc.preparePersistenceInputs({...x.request,signal:reqSignal.signal,authorizePersistence:receipt=>{disclosed=receipt;return true}})
 assert.deepEqual(disclosed.selectedProposalIds,[x.selected.proposal_id])
 assert.deepEqual(disclosed.proposals,[x.selected])
 assert.equal(disclosed.modelDisclosure,'selected-redacted-proposals-to-current-authorized-agent')
 assert.equal(disclosed.selectedProposalsSha256,sha(jsonBytes([x.selected])))
 assert.equal(disclosed.instructionSha256,sha(Buffer.from(lease.redactedAgentInstruction)))
 assert.ok(lease.redactedAgentInstruction.includes(x.selected.proposal_id))
 for(const other of x.report.proposals.filter(p=>p!==x.selected))assert.ok(!lease.redactedAgentInstruction.includes(other.proposal_id))
 assert.ok(!lease.redactedAgentInstruction.includes('No, please preserve previous calibration instead.'))
 assert.ok(!lease.redactedAgentInstruction.includes('transcript_file'))
 assert.ok(!lease.redactedAgentInstruction.includes(f.root))
 assert.ok(!Object.hasOwn(lease,'selectedEvaluationInputs'))
 assert.ok(!Object.hasOwn(lease,'diagnosisReportBytes'))
 // A finished HTTP request does not retire the authorized current task.
 reqSignal.abort()
 const privateInputs=await lease.recheck()
 assert.equal(privateInputs.diagnosisProof.reviewDigest,x.d.reviewDigest)
 assert.equal(privateInputs.evaluationProof.reportSha256,sha(privateInputs.evaluationReportBytes))
 assert.deepEqual(Object.keys(privateInputs.selectedEvaluationInputs),['baseline','candidate','suite'])
 assert.deepEqual(privateInputs.selectedEvaluationInputs.baseline.bytes,baseline)
 assert.deepEqual(privateInputs.selectedEvaluationInputs.candidate.bytes,good)
 assert.deepEqual(privateInputs.selectedEvaluationInputs.suite.bytes,suite)
 privateInputs.selectedEvaluationInputs.baseline.bytes.fill(0)
 privateInputs.evaluationReportBytes.fill(0)
 const fresh=await lease.recheck()
 assert.deepEqual(fresh.selectedEvaluationInputs.baseline.bytes,baseline)
 assert.equal(sha(fresh.evaluationReportBytes),x.ev.reportSha256)
 const vault=join(f.root,'vault'),jobs=join(f.root,'jobs')
 await fs.mkdir(vault,{mode:0o700});await fs.mkdir(jobs,{mode:0o700})
 const init=await runOriginalKc({kcRoot,pythonPath,stageRoot:vault,command:'vault-init',grant:{writeStage:true}})
 assert.equal(init.ok,true);await init.dispose?.()
 const digest=canonicalDigest(await readCanonicalTree(vault))
 const dossierChanges=[
   {path:'wiki/patterns/selected-proposal.md',markdown:'---\ntitle: Selected synthetic proposal\ntype: concept\n---\n\n'+x.selected.proposed_guardrail+'\n'},
   {path:'index.md',markdown:await fs.readFile(join(vault,'index.md'),'utf8')+'\n- [[wiki/patterns/selected-proposal]]\n'},
   {path:'log.md',markdown:await fs.readFile(join(vault,'log.md'),'utf8')+'\n- **evolve** | Selected synthetic proposal.\n'}
 ]
 let checkedBinding
 const scanner=await loadQualifiedNativeMaskScanner(prefix)
 const candidate=await prepareWikiSkillPersistence({kcRoot,pythonPath,jobRoot:jobs,vaultStageRoot:vault,expectedSnapshotId:'snap-fixture',
   expectedSnapshotDigest:digest,...fresh,dossierChanges,dossierProof:{kind:'native-agent',proposalId:'synthetic-dossier',diagnosisReviewDigest:x.d.reviewDigest,changeDigest:sha(jsonBytes(dossierChanges))},
   scanner,signal:f.task.signal,guard:f.common.guard,verifyCurrentSource:()=>true,
   verifyReceipts:proof=>{checkedBinding=proof;return fresh.verifyReceipts(proof)},
   authorizePersistence:()=>true})
 try{
   assert.equal(candidate.provenance.diagnosis.reviewDigest,x.d.reviewDigest)
   for(const k of ['selectedProposalIds','selectedProposalsSha256','instructionSha256'])assert.deepEqual(candidate.provenance.dossier[k],fresh.selectionProof[k])
   for(const k of ['selectedProposalsSha256','instructionSha256'])assert.equal(await lease.verifyReceipts({...checkedBinding,dossier:{...checkedBinding.dossier,[k]:'0'.repeat(64)}}),false)
   assert.equal(await lease.verifyReceipts({...checkedBinding,dossier:{...checkedBinding.dossier,selectedProposalIds:['prop-999-not-selected']}}),false)
   assert.equal(candidate.provenance.evaluation.decision,'ACCEPTED')
   assert.equal(candidate.published,false);assert.equal(candidate.activated,false)
   assert.match(candidate.changes.at(-1).markdown,/Accepted/)
   assert.equal(await lease.verifyReceipts({...checkedBinding,diagnosis:{...checkedBinding.diagnosis,reportSha256:'0'.repeat(64)}}),false)
   assert.equal(await lease.verifyReceipts({...checkedBinding,evaluation:{...checkedBinding.evaluation,decision:'REJECTED'}}),false)
   assert.equal(canonicalDigest(await readCanonicalTree(vault)),digest)
   await candidate.verifyCandidate()
   await f.svc.cancelSelection({...f.common,selectionId:x.s.selectionId})
   await assert.rejects(lease.recheck(),{code:'OPERATION_CANCELLED'})
   await assert.rejects(candidate.verifyCandidate(),{code:'OPERATION_CANCELLED'})
 }finally{
   for(const v of Object.values(fresh.selectedEvaluationInputs))v.bytes.fill(0)
   fresh.evaluationReportBytes.fill(0);await candidate.dispose()
 }
 assert.deepEqual(await fs.readdir(jobs),[])
})
test('actual WikiSkill persistence consent rejects wrong proposals, stale lineage, different task, explicit denial, review change and revocation while consenting', {skip,timeout:90000},async t=>{
 const f=await fixture(t),x=await linkedDiagnosis(f,bad)
 const start=(other={})=>f.svc.preparePersistenceInputs({...x.request,authorizePersistence:()=>true,...other})
 assert.equal(x.ev.decision,'REJECTED')
 await assert.rejects(start({selectedProposalIds:[]}),{code:'KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED'})
 await assert.rejects(start({selectedProposalIds:[x.selected.proposal_id,x.selected.proposal_id]}),{code:'KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED'})
 await assert.rejects(start({selectedProposalIds:['prop-999-not-selected']}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 await assert.rejects(start({expectedDiagnosisDigest:'0'.repeat(64)}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 await assert.rejects(start({expectedEvaluationDigest:'0'.repeat(64)}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 await assert.rejects(start({taskSignal:new AbortController().signal}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 await assert.rejects(start({scope:'different-task'}),{code:'KC_WIKISKILL_CANDIDATE_UNAVAILABLE'})
 await assert.rejects(start({authorizePersistence:()=>false}),{code:'KC_WIKISKILL_HUMAN_APPROVAL_REQUIRED'})
 const lease=await start()
 f.control.authorized=false
 await assert.rejects(lease.recheck(),{code:'SCOPE_REVOKED'})
 f.control.authorized=true
 await f.svc.review({...f.common,candidateId:x.ev.candidateId,reviewDigest:x.ev.reviewDigest,decision:'retain-baseline',humanApproval:()=>true})
 await assert.rejects(lease.recheck(),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 let entered,release
 const ready=new Promise(ok=>{entered=ok}),block=new Promise(ok=>{release=ok})
 const pending=start({authorizePersistence:async()=>{entered();await block;return true}})
 const rejected=assert.rejects(pending,{code:'OPERATION_CANCELLED'})
 await ready
 await f.svc.cancel({...f.common,candidateId:x.d.candidateId})
 release()
 await rejected
 await assert.rejects(start(),{code:'KC_WIKISKILL_CANDIDATE_UNAVAILABLE'})
})
