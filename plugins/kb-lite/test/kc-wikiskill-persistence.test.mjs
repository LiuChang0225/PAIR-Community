import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { canonicalDigest,readCanonicalTree } from '../core/kc-parity-vault.mjs'
import { jsonBytes } from '../core/common.mjs'
import { runOriginalKc } from '../runtime/kc-original-runner.mjs'
import { loadQualifiedNativeMaskScanner } from '../host/native-mask-scanner.mjs'
import { createNativeWikiSkill } from '../host/kc-wikiskill-native.mjs'
import { prepareWikiSkillPersistence } from '../host/kc-wikiskill-persistence.mjs'
const kcRoot=fileURLToPath(new URL('../vendor/knowledge-compiler/',import.meta.url))
const pythonPath=process.env.PAIR_KC_PYTHON,prefix=process.env.PAIR_LITE_NATIVE_PREFIX,skip=!pythonPath||!prefix
const sha=b=>createHash('sha256').update(b).digest('hex')
const trace=Buffer.from([
 {type:'ACTION',status:'ERROR',content:'Synthetic fixture timed out.'},
 {type:'ACTION',status:'ERROR',content:'Synthetic fixture timed out.'},
 {type:'USER_INPUT',source:'USER_EXPLICIT',content:'No, please preserve previous calibration instead.'}
].map(x=>JSON.stringify(x)).join('\n')+'\n')
const baseline=Buffer.from('---\nname: synthetic-calibration\ndescription: Review fixture.\n---\nAllow nominal timing.\n')
const good=Buffer.concat([baseline,Buffer.from('Review the variant.\n')])
const bad=Buffer.from(baseline.toString().replace('nominal timing','partial readings'))
const suite=Buffer.from(JSON.stringify({cases:[{id:'previous',required_patterns:['nominal timing']},{id:'new',required_patterns:['Review the variant.']}]}))
const LEDGER='wiki/skill-impact.md'
async function allPages(fn){
 const parts=[];let off=0
 for(;;){const p=await fn({offset:off,maxBytes:64*1024});parts.push(Buffer.from(p.data,'base64'));if(p.nextOffset===null)break;off=p.nextOffset}
 return Buffer.concat(parts)
}
async function fixture(t,withPrevious=true){
 const root=await fs.realpath(await fs.mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT??tmpdir(),'wk-persist-')))
 const vault=join(root,'vault'),jobs=join(root,'jobs'),native=join(root,'native')
 for(const p of [vault,jobs,native])await fs.mkdir(p,{mode:0o700})
 const scanner=await loadQualifiedNativeMaskScanner(prefix);assert.equal(typeof scanner,'function')
 const ac=new AbortController(),scope='synthetic-native-task',ctrl={allowed:true,current:true,receipts:true,approve:true}
 const guard=()=>ctrl.allowed,taskSignal=ac.signal
 const svc=createNativeWikiSkill({kcRoot,pythonPath,jobRoot:native,signal:ac.signal,scanner})
 const disposers=[]
 t.after(async()=>{for(const d of disposers.reverse())await d();await svc.close();await fs.rm(root,{recursive:true,force:true})})
 const init=await runOriginalKc({kcRoot,pythonPath,stageRoot:vault,command:'vault-init',grant:{writeStage:true}});assert.equal(init.ok,true)
 if(withPrevious)await fs.writeFile(join(vault,LEDGER),'# Skill Impact\n\n## [2026-11-01] Accepted | prior-synthetic\n- Existing prior record preserved.\n\n')
 else await fs.rm(join(vault,LEDGER),{force:true})
 const before=await fs.readFile(join(vault,LEDGER)).catch(e=>{if(e.code==='ENOENT')return null;throw e})
 const tree=await readCanonicalTree(vault),digest=canonicalDigest(tree)
 const sourceExpected={snapshotId:'snap-fixture',snapshotDigest:digest}
 const common={scope,taskSignal,guard}
 const upload=(role,fileName,bytes)=>svc.selectFile({...common,role,fileName,bytes,confirmedRedacted:true,authorizeSelection:()=>true})
 const selected=await upload('transcript','redacted.jsonl',trace)
 const diagnosis=await svc.diagnose({...common,transcriptId:selected.selectionId,authorizeDiagnosis:()=>true})
 const diagnosisReport=JSON.parse((await allPages(p=>svc.readReport({...common,candidateId:diagnosis.candidateId,...p}))).toString())
 const selectedProposalIds=[diagnosisReport.proposals[0].proposal_id]
 const b=await upload('baseline','baseline.md',baseline),s=await upload('suite','suite.json',suite)
 const pattern='---\ntitle: "Pattern: Synthetic timeout"\ntype: concept\ntags: [skill-evolution/pattern]\nstatus: stable\n---\n\n# Observed Failure Trace\n\nSynthetic fixture timed out.\n\n# Root Cause\n\nUncertain calibration timing.\n\n# Corrective Strategy\n\nRetain verified timing.\n'
 const dossierChanges=[{path:'wiki/patterns/synthetic-timeout.md',markdown:pattern},
   {path:'index.md',markdown:(await fs.readFile(join(vault,'index.md'),'utf8'))+'\n- [[wiki/patterns/synthetic-timeout]]\n'},
   {path:'log.md',markdown:'## 2026-12-26\n\n- **evolve** | synthetic calibration: reviewed proposal.\n\n'+await fs.readFile(join(vault,'log.md'),'utf8')}]
 const dossierProof={kind:'native-agent',proposalId:'synthetic-agent-proposal',diagnosisReviewDigest:diagnosis.reviewDigest,changeDigest:sha(jsonBytes(dossierChanges))}
 async function make(variant,more={}){
   const c=await upload('candidate',variant===good?'good.md':'bad.md',variant)
   const evaluation=await svc.evaluate({...common,baselineId:b.selectionId,candidateId:c.selectionId,suiteId:s.selectionId,diagnosisId:diagnosis.candidateId,authorizeEvaluation:()=>true})
   const lease=await svc.preparePersistenceInputs({...common,diagnosisId:diagnosis.candidateId,evaluationId:evaluation.candidateId,
     expectedDiagnosisDigest:diagnosis.reviewDigest,expectedEvaluationDigest:evaluation.reviewDigest,selectedProposalIds,authorizePersistence:()=>true})
   const privateInputs=await lease.recheck()
   const params={kcRoot,pythonPath,jobRoot:jobs,vaultStageRoot:vault,expectedSnapshotId:sourceExpected.snapshotId,expectedSnapshotDigest:digest,
     ...privateInputs,dossierChanges,dossierProof,
     signal:ac.signal,guard,scanner,verifyCurrentSource:proof=>ctrl.current&&JSON.stringify(proof)===JSON.stringify(sourceExpected),
     verifyReceipts:async proof=>ctrl.receipts&&proof.dossier.proposalId===dossierProof.proposalId&&await privateInputs.verifyReceipts(proof),
     authorizePersistence:proof=>ctrl.approve&&proof.beforeLedgerSha256===(before?sha(before):null)}
   disposers.push(async()=>{privateInputs.evaluationReportBytes.fill(0);for(const f of Object.values(privateInputs.selectedEvaluationInputs))f.bytes.fill(0)})
   return {params:{...params,...more},evaluation}
 }
 async function prepare(params){const r=await prepareWikiSkillPersistence(params);disposers.push(r.dispose);return r}
 return {root,vault,jobs,svc,ctrl,make,prepare,digest,before,diagnosis,dossierChanges,dossierProof}
}
test('actual prior current ledger + native selected WikiSkill diagnosis/eval: actual original Accepted append preserves older bytes, synthetic Agent dossier/index/log only private candidate, exact durable-sealable provenance', {skip,timeout:90000},async t=>{
 const f=await fixture(t),{params,evaluation}=await f.make(good)
 assert.equal(evaluation.decision,'ACCEPTED')
 const r=await f.prepare(params)
 assert.equal(r.status,'review-required');assert.equal(r.activated,false);assert.equal(r.published,false)
 assert.equal(r.provenance.evaluation.decision,'ACCEPTED');assert.equal(r.provenance.evaluation.candidatePassed,2)
 assert.equal(r.provenance.ledger.beforeSha256,sha(f.before))
 assert.equal(r.provenance.diagnosis.reviewDigest,f.diagnosis.reviewDigest)
 assert.equal(r.provenance.dossier.changeDigest,f.dossierProof.changeDigest)
 for(const k of ['selectedProposalIds','selectedProposalsSha256','instructionSha256'])assert.deepEqual(r.provenance.dossier[k],params.selectionProof[k])
 const ledger=r.changes.find(c=>c.path===LEDGER).markdown
 assert.match(ledger,/Existing prior record preserved/);assert.match(ledger,/Accepted.*synthetic-calibration/);assert.match(ledger,/Baseline Pass Rate.*1\/2/);assert.match(ledger,/Candidate Pass Rate.*2\/2/)
 assert.equal(sha(Buffer.from(ledger)),r.provenance.ledger.afterSha256)
 assert.equal(r.proposalDigest,sha(jsonBytes(r.provenance)))
 assert.deepEqual(await fs.readFile(join(f.vault,LEDGER)),f.before)
 assert.equal(canonicalDigest(await readCanonicalTree(f.vault)),f.digest)
 assert.ok(!JSON.stringify(r.provenance).includes(trace.toString()))
 assert.ok(!r.changes.some(c=>c.path.startsWith('raw/')))
 const verified=await r.verifyCandidate();assert.equal(verified.proposalDigest,r.proposalDigest);assert.deepEqual(verified.changes,r.changes)
 // Same source snapshot guard must reject a changed prior ledger, even if
 // the detached original evaluator candidate itself has not changed.
 await fs.appendFile(join(f.vault,LEDGER),'\nLater synthetic external edit.\n')
 await assert.rejects(r.verifyCandidate(),{code:'KC_WIKISKILL_SOURCE_CHANGED'})
 await r.dispose();assert.deepEqual(await fs.readdir(f.jobs),[])
})
test('actual original REJECTED decision still generates precise append-only impact ledger proposal, absent-ledger starter and no activation', {skip,timeout:90000},async t=>{
 const f=await fixture(t,false),{params,evaluation}=await f.make(bad)
 assert.equal(evaluation.decision,'REJECTED')
 const r=await f.prepare(params)
 const ledger=r.changes.find(c=>c.path===LEDGER).markdown
 assert.match(ledger,/Rejected.*synthetic-calibration/);assert.match(ledger,/Regressed Cases.*previous/)
 assert.equal(r.provenance.evaluation.decision,'REJECTED');assert.equal(r.provenance.ledger.beforeSha256,null)
 assert.equal(r.activated,false);assert.equal(r.published,false)
 await assert.rejects(fs.access(join(f.vault,LEDGER)))
 assert.equal(canonicalDigest(await readCanonicalTree(f.vault)),f.digest)
 await r.verifyCandidate()
})
test('decline prep, stale snapshot/receipt, wrong original prior proof, unauthorized Agent ledger or raw edit, exact selected input mismatch and revoke all refuse without touching source', {skip,timeout:90000},async t=>{
 const f=await fixture(t),{params}=await f.make(good)
 f.ctrl.approve=false
 await assert.rejects(f.prepare(params),{code:'KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED'})
 f.ctrl.approve=true
 await assert.rejects(f.prepare({...params,selectionProof:undefined}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 await assert.rejects(f.prepare({...params,selectionProof:{...params.selectionProof,selectedProposalIds:['prop-999-not-selected']}}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 for(const k of ['selectedProposalsSha256','instructionSha256'])await assert.rejects(f.prepare({...params,selectionProof:{...params.selectionProof,[k]:'0'.repeat(64)}}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 f.ctrl.receipts=false
 await assert.rejects(f.prepare(params),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 f.ctrl.receipts=true;f.ctrl.current=false
 await assert.rejects(f.prepare(params),{code:'KC_WIKISKILL_SOURCE_CHANGED'})
 f.ctrl.current=true
 await assert.rejects(f.prepare({...params,selectedEvaluationInputs:{...params.selectedEvaluationInputs,candidate:{bytes:bad,sha256:sha(bad)}}}),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 const attacked=[...f.dossierChanges,{path:LEDGER,markdown:'Fabricated ledger'}]
 await assert.rejects(f.prepare({...params,dossierChanges:attacked,dossierProof:{...f.dossierProof,changeDigest:sha(jsonBytes(attacked))}}),{code:'KC_WIKISKILL_DOSSIER_PATH_INVALID'})
 const raw=[...f.dossierChanges,{path:'raw/trace.jsonl',markdown:'Invalid raw data'}]
 await assert.rejects(f.prepare({...params,dossierChanges:raw,dossierProof:{...f.dossierProof,changeDigest:sha(jsonBytes(raw))}}),{code:'KC_WIKISKILL_DOSSIER_PATH_INVALID'})
 await assert.rejects(f.prepare({...params,jobRoot:f.vault}),{code:'KC_WORKFLOW_ROOT_OVERLAP'})
 const r=await f.prepare(params);f.ctrl.allowed=false
 await assert.rejects(r.verifyCandidate(),{code:'SCOPE_REVOKED'})
 assert.equal(canonicalDigest(await readCanonicalTree(f.vault)),f.digest)
 assert.deepEqual(await fs.readFile(join(f.vault,LEDGER)),f.before)
 await r.dispose();assert.deepEqual(await fs.readdir(f.jobs),[])
})

test('original rejected candidate updates an existing ledger without erasing earlier acceptance; forged prior evaluation result fails actual upstream recheck', {skip,timeout:90000},async t=>{
 const f=await fixture(t),{params}=await f.make(bad)
 const r=await f.prepare(params),ledger=r.changes.find(c=>c.path===LEDGER).markdown
 assert.match(ledger,/Existing prior record preserved/);assert.match(ledger,/Rejected.*synthetic-calibration/)
 assert.equal(r.provenance.ledger.beforeSha256,sha(f.before))
 const forged=JSON.parse(params.evaluationReportBytes.toString('utf8'))
 forged.decision='ACCEPTED';forged.accepted=true;forged.candidate_passed=2;forged.regressions=[]
 const fakeBytes=Buffer.from(JSON.stringify(forged))
 const forgedParams={...params,evaluationReportBytes:fakeBytes,evaluationProof:{...params.evaluationProof,decision:'ACCEPTED',accepted:true,reportSha256:sha(fakeBytes)}}
 // The actual selected-proposal lease rejects changed evaluator receipts.
 await assert.rejects(f.prepare(forgedParams),{code:'KC_WIKISKILL_PERSISTENCE_PROOF_INVALID'})
 // Even an isolated permissive mocked verifier cannot change the stock verdict.
 await assert.rejects(f.prepare({...forgedParams,verifyReceipts:()=>true}),{code:'KC_WIKISKILL_EVALUATION_CHANGED'})
 assert.deepEqual(await fs.readFile(join(f.vault,LEDGER)),f.before)
 await r.dispose();assert.deepEqual(await fs.readdir(f.jobs),[])
})
