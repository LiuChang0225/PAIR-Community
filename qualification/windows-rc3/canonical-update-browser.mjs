// Real native UI observation. Only synthetic local meeting/session data,
// original browser controls for Prepare/Restart, no model/send or test relay.
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {qualificationMetadataDiagnostic} from '../../distribution/enterprise-update/update-panel-controller.mjs'

const sha=b=>createHash('sha256').update(b).digest('hex')
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x)
// Ordinary native SessionController.createMinted uses session-randomUUID().
// Do not confuse that owner identity with a Meeting or update grant UUID.
export const nativeSessionId=x=>typeof x==='string'&&/^session-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x)
// Native Pi uses session/prompt, and the alternate source session uses
// session/submitText. Count admission attempts at transport irrespective of
// success; primary byte equality alone misses a refused/replayed prompt.
const sendEndpoints=new Set(['session/prompt','session/submitText','session/send','session/sendMessage','session/followup','session/submitProviderPreviewText'])
export function isNativeSendEndpoint(endpoint){
 return typeof endpoint==='string'&&sendEndpoints.has(endpoint.startsWith('/api/')?endpoint.slice('/api/'.length):endpoint)
}
export function createNativeSendObserver(){
 let count=0
 const observe=(...endpoints)=>{if(!endpoints.some(isNativeSendEndpoint))return false;count++;return true}
 return Object.freeze({
  http(path){return typeof path==='string'&&path.startsWith('/api/')&&observe(path)},
  frame(frame){return observe(frame?.endpoint,frame?.method)},
  count:()=>count
 })
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
export async function until(f,ms,label){
 const end=performance.now()+ms
 do{const x=await f();if(x)return x;await sleep(80)}while(performance.now()<end)
 throw Error('Native browser deadline: '+label)
}
export const sameOriginDraftScope=(original,current)=>original===current?'same-origin-required':'unverified-different-origin'
const physicalBytes=(p,limit)=>{
 const s=lstatSync(p);assert(s.isFile()&&!s.isSymbolicLink()&&realpathSync(p)===p&&s.size<=limit)
 return readFileSync(p)
}
const physicalDirectory=p=>assert(lstatSync(p).isDirectory()&&!lstatSync(p).isSymbolicLink()&&realpathSync(p)===p)
export function meetingWitness(profile,id){
 assert(uuid(id));const dir=join(profile,'pair','meetings');physicalDirectory(dir);physicalDirectory(join(dir,id))
 const pcm=physicalBytes(join(dir,id,'0.pcm'),3200);assert.equal(pcm.length,3200);assert(pcm.every(x=>x===0))
 return {metadataSha256:sha(physicalBytes(join(dir,id+'.json'),1024*1024)),pcmSha256:sha(pcm),pcmBytes:pcm.length}
}
export function sessionWitness(profile,id){
 assert(nativeSessionId(id));const root=join(profile,'sessions');physicalDirectory(root)
 const projects=readdirSync(root,{withFileTypes:true});assert(projects.length<=128)
 const matches=[]
 for(const d of projects){
  if(!d.isDirectory())continue
  const project=join(root,d.name);physicalDirectory(project)
  const dir=join(project,id)
  if(!readdirSync(project).includes(id))continue
  physicalDirectory(dir)
  for(const n of readdirSync(dir))if(/^session\.v[1-9][0-9]*\.jsonl(?:\.zstd)?$/.test(n)){
   const bytes=physicalBytes(join(dir,n),16*1024*1024);assert(bytes.length>0)
   matches.push({name:n,sha256:sha(bytes),bytes:bytes.length})
  }
 }
 assert.equal(matches.length,1,'Actual native original primary session must already exist')
 return matches[0]
}
export function observedPanelValue(path,value){
 // Never persist cookie, grant, raw request/response, browser URL or token.
 const incoming=value.qualificationMetadataDiagnostic
 const diagnostic=incoming&&qualificationMetadataDiagnostic(incoming.step,{code:incoming.code,phase:incoming.nativePhase,causeCode:incoming.nativeCauseCode,win32Error:incoming.win32Error})
 const metrics=Object.fromEntries(['metadataAttempts','metadataReads','metadataBytes','archiveAttempts','archiveReads','archiveBytes','elapsedMs'].flatMap(key=>{
  const n=value.readMetrics?.[key]
  return typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER&&(key==='elapsedMs'||Number.isSafeInteger(n))?[[key,n]]:[]
 }))
 return {action:path.slice(path.lastIndexOf('/')+1),phase:value.phase,releaseIdentity:value.releaseIdentity,generation:value.generation,
  attemptId:value.attemptId,stageGeneration:value.stageGeneration,carrierGeneration:value.carrierGeneration,
  metadataVerified:value.metadataVerified,stageVerified:value.stageVerified,plannedHandoffQualification:value.plannedHandoffQualification,
  ended:value.ended,finalReadAccepted:value.finalReadAccepted,successorQualification:value.successorQualification,
  installAuthorized:value.installAuthorized,changed:value.changed?.map(({id,version,oldVersion,bytes})=>({id,version,oldVersion,bytes})),
  totalBytes:value.totalBytes,...diagnostic?{qualificationMetadataDiagnostic:diagnostic}:{},...Object.keys(metrics).length?{readMetrics:metrics}:{}}
}
export function assertObservedHandoff({events,fixture,scenario}) {
 const registered=events.find(x=>x.action==='notice'&&x.phase==='detected'&&x.releaseIdentity===fixture.releaseIdentity)
 assert(registered?.metadataVerified===true,'Actual native update notice missing')
 const staged=events.find(x=>x.action==='prepare-detected'&&x.phase==='staged'&&x.releaseIdentity===fixture.releaseIdentity)
 assert(staged?.stageVerified===true&&staged.plannedHandoffQualification===true&&uuid(staged.generation))
 assert.deepEqual(staged.changed,[{id:fixture.target.id,version:fixture.target.version,oldVersion:fixture.prior.version,bytes:fixture.target.artifact.bytes}])
 assert.equal(staged.totalBytes,fixture.target.artifact.bytes);assert.equal(staged.installAuthorized,false)
 assert.equal(events.filter(x=>x.action==='handoff-start'&&x.phase==='starting').length,1,'One actual panel restart only')
 const terminal=events.find(x=>x.action==='handoff-status'&&x.phase==='terminal'&&x.ended===true&&x.finalReadAccepted===true&&x.successorQualification===true)
 assert(terminal,'Actual native final-read/closed owner receipt missing')
 const expected=scenario==='rollback'?'rolled-back':'ready'
 const successor=events.find(x=>x.action==='handoff-successor-status'&&x.phase===expected&&x.stageGeneration===staged.generation&&x.releaseIdentity===fixture.releaseIdentity)
 assert(successor&&uuid(successor.attemptId)&&uuid(successor.carrierGeneration)&&successor.installAuthorized===false)
 // Native old handoff status may expose attempt only inside a grant; don't
 // extract or persist opaque authority material. Successor matches native
 // UI's own exact attempt/stage/release checks before it autonomously reloads.
 return {phase:expected,generation:staged.generation,attemptId:successor.attemptId,carrierGeneration:successor.carrierGeneration,
  changedBytes:staged.totalBytes,finalReadAccepted:true}
}

async function openContext({chromium,browserExe,userData,url}){
 const origin=new URL(url).origin
 assert(/^http:\/\/127\.0\.0\.1:[1-9]\d*$/.test(origin))
 const ctx=await chromium.launchPersistentContext(userData,{headless:true,executablePath:browserExe,chromiumSandbox:true,
  args:['--disable-background-networking','--disable-sync','--disk-cache-size=1048576','--media-cache-size=1048576'],
  viewport:{width:1440,height:900},locale:'en-US',serviceWorkers:'block'})
 const p=ctx.pages()[0]??await ctx.newPage();p.setDefaultTimeout(60000)
 const events=[],snapshots=new Map(),sendObserver=createNativeSendObserver();let remote=0,physical=0,navigations=0
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url())
  if(u.origin===origin||['data:','blob:','about:'].includes(u.protocol)){
   if(sendObserver.http(u.pathname))return r.abort()
   return r.continue()
  }
  remote++;return r.abort()
 })
 await ctx.routeWebSocket(u=>u.origin!==origin.replace('http:','ws:'),ws=>{remote++;ws.close()})
 p.on('framenavigated',f=>{if(f===p.mainFrame())navigations++})
 p.on('websocket',s=>{
  const u=new URL(s.url())
  if(u.origin!==origin.replace('http:','ws:')||u.pathname!=='/api/remote.mux'){remote++;return}
  const epoch=++physical
  s.on('framesent',e=>{try{sendObserver.frame(JSON.parse(e.payload))}catch{}})
  s.on('framereceived',e=>{try{const f=JSON.parse(e.payload);if(f.type==='item'&&f.value?.type==='snapshot'&&nativeSessionId(f.value.header?.id))snapshots.set(f.value.header.id,epoch)}catch{}})
 })
 p.on('response',r=>{
  const u=new URL(r.url())
  if(u.origin!==origin||!u.pathname.startsWith('/api/pair-enterprise-update-qualification/')||!r.ok())return
  void r.json().then(value=>{assert(events.length<2048);events.push(observedPanelValue(u.pathname,value))}).catch(()=>{})
 })
 const stats=()=>({remote,sends:sendObserver.count(),physical,navigations})
 return {ctx,p,origin,events,snapshots,stats,check(){assert.equal(remote,0,'Unexpected nonlocal request');assert.equal(sendObserver.count(),0,'Unexpected model send/replay')}}
}
async function openNative(view,url){
 const p=view.p
 await p.goto(url)
 // Actual stock onboarding, never configure models.
 const preview=p.getByRole('dialog').filter({hasText:/Preview notice|Preview release|预览版说明/}).last()
 const welcome=p.getByRole('dialog').filter({hasText:/Get started|Welcome|开始使用|Configure DeepSeek|配置官方/}).last()
 for(let i=0;i<4;i++){
  const ready=await until(async()=>await preview.isVisible()?'preview':await welcome.isVisible()?'welcome':await p.locator('[data-composer-session]').first().isVisible()?'composer':false,60000,'native onboarding or composer')
  if(ready==='composer')return
  if(ready==='preview'){await preview.getByRole('button',{name:/^(Continue|继续)$/}).click();await preview.waitFor({state:'hidden'})}
  else{const dismiss=welcome.getByRole('button',{name:/^(Close|Configure later|关闭|稍后配置)$/}).first();await dismiss.click();await welcome.waitFor({state:'hidden'})}
 }
 throw Error('Native onboarding not settled')
}
const meetingRPC=(p,route,data,pcm=false)=>p.evaluate(async({route,data,pcm})=>{
 const r=await fetch('/api/pair-meetings/'+route,data===undefined?{credentials:'same-origin'}:{method:'POST',credentials:'same-origin',
  headers:{'Content-Type':pcm?'application/octet-stream':'application/json','X-Pair-Meeting':'1'},body:pcm?new Uint8Array(3200):JSON.stringify(data)})
 if(!r.ok)throw Error('Native meeting metadata request rejected')
 return r.json()
},{route,data,pcm})
const sessionRPC=(p,method,request)=>p.evaluate(async({method,request,rpcId})=>{
 const endpoint='session/'+method
 const r=await fetch('/api/'+endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({type:'client-request',rpcId,method:endpoint,payload:{args:{request}}})})
 const value=await r.json()
 if(!r.ok||!value.result?.ok)throw Error('Native session metadata request rejected')
 return value.result.value
},{method,request,rpcId:randomUUID()})
const editorFor=(p,id)=>p.locator('[data-composer-session="'+id+'"] [contenteditable="true"][role="textbox"]').first()
const rowFor=(p,id)=>p.locator('[data-row-key="session:'+id+'"]')
async function storedDraft(p,id,draft){return await p.evaluate(({id,draft})=>{
 try{const s=JSON.parse(localStorage.getItem('dsh.conversation.'+id)??'null');return typeof s?.draft==='string'?s.draft===draft:s?.draft?.text===draft}catch{return false}
},{id,draft})}
async function assertSession(view,{id,draft},minEpoch,requireDraft){
 const {p,snapshots}=view,row=rowFor(p,id),editor=editorFor(p,id)
 await row.waitFor({timeout:60000})
 await until(async()=>await row.getAttribute('aria-selected')==='true'&&await editor.isVisible()&&(snapshots.get(id)??0)>=minEpoch,60000,'actual selected native session snapshot')
 if(requireDraft){
  assert.equal(await editor.innerText(),draft);assert(await storedDraft(p,id,draft))
 }
}
async function verifyMeeting(view,profile,record){
 const catalog=await meetingRPC(view.p,'catalog'),read=await meetingRPC(view.p,'record/'+record.id)
 assert.equal(catalog.records.length,1)
 assert.equal(catalog.records.filter(x=>x.id===record.id&&x.title===record.title).length,1)
 assert.equal(read.title,record.title);assert.equal(read.notes,record.notes);assert.equal(read.phase,'completed')
 assert.equal(read.samples,1600);assert.equal(read.nextSequence,1)
 assert.equal(read.revision,record.revision)
 assert.deepEqual(meetingWitness(profile,record.id),record.witness)
}
async function seedNative(view,profile,cwd){
 const {p}=view
 console.log('PAIR native browser: seed actual session metadata')
 const composer=p.locator('[data-composer-session]').first();await composer.waitFor()
 const id=await composer.getAttribute('data-composer-session');assert(nativeSessionId(id))
 const draft='PAIR UNSENT WINDOWS UPDATE DRAFT - KEEP EXACT',title='PAIR synthetic local session'
 // Existing ordinary native session API; title is metadata, never a model or
 // prompt. The additional ordinary session ensures a real multi-owner drain.
 const renamed=await sessionRPC(p,'rename',{sessionId:id,title});assert.equal(renamed.title,title);assert(Number.isSafeInteger(renamed.seq))
 const other=await sessionRPC(p,'create',{cwd});assert(nativeSessionId(other.sessionId)&&other.sessionId!==id)
 const otherTitle=await sessionRPC(p,'rename',{sessionId:other.sessionId,title:'PAIR synthetic companion session'});assert.equal(otherTitle.title,'PAIR synthetic companion session')
 console.log('PAIR native browser: create synthetic native PCM and metadata')
 const catalog=await meetingRPC(p,'catalog')
 assert.equal(catalog.providers.find(x=>x.id==='bailian')?.ready,false,'Cloud credentials forbidden')
 assert.equal(catalog.records.length,0)
 const record={id:randomUUID(),title:'PAIR synthetic update recording',notes:'Silent fixture PCM and local notes. No model.'}
 const created=await meetingRPC(p,'create',{id:record.id,title:record.title,mode:'microphone',provider:'bailian',language:'en'})
 assert.equal(created.id,record.id);assert.equal(created.samples,0);assert.equal(created.failure,'credential');assert.equal(created.transcription,'failed')
 const appended=await meetingRPC(p,'chunk/'+record.id+'/0',{},true)
 assert.equal(appended.samples,1600);assert.equal(appended.nextSequence,1)
 const finished=await meetingRPC(p,'finish',{id:record.id})
 assert.equal(finished.phase,'completed');assert.equal(finished.samples,1600);assert.equal(finished.nextSequence,1)
 const edited=await meetingRPC(p,'edit',{id:record.id,revision:finished.revision,patch:{notes:record.notes}})
 assert.equal(edited.notes,record.notes);record.revision=edited.revision;record.witness=meetingWitness(profile,record.id)
 await assertSession(view,{id,draft},1,false)
 await editorFor(p,id).fill(draft)
 await until(()=>storedDraft(p,id,draft),15000,'native draft persistence')
 await assertSession(view,{id,draft},1,true)
 const readPrimary=async id=>until(()=>{
  try{return sessionWitness(profile,id)}catch(e){if(e?.code==='ENOENT'||e?.message==='Actual native original primary session must already exist')return false;throw e}
 },30000,'native primary retained')
 const primary=await readPrimary(id),companion=await readPrimary(other.sessionId)
 await verifyMeeting(view,profile,record);view.check()
 return {session:{id,draft,primary,companionId:other.sessionId,companion},record}
}

export async function runNativeUpdateBrowser({chromium,browserExe,userData,url,profile,cwd,fixture,scenario,waitUpdateComplete}){
 const view=await openContext({chromium,browserExe,userData,url})
 try{
  await openNative(view,url)
  const seeded=await seedNative(view,profile,cwd)
  console.log('PAIR native browser: wait native notice and prepare')
  const p=view.p,toast=p.getByRole('status').filter({hasText:/A PAIR update is available|PAIR 有新版本/})
  await toast.waitFor({timeout:100000})
  await toast.getByRole('button',{name:/^(Prepare update|准备更新包)$/}).click()
  const dialog=p.getByRole('dialog',{name:/^(PAIR Update|PAIR 更新)$/})
  await dialog.waitFor()
  const restart=dialog.getByRole('button',{name:/^(Restart and update \(qualification\)|重启并更新（验收）)$/})
  await restart.waitFor({timeout:120000})
  await dialog.getByText(fixture.prior.version+' → '+fixture.target.version,{exact:true}).waitFor()
  await until(()=>view.events.find(x=>x.action==='prepare-detected'&&x.phase==='staged'),15000,'native panel staged response')
  const before=view.stats()
  console.log('PAIR native browser: click original restart once')
  await restart.click() // the one and only mutation request is the original UI
  const completion=await waitUpdateComplete()
  await until(()=>view.stats().navigations>before.navigations&&view.stats().physical>before.physical,145000,'native autonomous browser reload')
  assert.equal(new URL(p.url()).origin,view.origin,'Native successor must preserve origin')
  const observed=assertObservedHandoff({events:view.events,fixture,scenario})
  assert.equal(completion.phase,observed.phase)
  await assertSession(view,seeded.session,before.physical+1,true)
  await verifyMeeting(view,profile,seeded.record)
  console.log('PAIR native browser: actual selected draft and retained native bytes')
  assert.deepEqual(sessionWitness(profile,seeded.session.id),seeded.session.primary)
  assert.deepEqual(sessionWitness(profile,seeded.session.companionId),seeded.session.companion)
  view.check()
  return {seeded,origin:view.origin,observed,automaticReload:true,sameOriginDraft:true,noSend:true,physicalConnections:view.stats().physical}
 }catch(e){
  console.error('PAIR native browser update proof incomplete '+JSON.stringify({stats:view.stats(),events:view.events.slice(-20)}))
  throw e
 }finally{await view.ctx.close()}
}
export async function verifyNativeColdBrowser({chromium,browserExe,userData,url,profile,prior}){
 const view=await openContext({chromium,browserExe,userData,url})
 try{
  await openNative(view,url)
  const requireDraft=prior.origin===view.origin
  const row=rowFor(view.p,prior.seeded.session.id)
  // A new origin has no old navigation storage. The native session must still
  // be discoverable and readable; do not seed browser draft or claim its loss.
  if(requireDraft)await assertSession(view,prior.seeded.session,1,true)
  else {
   // Blank rows outside the current Workspace selection are deliberately
   // hidden in native navigation. The ordinary native list and immutable
   // primary bytes still establish both sessions on a different origin.
   const listed=await sessionRPC(view.p,'list',{})
   assert(listed.items.some(x=>x.sessionId===prior.seeded.session.id))
   assert(listed.items.some(x=>x.sessionId===prior.seeded.session.companionId))
   if(await row.isVisible()){
    if(await row.getAttribute('aria-selected')!=='true')await row.click()
    await assertSession(view,prior.seeded.session,1,false)
   }
  }
  await verifyMeeting(view,profile,prior.seeded.record)
  assert.deepEqual(sessionWitness(profile,prior.seeded.session.id),prior.seeded.session.primary)
  assert.deepEqual(sessionWitness(profile,prior.seeded.session.companionId),prior.seeded.session.companion)
  view.check()
  return {meetingPreserved:true,primaryPreserved:true,companionPreserved:true,noSend:true,
   draftScope:sameOriginDraftScope(prior.origin,view.origin),draftPreserved:requireDraft?true:null}
 }catch(e){console.error('PAIR native browser cold proof incomplete '+JSON.stringify({stats:view.stats()}));throw e}
 finally{await view.ctx.close()}
}
