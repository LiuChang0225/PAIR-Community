// Windows ordinary process-recovery journal for the existing native Skill
// activation service. Trusted host composition only: no UI/path grant,
// separate runtime, duplicate Win32 code, or product admission decision.
import * as fs from 'node:fs/promises'
import { join,basename } from 'node:path'
import {canonicalDir,ensureAuthorized,jsonBytes,sha256,uuid,objectId,MAX_META,MAX_SOURCE,fail} from '../core/common.mjs'
const FORMAT='pair-windows-wikiskill-journal-v1'
import {createWindowsPrivatePublication} from './windows-private-publication.mjs'
const HEX=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const invalid=()=>fail('KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID')
const unavailable=()=>fail('KC_WIKISKILL_ACTIVATION_UNQUALIFIED')
const same=(a,b)=>sha256(jsonBytes(a))===sha256(jsonBytes(b))
const keys=(o,k)=>o&&typeof o==='object'&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x))
const slot=(n,kind)=>'wkj-'+String(n).padStart(12,'0')+'-'+kind+'.json'
const validSeq=n=>Number.isSafeInteger(n)&&n>=1&&n<1e12
const activationIdOk=x=>objectId(x)&&/^wkact_[a-f0-9]{32}$/.test(x)

// Pure state projection, shared by the native reader and source regression.
// Every completed receipt retains its actual preceding intent and outcome.
// Missing/gapped/orphan records or mismatched link fail closed.
export function decodeWindowsWikiSkillJournal(rows,validateIntent){
 if(typeof validateIntent!=='function'||!Array.isArray(rows))invalid()
 const records=new Map()
 for(const item of rows){
  const match=/^wkj-([0-9]{12})-(intent|receipt)\.json$/.exec(item?.name??'')
  if(!match||records.has(item.name)||!validSeq(Number(match[1]))||!item.record||typeof item.record!=='object')invalid()
  records.set(item.name,item.record)
 }
 let sequence=1,previous=null,active=null
 const completed=[],states=new Map()
 while(records.size){
  const name=slot(sequence,'intent'),i=records.get(name)
  if(!keys(i,['format','sequence','previousReceiptSha256','intent'])||i.format!==FORMAT||i.sequence!==sequence||i.previousReceiptSha256!==previous)invalid()
  validateIntent(i.intent)
  const state=states.get(i.intent.activationId)??'prepared'
  if(state!==(i.intent.choice==='activate'?'prepared':'activated'))invalid()
  const intentSha256=sha256(jsonBytes(i));records.delete(name)
  const endName=slot(sequence,'receipt'),r=records.get(endName)
  if(!r){
   if(records.size)invalid()
   active={sequence,intent:i.intent,intentSha256};break
  }
  if(!keys(r,['format','sequence','intentSha256','outcome','resolvedAt'])||r.format!==FORMAT||r.sequence!==sequence||r.intentSha256!==intentSha256||
    !['changed','unchanged'].includes(r.outcome)||typeof r.resolvedAt!=='string'||!Number.isFinite(Date.parse(r.resolvedAt)))invalid()
  records.delete(endName)
  completed.push({intent:i.intent,outcome:r.outcome,resolvedAt:r.resolvedAt})
  states.set(i.intent.activationId,r.outcome==='changed'?(i.intent.choice==='activate'?'activated':'rolled-back'):(i.intent.choice==='activate'?'unchanged':'activated'))
  previous=sha256(jsonBytes(r));sequence++
  if(!validSeq(sequence))invalid()
 }
 return {active,completed,nextSequence:sequence,previousReceiptSha256:previous}
}
// No duplicate native binding or publication helper. The trusted private
// host capability is the same bounded immutable publisher used by other
// independently approved private transaction coordinators.
export async function createWindowsWikiSkillJournal({transactionRoot,nativeModuleRoot,privateStorage,validateIntent,validateIntentRecord}={}){
 if(process.platform!=='win32'||typeof privateStorage?.verifyPrivateEntry!=='function'||typeof validateIntent!=='function'||typeof validateIntentRecord!=='function')unavailable()
 let publication
 try{publication=await createWindowsPrivatePublication({transactionRoot,nativeModuleRoot,privateStorage})}catch(e){if(['OPERATION_CANCELLED','SCOPE_REVOKED'].includes(e?.code))throw e;unavailable()}
 const {root,checkDir,readPrivate:read}=publication
 async function parsed(dir,name,opts){
  try{const bytes=await read(dir,name,MAX_META,opts),record=JSON.parse(bytes.toString('utf8'));if(!bytes.equals(jsonBytes(record)))invalid();return record}
  catch(e){if(['OPERATION_CANCELLED','SCOPE_REVOKED','KC_WIKISKILL_ACTIVATION_UNQUALIFIED'].includes(e?.code))throw e;if(e?.code==='WINDOWS_PRIVATE_PUBLICATION_UNAVAILABLE')unavailable();invalid()}
 }
 async function scan(dir,opts){
  try{
   await checkDir(dir,opts)
   // A Windows journal never treats a leftover POSIX active entry as
   // absent or migrates it by guessing. Unknown published names block.
   const names=await fs.readdir(dir.path),rows=[]
   if(names.some(n=>n.toLowerCase()==='active.json'||n.toLowerCase().startsWith('.active-stage-')))invalid()
   for(const name of names.filter(n=>n.toLowerCase().startsWith('wkj-')).sort())rows.push({name,record:await parsed(dir,name,opts)})
   await checkDir(dir,opts)
   // Do not accept a mixed observation while another ordinary writer is
   // publishing. Caller must retry from fresh actual state.
   const again=(await fs.readdir(dir.path)).filter(n=>n.toLowerCase().startsWith('wkj-')).sort()
   if(!same(again,rows.map(x=>x.name)))invalid()
   const chain=decodeWindowsWikiSkillJournal(rows,validateIntent)
   // Each recorded action must refer to an actual immutable prepared
   // record within this exact target. No orphan completed entry.
   const byId=new Map(),intents=[...chain.completed.map(x=>x.intent),...(chain.active?[chain.active.intent]:[])]
   for(const intent of intents){
    const activationId=intent.activationId
    if(!activationIdOk(activationId))invalid()
    let initial=byId.get(activationId)
    if(!initial){
     const tx=await canonicalDir(join(dir.path,activationId))
     initial=await parsed(tx,'record.json',opts);byId.set(activationId,initial)
    }
    if('target_'+initial.target?.id!==basename(dir.path))invalid()
    validateIntentRecord(intent,initial)
   }
   return chain
  }catch(e){if(['OPERATION_CANCELLED','SCOPE_REVOKED','KC_WIKISKILL_ACTIVATION_UNQUALIFIED'].includes(e?.code))throw e;if(e?.code==='WINDOWS_PRIVATE_PUBLICATION_UNAVAILABLE')unavailable();invalid()}
 }
 async function publish(dir,name,value,opts){
  try{return await publication.publishNewRecord(dir,name,jsonBytes(value),opts)}
  catch(e){
   if(['OPERATION_CANCELLED','SCOPE_REVOKED'].includes(e?.code))throw e
   if(e?.code==='WINDOWS_PRIVATE_PUBLICATION_UNAVAILABLE')unavailable()
   fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')
  }
 }
 return Object.freeze({
  async prepareValidation(bytes,opts){
   // Same bounded private-root and actual empty-file observation as the
   // journal. Never expose proposed Skill content to a directory that merely
   // looks local or to the actual live Agent before human review.
   await checkDir(root,opts)
   const work=await publication.ensurePrivateDirectory(root,uuid('validate'),opts,{create:true})
   const dir=await publication.ensurePrivateDirectory(work,'skill',opts,{create:true})
   const owned=await publication.writeNewPrivateFile(dir,'SKILL.md',bytes,opts,{limit:MAX_SOURCE})
   return Object.freeze({work,dir,async dispose(){
    // Cleanup only this exact, privately observed scratch. If authorization,
    // identity, complete expected bytes, or ordinary emptiness cannot be
    // established, retain it in the bounded private root rather than
    // recursively removing unfamiliar entries.
    await ensureAuthorized(opts);await checkDir(work,opts);await checkDir(dir,opts)
    if(!same(await fs.readdir(work.path),['skill'])||!same(await fs.readdir(dir.path),['SKILL.md'])||
       !(await read(dir,'SKILL.md',MAX_SOURCE,opts)).equals(bytes))invalid()
    const file=join(dir.path,'SKILL.md'),current=await fs.lstat(file,{bigint:true})
    if(!current.isFile()||current.isSymbolicLink()||current.nlink!==1n||
      current.dev!==owned.dev||current.ino!==owned.ino||current.size!==owned.size||
      current.mtimeNs!==owned.mtimeNs||current.ctimeNs!==owned.ctimeNs)invalid()
    await ensureAuthorized(opts);await checkDir(dir,opts);await fs.unlink(file)
    await ensureAuthorized(opts);await checkDir(dir,opts);await fs.rmdir(dir.path)
    await ensureAuthorized(opts);await checkDir(work,opts);await fs.rmdir(work.path)
   }})
  },
  async targetDir(id,opts,{create=false}={}){
   if(!HEX(id))invalid()
   return publication.ensurePrivateDirectory(root,'target_'+id,opts,{create})
  },
  async prepare(dir,activationId,record,baseline,candidate,opts){
   if(!activationIdOk(activationId))invalid()
   await checkDir(dir,opts)
   if((await scan(dir,opts)).active)fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')
   const pin=await publication.ensurePrivateDirectory(dir,'.prepare-'+uuid('new'),opts,{create:true})
   for(const [name,bytes] of [['baseline.md',baseline],['candidate.md',candidate],['record.json',jsonBytes(record)]]){
    await publication.writeNewPrivateFile(pin,name,bytes,opts,{limit:name==='record.json'?MAX_META:MAX_SOURCE})
    if(!(await read(pin,name,name==='record.json'?MAX_META:MAX_SOURCE,opts)).equals(bytes))invalid()
   }
   const actual=await publication.publishPreparedDirectory(dir,pin,activationId,opts)
   for(const [name,bytes] of [['baseline.md',baseline],['candidate.md',candidate],['record.json',jsonBytes(record)]])
    if(!(await read(actual,name,name==='record.json'?MAX_META:MAX_SOURCE,opts)).equals(bytes))invalid()
  },
  async readPrepared(dir,activationId,opts){
   if(!activationIdOk(activationId))invalid()
   await checkDir(dir,opts)
   const tx=await canonicalDir(join(dir.path,activationId));await checkDir(tx,opts)
   const initial=await parsed(tx,'record.json',opts)
   const baseline=await read(tx,'baseline.md',MAX_SOURCE,opts),candidate=await read(tx,'candidate.md',MAX_SOURCE,opts)
   return {tx,initial,baseline,candidate}
  },
  scan,
  async admit(dir,j,opts){
   validateIntent(j);const state=await scan(dir,opts)
   if(state.active)fail('KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED')
   if(!activationIdOk(j.activationId))invalid()
   const tx=await canonicalDir(join(dir.path,j.activationId)),initial=await parsed(tx,'record.json',opts)
   if('target_'+initial.target?.id!==basename(dir.path))invalid()
   validateIntentRecord(j,initial)
   const last=state.completed.filter(x=>x.intent.activationId===j.activationId).at(-1)
   const projected=!last?'prepared':last.intent.choice==='activate'?(last.outcome==='changed'?'activated':'unchanged'):(last.outcome==='changed'?'rolled-back':'activated')
   if(projected!==(j.choice==='activate'?'prepared':'activated'))fail('KC_WIKISKILL_ACTIVATION_STATE_CHANGED')
   const sequence=state.nextSequence,value={format:FORMAT,sequence,previousReceiptSha256:state.previousReceiptSha256,intent:j}
   await publish(dir,slot(sequence,'intent'),value,opts)
   const active=(await scan(dir,opts)).active
   if(!active||active.sequence!==sequence||!same(active.intent,j))invalid()
  },
  async finish(dir,j,outcome,resolvedAt,opts){
   const state=await scan(dir,opts),active=state.active
   if(!active||!same(active.intent,j)||!['changed','unchanged'].includes(outcome)||typeof resolvedAt!=='string'||!Number.isFinite(Date.parse(resolvedAt)))invalid()
   const value={format:FORMAT,sequence:active.sequence,intentSha256:active.intentSha256,outcome,resolvedAt}
   await publish(dir,slot(active.sequence,'receipt'),value,opts)
   const after=await scan(dir,opts),end=after.completed.find(x=>same(x.intent,j))
   if(!end||end.outcome!==outcome||end.resolvedAt!==resolvedAt)invalid()
   // Actual ordinary process recovery/observation is not a hardware power
   // loss guarantee. Never remove this durable intent or observed receipt.
   return {committed:true,warnings:['COMMIT_DURABILITY_UNCONFIRMED']}
  }
 })
}
