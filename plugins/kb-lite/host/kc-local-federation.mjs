// Explicit local, read-only original KC two-plane federation. Trusted Host only.
// No MCP/browser parameters may supply filesystem paths or broaden a task grant.
import * as fs from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {basename,join,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {kcFederationRootsOverlap,pythonSystemEnvironment,canonicalDir,confirmDir,sha256,jsonBytes,MAX_META} from '../core/common.mjs'
import {runOriginalKc} from '../runtime/kc-original-runner.mjs'
import {Fault,observeWindowsFederationRoot,observePickedWindowsKcDirectory} from './bridge.mjs'
const worker=fileURLToPath(new URL('../runtime/kc-local-federation.py',import.meta.url))
const bad=code=>{throw new Fault(code)}
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x)
const separate=(a,b)=>{if(kcFederationRootsOverlap(a,b))bad('KC_FEDERATION_ROOT_OVERLAP')}
const integer=n=>Number.isSafeInteger(n)&&n>=0
const filesDigest=tree=>sha256(jsonBytes({files:tree.files.map(x=>[x.path,x.sha256,x.bytes]).sort((a,b)=>a[0].localeCompare(b[0])),directories:[...tree.directories].sort()}))
const controls=/[\x00-\x1f\\]/
function notePath(origin,path){
 if(typeof path!=='string'||controls.test(path)||isAbsolute(path)||!path.endsWith('.md')||path.split('/').some(s=>!s||s==='.'||s==='..'||s.startsWith('.')))return false
 return origin==='shared'?/^wiki\/(?:concepts|patterns)\/.+\.md$/.test(path):origin==='local'&&(/^wiki\/.+\.md$/.test(path)||['index.md','purpose.md','log.md','README.md','tables/customers.md'].includes(path))
}
function plainString(x){return typeof x==='string'?x:''}
function number(x){return Number.isFinite(x)?x:0}
function strings(x){return Array.isArray(x)?x.filter(v=>typeof v==='string'):[]}
function manifest(tree){
 if(!Array.isArray(tree?.files)||!Array.isArray(tree?.directories))bad('KC_FEDERATION_SOURCE_CHANGED')
 const m=new Map()
 for(const x of tree.files){
  if(typeof x.path!=='string'||!sha(x.sha256)||!integer(x.bytes)||m.has(x.path))bad('KC_FEDERATION_SOURCE_CHANGED')
  m.set(x.path,x)
 }
 return m
}
async function runWorker({python,job,input,signal}){
 signal.throwIfAborted()
 const r=await new Promise((resolve,reject)=>{
  let child,tooLarge=false,done=false,n=0
  const chunks=[]
  const finish=(err,x)=>{if(done)return;done=true;signal.removeEventListener('abort',abort);err?reject(err):resolve(x)}
  const abort=()=>child?.kill('SIGKILL')
  try{child=spawn(python,['-I','-B','-X','utf8',worker],{cwd:job,env:{...pythonSystemEnvironment(),HOME:job,USERPROFILE:job,TMPDIR:job,TEMP:job,TMP:job,LANG:'C.UTF-8',PYTHONUTF8:'1'},stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true})}catch{return finish(new Fault('KC_FEDERATION_RUNTIME_UNAVAILABLE'))}
  signal.addEventListener('abort',abort,{once:true})
  if(signal.aborted)abort()
  child.stdout.on('data',b=>{n+=b.length;if(n>MAX_META){tooLarge=true;child.kill('SIGKILL')}else chunks.push(b)})
  child.stderr.resume();child.stdin.on('error',()=>{})
  child.on('error',()=>finish(new Fault('KC_FEDERATION_RUNTIME_UNAVAILABLE')))
  child.on('close',(code,bySignal)=>{
    if(signal.aborted)return finish(new Fault('SCOPE_REVOKED'))
    if(tooLarge)return finish(new Fault('RESULT_TOO_LARGE'))
    let parsed;try{parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return finish(new Fault('KC_FEDERATION_RUNTIME_UNAVAILABLE'))}
    if(!parsed?.ok)return finish(new Fault(typeof parsed?.error==='string'&&/^[A-Z0-9_]+$/.test(parsed.error)?parsed.error:'KC_FEDERATION_SOURCE_CHANGED'))
    if(code!==0||bySignal!==null)return finish(new Fault('KC_FEDERATION_RUNTIME_UNAVAILABLE'))
    finish(null,parsed)
  })
  child.stdin.end(JSON.stringify(input))
 })
 signal.throwIfAborted();return r
}
export function createKcLocalFederation({kcRoot,pythonPath,jobRoot,signal:ownerSignal}={}){
 if(![kcRoot,pythonPath,jobRoot].every(x=>typeof x==='string'&&isAbsolute(x)))bad('KC_FEDERATION_RUNTIME_UNAVAILABLE')
 let closed=false,closing
 const grants=new Map(),pending=new Set()
 const life=new AbortController()
 const cleanup=async row=>{
  if(row.cleanup)return row.cleanup
  row.cleanup=(async()=>{await Promise.allSettled([...row.jobs]);if(row.work){await confirmDir(row.work);await fs.rm(row.work.path,{recursive:true,force:true})}})()
  return row.cleanup
 }
 function retire(scope){
  const row=grants.get(scope)
  if(!row)return Promise.resolve()
  grants.delete(scope);row.stop.abort();row.taskSignal?.removeEventListener('abort',row.abort)
  const work=cleanup(row);pending.add(work);void work.then(()=>pending.delete(work),()=>pending.delete(work));return work
 }
 function close(){
  if(closing)return closing
  closed=true;life.abort();ownerSignal?.removeEventListener('abort',ownerAbort)
  closing=(async()=>{await Promise.allSettled([...grants.keys()].map(retire));await Promise.allSettled([...pending])})()
  return closing
 }
 const ownerAbort=()=>void close()
 ownerSignal?.addEventListener('abort',ownerAbort,{once:true});if(ownerSignal?.aborted)ownerAbort()
 function validInput(input){
  if(closed||!input||typeof input.scope!=='string'||!input.scope||!(input.taskSignal instanceof AbortSignal)||input.taskSignal.aborted||input.requestSignal?.aborted||ownerSignal?.aborted||typeof input.guard!=='function'||!id(input.snapshotId))bad('SCOPE_REVOKED')
 }
 async function verifyGuard(input,row,operationSignal){
  validInput(input)
  if(row&&(grants.get(input.scope)!==row||input.taskSignal!==row.taskSignal||input.snapshotId!==row.snapshotId||row.stop.signal.aborted)||operationSignal?.aborted)bad('SCOPE_REVOKED')
  let allowed=false;try{allowed=await input.guard()===true}catch{}
  if(!allowed)bad('SCOPE_REVOKED')
  validInput(input)
  if(row&&(grants.get(input.scope)!==row||row.stop.signal.aborted)||operationSignal?.aborted)bad('SCOPE_REVOKED')
 }
 const operationSignal=(input,row)=>AbortSignal.any([life.signal,row.stop.signal,input.taskSignal,...(input.requestSignal?[input.requestSignal]:[]),...(ownerSignal?[ownerSignal]:[])])
 const publicRow=r=>({connected:true,grantId:r.id,snapshotId:r.snapshotId,localDigest:r.local.digest,sharedDigest:r.shared.digest,sharedLabel:r.label,localNoteCount:[...r.local.notes.values()].filter(x=>notePath('local',x.path)).length,sharedNoteCount:[...r.shared.notes.values()].filter(x=>notePath('shared',x.path)).length,remoteTierEnabled:false})
 async function capture(row,input,source,kind,destination,signal,strictStage=false){
  await verifyGuard(input,row,signal)
  await confirmDir(source)
  if(destination)await confirmDir(destination)
  const result=await runWorker({python:pythonPath,job:row.work.path,input:{command:'capture',source,kind,...(destination?{destination}:{}),strictStage},signal})
  await verifyGuard(input,row,signal)
  return {tree:result,digest:filesDigest(result),notes:manifest(result)}
 }
 async function stable(row,input,signal){
  await verifyGuard(input,row,signal);await confirmDir(row.work)
  for(const [kind,plane] of [['local',row.local],['shared',row.shared]]){
   let actual,sealed
   try{actual=await capture(row,input,plane.source,kind,undefined,signal);sealed=await capture(row,input,plane.stage,kind,undefined,signal,true)}
   catch(err){if(['SCOPE_REVOKED','RESULT_TOO_LARGE','KC_FEDERATION_RUNTIME_UNAVAILABLE','KC_DIRECTORY_PLATFORM_UNQUALIFIED'].includes(err?.code))throw err;bad('KC_FEDERATION_SOURCE_CHANGED')}
   if(actual.digest!==plane.digest||sealed.digest!==plane.digest)bad('KC_FEDERATION_SOURCE_CHANGED')
  }
  await verifyGuard(input,row,signal)
 }
 function track(row,promise){
  row.jobs.add(promise);pending.add(promise)
  return promise.finally(()=>{row.jobs.delete(promise);pending.delete(promise)})
 }
 async function open(input){
  validInput(input)
  if(!input.sharedDirectory||typeof input.sharedDirectory.path!=='string'||typeof input.vaultStageRoot!=='string')bad('KC_FEDERATION_GRANT_REQUIRED')
  await verifyGuard(input)
  // Replacing a grant invalidates the former authority immediately, even if
  // the new user's chosen directory subsequently fails validation.
  const previous=retire(input.scope)
  const row={id:randomUUID(),snapshotId:input.snapshotId,stop:new AbortController(),taskSignal:input.taskSignal,jobs:new Set(),work:null,ready:false,label:basename(input.sharedDirectory.path)}
  row.abort=()=>void retire(input.scope)
  grants.set(input.scope,row);input.taskSignal.addEventListener('abort',row.abort,{once:true})
  const signal=operationSignal(input,row)
  const work=(async()=>{
   await previous;await verifyGuard(input,row,signal)
   const parent=await canonicalDir(jobRoot),localPin=await canonicalDir(input.vaultStageRoot),sharedPin=input.sharedDirectory
   await confirmDir(sharedPin);separate(localPin.path,sharedPin.path);separate(parent.path,localPin.path);separate(parent.path,sharedPin.path);separate(kcRoot,localPin.path);separate(kcRoot,sharedPin.path)
   await verifyGuard(input,row,signal);await confirmDir(parent)
   row.work=await canonicalDir(await fs.mkdtemp(join(parent.path,'kc-federation-')));await fs.chmod(row.work.path,0o700)
   const observe=async(pin,observer)=>{
    const result=await observer({python:pythonPath,path:pin.path,tempRoot:row.work.path,signal})
    if(result.base.dev!==pin.identity[0]||result.base.ino!==pin.identity[1])bad('KC_FEDERATION_SOURCE_CHANGED')
    await verifyGuard(input,row,signal);return result
   }
   if(process.platform==='win32'){
    if(!sharedPin.kcFederationSelection?.windows?.wiki)bad('KC_FEDERATION_GRANT_REQUIRED')
    localPin.kcFederationSelection=await observe(localPin,observeWindowsFederationRoot)
   }
   const make=async (source,kind)=>{
    const path=join(row.work.path,kind);await fs.mkdir(path,{mode:0o700});const stage=await canonicalDir(path)
    if(process.platform==='win32')stage.kcFederationStage=await observe(stage,observePickedWindowsKcDirectory)
    const sealed=await capture(row,input,source,kind,stage,signal)
    if(process.platform==='win32'){
     const selected=await observe(stage,observeWindowsFederationRoot)
     for(const part of ['base','parent'])if(selected.windows[part].id!==stage.kcFederationStage.windows[part].id||selected.windows[part].volume!==stage.kcFederationStage.windows[part].volume)bad('KC_FEDERATION_SOURCE_CHANGED')
     stage.kcFederationSelection=selected
    }
    return {source,stage,...sealed}
   }
   row.local=await make(localPin,'local');row.shared=await make(sharedPin,'shared')
   await stable(row,input,signal);row.ready=true
   return publicRow(row)
  })()
  try{return await track(row,work)}catch(err){if(grants.get(input.scope)===row)await retire(input.scope);throw err}
 }
 function rowOf(input){
  validInput(input);const r=grants.get(input.scope)
  if(!r?.ready||r.id!==input.grantId||r.snapshotId!==input.snapshotId||r.taskSignal!==input.taskSignal)bad('KC_FEDERATION_GRANT_REQUIRED')
  return r
 }
 async function status(input){
  validInput(input);await verifyGuard(input)
  const r=grants.get(input.scope)
  if(!r?.ready)return {connected:false}
  if(r.snapshotId!==input.snapshotId||r.taskSignal!==input.taskSignal){await retire(input.scope);return {connected:false}}
  await verifyGuard(input,r);return publicRow(r)
 }
 async function use(input,action){
  const row=rowOf(input),signal=operationSignal(input,row)
  // One explicit expensive query/graph/source operation per pinned grant, no
  // polling or background scanning. The caller can cancel it.
  if(row.jobs.size)bad('KC_BUSY')
  const work=(async()=>{await stable(row,input,signal);const result=await action(row,signal);await stable(row,input,signal);return {...publicRow(row),...result}})()
  try{return await track(row,work)}catch(err){if(err?.code==='KC_FEDERATION_SOURCE_CHANGED'||err?.code==='KC_DIRECTORY_CHANGED'||err?.code==='SCOPE_REVOKED'){if(grants.get(input.scope)===row)await retire(input.scope)}throw err}
 }
 function refOf(row,origin,path){
  if(!notePath(origin,path))bad('KC_FEDERATION_NOTE_NOT_FOUND')
  const hit=(origin==='local'?row.local:row.shared).notes.get(path)
  if(!hit)bad('KC_FEDERATION_SOURCE_CHANGED')
  return {origin,path,sha256:hit.sha256,bytes:hit.bytes}
 }
 async function original(row,command,options,signal){
  const result=await runOriginalKc({kcRoot,pythonPath,stageRoot:row.local.stage.path,sharedStageRoot:row.shared.stage.path,command,options,signal,grant:{shared:true},inlineBudgetBytes:MAX_META})
  try{if(!result.ok)bad('KC_ORIGINAL_COMMAND_FAILED');if(!result.data)bad('RESULT_TOO_LARGE');return result.data}finally{await result.dispose?.()}
 }
 async function query(input){
  if(typeof input.query!=='string'||!input.query.trim()||Buffer.byteLength(input.query)>32768||input.limit!==undefined&&(!Number.isSafeInteger(input.limit)||input.limit<1||input.limit>128))bad('KC_FEDERATION_QUERY_INVALID')
  return use(input,async (row,signal)=>{
   const data=await original(row,'vault-query',{query:input.query,federated:true,...(input.limit===undefined?{}:{limit:input.limit})},signal)
   if(data.remote_tier_enabled!==false||!Array.isArray(data.results)||data.total_results!==data.results.length)bad('KC_FEDERATION_SOURCE_CHANGED')
   const results=data.results.map(x=>{
    const origin=x.source_plane==='local_vault'?'local':x.source_plane==='ce_patterns'?'shared':null
    if(!origin||typeof x.id!=='string')bad('KC_FEDERATION_SOURCE_CHANGED')
    const path=origin==='shared'?x.id.replace(/^shared-patterns:\/\//,''):x.id
    const ref=refOf(row,origin,path)
    if(origin==='shared'&&(x.id!=='shared-patterns://'+path||x.rel_path!==path))bad('KC_FEDERATION_SOURCE_CHANGED')
    return {id:x.id,sourcePlane:x.source_plane,title:plainString(x.title),score:number(x.score),excerpt:plainString(x.excerpt),tags:strings(x.tags),ref}
   })
   return {dlpTriggered:data.dlp?.dlp_triggered===true,results}
  })
 }
 async function graph(input){
  return use(input,async (row,signal)=>{
   const stock=await original(row,'vault-graph',{mode:'json'},signal)
   if(!Array.isArray(stock.nodes)||!Array.isArray(stock.edges))bad('KC_FEDERATION_SOURCE_CHANGED')
   const nodes=stock.nodes.map(x=>{
    const origin=x.sourcePlane==='local_vault'?'local':x.sourcePlane==='ce_patterns'?'shared':null
    if(!origin||typeof x.id!=='string')bad('KC_FEDERATION_SOURCE_CHANGED')
    const path=origin==='shared'?x.id.replace(/^shared-patterns:\/\//,''):x.id
    const ref=refOf(row,origin,path)
    if(origin==='shared'&&(x.id!=='shared-patterns://'+path||x.ceRelPath!==path))bad('KC_FEDERATION_SOURCE_CHANGED')
    // Exact stock topology/layout/markdown; omit remote and scratch metadata.
    return {id:x.id,label:plainString(x.label),baseName:plainString(x.baseName),group:plainString(x.group),color:plainString(x.color),badge:plainString(x.badge),type:plainString(x.type),status:plainString(x.status),updated:plainString(x.updated),tags:strings(x.tags),aliases:strings(x.aliases),inDegree:number(x.inDegree),outDegree:number(x.outDegree),degree:number(x.degree),pagerank:number(x.pagerank),isOrphan:x.isOrphan===true,excerpt:plainString(x.excerpt),markdown:plainString(x.markdown),sourcePlane:x.sourcePlane,ceRelPath:origin==='shared'?path:'',canPromoteToAce:false,remotePublished:false,products:strings(x.products),layer:plainString(x.layer),x:number(x.x),y:number(x.y),z:number(x.z),ref}
   })
   const ids=new Set(nodes.map(x=>x.id))
   if(ids.size!==nodes.length||stock.edges.some(e=>!ids.has(e.source)||!ids.has(e.target)))bad('KC_FEDERATION_SOURCE_CHANGED')
   const data={vaultPath:'',cePatternsPath:'',vaultName:'Project Wiki + Shared Patterns',hasRemoteTier:false,hasSampleVault:false,isSampleMode:false,isStarterVault:false,customerNames:[],categories:stock.categories,epistemicTypes:stock.epistemicTypes,stats:stock.stats,tags:stock.tags,nodes,edges:stock.edges}
   // Render through the existing approved PAIR-family stock KC template/CSP
   // path on the exact safe data, never through an external server.
   const job=await canonicalDir(await fs.mkdtemp(join(row.work.path,'graph-render-')))
   let html
   try{html=(await runWorker({python:pythonPath,job:job.path,input:{command:'render',job:job.path,kcRoot,data},signal})).html}finally{await confirmDir(job);await fs.rm(job.path,{recursive:true,force:true})}
   if(typeof html!=='string')bad('KC_FEDERATION_RUNTIME_UNAVAILABLE')
   return {data,html,nodes:nodes.length,edges:data.edges.length}
  })
 }
 async function readNote(input){
  if(!input.ref||!['local','shared'].includes(input.ref.origin)||!notePath(input.ref.origin,input.ref.path)||!sha(input.ref.sha256)||!integer(input.ref.bytes)||!integer(input.offset??0)||!Number.isSafeInteger(input.maxBytes??65536)||(input.maxBytes??65536)<1||(input.maxBytes??65536)>65536)bad('KC_FEDERATION_NOTE_NOT_FOUND')
  return use(input,async(row,signal)=>{
   const ref=refOf(row,input.ref.origin,input.ref.path)
   if(ref.sha256!==input.ref.sha256||ref.bytes!==input.ref.bytes)bad('KC_FEDERATION_NOTE_NOT_FOUND')
   const source=(ref.origin==='local'?row.local:row.shared).stage
   const out=await runWorker({python:pythonPath,job:row.work.path,input:{command:'read',source,kind:ref.origin,path:ref.path,offset:input.offset??0,maxBytes:input.maxBytes??65536},signal})
   const offset=input.offset??0,length=Math.min(input.maxBytes??65536,ref.bytes-offset)
   if(out.sha256!==ref.sha256||out.bytes!==ref.bytes||typeof out.data!=='string'||length<0||out.offset!==offset||out.nextOffset!==(offset+length<ref.bytes?offset+length:null))bad('KC_FEDERATION_SOURCE_CHANGED')
   const decoded=Buffer.from(out.data,'base64')
   if(decoded.length!==length||decoded.toString('base64')!==out.data)bad('KC_FEDERATION_SOURCE_CHANGED')
   return {ref,sha256:ref.sha256,totalBytes:ref.bytes,offset:out.offset,nextOffset:out.nextOffset,encoding:'base64',data:out.data}
  })
 }
 async function revoke(input){validInput(input);await verifyGuard(input);await retire(input.scope);return {connected:false}}
 return Object.freeze({updateIdle:()=>grants.size===0&&pending.size===0,open,status,query,graph,readNote,revoke,retireScope:retire,close})
}
