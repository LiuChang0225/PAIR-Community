// Native owner-only persistence preparation. A currently authorized source
// and genuine previous WikiSkill receipts are required. The Agent may propose
// patterns/index/log only; the stock evaluator alone generates the impact
// ledger bytes. This module does not publish, install or activate anything.
import * as fs from 'node:fs/promises'
import { join,relative,isAbsolute,sep } from 'node:path'
import { canonicalDir, confirmDir, ensureAuthorized, exclusiveWrite, fail, identifier, jsonBytes, sha256, wikiPath } from '../core/common.mjs'
import { canonicalDigest, readCanonicalTree } from '../core/kc-parity-vault.mjs'
import { evaluateLocalWikiSkill } from './kc-local-workflows.mjs'
const LEDGER='wiki/skill-impact.md'
const ROLES=['baseline','candidate','suite']
const dig=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const own=(o,k)=>Object.hasOwn(o,k)
const checkedDigest=x=>{if(!dig(x))fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID');return x}
const frozen=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(frozen);Object.freeze(x)}return x}
const exactKeys=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k))
const hashRecord=x=>sha256(jsonBytes(x))
async function authorizedChoice(callback,receipt,signal){
  await ensureAuthorized({signal})
  let cancel
  const abort=new Promise((_,reject)=>{cancel=()=>reject(Object.assign(new Error('OPERATION_CANCELLED'),{code:'OPERATION_CANCELLED'}));signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel()})
  try{return await Promise.race([Promise.resolve().then(()=>callback(structuredClone(receipt))),abort])===true}
  finally{signal.removeEventListener('abort',cancel)}
}
function sameJSON(a,b){return hashRecord(a)===hashRecord(b)}
function safeUtf8(bytes){
  let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')}
  if(!Buffer.from(text,'utf8').equals(bytes)||text.includes('\0'))fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  return text
}
function verifyOriginalChoice(proof,reportBytes){
  if(!proof||proof.kind!=='evaluation'||!['ACCEPTED','REJECTED'].includes(proof.decision)||
     proof.accepted!==(proof.decision==='ACCEPTED')||!Array.isArray(proof.inputs)||proof.inputs.length!==3||
     !Buffer.isBuffer(reportBytes)||sha256(reportBytes)!==proof.reportSha256)fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  let report;try{report=JSON.parse(safeUtf8(reportBytes))}catch{fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')}
  if(report.success!==true||report.decision!==proof.decision||report.accepted!==proof.accepted||
     !Array.isArray(report.case_results)||!Array.isArray(report.regressions))fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  const metrics=deterministicEvaluation(report)
  return {candidateId:proof.candidateId,originalReviewDigest:checkedDigest(proof.originalReviewDigest),reviewDigest:checkedDigest(proof.reviewDigest),reportSha256:checkedDigest(proof.reportSha256),
    diagnosisReviewDigest:proof.diagnosisReviewDigest===null?null:checkedDigest(proof.diagnosisReviewDigest),decision:proof.decision,accepted:proof.accepted,metrics,upstreamCommit:proof.upstreamCommit,
    inputDigests:ROLES.map((role,i)=>{const f=proof.inputs[i];if(f?.role!==role||!Number.isSafeInteger(f.bytes)||f.bytes<0)fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID');return {role,sha256:checkedDigest(f.sha256),bytes:f.bytes}})}
}
// Compare deterministic stock result fields, not time-dependent ledger path
// or temporary evaluation filenames. Do not replace the evaluator's verdict.
function deterministicEvaluation(report){
  return Object.fromEntries(['decision','accepted','valid_frontmatter','size_ok','utf8_bytes','max_bytes','frontmatter_errors','isolation_violations',
    'total_cases','baseline_passed','candidate_passed','regressions','case_results','diff_summary'].map(k=>[k,report[k]??null]))
}
function diagnosisReceipt(proof){
  if(!proof||proof.kind!=='diagnosis'||!identifier(proof.candidateId)||!Array.isArray(proof.inputs)||
    !proof.inputs.length||proof.inputs.length>2||proof.inputs[0]?.role!=='transcript'||proof.inputs[1]&&proof.inputs[1]?.role!=='errors'||
    !Array.isArray(proof.artifactDigests)||proof.artifactDigests.length!==2||!Number.isSafeInteger(proof.proposalCount)||proof.proposalCount<1)
    fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  const names=proof.artifactDigests.map(x=>x.name).sort()
  if(!sameJSON(names,['latest_proposals.json','latest_proposals.md']))fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  return {candidateId:proof.candidateId,reviewDigest:checkedDigest(proof.reviewDigest),originalReviewDigest:checkedDigest(proof.originalReviewDigest),
    reportSha256:checkedDigest(proof.reportSha256),proposalCount:proof.proposalCount,upstreamCommit:proof.upstreamCommit,
    inputDigests:proof.inputs.map(x=>({role:x.role,sha256:checkedDigest(x.sha256)})),
    artifactDigests:proof.artifactDigests.map(x=>({name:x.name,sha256:checkedDigest(x.sha256)}))}
}
function exactInputs(selected,choice){
  if(!exactKeys(selected,ROLES)||!ROLES.every(k=>own(selected,k)))fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  return ROLES.map((role,i)=>{
    const given=selected[role],expected=choice.inputDigests[i]
    if(!exactKeys(given,['bytes','sha256'])||!Buffer.isBuffer(given.bytes)||given.bytes.length!==expected.bytes||
       given.sha256!==expected.sha256||sha256(given.bytes)!==expected.sha256)fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
    return {role,bytes:Buffer.from(given.bytes),sha256:expected.sha256}
  })
}
function selectedProposals(proof,diagnosis){
  if(!exactKeys(proof,['selectedProposalIds','selectedProposalsSha256','instructionSha256'])||
     !Array.isArray(proof.selectedProposalIds)||!proof.selectedProposalIds.length||proof.selectedProposalIds.length>diagnosis.proposalCount||
     proof.selectedProposalIds.some(id=>typeof id!=='string'||!/^prop-[0-9]{3}-[a-z0-9-]{1,40}$/.test(id))||
     new Set(proof.selectedProposalIds).size!==proof.selectedProposalIds.length)
    fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  return {selectedProposalIds:[...proof.selectedProposalIds],selectedProposalsSha256:checkedDigest(proof.selectedProposalsSha256),
    instructionSha256:checkedDigest(proof.instructionSha256)}
}
function dossier(changes,proof,diagnosis,scan){
  if(!Array.isArray(changes)||!changes.length||!proof||proof.kind!=='native-agent'||
     !identifier(proof.proposalId)||proof.diagnosisReviewDigest!==diagnosis.reviewDigest)
    fail('KC_WIKISKILL_DOSSIER_REQUIRED')
  const seen=new Set()
  const checked=changes.map(c=>{
    if(!exactKeys(c,['path','markdown'])||typeof c.path!=='string'||typeof c.markdown!=='string'||!c.markdown.trim()||c.markdown.includes('\0')||
       !['index.md','log.md'].includes(c.path)&&!c.path.startsWith('wiki/patterns/'))fail('KC_WIKISKILL_DOSSIER_PATH_INVALID')
    if(c.path.startsWith('wiki/'))wikiPath(c.path)
    const key=c.path.normalize('NFC').toLowerCase()
    if(seen.has(key))fail('KC_WIKISKILL_DOSSIER_PATH_INVALID')
    seen.add(key)
    // Agent-authored proposal was explicitly derived from the safe diagnosis;
    // use the same qualified conservative native scanner before any persistent
    // draft is created. Human review is still mandatory; no scanner guarantee.
    if(scan(c.markdown)!==false)fail('KC_WIKISKILL_REDACTION_REQUIRED')
    return {path:c.path,markdown:c.markdown}
  })
  if(!checked.some(c=>c.path.startsWith('wiki/patterns/'))||!seen.has('index.md')||!seen.has('log.md'))
    fail('KC_WIKISKILL_DOSSIER_REQUIRED')
  const digest=hashRecord(checked)
  if(proof.changeDigest!==digest)fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  return {changes:checked,proposalId:proof.proposalId,changeDigest:digest}
}
async function complete(read){
  const parts=[];let offset=0,total,sha
  for(;;){
    const result=await read({offset,maxBytes:64*1024})
    if(result.encoding!=='base64'||typeof result.data!=='string'||result.offset!==offset)fail('KC_WORKFLOW_RESULT_INVALID')
    total??=result.totalBytes;sha??=result.sha256
    if(total!==result.totalBytes||sha!==result.sha256)fail('KC_WORKFLOW_RESULT_INVALID')
    const b=Buffer.from(result.data,'base64');parts.push(b);offset+=b.length
    if(result.nextOffset===null)break
    if(!b.length||result.nextOffset!==offset)fail('KC_WORKFLOW_RESULT_INVALID')
  }
  const bytes=Buffer.concat(parts)
  if(bytes.length!==total||sha256(bytes)!==sha)fail('KC_WORKFLOW_RESULT_INVALID')
  return {bytes,sha}
}
function ledgerBefore(tree){
  const row=tree.files.find(f=>f.path===LEDGER)
  if(!row)return {sha256:null,bytes:null}
  if(!Buffer.isBuffer(row.bytes)||sha256(row.bytes)!==row.sha)fail('KC_FILE_CHANGED')
  safeUtf8(row.bytes)
  return {sha256:row.sha,bytes:Buffer.from(row.bytes)}
}
function selectedSnapshot(input,tree){
  if(!identifier(input.expectedSnapshotId)||!dig(input.expectedSnapshotDigest)||canonicalDigest(tree)!==input.expectedSnapshotDigest)
    fail('KC_WIKISKILL_SOURCE_CHANGED')
  return {snapshotId:input.expectedSnapshotId,snapshotDigest:input.expectedSnapshotDigest}
}
export async function prepareWikiSkillPersistence(input){
  if(typeof input?.guard!=='function'||!input.signal||typeof input.verifyCurrentSource!=='function'||
     typeof input.verifyReceipts!=='function'||typeof input.authorizePersistence!=='function'||typeof input.scanner!=='function')
    fail('KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED')
  const opts={signal:input.signal,guard:input.guard}
  await ensureAuthorized(opts)
  const scan=input.scanner
  // Exactly the same qualification contract as the native selected-file
  // scanner. Never silently substitute a regex or claim complete DLP.
  if(scan('Synthetic engineering example.')!==false||scan('sk-'+'X'.repeat(24)+'0')!==true)fail('KC_WIKISKILL_SCANNER_UNAVAILABLE')
  const diagnosis=diagnosisReceipt(input.diagnosisProof),evaluation=verifyOriginalChoice(input.evaluationProof,input.evaluationReportBytes)
  if(!identifier(evaluation.candidateId)||diagnosis.reviewDigest!==evaluation.diagnosisReviewDigest||diagnosis.upstreamCommit!==evaluation.upstreamCommit)
    fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
  if(scan(safeUtf8(input.evaluationReportBytes))!==false)fail('KC_WIKISKILL_REDACTION_REQUIRED')
  const selected=exactInputs(input.selectedEvaluationInputs,evaluation)
  try{
  for(const f of selected)if(scan(safeUtf8(f.bytes))!==false)fail('KC_WIKISKILL_REDACTION_REQUIRED')
  const selection=selectedProposals(input.selectionProof,diagnosis)
  const authored=dossier(input.dossierChanges,input.dossierProof,diagnosis,scan)
  const dossierBinding={proposalId:authored.proposalId,changeDigest:authored.changeDigest,...selection}
  const source=await canonicalDir(input.vaultStageRoot),root=await canonicalDir(input.jobRoot)
  const rel=relative(source.path,root.path)
  if(rel===''||!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))fail('KC_WORKFLOW_ROOT_OVERLAP')
  const tree=await readCanonicalTree(source.path,opts),snapshot=selectedSnapshot(input,tree),prior=ledgerBefore(tree)
  const binding={kind:'wikiskill-persistence',...snapshot,diagnosis,evaluation,dossier:dossierBinding,beforeLedgerSha256:prior.sha256}
  const verify=async()=>{
    await ensureAuthorized(opts);await confirmDir(source)
    if(await input.verifyCurrentSource(structuredClone(snapshot))!==true)fail('KC_WIKISKILL_SOURCE_CHANGED')
    if(await input.verifyReceipts(structuredClone(binding))!==true)fail('KC_WIKISKILL_PERSISTENCE_PROOF_INVALID')
    await ensureAuthorized(opts)
  }
  await verify()
  // This confirms preparation of an exact current ledger/dossier proposal,
  // not authorization to publish or install. Core independently reviews it.
  if(!await authorizedChoice(input.authorizePersistence,binding,opts.signal))fail('KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED')
  await verify()
  await confirmDir(root)
  const stage=await canonicalDir(await fs.mkdtemp(join(root.path,'wk-persist-input-')))
  let workflow,disposed=false
  const dispose=async()=>{
    if(disposed)return;disposed=true
    try{await workflow?.dispose()}finally{
      for(const f of selected)f.bytes.fill(0)
      await confirmDir(root);await confirmDir(stage);await fs.rm(stage.path,{recursive:true,force:true})
    }
  }
  try{
    await fs.mkdir(join(stage.path,'wiki'),{mode:0o700})
    if(prior.bytes)await exclusiveWrite(join(stage.path,LEDGER),prior.bytes)
    const names=['baseline.md','candidate.md','suite.json']
    for(const [i,f] of selected.entries()){await ensureAuthorized(opts);await exclusiveWrite(join(stage.path,names[i]),f.bytes)}
    workflow=await evaluateLocalWikiSkill({kcRoot:input.kcRoot,pythonPath:input.pythonPath,jobRoot:root.path,stageRoot:stage.path,...opts,
      selection:{baselineSkill:names[0],candidateSkill:names[1],evalSuite:names[2],applyImpact:true,...(evaluation.metrics.max_bytes===null?{}:{maxBytes:evaluation.metrics.max_bytes})},
      authorizeEvaluation:async proof=>{
        await verify()
        return proof.applyImpact===true&&proof.inputDigests.length===3&&proof.inputDigests.every((x,i)=>x.path===names[i]&&x.sha256===selected[i].sha256)
      }})
    const original=await complete(args=>workflow.readOriginalResult({field:'report',...args}))
    const report=JSON.parse(safeUtf8(original.bytes))
    if(workflow.upstreamCommit!==evaluation.upstreamCommit||workflow.decision!==evaluation.decision||workflow.accepted!==evaluation.accepted||
      !sameJSON(deterministicEvaluation(report),evaluation.metrics))fail('KC_WIKISKILL_EVALUATION_CHANGED')
    if(workflow.changeCount!==1||workflow.changes.length!==1||workflow.changes[0].path!==LEDGER||
      workflow.changes[0].beforeSha!==prior.sha256||!dig(workflow.changes[0].afterSha))fail('KC_WIKISKILL_LEDGER_CHANGED')
    const verified=await workflow.verifyCandidate(),newLedger=await complete(o=>workflow.readChange({path:LEDGER,side:'after',...o}))
    if(newLedger.sha!==workflow.changes[0].afterSha||verified.reviewDigest!==workflow.reviewDigest)fail('KC_WIKISKILL_LEDGER_CHANGED')
    const markdown=safeUtf8(newLedger.bytes)
    if(scan(markdown)!==false)fail('KC_WIKISKILL_REDACTION_REQUIRED')
    const changes=frozen([...authored.changes,{path:LEDGER,markdown}])
    const changeDigests=changes.map(c=>{
      const before=tree.files.find(f=>f.path===c.path)
      return {path:c.path,beforeSha256:before?.sha??null,afterSha256:sha256(Buffer.from(c.markdown,'utf8'))}
    })
    const provenance=frozen({
      kind:'wikiskill-persistence',version:1,...snapshot,upstreamCommit:workflow.upstreamCommit,
      diagnosis:{reviewDigest:diagnosis.reviewDigest,originalReviewDigest:diagnosis.originalReviewDigest,reportSha256:diagnosis.reportSha256,
        inputDigests:diagnosis.inputDigests,artifactDigests:diagnosis.artifactDigests,proposalCount:diagnosis.proposalCount},
      evaluation:{reviewDigest:evaluation.reviewDigest,originalReviewDigest:evaluation.originalReviewDigest,reportSha256:evaluation.reportSha256,decision:evaluation.decision,
        inputDigests:evaluation.inputDigests,baselinePassed:evaluation.metrics.baseline_passed,candidatePassed:evaluation.metrics.candidate_passed,totalCases:evaluation.metrics.total_cases,
        originalRecheckReviewDigest:workflow.reviewDigest,originalRecheckReportSha256:original.sha},
      dossier:dossierBinding,
      ledger:{path:LEDGER,beforeSha256:prior.sha256,afterSha256:newLedger.sha},
      changeDigests,activated:false
    })
    const proposalDigest=hashRecord(provenance)
    async function verifyCandidate(){
      if(disposed)fail('KC_WORKFLOW_CLOSED')
      await verify()
      const live=await readCanonicalTree(source.path,opts)
      if(canonicalDigest(live)!==snapshot.snapshotDigest||ledgerBefore(live).sha256!==prior.sha256)fail('KC_WIKISKILL_SOURCE_CHANGED')
      const current=await workflow.verifyCandidate()
      if(current.reviewDigest!==workflow.reviewDigest||current.destinationAfterDigest!==verified.destinationAfterDigest||
         proposalDigest!==hashRecord(provenance))fail('KC_WIKISKILL_LEDGER_CHANGED')
      for(const [i,c] of changes.entries())if(sha256(Buffer.from(c.markdown,'utf8'))!==changeDigests[i].afterSha256)fail('KC_FILE_CHANGED')
      await ensureAuthorized(opts)
      return {kind:'wikiskill-persistence',expectedSnapshotId:snapshot.snapshotId,expectedSnapshotDigest:snapshot.snapshotDigest,proposalDigest,changes,provenance,published:false,activated:false}
    }
    await verifyCandidate()
    return {kind:'wikiskill-persistence',status:'review-required',published:false,activated:false,
      expectedSnapshotId:snapshot.snapshotId,expectedSnapshotDigest:snapshot.snapshotDigest,proposalDigest,changes,provenance,verifyCandidate,dispose}
  }catch(e){await dispose();throw e}
  }catch(e){for(const f of selected)f.bytes.fill(0);throw e}
}
