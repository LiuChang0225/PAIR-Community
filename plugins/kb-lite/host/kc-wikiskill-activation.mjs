// Existing user-owned native filesystem Skill only. Stock RC4 atomic byte
// replacement, standing session sandbox, native provider validation/watcher.
// No invented Creator update API, arbitrary path, permission escalation or
// writes to managed/bundled/market/global/remote skills.
import * as fs from 'node:fs/promises'
import { constants } from 'node:fs'
import { join,relative,dirname,basename,isAbsolute,sep } from 'node:path'
import { homedir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { atomicWrite,canonicalDir,checkedChildren,confirmDir,directory,createDir,ensureAuthorized,exclusiveWrite,fail,identifier,jsonBytes,MAX_META,MAX_SOURCE,objectId,readJson,secureRead,sha256,syncDir,uuid } from '../core/common.mjs'
import {createWindowsWikiSkillJournal} from './windows-wikiskill-journal.mjs'
const TYPE='kc-wikiskill-activation-v1'
const HEX=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const same=(a,b)=>sha256(jsonBytes(a))===sha256(jsonBytes(b))
const contained=(root,path)=>{const p=relative(root,path);return p===''||!isAbsolute(p)&&p!=='..'&&!p.startsWith('..'+sep)}
const sameScope=(a,b)=>a.principal===b.principal&&a.project===b.project
const sameAuthority=(a,b)=>sameScope(a.scope,b.scope)&&a.agent===b.agent&&a.ctx===b.ctx&&a.cwd.path===b.cwd.path
const immutable=r=>({type:r.type,activationId:r.activationId,target:r.target,scope:r.scope,evaluation:r.evaluation,baselineSha256:r.baselineSha256,candidateSha256:r.candidateSha256})
const digest=r=>sha256(jsonBytes(immutable(r)))
const metadata=r=>({activationId:r.activationId,targetId:r.target.id,name:r.target.name,source:r.target.source,status:r.status,
  baselineSha256:r.baselineSha256,candidateSha256:r.candidateSha256,evaluationReviewDigest:r.evaluation.reviewDigest,
  evaluationDecision:r.evaluation.decision,evaluationReceiptDigest:r.evaluation.receiptDigest,reviewDigest:r.reviewDigest,
  createdAt:r.createdAt,activatedAt:r.activatedAt??null,rolledBackAt:r.rolledBackAt??null,activationReceipt:r.activationReceipt??null,rollbackReceipt:r.rollbackReceipt??null})
const targetView=x=>({targetId:x.id,name:x.name,source:x.source,description:x.description})
const safeDef=d=>({name:d.name,description:d.description,content:d.content,invocation:d.invocation,whenToUse:d.whenToUse??null,metadata:d.metadata??null})
const ACTION_FIELDS=['type','activationId','reviewDigest','choice','reviewer','fromSha256','toSha256','admittedAt','approvalDigest']
const actionReceipt=j=>({choice:j.choice,reviewDigest:j.reviewDigest,reviewer:j.reviewer,fromSha256:j.fromSha256,toSha256:j.toSha256,admittedAt:j.admittedAt})
const stageName=j=>'.active-stage-'+j.approvalDigest+'.json'
const sameInode=(a,b)=>a.dev===b.dev&&a.ino===b.ino
const invalidJournal=()=>fail('KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID')
function journalShape(j){
  if(!j||typeof j!=='object'||Object.keys(j).length!==ACTION_FIELDS.length||!ACTION_FIELDS.every(k=>Object.hasOwn(j,k))||
     j.type!==TYPE||!objectId(j.activationId)||!HEX(j.reviewDigest)||!['activate','rollback'].includes(j.choice)||!identifier(j.reviewer)||
     !HEX(j.fromSha256)||!HEX(j.toSha256)||typeof j.admittedAt!=='string'||!HEX(j.approvalDigest)||j.approvalDigest!==sha256(jsonBytes(actionReceipt(j))))invalidJournal()
}
// A complete active entry may have exactly two hardlinks if the process
// stopped between atomic exclusive publish and removal of its known private
// staging alias. Only that exact matching alias is recoverable; legacy partial
// JSON, unexpected links, malformed or unrecognized records are blocked.
async function readActive(path){
  let before,handle
  try{before=await fs.lstat(path,{bigint:true})}catch(e){if(e.code==='ENOENT')return null;invalidJournal()}
  try{
    if(!before.isFile()||before.ino===0n||before.size<1n||before.size>BigInt(MAX_META)||
       ![1n,2n].includes(before.nlink)||(before.mode&0o777n)!==0o600n)invalidJournal()
    handle=await fs.open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
    const opened=await handle.stat({bigint:true})
    if(!opened.isFile()||!sameInode(before,opened)||opened.nlink!==before.nlink||opened.size!==before.size)invalidJournal()
    const bytes=Buffer.alloc(Number(opened.size))
    let offset=0
    while(offset<bytes.length){const n=await handle.read(bytes,offset,bytes.length-offset,offset);if(!n.bytesRead)invalidJournal();offset+=n.bytesRead}
    let journal
    try{journal=JSON.parse(bytes.toString('utf8'))}catch{invalidJournal()}
    journalShape(journal)
    if(!bytes.equals(jsonBytes(journal)))invalidJournal()
    let stage=null
    if(before.nlink===2n){
      stage=join(dirname(path),stageName(journal))
      const alias=await fs.lstat(stage,{bigint:true})
      if(!alias.isFile()||!sameInode(alias,before)||alias.nlink!==2n||alias.size!==before.size)invalidJournal()
    }
    const end=await handle.stat({bigint:true}),named=await fs.lstat(path,{bigint:true})
    if(!sameInode(end,before)||!sameInode(named,before)||end.nlink!==before.nlink||named.nlink!==before.nlink||end.size!==before.size||
       end.mtimeNs!==before.mtimeNs||end.ctimeNs!==before.ctimeNs||named.mtimeNs!==before.mtimeNs||named.ctimeNs!==before.ctimeNs)invalidJournal()
    return {journal,stage,inode:before}
  }catch{invalidJournal()}finally{await handle?.close()}
}
async function maybe(path){return (await readActive(path))?.journal??null}
async function publishActive(dir,path,j,opts){
  const temp=join(dir.path,stageName(j));let own=null,linked=false
  try{
    await confirmDir(dir)
    await exclusiveWrite(temp,jsonBytes(j)) // complete fsynced private bytes
    own=await fs.lstat(temp,{bigint:true})
    if(!own.isFile()||own.nlink!==1n||!same(await readJson(temp),j))invalidJournal()
    await ensureAuthorized(opts);await confirmDir(dir)
    // Same-volume atomic exclusive create, matching RC4 local guarded-create
    // publication primitive. Never overwrite an existing active entry.
    await fs.link(temp,path);linked=true
    const active=await readActive(path)
    if(!active||!same(active.journal,j)||active.stage!==temp||!sameInode(own,active.inode))invalidJournal()
    await fs.unlink(temp)
    await syncDir(dir.path)
    const final=await readActive(path)
    if(!final||final.stage!==null||!same(final.journal,j)||!sameInode(own,final.inode))invalidJournal()
    await confirmDir(dir)
  }catch(e){
    // If exclusive publish failed, remove *only* the exact complete staging
    // inode created by this call. Once published, retain the complete intent
    // for explicit recovery. Never delete an unknown or incomplete entry.
    if(!linked&&own)try{
      const current=await fs.lstat(temp,{bigint:true})
      if(sameInode(current,own)&&current.nlink===1n&&same(await readJson(temp),j)){await fs.unlink(temp);await syncDir(dir.path)}
    }catch{}
    if(e?.code==='OPERATION_CANCELLED'||e?.code==='SCOPE_REVOKED')throw e
    fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')
  }
}
async function removeActive(dir,path,j){
  await confirmDir(dir)
  const active=await readActive(path)
  if(!active||!same(active.journal,j))invalidJournal()
  if(active.stage){
    // Only called after exact authorized recovery/native verification.
    await fs.unlink(active.stage)
    await syncDir(dir.path)
    const check=await readActive(path)
    if(!check||check.stage!==null||!same(check.journal,j)||!sameInode(check.inode,active.inode))invalidJournal()
  }
  await fs.unlink(path);await syncDir(dir.path)
}

async function durable(path,value){const r=await atomicWrite(path,jsonBytes(value));if(r.warnings.includes('COMMIT_DURABILITY_UNCONFIRMED'))fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED');return r}
async function confirmed(fn,receipt,opts){
  if(typeof fn!=='function')fail('HUMAN_APPROVAL_REQUIRED')
  await ensureAuthorized(opts)
  let detach=()=>{}
  const abort=new Promise((_,reject)=>{const cb=()=>reject(Object.assign(new Error('OPERATION_CANCELLED'),{code:'OPERATION_CANCELLED'}));opts.signal?.addEventListener('abort',cb,{once:true});detach=()=>opts.signal?.removeEventListener('abort',cb);if(opts.signal?.aborted)cb()})
  try{if(await Promise.race([Promise.resolve().then(()=>fn({...structuredClone(receipt),signal:opts.signal})),abort])!==true)fail('HUMAN_APPROVAL_REQUIRED')}
  finally{detach()}
  await ensureAuthorized(opts)
}
async function allBytes(fn){
  let offset=0,hash,size;const chunks=[]
  for(;;){const p=await fn({offset,maxBytes:64*1024})
    if(p.encoding!=='base64'||p.offset!==offset||typeof p.data!=='string'||!HEX(p.sha256)||!Number.isSafeInteger(p.totalBytes)||p.totalBytes>MAX_SOURCE)fail('KC_WIKISKILL_VERSION_INVALID')
    hash??=p.sha256;size??=p.totalBytes;if(hash!==p.sha256||size!==p.totalBytes)fail('KC_WIKISKILL_VERSION_INVALID')
    const b=Buffer.from(p.data,'base64');chunks.push(b);offset+=b.length
    if(p.nextOffset===null)break
    if(!b.length||offset!==p.nextOffset||offset>size)fail('KC_WIKISKILL_VERSION_INVALID')
  }
  const bytes=Buffer.concat(chunks);if(bytes.length!==size||sha256(bytes)!==hash)fail('KC_WIKISKILL_VERSION_INVALID')
  return bytes
}
async function exactEvaluation(input,opts,known){
  const wiki=input.wikiSkill,context=input.wikiContext
  if(!wiki||!context?.taskSignal||typeof context.guard!=='function'||context.taskSignal.aborted||!identifier(input.evaluationId)||!identifier(input.reviewId)||
     !HEX(input.expectedEvaluationDigest)||!HEX(input.expectedReviewReceiptDigest))fail('KC_WIKISKILL_EVALUATION_REQUIRED')
  const args={...context,signal:opts.signal,guard:async()=>await context.guard()===true&&await opts.guard()===true}
  const ev=await wiki.preview({...args,candidateId:input.evaluationId}),review=await wiki.getReview({...args,reviewId:input.reviewId})
  if(ev.kind!=='evaluation'||ev.decision!=='ACCEPTED'||ev.accepted!==true||ev.reviewDigest!==input.expectedEvaluationDigest||
     ev.currentReviewId!==review.reviewId||ev.currentReceiptDigest!==review.receiptDigest||review.candidateId!==ev.candidateId||
     review.decision!=='retain-candidate'||review.originalDecision!=='ACCEPTED'||review.receiptDigest!==input.expectedReviewReceiptDigest||
     review.reviewDigest!==ev.reviewDigest||review.selectedVersion?.sha256!==ev.candidateVersion?.sha256||
     !HEX(ev.baselineVersion?.sha256)||!HEX(ev.candidateVersion?.sha256)||ev.baselineVersion.sha256===ev.candidateVersion.sha256)
    fail('KC_WIKISKILL_EVALUATION_REQUIRED')
  const evaluation={evaluationId:ev.candidateId,reviewId:review.reviewId,reviewDigest:ev.reviewDigest,receiptDigest:review.receiptDigest,
    decision:ev.decision,reportSha256:ev.reportSha256,upstreamCommit:ev.upstreamCommit}
  if(known&&!same(evaluation,known.evaluation))fail('KC_WIKISKILL_EVALUATION_REQUIRED')
  const baseline=await allBytes(p=>wiki.readVersion({...args,candidateId:ev.candidateId,role:'baseline',...p}))
  const candidate=await allBytes(p=>wiki.readVersion({...args,candidateId:ev.candidateId,role:'candidate',...p}))
  const current=await wiki.getReview({...args,reviewId:review.reviewId}),latest=await wiki.preview({...args,candidateId:ev.candidateId})
  if(!same(current,review)||latest.currentReceiptDigest!==review.receiptDigest||sha256(baseline)!==ev.baselineVersion.sha256||
     sha256(candidate)!==ev.candidateVersion.sha256||known&&(sha256(baseline)!==known.baselineSha256||sha256(candidate)!==known.candidateSha256))fail('KC_WIKISKILL_EVALUATION_REQUIRED')
  await ensureAuthorized(opts);return {evaluation,baseline,candidate}
}
const activeCalls=new Set()
export async function createWikiSkillActivation({transactionRoot,FileSystemSkillProvider,Context,scopeOf,resolveAuthority,profileSkillRoots=[],trustedProfileRoot,windowsJournalHost}={}){
  if(!['darwin','win32'].includes(process.platform)||typeof FileSystemSkillProvider!=='function'||typeof Context!=='function'||typeof scopeOf!=='function'||typeof resolveAuthority!=='function')fail('KC_WIKISKILL_ACTIVATION_UNQUALIFIED')
  if(process.platform==='win32'&&!windowsJournalHost?.privateStorage)fail('KC_WIKISKILL_ACTIVATION_UNQUALIFIED')
  const root=await canonicalDir(transactionRoot)
  // Trusted server composition only. The native product gate must admit
  // the host before bootstrap can supply the actual private observation.
  const winJournal=process.platform==='win32'?await createWindowsWikiSkillJournal({
    transactionRoot:root.path,nativeModuleRoot:windowsJournalHost?.nativeModuleRoot,privateStorage:windowsJournalHost?.privateStorage,validateIntent:journalShape,
    validateIntentRecord:(j,r)=>{if(r?.type!==TYPE||r.status!=='prepared'||r.reviewDigest!==digest(r))invalidJournal();checkJournal(j,{r})}
  }):null
  // Paths are supplied exclusively by trusted bootstrap, not route/Agent.
  if(!Array.isArray(profileSkillRoots)||profileSkillRoots.some(x=>!['user-dsh','user-agents'].includes(x?.source)||typeof x.path!=='string'||!isAbsolute(x.path)||basename(x.path)!=='skills'))fail('KC_WIKISKILL_PROFILE_ROOT_INVALID')
  let profilePin=null
  if(profileSkillRoots.length){
    if(typeof trustedProfileRoot!=='string')fail('KC_WIKISKILL_PROFILE_ROOT_INVALID')
    profilePin=await canonicalDir(trustedProfileRoot)
    const home=await fs.realpath(homedir())
    if(profilePin.path===home||dirname(profilePin.path)===profilePin.path||profileSkillRoots.some(x=>!contained(profilePin.path,x.path)||x.path===profilePin.path)||
       !contained(profilePin.path,root.path))fail('KC_WIKISKILL_PROFILE_ROOT_INVALID')
  }
  const configured=profileSkillRoots.map(x=>({source:x.source,path:x.path}))
  async function authority(opts){
    await ensureAuthorized(opts);await confirmDir(root);if(profilePin)await confirmDir(profilePin)
    const a=await resolveAuthority({signal:opts.signal,authorityRef:opts.authorityRef})
    if(!a||!identifier(a.principal)||!identifier(a.project)||!a.agent?.session||scopeOf(a.agent.ctx)!==a.agent||!isAbsolute(a.cwd))fail('KC_WIKISKILL_SCOPE_REQUIRED')
    const ctx=a.agent.ctx,skills=ctx.get('skills'),nativeFs=ctx.get('fs'),resolver=ctx.get('sandboxPolicy'),working=ctx.get('workingDirectory')
    if(!skills?.snapshot||!skills?.get||!nativeFs?.writeBytes||!nativeFs.sandboxMode||!resolver?.resolve||!working?.host||!working?.ensure||
       working.host(a.agent.session)!==undefined||await working.ensure(a.agent,opts.signal)!==a.cwd)fail('KC_WIKISKILL_ACTIVATION_UNQUALIFIED')
    const cwd=await canonicalDir(a.cwd),policy=resolver.resolve({session:a.agent.session})
    if(!['workspace-write','danger-full-access'].includes(policy.mode)||policy.workspaceRoot!==cwd.path)fail('KC_WIKISKILL_SKILL_WRITE_DENIED')
    const scope={principal:a.principal,project:a.project}
    if(!policy.sessionId||policy.sessionId!==a.agent.session.id)fail('KC_WIKISKILL_SCOPE_REQUIRED')
    await ensureAuthorized(opts);return {ctx,skills,nativeFs,scope,agent:a.agent,cwd,policy,signal:opts.signal}
  }
  const optsFor=input=>{if(typeof input.guard!=='function'||!input.signal||!input.authorityRef||typeof input.authorityRef!=='object')fail('KC_WIKISKILL_SCOPE_REQUIRED');return {signal:input.signal,guard:input.guard,authorityRef:input.authorityRef}}
  async function permittedRoot(a,summary){
    if(summary.provider!=='filesystem'||!summary.path||!isAbsolute(summary.path)||!summary.invocation?.userInvocable||summary.resourceBase?.kind!=='directory'||summary.resourceBase.host!==undefined)return null
    const paths=[{source:'project-agents',path:join(a.cwd.path,'.agents','skills')},{source:'project-dsh',path:join(a.cwd.path,'.dsh','skills')},...configured]
    const item=paths.find(x=>x.source===summary.source&&contained(x.path,summary.path))
    if(!item)return null
    // Reject protected roots, symlinks, platform temp exception and global
    // roots. Only the actual current workspace or preconfigured isolated
    // user profile skill root is eligible under the existing standing policy.
    if(a.policy.mode==='workspace-write'&&!contained(a.cwd.path,item.path)&&!(a.policy.additionalWritableRoots??[]).some(p=>contained(p,item.path)))return null
    const rel=relative(item.path,summary.path).split(sep)
    if(!(rel.length===1&&rel[0].endsWith('.md')||rel.length===2&&rel[1]==='SKILL.md')||rel.some(s=>!s||s.startsWith('.')))return null
    const pin=await canonicalDir(item.path).catch(()=>null),parent=await canonicalDir(dirname(summary.path)).catch(()=>null)
    if(!pin||!parent||!contained(pin.path,parent.path)||summary.resourceBase.path!==parent.path||contained(root.path,summary.path)||contained(pin.path,root.path))return null
    const st=await fs.lstat(summary.path,{bigint:true}).catch(()=>null)
    if(!st?.isFile()||st.isSymbolicLink()||st.nlink!==1n||await fs.realpath(summary.path).catch(()=>null)!==summary.path)return null
    const target={name:summary.name,source:summary.source,path:summary.path,pin,parent,scope:a.scope}
    return {...target,id:sha256(jsonBytes(target)),description:summary.description}
  }
  async function targets(a){
    const observed=await a.skills.snapshot({scope:a.agent,cwd:a.cwd.path,signal:a.signal})
    if(observed.complete!==true)fail('KC_WIKISKILL_SKILL_CATALOG_INCOMPLETE')
    const out=[]
    for(const item of observed.skills){const eligible=await permittedRoot(a,item);if(eligible)out.push(eligible)}
    return out
  }
  async function current(input,opts){
    if(!HEX(input.targetId))fail('KC_WIKISKILL_TARGET_REQUIRED')
    const a=await authority(opts),target=(await targets(a)).find(x=>x.id===input.targetId)
    if(!target)fail('KC_WIKISKILL_TARGET_UNAVAILABLE')
    await ensureAuthorized(opts);return {a,target}
  }
  async function readCurrent(a,t,opts){
    await ensureAuthorized(opts);await confirmDir(t.pin);await confirmDir(t.parent)
    const native=a.nativeFs,ln=await native.lstat(t.path,undefined,opts.signal)
    const nt=await native.resolve(t.path,{signal:opts.signal})
    if(ln?.type!=='file'||native.processPath(nt)!==t.path)fail('KC_WIKISKILL_TARGET_CHANGED')
    const before=await native.stat(nt,opts.signal)
    if(before?.type!=='file'||!before.version||before.size>MAX_SOURCE)fail('KC_WIKISKILL_TARGET_CHANGED')
    const bytes=Buffer.from(await native.readBytes(nt,opts.signal,MAX_SOURCE))
    const after=await native.stat(nt,opts.signal),exact=await secureRead(t.path,MAX_SOURCE)
    await confirmDir(t.parent)
    if(before.version!==after?.version||!bytes.equals(exact))fail('KC_WIKISKILL_TARGET_CHANGED')
    await ensureAuthorized(opts)
    return {nt,bytes,version:before.version,sha:sha256(bytes)}
  }
  async function assertUnambiguous(a,t,opts){
    // The native merged catalog reports only winners. Ask a detached genuine
    // provider about duplicates among the explicitly eligible local roots,
    // never read other protected roots or choose a shadow by first-match.
    const proposed=[join(a.cwd.path,'.agents','skills'),join(a.cwd.path,'.dsh','skills'),...configured.map(x=>x.path)]
    const roots=[]
    for(const path of new Set(proposed)){
      if(a.policy.mode==='workspace-write'&&!contained(a.cwd.path,path)&&!(a.policy.additionalWritableRoots??[]).some(p=>contained(p,path)))continue
      const pin=await canonicalDir(path).catch(()=>null)
      if(pin)roots.push(pin.path)
    }
    const ctx=new Context(),ac=new AbortController();let p
    try{
      p=new FileSystemSkillProvider(ctx,{signal:ac.signal,invalidate(){}},{includeDefaultRoots:false,customSkillDirs:roots,watch:false})
      const found=await p.list({signal:opts.signal}),items=Array.isArray(found)?found:found.candidates
      if(!items||!Array.isArray(found)&&found.complete!==true||items.filter(s=>s.name===t.name).length!==1||
         !items.some(s=>s.name===t.name&&s.path===t.path))fail('KC_WIKISKILL_TARGET_AMBIGUOUS')
      await ensureAuthorized(opts)
    }finally{ac.abort();try{await p?.dispose()}finally{await ctx.fiber.dispose()}}
  }
  async function validateNative(bytes,name,opts){
    // Actual official parser/provider in a separate short-lived Cordis
    // context, never register candidate into the live Agent before approval.
    await ensureAuthorized(opts)
    const scratch=winJournal?await winJournal.prepareValidation(bytes,opts):null
    const work=scratch?scratch.work:await createDir(join(root.path,uuid('validate'))),dir=scratch?scratch.dir:await createDir(join(work.path,'skill'))
    const ctx=new Context(),ac=new AbortController()
    let p
    try{
      if(!scratch)await exclusiveWrite(join(dir.path,'SKILL.md'),bytes)
      p=new FileSystemSkillProvider(ctx,{signal:ac.signal,invalidate(){}},{includeDefaultRoots:false,customSkillDirs:[work.path],watch:false})
      const o=await p.list({signal:opts.signal}),items=Array.isArray(o)?o:o.candidates
      if(!items||items.length!==1||items[0].name!==name)fail('KC_WIKISKILL_CANDIDATE_NATIVE_INVALID')
      const parsed=await p.get(items[0],{signal:opts.signal})
      if(parsed?.name!==name||!parsed.invocation?.userInvocable||typeof parsed.content!=='string')fail('KC_WIKISKILL_CANDIDATE_NATIVE_INVALID')
      await ensureAuthorized(opts);return safeDef(parsed)
    }finally{ac.abort();try{await p?.dispose()}finally{await ctx.fiber.dispose();if(scratch)await scratch.dispose();else{await confirmDir(work);await fs.rm(work.path,{recursive:true,force:true})}}}
  }
  async function catalogMatches(a,t,expected){
    const view={scope:a.agent,cwd:a.cwd.path,signal:a.signal}
    const seen=await a.skills.snapshot(view)
    if(!seen.complete||!seen.skills.some(s=>s.name===t.name&&s.provider==='filesystem'&&s.source===t.source&&s.path===t.path))return false
    const loaded=await a.skills.get(t.name,view)
    return loaded?.path===t.path&&loaded.source===t.source&&loaded.provider==='filesystem'&&same(safeDef(loaded),expected)
  }
  async function waitCatalog(input,opts,expected,sha,originalAuthority){
    // Actual native provider watch may lag one write; retry bounded native
    // catalog reads only, never replace/re-register a Skill to fake success.
    const end=Date.now()+5000
    do{
      try{
        const {a,target}=await current(input,opts),live=await readCurrent(a,target,opts)
        if(!sameAuthority(a,originalAuthority))fail('SCOPE_REVOKED')
        if(live.sha!==sha)fail('KC_WIKISKILL_TARGET_CHANGED')
        if(await catalogMatches(a,target,expected))return true
      }catch(e){if(e?.code!=='KC_WIKISKILL_SKILL_CATALOG_INCOMPLETE')throw e}
      await sleep(100,undefined,{signal:opts.signal})
    }while(Date.now()<end)
    fail('KC_WIKISKILL_NATIVE_RELOAD_PENDING')
  }
  async function targetDir(target,opts,{create=true}={}){
    if(winJournal)return winJournal.targetDir(target.id,opts,{create})
    await confirmDir(root);const dir=await directory(join(root.path,'target_'+target.id),{create:true});await syncDir(root.path)
    return dir
  }
  const maybeActive=async(dir,opts)=>winJournal?(await winJournal.scan(dir,opts)).active?.intent??null:maybe(join(dir.path,'active.json'))
  const admit=async(dir,active,j,opts)=>winJournal?winJournal.admit(dir,j,opts):publishActive(dir,active,j,opts)
  const frozenTarget=t=>({id:t.id,name:t.name,source:t.source,path:t.path,pin:t.pin,parent:t.parent,scope:t.scope})
  async function record(input,opts,{allowBlocked=false}={}){
    const {a,target}=await current(input,opts)
    if(!objectId(input.activationId))fail('KC_WIKISKILL_ACTIVATION_REQUIRED')
    const dir=await targetDir(target,opts,{create:false})
    if(!dir)fail('KC_WIKISKILL_ACTIVATION_REQUIRED')
    let tx,path,r,baseline,candidate,journalBlocked=false
    if(winJournal){
      const prepared=await winJournal.readPrepared(dir,input.activationId,opts)
      ;({tx,initial:r,baseline,candidate}=prepared);path=join(tx.path,'record.json')
      if(r.status!=='prepared')invalidJournal()
      let chain
      try{chain=await winJournal.scan(dir,opts)}
      catch(e){if(!allowBlocked||e?.code!=='KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID')throw e;journalBlocked=true}
      for(const entry of chain?.completed??[]){
        if(entry.intent.activationId!==input.activationId)continue
        const j=checkJournal(entry.intent,{r})
        if(r.status!==(j.choice==='activate'?'prepared':'activated'))invalidJournal()
        r=resolvedRecord(r,j,entry.outcome,entry.resolvedAt)
      }
    }else{
      tx=await checkedChildren(dir,input.activationId);path=join(tx,'record.json');r=await readJson(path)
    }
    if(r.type!==TYPE||r.activationId!==input.activationId||!same(r.target,frozenTarget(target))||!sameScope(r.scope,a.scope)||
       !['prepared','activated','rolled-back','unchanged'].includes(r.status)||r.reviewDigest!==digest(r)||!HEX(r.baselineSha256)||!HEX(r.candidateSha256)||
       r.evaluation?.decision!=='ACCEPTED')fail('KC_WIKISKILL_ACTIVATION_RECORD_INVALID')
    const validAction=(x,choice,from,to)=>x?.choice===choice&&x.reviewDigest===r.reviewDigest&&x.reviewer===r.scope.principal&&
      x.fromSha256===from&&x.toSha256===to&&x.committed===true&&typeof x.admittedAt==='string'&&x.approvalDigest===sha256(jsonBytes(actionReceipt(x)))
    if(['activated','rolled-back'].includes(r.status)&&!validAction(r.activationReceipt,'activate',r.baselineSha256,r.candidateSha256)||
       r.status==='rolled-back'&&!validAction(r.rollbackReceipt,'rollback',r.candidateSha256,r.baselineSha256))fail('KC_WIKISKILL_ACTIVATION_RECORD_INVALID')
    if(!winJournal){baseline=await secureRead(join(tx,'baseline.md'),MAX_SOURCE);candidate=await secureRead(join(tx,'candidate.md'),MAX_SOURCE)}
    if(sha256(baseline)!==r.baselineSha256||sha256(candidate)!==r.candidateSha256)fail('KC_WIKISKILL_ACTIVATION_RECORD_INVALID')
    return {a,target,dir,tx,path,r,baseline,candidate,journalBlocked,active:join(dir.path,'active.json')}
  }
  async function status(input){
    const opts=optsFor(input),o=await record(input,opts,{allowBlocked:true})
    let journal,recoveryBlocked=o.journalBlocked
    try{journal=await maybeActive(o.dir,opts)}catch(e){if(e?.code!=='KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID')throw e;recoveryBlocked=true}
    return {...metadata(o.r),recoveryRequired:!!journal||recoveryBlocked,recoveryBlocked,
      ...(recoveryBlocked?{recoveryError:'KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID'}:{}),
      activeActivationId:journal?.activationId??null,currentSha256:(await readCurrent(o.a,o.target,opts)).sha}
  }
  async function prepare(input){
    const opts=optsFor(input),{a,target}=await current(input,opts)
    await assertUnambiguous(a,target,opts)
    const ev=await exactEvaluation(input,opts),live=await readCurrent(a,target,opts)
    const bs=sha256(ev.baseline),cs=sha256(ev.candidate)
    if(live.sha!==bs)fail('KC_WIKISKILL_BASELINE_CHANGED')
    const old=await validateNative(ev.baseline,target.name,opts),next=await validateNative(ev.candidate,target.name,opts)
    // Invocation policy is part of consent; existing discoverability cannot
    // be changed silently or replaced by a new name. Actual body is reviewed.
    if(!same(old.invocation,next.invocation)||!await catalogMatches(a,target,old))fail('KC_WIKISKILL_CANDIDATE_NATIVE_INVALID')
    const activationId=uuid('wkact'),r={type:TYPE,activationId,target:frozenTarget(target),scope:a.scope,evaluation:ev.evaluation,
      baselineSha256:bs,candidateSha256:cs,status:'prepared',createdAt:new Date().toISOString()}
    r.reviewDigest=digest(r)
    await confirmed(input.authorizeSelection,{kind:'wikiskill-activation-preparation',...metadata(r),baselineBytes:ev.baseline.length,candidateBytes:ev.candidate.length},opts)
    const now=await current(input,opts)
    if(!sameAuthority(now.a,a)||!same(frozenTarget(now.target),r.target)||(await readCurrent(now.a,now.target,opts)).sha!==bs)fail('KC_WIKISKILL_BASELINE_CHANGED')
    await exactEvaluation(input,opts,r)
    const dir=await targetDir(target,opts)
    if(await maybeActive(dir,opts))fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')
    if(winJournal){await winJournal.prepare(dir,activationId,r,ev.baseline,ev.candidate,opts);await ensureAuthorized(opts);return metadata(r)}
    const tx=await createDir(join(dir.path,activationId))
    try{await exclusiveWrite(join(tx.path,'baseline.md'),ev.baseline);await exclusiveWrite(join(tx.path,'candidate.md'),ev.candidate);await exclusiveWrite(join(tx.path,'record.json'),jsonBytes(r));await syncDir(tx.path);await syncDir(dir.path);await ensureAuthorized(opts);return metadata(r)}
    catch(e){await confirmDir(tx);await fs.rm(tx.path,{recursive:true,force:true});throw e}
  }
  async function readVersion(input){
    const opts=optsFor(input),o=await record(input,opts),bytes=input.role==='baseline'?o.baseline:input.role==='candidate'?o.candidate:fail('KC_WIKISKILL_VERSION_INVALID')
    const offset=input.offset??0,maxBytes=input.maxBytes??64*1024
    if(!Number.isSafeInteger(offset)||offset<0||offset>bytes.length||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>64*1024)fail('KC_REVIEW_PAGE_INVALID')
    const end=Math.min(bytes.length,offset+maxBytes);await ensureAuthorized(opts)
    return {encoding:'base64',data:bytes.subarray(offset,end).toString('base64'),offset,nextOffset:end<bytes.length?end:null,totalBytes:bytes.length,sha256:sha256(bytes),reviewDigest:o.r.reviewDigest}
  }
  async function history(input){
    const opts=optsFor(input),{target}=await current(input,opts),dir=await targetDir(target,opts,{create:false}),out=[]
    if(!dir){await ensureAuthorized(opts);return out}
    for(const name of await fs.readdir(dir.path)){
      if(!/^wkact_[a-f0-9]{32}$/.test(name))continue
      const o=await record({...input,activationId:name},opts);out.push(metadata(o.r))
    }
    await ensureAuthorized(opts);return out.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
  }
  function checkJournal(j,o){
    if(!j||j.type!==TYPE||j.activationId!==o.r.activationId||j.reviewDigest!==o.r.reviewDigest||!['activate','rollback'].includes(j.choice)||
       j.reviewer!==o.r.scope.principal||typeof j.admittedAt!=='string'||j.approvalDigest!==sha256(jsonBytes(actionReceipt(j)))||j.fromSha256!==(j.choice==='activate'?o.r.baselineSha256:o.r.candidateSha256)||j.toSha256!==(j.choice==='activate'?o.r.candidateSha256:o.r.baselineSha256))invalidJournal()
    return j
  }
  function resolvedRecord(prior,j,outcome,now){
    const r={...prior}
    if(outcome==='changed'){r.status=j.choice==='activate'?'activated':'rolled-back';r[j.choice==='activate'?'activatedAt':'rolledBackAt']??=now;r[j.choice==='activate'?'activationReceipt':'rollbackReceipt']={...actionReceipt(j),approvalDigest:j.approvalDigest,committed:true}}
    else if(j.choice==='activate')r.status='unchanged'
    return r
  }
  async function finish(o,j,outcome,opts){
    await ensureAuthorized(opts)
    const now=new Date().toISOString(),r=resolvedRecord(o.r,j,outcome,now)
    // A rollback interrupted before publication leaves the prior activated
    // record active. Do not report rollback successful. Windows retains
    // immutable receipts; Mac uses its original durable record + removal.
    const receipt=winJournal?await winJournal.finish(o.dir,j,outcome,now,opts):await durable(o.path,r)
    if(!winJournal)await removeActive(o.dir,o.active,j)
    return {...metadata(r),committed:outcome==='changed',activated:r.status==='activated',rolledBack:r.status==='rolled-back',warnings:receipt.warnings}
  }
  async function mutate(input,choice){
    const opts=optsFor(input),o=await record(input,opts)
    if(input.reviewDigest!==o.r.reviewDigest||o.r.status!==(choice==='activate'?'prepared':'activated'))fail('KC_WIKISKILL_ACTIVATION_STATE_CHANGED')
    const before=choice==='activate'?o.baseline:o.candidate,after=choice==='activate'?o.candidate:o.baseline,from=sha256(before),to=sha256(after)
    await assertUnambiguous(o.a,o.target,opts)
    if((await readCurrent(o.a,o.target,opts)).sha!==from)fail('KC_WIKISKILL_TARGET_CHANGED')
    if(choice==='activate')await exactEvaluation({...input,evaluationId:o.r.evaluation.evaluationId,reviewId:o.r.evaluation.reviewId,
      expectedEvaluationDigest:o.r.evaluation.reviewDigest,expectedReviewReceiptDigest:o.r.evaluation.receiptDigest},opts,o.r)
    const parsed=await validateNative(after,o.target.name,opts)
    await confirmed(input.authorizeHuman,{kind:'wikiskill-'+choice,...metadata(o.r),currentSha256:from,newSha256:to},opts)
    if(activeCalls.has(o.active))fail('KC_WIKISKILL_ACTIVATION_BUSY')
    activeCalls.add(o.active)
    try{
      const now=await record(input,opts)
      if(!sameAuthority(now.a,o.a)||now.r.status!==o.r.status||now.r.reviewDigest!==o.r.reviewDigest||await maybeActive(now.dir,opts))fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')
      if(choice==='activate')await exactEvaluation({...input,evaluationId:o.r.evaluation.evaluationId,reviewId:o.r.evaluation.reviewId,
        expectedEvaluationDigest:o.r.evaluation.reviewDigest,expectedReviewReceiptDigest:o.r.evaluation.receiptDigest},opts,o.r)
      await assertUnambiguous(now.a,now.target,opts)
      const live=await readCurrent(now.a,now.target,opts)
      if(live.sha!==from)fail('KC_WIKISKILL_TARGET_CHANGED')
      await ensureAuthorized(opts)
      const j={type:TYPE,activationId:o.r.activationId,reviewDigest:o.r.reviewDigest,choice,reviewer:o.r.scope.principal,fromSha256:from,toSha256:to,admittedAt:new Date().toISOString()}
      j.approvalDigest=sha256(jsonBytes(actionReceipt(j)))
      // Exclusive durable intent before touching the native Skill. A crash
      // after admission leaves a recovery record; never blindly replay.
      await admit(now.dir,now.active,j,opts)
      const latest=await current(input,opts),rechecked=await readCurrent(latest.a,latest.target,opts)
      if(!sameAuthority(latest.a,o.a)||rechecked.sha!==from||rechecked.version!==live.version)fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')
      await ensureAuthorized(opts)
      let receipt
      try{receipt=await latest.a.nativeFs.writeBytes(rechecked.nt,after,{kind:'replaceIfVersion',version:rechecked.version},opts.signal,latest.a.ctx.get('sandboxPolicy').resolve({session:latest.a.agent.session}))}
      catch{fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')}
      if(receipt?.operation!=='update')fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')
      await waitCatalog(input,opts,parsed,to,o.a)
      return finish(now,j,'changed',opts)
    }finally{activeCalls.delete(o.active)}
  }
  async function recover(input){
    const opts=optsFor(input),o=await record(input,opts)
    if(input.reviewDigest!==o.r.reviewDigest||activeCalls.has(o.active))fail('KC_WIKISKILL_ACTIVATION_BUSY')
    const j=checkJournal(await maybeActive(o.dir,opts),o),live=await readCurrent(o.a,o.target,opts)
    if(![j.fromSha256,j.toSha256].includes(live.sha))fail('KC_WIKISKILL_TARGET_CHANGED')
    const changed=live.sha===j.toSha256
    if(j.choice==='activate'&&(!['prepared','activated','unchanged'].includes(o.r.status)||o.r.status==='activated'&&!changed||o.r.status==='unchanged'&&changed)||
       j.choice==='rollback'&&(!['activated','rolled-back'].includes(o.r.status)||o.r.status==='rolled-back'&&!changed))
      fail('KC_WIKISKILL_ACTIVATION_STATE_CHANGED')
    // Recovery never mutates the Skill. Still require the trusted native
    // profile/owner to affirm there is no other admitted active writer;
    // otherwise an earlier process could complete after an "unchanged" receipt.
    await confirmed(input.confirmRecoveryExclusive,{kind:'wikiskill-activation-exclusive-recovery',...metadata(o.r),choice:j.choice},opts)
    await confirmed(input.authorizeHuman,{kind:'wikiskill-activation-recovery',...metadata(o.r),choice:j.choice,currentSha256:live.sha,observed:changed?'changed':'unchanged'},opts)
    if(activeCalls.has(o.active))fail('KC_WIKISKILL_ACTIVATION_BUSY')
    activeCalls.add(o.active)
    try{
      const now=await record(input,opts),active=checkJournal(await maybeActive(now.dir,opts),now)
      if(!sameAuthority(now.a,o.a)||!same(active,j))fail('KC_WIKISKILL_ACTIVATION_STATE_CHANGED')
      await confirmed(input.confirmRecoveryExclusive,{kind:'wikiskill-activation-exclusive-recovery',...metadata(now.r),choice:j.choice},opts)
      const expected=await validateNative(live.sha===now.r.baselineSha256?now.baseline:now.candidate,now.target.name,opts)
      await waitCatalog(input,opts,expected,live.sha,o.a)
      return finish(now,j,changed?'changed':'unchanged',opts)
    }finally{activeCalls.delete(o.active)}
  }
  return Object.freeze({updateIdle:()=>activeCalls.size===0,listTargets:async input=>{const opts=optsFor(input);return (await targets(await authority(opts))).map(targetView)},
    prepare,readVersion,status,history,activate:input=>mutate(input,'activate'),rollback:input=>mutate(input,'rollback'),recover})
}
