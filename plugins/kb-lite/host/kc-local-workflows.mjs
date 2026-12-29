// Trusted native owner adapter. Product composition supplies private staging,
// an exact active grant and a current-authority guard. Never expose directly
// as generic paths/argv to HTTP or an Agent. No approval or publication here.
import * as fs from 'node:fs/promises'
import { join, relative, isAbsolute, sep } from 'node:path'
import { canonicalDir, confirmDir, ensureAuthorized, exclusiveWrite, fail, jsonBytes, secureRead, sha256 } from '../core/common.mjs'
import { readCanonicalTree, writeCanonicalTree, canonicalDigest, canonicalChanges, unchangedRaw } from '../core/kc-parity-vault.mjs'
import { inspectOriginalKc, runOriginalKc } from '../runtime/kc-original-runner.mjs'
const own=(o,k)=>Object.hasOwn(o,k)
const allowed=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k))
const inside=(a,b)=>{const d=relative(a,b);return d===''||(!isAbsolute(d)&&d!=='..'&&!d.startsWith('..'+sep))}
const separated=(a,b)=>{if(inside(a,b)||inside(b,a))fail('KC_WORKFLOW_ROOT_OVERLAP')}
const page=(offset=0,max=128,cap=128)=>{
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(max)||max<1||max>cap)fail('KC_REVIEW_PAGE_INVALID')
  return {offset,max}
}
const metadata=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!['before','after'].includes(k)))
const normalized=(v,replacements)=>typeof v==='string'?replacements.reduce((s,[a,b])=>s.replaceAll(a,b),v):
  Array.isArray(v)?v.map(item=>normalized(item,replacements)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,item])=>[normalized(k,replacements),normalized(item,replacements)])):v
const jsonData=async r=>{
  if(r.data!==null&&r.data!==undefined)return r.data
  // Original output is never silently cut off at the bridge inline budget.
  // All output stays inside the owner operation; consumers page review rows.
  if(r.stdout!==null&&r.stdout!==undefined)try{return JSON.parse(r.stdout)}catch{fail('KC_WORKFLOW_RESULT_INVALID')}
  if(!r.openOutput)fail('KC_WORKFLOW_RESULT_INVALID')
  const chunks=[];for await(const b of r.openOutput())chunks.push(b)
  const b=Buffer.concat(chunks);if(b.length!==r.stdoutBytes)fail('KC_WORKFLOW_RESULT_INVALID')
  try{return JSON.parse(b.toString('utf8'))}catch{fail('KC_WORKFLOW_RESULT_INVALID')}
}
async function actual(input,stageRoot,command,options,grant,extra={}){
  await ensureAuthorized(input)
  const result=await runOriginalKc({kcRoot:input.kcRoot,pythonPath:input.pythonPath,stageRoot,command,options,grant,signal:input.signal,...extra})
  try {
    const data=await jsonData(result);await ensureAuthorized(input)
    return {exitCode:result.exitCode,ok:result.ok,upstreamCommit:result.upstreamCommit,data}
  }finally{await result.dispose?.()}
}
async function session(input,roots){
  if(typeof input.guard!=='function'||!input.signal||typeof input.signal.throwIfAborted!=='function')fail('KC_WORKFLOW_GRANT_REQUIRED')
  await ensureAuthorized(input)
  const parent=await canonicalDir(input.jobRoot)
  const pins=await Promise.all(roots.map(p=>canonicalDir(p)))
  for(const p of pins)if(inside(p.path,parent.path))fail('KC_WORKFLOW_ROOT_OVERLAP')
  for(let i=0;i<pins.length;i++)for(let j=i+1;j<pins.length;j++)separated(pins[i].path,pins[j].path)
  const source=await inspectOriginalKc({kcRoot:input.kcRoot,signal:input.signal})
  await confirmDir(parent);await ensureAuthorized(input)
  const work=await canonicalDir(await fs.mkdtemp(join(parent.path,'kc-local-')))
  for(const p of pins)separated(work.path,p.path)
  await fs.chmod(work.path,0o700)
  let closed=false
  async function check(){if(closed)fail('KC_WORKFLOW_CLOSED');await ensureAuthorized(input);await confirmDir(work)}
  async function dispose(){if(closed)return;closed=true;await confirmDir(parent);await confirmDir(work);await fs.rm(work.path,{recursive:true,force:true})}
  async function clone(pin,name){
    await check()
    const before=await readCanonicalTree(pin.path,input)
    const dst=join(work.path,name);await fs.mkdir(dst,{mode:0o700})
    await writeCanonicalTree(dst,before,input)
    const staged=await readCanonicalTree(dst,input),digest=canonicalDigest(before)
    if(canonicalDigest(staged)!==digest)fail('KC_FILE_CHANGED')
    return {root:dst,before,digest,pin}
  }
  return {work,pins,source,clone,check,dispose}
}
function bytesPage(bytes,offset,max){
  const p=page(offset,max,64*1024)
  if(p.offset>bytes.length)fail('KC_REVIEW_PAGE_INVALID')
  const end=Math.min(bytes.length,p.offset+p.max)
  return {offset:p.offset,nextOffset:end<bytes.length?end:null,totalBytes:bytes.length,encoding:'base64',data:bytes.subarray(p.offset,end).toString('base64')}
}
const allowedPatternChange=(c)=>c.directory?
  ['wiki/','wiki/concepts/','wiki/patterns/'].includes(c.path):
  !c.binary&&(['index.md','log.md'].includes(c.path)||/^wiki\/(?:concepts|patterns)\/.+\.md$/.test(c.path))
function review(input,job,base,after,record,allowedChange,source){
  const changes=canonicalChanges(base.before,after)
  if(changes.some(c=>!allowedChange(c)))fail('KC_WORKFLOW_UNEXPECTED_CHANGE')
  const flat=changes.map(metadata),destinationAfterDigest=canonicalDigest(after)
  const reviewDigest=sha256(jsonBytes({...record,destinationBeforeDigest:base.digest,destinationAfterDigest,changes:flat}))
  const visible={...record},originalResultPages=new Map()
  // This is a per-response display budget, not a cap on source/operation size.
  // Larger original structured receipts are still fully available, paged.
  for(const field of ['plan','applied','report'])if(own(record,field)){
    const raw=jsonBytes(record[field]);originalResultPages.set(field,raw)
    const complete=raw.length<=64*1024
    visible[field]=complete?record[field]:null
    visible[field+'Complete']=complete
    visible[field+'Bytes']=raw.length
    visible[field+'Sha256']=sha256(raw)
  }
  async function readOriginalResult({field,offset=0,maxBytes=64*1024}={}){
    await job.check()
    const data=originalResultPages.get(field);if(!data)fail('KC_REVIEW_PAGE_INVALID')
    return {...bytesPage(data,offset,maxBytes),sha256:sha256(data),reviewDigest}
  }
  async function readManifest({offset=0,limit=128}={}){
    await job.check();const {offset:i,max}=page(offset,limit);if(i>flat.length)fail('KC_REVIEW_PAGE_INVALID')
    const rows=flat.slice(i,i+max);return {rows,total:flat.length,nextOffset:i+rows.length<flat.length?i+rows.length:null,reviewDigest}
  }
  async function readChange({path,side,offset=0,maxBytes=64*1024}={}){
    await job.check()
    if(!['before','after'].includes(side))fail('KC_REVIEW_PAGE_INVALID')
    const change=changes.find(c=>c.path===path&&!c.directory)
    if(!change)fail('KC_REVIEW_PAGE_INVALID')
    const text=change[side]
    if(text===null)return {absent:true,reviewDigest}
    const bytes=Buffer.from(text,'utf8')
    if(sha256(bytes)!==change[side+'Sha'])fail('KC_WORKFLOW_UNEXPECTED_CHANGE')
    const chunk=bytesPage(bytes,offset,maxBytes);await job.check()
    return {...chunk,sha256:change[side+'Sha'],reviewDigest}
  }
  // The human sees the exact capture, not later edits. A caller must use this
  // verifier and its own destination CAS/authorization before sealing/publishing.
  async function verifyCandidate(){
    await job.check()
    const live=await readCanonicalTree(base.root,input);if(canonicalDigest(live)!==destinationAfterDigest)fail('KC_FILE_CHANGED')
    if(canonicalDigest(await readCanonicalTree(base.pin.path,input))!==base.digest)fail('KC_FILE_CHANGED')
    if(source&&canonicalDigest(await readCanonicalTree(source.pin.path,input))!==source.digest)fail('KC_FILE_CHANGED')
    await job.check();return {candidateRoot:base.root,destinationBeforeDigest:base.digest,destinationAfterDigest,reviewDigest}
  }
  return {...visible,status:'review-required',published:false,candidateRoot:base.root,destinationBeforeDigest:base.digest,destinationAfterDigest,
    reviewDigest,changeCount:flat.length,changes:flat.slice(0,128),changesComplete:flat.length<=128,readManifest,readChange,readOriginalResult,verifyCandidate,dispose:job.dispose}
}
function exchangeOptions(operation){
  if(!operation||!['share','pull'].includes(operation.kind))fail('KC_WORKFLOW_OPERATION_INVALID')
  if(operation.kind==='share'){
    if(!allowed(operation,['kind','file','allClean'])||own(operation,'allClean')&&typeof operation.allClean!=='boolean'||(operation.allClean===true)===(typeof operation.file==='string'))fail('KC_WORKFLOW_OPERATION_INVALID')
    return {operation:'share',...(operation.allClean===true?{allClean:true}:{file:operation.file})}
  }
  if(!allowed(operation,['kind','overwrite'])||own(operation,'overwrite')&&typeof operation.overwrite!=='boolean')fail('KC_WORKFLOW_OPERATION_INVALID')
  return {operation:'pull',overwrite:operation.overwrite===true}
}
function exchangeReceipt(result,kind,dry,replacements){
  const d=result.data
  if(d?.error==='KC_SHARE_BLOCKED'&&result.exitCode===1)throw Object.assign(new Error('KC_SHARE_BLOCKED'),{code:'KC_SHARE_BLOCKED',privateDiagnostic:normalized(d.diagnostic,replacements)})
  if(!result.ok||d?.success!==true||d?.dry_run!==dry)fail('KC_WORKFLOW_RESULT_INVALID')
  if(kind==='pull'&&(!Array.isArray(d.pulled_files)||d.pulled_count!==d.pulled_files.length||!Number.isSafeInteger(d.skipped_count)))fail('KC_WORKFLOW_RESULT_INVALID')
  if(kind==='share'&&(!Array.isArray(d.shared)||!Array.isArray(d.skipped)||d.shared_count!==d.shared.length||d.requested_count!==d.shared.length+d.skipped.length||d.shared.some(x=>x.success!==true||x.dry_run!==dry||!Array.isArray(x.scrub_notes))))fail('KC_WORKFLOW_RESULT_INVALID')
  return normalized(d,replacements)
}
const plannedPaths=(r,kind)=>kind==='pull'?{files:r.pulled_files,skipped:r.skipped_count}:
  {files:r.shared.map(x=>[x.source,x.destination,x.scrub_notes]),skipped:r.skipped}
export async function auditLocalPatternWorkflow(input){
  const job=await session(input,[input.vaultStageRoot])
  try{
    const vault=await job.clone(job.pins[0],'vault')
    const result=await actual(input,vault.root,'vault-sync-patterns',{operation:'audit'},{})
    if(!result.ok||!['clean','scrub_needed','blocked'].every(k=>Array.isArray(result.data?.[k])))fail('KC_WORKFLOW_RESULT_INVALID')
    if(canonicalDigest(await readCanonicalTree(vault.root,input))!==vault.digest)fail('KC_WORKFLOW_UNEXPECTED_CHANGE')
    const data=normalized(result.data,[[vault.root,'<selected-vault>'],[job.work.path,'<private-workflow>']]),bytes=jsonBytes(data)
    await job.check()
    return {kind:'pattern-audit',published:false,upstreamCommit:result.upstreamCommit,sourceDigest:vault.digest,
      counts:Object.fromEntries(['clean','scrub_needed','blocked'].map(k=>[k,data[k].length])),
      report:bytes.length<=64*1024?data:null,reportComplete:bytes.length<=64*1024,reportSha256:sha256(bytes),
      async readReport({offset=0,maxBytes=64*1024}={}){await job.check();return {...bytesPage(bytes,offset,maxBytes),sha256:sha256(bytes)}},
      dispose:job.dispose}
  }catch(e){await job.dispose();throw e}
}
export async function prepareLocalPatternWorkflow(input){
  const options=exchangeOptions(input.operation)
  const job=await session(input,[input.vaultStageRoot,input.sharedStageRoot])
  try{
    const vault=await job.clone(job.pins[0],'vault'),shared=await job.clone(job.pins[1],'shared')
    const source=options.operation==='share'?vault:shared,dest=options.operation==='share'?shared:vault
    const replacements=[[vault.root,'<selected-vault>'],[shared.root,'<selected-shared>'],[job.work.path,'<private-workflow>']]
      // Stock KC may use str(Path) or Path.as_posix(). Both refer to the same
      // private worksite; keep either absolute spelling out of the human plan.
      .flatMap(([path,label])=>process.platform==='win32'?[[path,label],[path.replaceAll('\\','/'),label]]:[[path,label]])
    const exec=(mode,grant)=>actual(input,vault.root,'vault-sync-patterns',{...options,mode},{shared:true,...grant},{sharedStageRoot:shared.root,structured:true})
    const p=await exec('plan',{}),plan=exchangeReceipt(p,options.operation,true,replacements)
    // The original preview must not write even the private source/destination copies.
    for(const stage of [vault,shared])if(canonicalDigest(await readCanonicalTree(stage.root,input))!==stage.digest)fail('KC_WORKFLOW_UNEXPECTED_CHANGE')
    await job.check()
    const r=await exec('apply',options.operation==='share'?{writeSharedStage:true}:{writeStage:true})
    const applied=exchangeReceipt(r,options.operation,false,replacements)
    const samePlan=sha256(jsonBytes(plannedPaths(plan,options.operation)))===sha256(jsonBytes(plannedPaths(applied,options.operation)))
    // In an original --all-clean batch, a prior staged note can change how
    // later stock sanitizer link targets resolve. Retain and display both
    // actual receipts, but never accept changed source selection.
    if(!samePlan){
      if(options.operation!=='share'||options.allClean!==true)fail('KC_WORKFLOW_PLAN_CHANGED')
      const intent=r=>[...r.shared.map(x=>x.source),...r.skipped.map(x=>x.source)].sort()
      if(sha256(jsonBytes(intent(plan)))!==sha256(jsonBytes(intent(applied))))fail('KC_WORKFLOW_PLAN_CHANGED')
    }
    if(canonicalDigest(await readCanonicalTree(source.root,input))!==source.digest)fail('KC_WORKFLOW_UNEXPECTED_CHANGE')
    const after=await readCanonicalTree(dest.root,input)
    await unchangedRaw(dest.before,after,{opts:input});await job.check()
    const record={kind:options.operation,operation:options,upstreamCommit:r.upstreamCommit,sourceDigest:source.digest,plan,applied,planChanged:!samePlan,
      destination:options.operation==='share'?'selected-local-shared-copy':'selected-local-vault-copy'}
    return review(input,job,dest,after,record,allowedPatternChange,source)
  }catch(e){await job.dispose();throw e}
}
function selectedBytes(bytes,digest){
  if(!Buffer.isBuffer(bytes)||typeof digest!=='string'||sha256(bytes)!==digest)fail('KC_TRACE_SELECTION_CHANGED')
  // Snapshot the supplied trusted selection so a concurrent caller cannot
  // change it between exact receipt verification and private staging.
  return Buffer.from(bytes)
}
async function artifactBytes(artifact){
  if(artifact.body!==null&&artifact.body!==undefined)return artifact.body
  if(!artifact.open)fail('KC_WORKFLOW_RESULT_INVALID')
  const chunks=[];for await(const chunk of artifact.open())chunks.push(chunk)
  const bytes=Buffer.concat(chunks);if(bytes.length!==artifact.bytes)fail('KC_WORKFLOW_RESULT_INVALID');return bytes
}
export async function analyzeLocalWikiSkillTrace(input){
  const selection=input.selection
  if(typeof input.guard!=='function'||!input.signal||typeof input.signal.throwIfAborted!=='function')fail('KC_WORKFLOW_GRANT_REQUIRED')
  if(!allowed(selection,['transcript','sha256','errors'])||typeof input.verifyRedacted!=='function')fail('KC_TRACE_SELECTION_REQUIRED')
  const selected=selectedBytes(selection.transcript,selection.sha256)
  const errors=selection.errors===undefined?undefined:selectedBytes(selection.errors?.bytes,selection.errors?.sha256)
  const selectedSha=sha256(selected),errorSha=errors?sha256(errors):null
  await ensureAuthorized(input)
  // Trusted receipt verifier covers the exact already redacted selected bytes,
  // not arbitrary caller text, path or complete transcript. No fallback scan.
  if(await input.verifyRedacted({transcript:Buffer.from(selected),sha256:selectedSha,...(errors?{errors:{bytes:Buffer.from(errors),sha256:errorSha}}:{})})!==true)fail('KC_TRACE_REDACTION_REQUIRED')
  await ensureAuthorized(input)
  const job=await session(input,[])
  try{
    const stage=join(job.work.path,'selected-trace');await fs.mkdir(stage,{mode:0o700});const stagePin=await canonicalDir(stage)
    await exclusiveWrite(join(stage,'selected.jsonl'),selected)
    if(errors)await exclusiveWrite(join(stage,'selected-errors.jsonl'),errors)
    await job.check()
    const result=await runOriginalKc({kcRoot:input.kcRoot,pythonPath:input.pythonPath,stageRoot:stage,command:'vault-analyze-trace',
      options:{transcript:'selected.jsonl',...(errors?{errorLog:'selected-errors.jsonl'}:{}),propose:true},grant:{selectedTrace:true},signal:input.signal})
    try {
      const raw=await jsonData(result),expected=['latest_proposals.json','latest_proposals.md']
      if(!result.ok||!Array.isArray(raw?.proposals)||!Array.isArray(result.artifacts)||result.artifacts.length!==2)fail('KC_WORKFLOW_RESULT_INVALID')
      // Preserve actual upstream proposal bytes for the host. These contain
      // operation-local paths, so expose a safe normalized preview to owner UI.
      const artifacts=new Map()
      for(const artifact of result.artifacts){
        if(!expected.includes(artifact.name)||artifacts.has(artifact.name))fail('KC_WORKFLOW_RESULT_INVALID')
        const data=await artifactBytes(artifact);if(data.length!==artifact.bytes)fail('KC_WORKFLOW_RESULT_INVALID')
        artifacts.set(artifact.name,{data,sha256:sha256(data)})
      }
      let original
      try{original=JSON.parse(artifacts.get('latest_proposals.json').data.toString('utf8'))}catch{fail('KC_WORKFLOW_RESULT_INVALID')}
      if(sha256(jsonBytes(original.proposals))!==sha256(jsonBytes(raw.proposals)))fail('KC_WORKFLOW_RESULT_INVALID')
      // Private temporary root may also appear in original report fields.
      const safe=normalized(raw,[[stage,'<selected-trace>'],[job.work.path,'<private-workflow>']])
      // The private runner proposal sibling is not a host path to display.
      for(const k of ['proposal_file','proposal_markdown_file'])if(typeof safe[k]==='string')safe[k]=safe[k].split('/').at(-1)
      const bytes=Buffer.from(JSON.stringify(safe,null,2)+'\n')
      const reviewDigest=sha256(jsonBytes({kind:'wikiskill-diagnosis',upstreamCommit:result.upstreamCommit,selectedSha256:selectedSha,errorSha256:errorSha,artifactDigests:[...artifacts].map(([name,v])=>[name,v.sha256]),reportSha256:sha256(bytes)}))
      await job.check()
      await confirmDir(stagePin);await fs.rm(stage,{recursive:true,force:true});await job.check()
      // The selected transcript is not itself a candidate artifact. It dies
      // with this operation; the returned receipt only binds its SHA.
      return {kind:'wikiskill-diagnosis',status:'review-required',published:false,activated:false,upstreamCommit:result.upstreamCommit,
        selectionSha256:selectedSha,errorSelectionSha256:errorSha,reviewDigest,
        proposalCount:safe.proposals.length,reportSummary:{totalSteps:safe.total_steps,toolErrors:safe.tool_error_count,userCorrections:safe.user_correction_count},
        artifactDigests:[...artifacts].map(([name,v])=>({name,bytes:v.data.length,sha256:v.sha256})),
        async readReport({offset=0,maxBytes=64*1024}={}){await job.check();return {...bytesPage(bytes,offset,maxBytes),sha256:sha256(bytes),reviewDigest}},
        // Only owner-controlled host code may read original artifact bytes for
        // provenance. UI uses readReport (normalized) not these private paths.
        async readOriginalArtifact(name,{offset=0,maxBytes=64*1024}={}){await job.check();const f=artifacts.get(name);if(!f)fail('KC_REVIEW_PAGE_INVALID');return {...bytesPage(f.data,offset,maxBytes),sha256:f.sha256,reviewDigest}},
        dispose:job.dispose}
    }finally{await result.dispose?.()}
  }catch(e){await job.dispose();throw e}
}
export async function evaluateLocalWikiSkill(input){
  const supplied=input.selection
  if(typeof input.authorizeEvaluation!=='function')fail('KC_WIKISKILL_EVALUATION_GRANT_REQUIRED')
  if(!allowed(supplied,['baselineSkill','candidateSkill','evalSuite','maxBytes','applyImpact'])||
     !['baselineSkill','candidateSkill','evalSuite'].every(k=>typeof supplied[k]==='string')||
     own(supplied,'applyImpact')&&typeof supplied.applyImpact!=='boolean')fail('KC_WIKISKILL_SELECTION_REQUIRED')
  const selection={...supplied}
  const job=await session(input,[input.stageRoot])
  try{
    const base=await job.clone(job.pins[0],'evaluation')
    const paths=[selection.baselineSkill,selection.candidateSkill,selection.evalSuite]
    if(new Set(paths).size!==3||paths.includes('wiki/skill-impact.md'))fail('KC_WIKISKILL_SELECTION_REQUIRED')
    const inputs=paths.map(path=>base.before.files.find(f=>f.path===path))
    if(inputs.some(f=>!f))fail('KC_WIKISKILL_SELECTION_REQUIRED')
    const inputDigests=inputs.map((f,i)=>({role:['baseline','candidate','suite'][i],path:f.path,sha256:f.sha,bytes:f.size}))
    await job.check()
    if(await input.authorizeEvaluation({inputDigests:inputDigests.map(f=>({...f})),applyImpact:selection.applyImpact===true,...(selection.maxBytes===undefined?{}:{maxBytes:selection.maxBytes})})!==true)fail('KC_WIKISKILL_EVALUATION_GRANT_REQUIRED')
    await job.check()
    const result=await actual(input,base.root,'vault-wikiskill-eval',selection,{writeStage:selection.applyImpact===true})
    const d=result.data
    if(d?.success!==true||!['ACCEPTED','REJECTED'].includes(d.decision)||d.accepted!==(d.decision==='ACCEPTED')||result.exitCode!==(d.accepted?0:1)||!Array.isArray(d.regressions)||!Array.isArray(d.case_results))fail('KC_WORKFLOW_RESULT_INVALID')
    const after=await readCanonicalTree(base.root,input)
    for(const f of inputs)if(after.files.find(x=>x.path===f.path)?.sha!==f.sha)fail('KC_WORKFLOW_UNEXPECTED_CHANGE')
    const report=normalized(d,[[base.root,'<selected-evaluation>'],[job.work.path,'<private-workflow>']])
    const record={kind:'wikiskill-evaluation',upstreamCommit:result.upstreamCommit,exitCode:result.exitCode,
      decision:report.decision,accepted:report.accepted,activated:false,report,inputDigests}
    if(selection.applyImpact!==true&&canonicalDigest(after)!==base.digest)fail('KC_WORKFLOW_UNEXPECTED_CHANGE')
    const receipt=review(input,job,base,after,record,c=>!c.directory&&c.path==='wiki/skill-impact.md')
    // Original evaluator's own diff_summary is intentionally bounded to 60
    // lines. Expose complete selected input files, with exact SHA, on demand.
    return {...receipt,async readSelectedInput({path,offset=0,maxBytes=64*1024}={}){
      await job.check();const f=inputs.find(x=>x.path===path);if(!f)fail('KC_REVIEW_PAGE_INVALID')
      const bytes=f.bytes??await secureRead(join(base.root,f.path),f.size);if(sha256(bytes)!==f.sha)fail('KC_FILE_CHANGED')
      return {...bytesPage(bytes,offset,maxBytes),sha256:f.sha,reviewDigest:receipt.reviewDigest}
    }}
  }catch(e){await job.dispose();throw e}
}
/** Discoverable optional original capabilities: availability documentation,
 * not proof of activation or permission. No environment/credential reads. */
export async function describeKcLocalWorkflows({kcRoot,signal}={}){
  const info=await inspectOriginalKc({kcRoot,signal})
  return {upstreamCommit:info.commit,local:['pattern-audit','pattern-share-preview','pattern-pull-preview','wikiskill-selected-trace','wikiskill-evaluation'],
    optional:[...Object.entries(info.optional).filter(([k])=>k!=='scope'),
      ['urlExtraction','vault-extract <authorized URL>'],
      ['remotePatternExchange','vault-pull / vault-share --repo-url'],
      ['upstreamRegistryCheck','vault-lint --check-okf-upstream'],
      ['remoteFederation','deploy/cloudrun-mcp; optional remote tier']].map(([feature,entrypoint])=>({feature,entrypoint,enabled:false,requires:'separate explicit user authorization and qualified native composition'}))}
}
