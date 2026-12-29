import { spawn } from 'node:child_process'
import { mkdtemp, rm, realpath, lstat } from 'node:fs/promises'
import { isAbsolute, join, parse, dirname } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { pythonSystemEnvironment } from '../core/common.mjs'
const worker = fileURLToPath(new URL('../runtime/read_adapter.py', import.meta.url))
const limit = 12 * 1024 * 1024
const safeNote = x=>typeof x==='string'&&x.startsWith('wiki/')&&x.endsWith('.md')&&x.length<=240&&!x.includes('\\')&&!x.includes('\0')&&x.split('/').every(y=>y&&!y.startsWith('.'))
const safeRawNote=x=>typeof x==='string'&&x.startsWith('raw/')&&x.endsWith('.md')&&x.length<=240&&!/[\\\x00-\x1f]/.test(x)&&x.split('/').every(y=>y&&!y.startsWith('.'))
const safeId = x => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x)
export class Fault extends Error { constructor(code) { super(code); this.code=code } }
const fail = s => { throw new Fault(s) }
const key = s => {
  if (!s || ![s.principal,s.project,s.session].every(safeId)) fail('SCOPE_REQUIRED')
  return JSON.stringify([s.principal,s.project,s.session])
}
function jobEnvironment(job) {
  return {HOME:job,USERPROFILE:job,TMPDIR:job,TEMP:job,TMP:job,LANG:'C.UTF-8',PYTHONUTF8:'1',LC_ALL:'C.UTF-8',...pythonSystemEnvironment()}
}
// Pure child-protocol decoding; a parsed DTO confers no authority and opens no file.
export function parseReadObservationReceipt(code,signal,body,directoryOnly=false) {
  if(signal!==null || !Number.isInteger(code))fail('INVALID_VAULT')
  let v;try{v=JSON.parse(body)}catch{fail('INVALID_VAULT')}
  if(v?.ok!==true)fail(['PLATFORM_READ_BOUNDARY_UNVERIFIED','VAULT_CHANGED','FILE_NOT_ALLOWED','SOURCE_CHANGED','NOT_AN_EXPLICIT_OKF_VAULT'].includes(v?.error)?v.error:'INVALID_VAULT')
  if(code!==0)fail('INVALID_VAULT')
  const result={}
  for(const key of (directoryOnly?['parent','base']:['parent','base','wiki'])){
    const p=v.windows?.[key]
    if(typeof p?.volume!=='string'||!/^[0-9a-f]{16}$/.test(p.volume)||typeof p.id!=='string'||!/^[0-9a-f]{32}$/.test(p.id))fail('INVALID_VAULT')
    result[key]={volume:p.volume,id:p.id}
  }
  return result
}
// Only the private owner invokes this fixed, read-only worker: the browser does
// not provide a path, a Python executable, a file ID or observation arguments.
async function observeWindows(python,root,nodePins,tempRoot,{signal,timeoutMs,directoryOnly=false}){
  const job=await mkdtemp(join(tempRoot,'pair-kc-pin-'))
  try{
    if(signal.aborted)fail('SCOPE_REVOKED')
    return await new Promise((resolve,reject)=>{
      const child=spawn(python,['-I','-B','-X','utf8',worker,directoryOnly?'--observe-selected-directory':'--observe-selected-vault',root],
        {shell:false,windowsHide:true,stdio:['pipe','pipe','pipe'],env:jobEnvironment(job),cwd:job})
      const stop=()=>child.kill('SIGKILL')
      signal.addEventListener('abort',stop,{once:true})
      if(signal.aborted)stop()
      let timedOut=false,bytes=0
      const chunks=[],timer=setTimeout(()=>{timedOut=true;stop()},timeoutMs)
      child.stdout.on('data',data=>{bytes+=data.length;if(bytes<=4096)chunks.push(data);else stop()})
      child.stderr.resume();child.stdin.on('error',()=>{})
      let launchError=false
      child.on('error',()=>{launchError=true})
      child.on('close',(code,exitSignal)=>{
        signal.removeEventListener('abort',stop);clearTimeout(timer)
        const denied=code=>reject(new Fault(code))
        if(signal.aborted)return denied('SCOPE_REVOKED')
        if(timedOut)return denied('KC_TIMEOUT')
        if(launchError)return denied('PYTHON_UNAVAILABLE')
        if(bytes>4096)return denied('INVALID_VAULT')
        try{resolve(parseReadObservationReceipt(code,exitSignal,Buffer.concat(chunks).toString('utf8'),directoryOnly))}
        catch(e){reject(e)}
      })
      child.stdin.end(JSON.stringify(nodePins))
    })
  }finally{
    try{await rm(job,{recursive:true,force:true,maxRetries:5,retryDelay:75})}catch{fail('PRIVATE_SCRATCH_CLEANUP_FAILED')}
  }
}
async function snapshotRoot(root,observe,{requireIndex=true}={}) {
  // Local catalog only. Never grant by spelling alone or silently fall back.
  try {
    if(root.startsWith('\\\\') || root.startsWith('//') || root===homedir() || root===parse(root).root || await realpath(root)!==root || await realpath(join(root,'wiki'))!==join(root,'wiki')) fail('INVALID_VAULT')
    const pin = async(p) => {
      const st=await lstat(p,{bigint:true})
      if(!st.isDirectory() || st.isSymbolicLink() || st.ino<=0n || st.dev<0n) fail('INVALID_VAULT')
      return {dev:String(st.dev),ino:String(st.ino),birth:String(st.birthtimeNs??0n)}
    }
    const [parent,base,wiki,index]=await Promise.all([pin(dirname(root)),pin(root),pin(join(root,'wiki')),requireIndex?lstat(join(root,'index.md'),{bigint:true}):null])
    if(requireIndex&&(!index.isFile() || index.isSymbolicLink() || index.nlink!==1n))fail('INVALID_VAULT')
    const pins={parent,base,wiki}
    return observe?{...pins,windows:await observe(pins)}:pins
  } catch(e) { if(e instanceof Fault)throw e;fail('INVALID_VAULT') }
}
// Existing import-vault and open-vault native picks use the same original-library
// shape. Their single-use purpose and resulting private fields remain distinct.
// The full IDs remain in the host; the observer has the same read-only scope as the selected Wiki.
export async function observePickedWindowsKcImport({python,tempRoot,path,signal}){
  if(process.platform!=='win32'||!isAbsolute(python)||!isAbsolute(tempRoot)||!(signal instanceof AbortSignal))fail('NATIVE_KC_DIRECTORY_UNAVAILABLE')
  return snapshotRoot(path,pins=>observeWindows(python,path,pins,tempRoot,{signal,timeoutMs:10000}))
}
// Stock local federation accepts an explicitly picked shared wiki/concepts or wiki/patterns
// even when it has no index.md. Only this different, read-only operation uses that shape.
export async function observeWindowsFederationRoot({python,tempRoot,path,signal}){
  if(process.platform!=='win32'||!isAbsolute(python)||!isAbsolute(tempRoot)||!(signal instanceof AbortSignal))fail('NATIVE_KC_DIRECTORY_UNAVAILABLE')
  return snapshotRoot(path,pins=>observeWindows(python,path,pins,tempRoot,{signal,timeoutMs:10000}),{requireIndex:false})
}
// A document folder or export parent need not be a Wiki. This observer only reads
// identities, never contents. The picked-action kind, not this observation, grants scope.
export async function observePickedWindowsKcDirectory({python,tempRoot,path,signal}){
  if(process.platform!=='win32'||!isAbsolute(python)||!isAbsolute(tempRoot)||!(signal instanceof AbortSignal))fail('NATIVE_KC_DIRECTORY_UNAVAILABLE')
  if(!isAbsolute(path)||path===parse(path).root||path===homedir()||await realpath(path)!==path)fail('INVALID_VAULT')
  const pin=async p=>{
    const st=await lstat(p,{bigint:true})
    if(!st.isDirectory()||st.isSymbolicLink()||st.ino<=0n||st.dev<0n)fail('INVALID_VAULT')
    return {dev:String(st.dev),ino:String(st.ino),birth:String(st.birthtimeNs)}
  }
  const [parent,base]=await Promise.all([pin(dirname(path)),pin(path)]),pins={parent,base}
  return {...pins,windows:await observeWindows(python,path,pins,tempRoot,{signal,timeoutMs:10000,directoryOnly:true})}
}
export function createOwner({python, upstream, catalog, resolveScope, timeoutMs=15000, tempRoot=tmpdir()}) {
  if (!isAbsolute(python) || !isAbsolute(upstream) || !isAbsolute(tempRoot) || !Array.isArray(catalog) || typeof resolveScope!=='function' || !Number.isSafeInteger(timeoutMs) || timeoutMs<100 || timeoutMs>120000) fail('TRUSTED_CONFIGURATION_REQUIRED')
  const templates=new Map(), grants=new Map(), pending=new Set(), peers=new WeakMap(), changes=new Map()
  const lifetime=new AbortController(), observations=new Set()
  const remaining=t=>{
    if(t.expires===undefined)return timeoutMs
    const ms=Math.ceil(t.expires-performance.now())
    if(ms<=0)fail('KC_TIMEOUT')
    return Math.min(ms,timeoutMs)
  }
  const selectedRoot=(t,root,grantSignal)=>{
    if(process.platform!=='win32')return snapshotRoot(root)
    const signal=AbortSignal.any([lifetime.signal,...(t.peer.signal?[t.peer.signal]:[]),...(grantSignal?[grantSignal]:[])])
    return snapshotRoot(root,pins=>{
      if(signal.aborted)fail('SCOPE_REVOKED')
      if(observations.size>=4)fail('KC_BUSY')
      const op=observeWindows(python,root,pins,tempRoot,{signal,timeoutMs:remaining(t)})
      observations.add(op);return op.finally(()=>observations.delete(op))
    })
  }
  let closed=false, sequence=0
  for (const c of catalog) {
    if (!safeId(c.id) || typeof c.label!=='string' || c.label.length>100 || !isAbsolute(c.root) || !Array.isArray(c.projects) || !c.projects.every(safeId) || !Array.isArray(c.principals) || !c.principals.every(safeId) || templates.has(c.id)) fail('INVALID_CATALOG')
    if(c.allowedNotes!==undefined&&(!Array.isArray(c.allowedNotes)||c.allowedNotes.length>384||!c.allowedNotes.every(safeNote)))fail('INVALID_NOTE_SCOPE')
    if(c.allowRaw!==undefined&&typeof c.allowRaw!=='boolean'||c.allowRaw===true&&(!Array.isArray(c.allowedRawNotes)||c.allowedRawNotes.length>384||!c.allowedRawNotes.every(safeRawNote))||c.allowRaw!==true&&c.allowedRawNotes!==undefined)fail('INVALID_NOTE_SCOPE')
    templates.set(c.id,{...c,projects:[...c.projects],principals:[...c.principals],...(c.allowedNotes===undefined?{}:{allowedNotes:[...new Set(c.allowedNotes)]}),...(c.allowRaw===true?{allowedRawNotes:[...new Set(c.allowedRawNotes)]}:{})})
  }
  const allowed=(s,c)=>c && c.projects.includes(s.project) && c.principals.includes(s.principal)
  const revokeKey=(k,when=++sequence)=>{
    if(!k)return
    changes.set(k,Math.max(changes.get(k)||0,when))
    const g=grants.get(k)
    if(g){g.revoked=true;g.aborter.abort();for(const child of g.children)child.kill('SIGKILL');grants.delete(k)}
  }
  const begin=(peer,isIntent=false)=>{
    if(closed || !peer || typeof peer!=='object' || peer.signal?.aborted)fail('SCOPE_REQUIRED')
    let record=peers.get(peer)
    if(!record){
      record={key:null,version:0,intent:0,applied:0}
      peers.set(peer,record)
      peer.signal?.addEventListener('abort',()=>{record.version++;revokeKey(record.key);record.key=null},{once:true})
    }
    const since=++sequence
    if(isIntent)record.intent=since
    return {peer,record,since,version:record.version,expected:null,intent:isIntent,
      ...(process.platform==='win32'?{expires:performance.now()+timeoutMs}:{})}
  }
  const check=t=>{
    if(closed||t.peer.signal?.aborted||t.record.version!==t.version||(t.intent&&t.record.intent!==t.since))fail('SCOPE_REVOKED')
  }
  async function scopeOf(t){
    check(t)
    const serial=++sequence, deadline=AbortSignal.timeout(Math.min(remaining(t),5000))
    const signal=AbortSignal.any([lifetime.signal,deadline,...(t.peer.signal?[t.peer.signal]:[])])
    // Detaching a peer or disposing this owner must not wait for a hung identity provider.
    let s
    try{s=await new Promise((resolve,reject)=>{
      const stop=()=>{signal.removeEventListener('abort',stop);reject(new Fault('SCOPE_REVOKED'))}
      if(signal.aborted){stop();return}
      signal.addEventListener('abort',stop,{once:true})
      Promise.resolve().then(()=>{if(signal.aborted)fail('SCOPE_REVOKED');return resolveScope(t.peer)}).then(
        v=>{signal.removeEventListener('abort',stop);resolve(v)},()=>{signal.removeEventListener('abort',stop);reject(new Fault('SCOPE_REQUIRED'))})
    })}catch(e){
      if(!closed && t.record.version===t.version && serial>=t.record.applied){revokeKey(t.record.key);t.record.key=null;t.record.version++;t.record.applied=serial}
      throw e
    }
    check(t)
    let k
    try{k=key(s)}catch(e){if(serial>=t.record.applied){revokeKey(t.record.key);t.record.key=null;t.record.version++;t.record.applied=serial}throw e}
    if(t.record.key && t.record.key!==k){
      if(serial<t.record.applied)fail('SCOPE_REVOKED')
      revokeKey(t.record.key);t.record.version++;t.version=t.record.version
    }
    t.record.applied=Math.max(t.record.applied,serial);t.record.key=k
    if(t.expected && t.expected!==k)fail('SCOPE_REVOKED')
    t.expected=k;check(t)
    return {principal:s.principal,project:s.project,session:s.session}
  }
  const checkGrant=(t,k,g)=>{
    check(t)
    if(!g||g.revoked||grants.get(k)!==g)fail('SCOPE_REVOKED')
  }
  async function confirmRoot(t,k,g) {
    checkGrant(t,k,g)
    let same=false
    try {same=JSON.stringify(await selectedRoot(t,g.c.root,g.aborter.signal))===JSON.stringify(g.pins)}
    catch(e){if(e instanceof Fault && ['KC_BUSY','KC_TIMEOUT','SCOPE_REVOKED','PRIVATE_SCRATCH_CLEANUP_FAILED','PYTHON_UNAVAILABLE'].includes(e.code))throw e}
    checkGrant(t,k,g)
    if(!same){revokeKey(k);fail('VAULT_CHANGED')}
  }
  const run=async(t,s,g,req)=>{
    const k=key(s);checkGrant(t,k,g)
    await confirmRoot(t,k,g);checkGrant(t,k,g)
    const sealed=JSON.stringify({request:req,pins:g.pins,...(g.c.allowedNotes===undefined?{}:{allowedNotes:g.c.allowedNotes}),...(g.c.allowRaw===true?{allowRaw:true,allowedRawNotes:g.c.allowedRawNotes}:{})})
    if(Buffer.byteLength(sealed)>160*1024||Buffer.byteLength(JSON.stringify(req))>32768)fail('REQUEST_TOO_LARGE')
    const job=await mkdtemp(join(tempRoot,'pair-kc-'))
    try{
      checkGrant(t,k,g)
      const result=await new Promise((resolve,reject)=>{
        const env=jobEnvironment(job),budget=remaining(t)
        const child=spawn(python,['-I','-B','-X','utf8',worker,job,upstream,g.c.root],{stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true,cwd:job,env})
        let timedOut=false,tooLarge=false,n=0;const chunks=[]
        const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL')},budget)
        g.children.add(child)
        child.stdout.on('data',buf=>{n+=buf.length;if(n<=limit)chunks.push(buf);else{tooLarge=true;child.kill('SIGKILL')}})
        // No source text, tokens or arbitrary paths in diagnostics.
        child.stderr.resume();child.stdin.on('error',()=>{})
        child.on('error',()=>{clearTimeout(timer);g.children.delete(child);reject(new Fault('PYTHON_UNAVAILABLE'))})
        child.on('close',()=>{clearTimeout(timer);g.children.delete(child)
          if(closed||g.revoked||t.peer.signal?.aborted){reject(new Fault('SCOPE_REVOKED'));return}
          if(timedOut||tooLarge){reject(new Fault(timedOut?'KC_TIMEOUT':'RESULT_TOO_LARGE'));return}
          let v;try{v=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{reject(new Fault('KC_RUNTIME_ERROR'));return}
          if(!v.ok){const code=/^[A-Z_0-9]{1,40}$/.test(v.error)?v.error:'KC_RUNTIME_ERROR';if(code==='VAULT_CHANGED'&&grants.get(k)===g)revokeKey(k);reject(new Fault(code));return}
          resolve(v)
        })
        child.stdin.end(sealed)
      })
      checkGrant(t,k,g)
      return result
    } finally {
      try{await rm(job,{recursive:true,force:true,maxRetries:5,retryDelay:75})}catch{fail('PRIVATE_SCRATCH_CLEANUP_FAILED')}
    }
  }
  function withRun(peer,req) {
    // Admission is synchronous and includes identity resolution, projection, and cleanup.
    const t=begin(peer)
    if(pending.size>=4)fail('KC_BUSY')
    const task=(async()=>{
      const s=await scopeOf(t);check(t)
      const k=key(s),g=grants.get(k)
      if(!g||g.revoked||g.issued>t.since||!allowed(s,g.c))fail('VAULT_NOT_SELECTED')
      const result=await run(t,s,g,req);checkGrant(t,k,g)
      await confirmRoot(t,k,g);checkGrant(t,k,g)
      await scopeOf(t);checkGrant(t,k,g)
      return result
    })()
    pending.add(task)
    return task.finally(()=>pending.delete(task))
  }
  return {
    async list(peer){const t=begin(peer),s=await scopeOf(t);check(t);return [...templates.values()].filter(c=>allowed(s,c)).map(({id,label})=>({id,label}))},
    async select(peer,id){
      const t=begin(peer,true),s=await scopeOf(t);check(t)
      const k=key(s),c=templates.get(id);if(!allowed(s,c))fail('NOT_AUTHORIZED')
      if((changes.get(k)||0)>t.since)fail('SCOPE_REVOKED')
      revokeKey(k,t.since)
      const pin=await selectedRoot(t,c.root);check(t)
      await scopeOf(t);check(t)
      if(changes.get(k)!==t.since)fail('SCOPE_REVOKED')
      grants.set(k,{c,pins:pin,issued:++sequence,revoked:false,aborter:new AbortController(),children:new Set()});return {vaultId:id,label:c.label}
    },
    async revoke(peer){
      const t=begin(peer,true),s=await scopeOf(t);check(t)
      const k=key(s);if((changes.get(k)||0)>t.since)fail('SCOPE_REVOKED')
      revokeKey(k,t.since);return {revoked:true}
    },
    async request(peer,rpc){return (await withRun(peer,{kind:'rpc',rpc})).rpc},
    async graph(peer,{includeRaw=false}={}){if(typeof includeRaw!=='boolean')fail('INVALID_REQUEST');const {html,nodes,edges,wikiPages}=await withRun(peer,{kind:'graph',includeRaw});return {html,nodes,edges,...(Number.isSafeInteger(wikiPages)&&wikiPages>=0?{wikiPages}:{})}},
    async miniGraph(peer,{seeds,hops=1}){if(!Array.isArray(seeds)||seeds.length>40||!seeds.every(safeNote)||![1,2].includes(hops))fail('INVALID_FOCUS');const {nodes,edges,truncated}=await withRun(peer,{kind:'mini-graph',seeds,hops});return {nodes,edges,truncated}},
    async close(){closed=true;lifetime.abort();for(const k of [...grants.keys()])revokeKey(k);await Promise.allSettled([...pending,...observations])},
    diagnostics(){return {grants:grants.size,outstanding:pending.size,children:[...grants.values()].reduce((n,g)=>n+g.children.size,observations.size)}}
  }
}
