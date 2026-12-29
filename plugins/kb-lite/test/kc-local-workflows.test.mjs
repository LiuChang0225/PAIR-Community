import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { inspectOriginalKc,runOriginalKc } from '../runtime/kc-original-runner.mjs'
import { canonicalDigest,readCanonicalTree } from '../core/kc-parity-vault.mjs'
import { prepareLocalPatternWorkflow, auditLocalPatternWorkflow, analyzeLocalWikiSkillTrace,evaluateLocalWikiSkill, describeKcLocalWorkflows } from '../host/kc-local-workflows.mjs'
const kcRoot=fileURLToPath(new URL('../vendor/knowledge-compiler/',import.meta.url))
const pythonPath=process.env.PAIR_KC_PYTHON
const sha=b=>createHash('sha256').update(b).digest('hex')
const digest=async root=>canonicalDigest(await readCanonicalTree(root))
const note=(name,body)=>'---\ntitle: "'+name+'"\ntype: concept\ndescription: Synthetic local calibration pattern.\nupdated: 2026-12-26\nsources: ["https://example.invalid/reference"]\n---\n\n# '+name+'\n\n'+body+'\n'
async function fixture(t){
  const root=await fs.realpath(await fs.mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT??tmpdir(),'kc-workflow-')))
  const receipts=[];t.after(async()=>{for(const r of receipts.reverse())await r.dispose();await fs.rm(root,{recursive:true,force:true})})
  const vault=join(root,'vault'),shared=join(root,'shared'),jobRoot=join(root,'jobs')
  for(const p of [vault,shared,jobRoot])await fs.mkdir(p,{mode:0o700})
  const ac=new AbortController(),control={authorized:true},input={kcRoot,pythonPath,jobRoot,signal:ac.signal,guard:()=>control.authorized}
  const run=(command,options,grant)=>runOriginalKc({kcRoot,pythonPath,stageRoot:vault,sharedStageRoot:shared,command,options,grant})
  assert.equal((await run('vault-init',{}, {writeStage:true,shared:true})).ok,true)
  assert.equal((await run('vault-sync-patterns',{operation:'init-repo'},{shared:true,writeSharedStage:true})).ok,true)
  return {root,vault,shared,jobRoot,input,ac,control,run,receipts}
}
async function readPages(fn,maxBytes=7){
  let offset=0,parts=[]
  for(;;){const row=await fn({offset,maxBytes});parts.push(Buffer.from(row.data,'base64'));if(row.nextOffset===null)break;assert.ok(row.nextOffset>offset);offset=row.nextOffset}
  return Buffer.concat(parts)
}
test('actual original sanitized share then pull in fresh private projections, no destination writes: review exact full Markdown/hash, reject stale source or revoked grant', {skip:!pythonPath,timeout:90000},async t=>{
  const f=await fixture(t)
  const path='wiki/concepts/method.md'
  const local=note('Method','Synthetic enterprise example: [[wiki/entities/AcmeCorp]] and /Users/fixture/project/report.md. Calibrate 2.35 mm.')
  await fs.writeFile(join(f.vault,path),local)
  await fs.writeFile(join(f.vault,'wiki/concepts/private.md'),note('Private','A synthetic base salary budget.'))
  const one='wiki/patterns/shared-method.md'
  await fs.writeFile(join(f.shared,one),note('Shared method','A synthetic shared alignment concept.'))
  const a=await digest(f.vault),b=await digest(f.shared)
  const audit=await auditLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault});f.receipts.push(audit)
  assert.ok(audit.report.scrub_needed.some(item=>item.file===path));assert.ok(audit.report.blocked.some(item=>item.file==='wiki/concepts/private.md'))
  const report=await readPages(args=>audit.readReport(args),1024);assert.equal(sha(report),audit.reportSha256)
  await audit.dispose()
  const direct=await runOriginalKc({...f.input,stageRoot:f.vault,sharedStageRoot:f.shared,command:'vault-sync-patterns',options:{operation:'share',file:path,mode:'plan'},grant:{shared:true},structured:true});assert.equal(direct.ok,true,JSON.stringify(direct.data));
  const share=await prepareLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault,sharedStageRoot:f.shared,operation:{kind:'share',file:path}})
  f.receipts.push(share)
  assert.equal(share.published,false);assert.equal(share.status,'review-required')
  assert.equal(share.plan.dry_run,true);assert.equal(share.applied.dry_run,false);assert.equal(share.applied.shared_count,1)
  assert.ok(share.applied.shared[0].scrub_notes.length>0)
  assert.equal(await digest(f.vault),a);assert.equal(await digest(f.shared),b)
  await assert.rejects(fs.access(join(f.shared,path)))
  const manifest=await share.readManifest({limit:1});assert.ok(manifest.total>=3&&manifest.nextOffset===1)
  const exact=await readPages(args=>share.readChange({path,side:'after',...args}))
  assert.equal(exact.toString(),await fs.readFile(join(share.candidateRoot,path),'utf8'))
  assert.doesNotMatch(exact.toString(),/AcmeCorp|\/Users\/fixture/)
  assert.match(exact.toString(),/2\.35 mm/)
  assert.equal(sha(exact),share.changes.find(x=>x.path===path).afterSha)
  assert.equal((await share.verifyCandidate()).reviewDigest,share.reviewDigest)
  // A blocked original share must not create a reviewable published candidate.
  await assert.rejects(prepareLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault,sharedStageRoot:f.shared,operation:{kind:'share',file:'wiki/concepts/private.md'}}),{code:'KC_SHARE_BLOCKED'})
  assert.equal(await digest(f.shared),b)
  // Pull uses the true stock newer/overwrite semantics on a new private vault copy.
  const pull=await prepareLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault,sharedStageRoot:f.shared,operation:{kind:'pull'}})
  f.receipts.push(pull)
  assert.deepEqual(pull.plan.pulled_files,[one])
  assert.equal(pull.applied.pulled_count,1)
  assert.equal(await fs.readFile(join(pull.candidateRoot,one),'utf8'),await fs.readFile(join(f.shared,one),'utf8'))
  assert.equal(await digest(f.vault),a);assert.equal(await digest(f.shared),b)
  await fs.appendFile(join(f.shared,one),'\nSynthetic later revision.\n')
  await assert.rejects(pull.verifyCandidate(),{code:'KC_FILE_CHANGED'})
  f.control.authorized=false
  await assert.rejects(share.readChange({path,side:'after'}),{code:'SCOPE_REVOKED'})
  assert.equal((await fs.readdir(f.jobRoot)).length,2) // two private receipts only
  await share.dispose();await pull.dispose();assert.deepEqual(await fs.readdir(f.jobRoot),[])
})
test('explicit all-clean original selection, old local note precedence, no network or path bypass', {skip:!pythonPath,timeout:90000},async t=>{
  const f=await fixture(t)
  const path='wiki/concepts/one.md'
  await fs.writeFile(join(f.vault,path),note('One','A clean synthetic pattern.'))
  await fs.writeFile(join(f.vault,'wiki/concepts/private.md'),note('Private','A synthetic base salary budget.'))
  const share=await prepareLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault,sharedStageRoot:f.shared,operation:{kind:'share',allClean:true}})
  f.receipts.push(share)
  assert.ok(share.applied.shared.some(r=>r.source===path))
  assert.ok(!share.applied.shared.some(r=>r.source.endsWith('private.md')))
  await fs.writeFile(join(f.shared,path),note('One','Different older shared note.').replace('2026-12-26','2026-12-25'))
  const pull=await prepareLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault,sharedStageRoot:f.shared,operation:{kind:'pull'}})
  f.receipts.push(pull)
  assert.equal(pull.applied.pulled_count,0);assert.equal(pull.applied.skipped_count,1)
  const overwrite=await prepareLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault,sharedStageRoot:f.shared,operation:{kind:'pull',overwrite:true}})
  f.receipts.push(overwrite)
  assert.equal(overwrite.applied.pulled_count,1)
  assert.match(await fs.readFile(join(overwrite.candidateRoot,path),'utf8'),/Different older shared note/)
  await assert.rejects(prepareLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault,sharedStageRoot:f.vault,operation:{kind:'pull'}}),{code:'KC_WORKFLOW_ROOT_OVERLAP'})
  await assert.rejects(prepareLocalPatternWorkflow({...f.input,vaultStageRoot:f.vault,sharedStageRoot:f.shared,operation:{kind:'share',file:path,openPR:true}}),{code:'KC_WORKFLOW_OPERATION_INVALID'})
  await assert.rejects(f.run('vault-sync-patterns',{operation:'share',file:path,openPR:true},{shared:true}),{code:'KC_EXPLICIT_OPT_IN_REQUIRED'})
})
test('actual original WikiSkill selected-redacted trace proposals outside any vault + positive/rejected evaluator private ledger, exact inputs and no activation', {skip:!pythonPath,timeout:90000},async t=>{
  const f=await fixture(t)
  const transcript=Buffer.from([
    {type:'ACTION',status:'ERROR',content:'Synthetic tool timed out on fixture alpha.'},
    {type:'ACTION',status:'ERROR',content:'Synthetic tool timed out on fixture alpha.'},
    {type:'USER_INPUT',source:'USER_EXPLICIT',content:'No, please preserve the previous timing instead.'}
  ].map(x=>JSON.stringify(x)).join('\n')+'\n')
  const chosen={transcript,sha256:sha(transcript)}
  let checked=0
  const verifyRedacted=selection=>{checked++;return sha(selection.transcript)===chosen.sha256}
  await assert.rejects(analyzeLocalWikiSkillTrace({...f.input,selection:chosen,verifyRedacted:()=>false}),{code:'KC_TRACE_REDACTION_REQUIRED'})
  await assert.rejects(analyzeLocalWikiSkillTrace({...f.input,selection:{...chosen,sha256:'mismatch'},verifyRedacted}),{code:'KC_TRACE_SELECTION_CHANGED'})
  const diagnosis=await analyzeLocalWikiSkillTrace({...f.input,selection:chosen,verifyRedacted})
  f.receipts.push(diagnosis)
  assert.equal(checked,1);assert.equal(diagnosis.activated,false);assert.equal(diagnosis.published,false)
  assert.equal(diagnosis.reportSummary.toolErrors,2);assert.ok(diagnosis.proposalCount>0)
  const report=JSON.parse((await readPages(args=>diagnosis.readReport(args),1024)).toString())
  assert.equal(report.transcript_file,'<selected-trace>/selected.jsonl');assert.equal(report.proposal_file,'latest_proposals.json')
  assert.ok(!JSON.stringify(report).includes(f.root));assert.equal(report.proposals.length,diagnosis.proposalCount)
  const rawProposal=await readPages(args=>diagnosis.readOriginalArtifact('latest_proposals.json',args),1024)
  const pinned=diagnosis.artifactDigests.find(a=>a.name==='latest_proposals.json')
  assert.equal(sha(rawProposal),pinned.sha256)
  assert.deepEqual(JSON.parse(rawProposal.toString()).proposals,report.proposals)
  const base='---\nname: measure-fixture\ndescription: Measure synthetic fixture.\n---\nAllow nominal timing.\n'
  await fs.writeFile(join(f.vault,'base.md'),base)
  await fs.writeFile(join(f.vault,'better.md'),base+'Review the variant.\n')
  await fs.writeFile(join(f.vault,'worse.md'),base.replace('nominal timing','partial readings'))
  await fs.writeFile(join(f.vault,'suite.json'),JSON.stringify({cases:[{id:'previous',required_patterns:['nominal timing']},{id:'new',required_patterns:['Review the variant.']}]}))
  const before=await digest(f.vault)
  const selection={baselineSkill:'base.md',candidateSkill:'better.md',evalSuite:'suite.json',applyImpact:true}
  await assert.rejects(evaluateLocalWikiSkill({...f.input,stageRoot:f.vault,selection,authorizeEvaluation:()=>false}),{code:'KC_WIKISKILL_EVALUATION_GRANT_REQUIRED'})
  const authorizeEvaluation=receipt=>receipt.inputDigests.length===3&&receipt.inputDigests.every(x=>typeof x.sha256==='string')
  const good=await evaluateLocalWikiSkill({...f.input,stageRoot:f.vault,selection,authorizeEvaluation})
  f.receipts.push(good)
  assert.equal(good.decision,'ACCEPTED');assert.equal(good.activated,false);assert.equal(good.report.candidate_passed,2)
  assert.deepEqual(good.changes.map(c=>c.path),['wiki/skill-impact.md'])
  assert.equal(await digest(f.vault),before)
  const complete=await readPages(args=>good.readSelectedInput({path:'better.md',...args}))
  assert.equal(sha(complete),good.inputDigests.find(x=>x.path==='better.md').sha256)
  const bad=await evaluateLocalWikiSkill({...f.input,stageRoot:f.vault,selection:{...selection,candidateSkill:'worse.md',applyImpact:false},authorizeEvaluation})
  f.receipts.push(bad)
  assert.equal(bad.decision,'REJECTED');assert.equal(bad.exitCode,1);assert.deepEqual(bad.report.regressions,['previous']);assert.equal(bad.changeCount,0);assert.equal(bad.activated,false)
  assert.equal(await digest(f.vault),before)
  await fs.appendFile(join(good.candidateRoot,'wiki/skill-impact.md'),'\ntampered')
  await assert.rejects(good.verifyCandidate(),{code:'KC_FILE_CHANGED'})
  f.ac.abort()
  await assert.rejects(diagnosis.readReport(),{code:'OPERATION_CANCELLED'})
})
test('a large genuine original evaluation result is fully reviewable through bounded pages, not silently truncated', {skip:!pythonPath,timeout:90000},async t=>{
  const f=await fixture(t)
  const note='---\nname: measure-fixture\ndescription: Measure synthetic fixture.\n---\nAllow nominal timing.\n'
  await fs.writeFile(join(f.vault,'base.md'),note)
  await fs.writeFile(join(f.vault,'candidate.md'),note+'Review the variant.\n')
  const cases=Array.from({length:800},(_,i)=>({id:'case-'+i,required_patterns:['nominal timing']}))
  await fs.writeFile(join(f.vault,'suite.json'),JSON.stringify({cases}))
  const e=await evaluateLocalWikiSkill({...f.input,stageRoot:f.vault,selection:{baselineSkill:'base.md',candidateSkill:'candidate.md',evalSuite:'suite.json'},authorizeEvaluation:()=>true})
  f.receipts.push(e);assert.equal(e.reportComplete,false);assert.equal(e.report,null)
  const bytes=await readPages(args=>e.readOriginalResult({field:'report',...args}),8192)
  assert.equal(sha(bytes),e.reportSha256);assert.equal(bytes.length,e.reportBytes)
  const restored=JSON.parse(bytes.toString('utf8'));assert.equal(restored.case_results.length,800);assert.equal(restored.candidate_passed,800)
  assert.equal(e.activated,false);assert.equal(e.published,false)
})
test('all optional original workflows stay discoverable but not enabled by this local adapter',async()=>{
  const info=await describeKcLocalWorkflows({kcRoot})
  assert.equal(info.upstreamCommit,(await inspectOriginalKc({kcRoot})).commit)
  assert.ok(info.optional.some(x=>x.feature==='remoteCloudRun'))
  assert.ok(info.optional.some(x=>x.feature==='persistentHooks'))
  assert.ok(info.optional.every(x=>x.enabled===false))
})
