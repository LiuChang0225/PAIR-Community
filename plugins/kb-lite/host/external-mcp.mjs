import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Fault } from './bridge.mjs'
import { wikiPath } from '../core/common.mjs'

const worker=fileURLToPath(new URL('../scripts/lite-mcp.mjs',import.meta.url))
const here=fileURLToPath(new URL('..',import.meta.url))
const MAX_EXCHANGE=12*1024*1024, MAX_SOURCE=32*1024*1024
const protocol='2025-06-18',usedGrants=new WeakSet(),indexResourceUri='okf://vault/index.md'
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x)
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const hash=b=>createHash('sha256').update(b).digest('hex')
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const fail=code=>{throw new Fault(code)}
const key=r=>JSON.stringify([r.docId,r.versionId])
const knownErrors=new Set(['SCOPE_REQUIRED','SCOPE_REVOKED','EXTERNAL_GRANT_REQUIRED','EXTERNAL_GRANT_EXPIRED','EXTERNAL_SCOPE_MISMATCH','SOURCE_SCOPE_REQUIRED','READ_SCOPE_ONLY','TOOL_NOT_AVAILABLE','DRAFT_NOT_IN_SCOPE','DRAFT_AGENT_NOT_BOUND','DRAFT_STALE','DRAFT_CLOSED','DRAFT_MODE_MISMATCH','DRAFT_CHANGED','DRAFT_TOO_LARGE','INVALID_DRAFT_PAGES','INVALID_ID','INVALID_WIKI_PATH','INVALID_REQUEST','RESULT_TOO_LARGE','REQUEST_TOO_LARGE','PUBLISHED_VIEW_CHANGED','PLATFORM_READ_BOUNDARY_UNVERIFIED','EVIDENCE_NOT_FOUND','EVIDENCE_CHANGED','ORIGINAL_CHANGED','SOURCE_EXTRACTION_UNAVAILABLE','SOURCE_UNAVAILABLE','VAULT_BUSY','KC_BUSY','KC_TIMEOUT','FEATURE_NOT_QUALIFIED','HUMAN_APPROVAL_REQUIRED','DOCUMENT_ARCHIVED','EXTERNAL_RECEIPT_USED','EXTERNAL_PREPARE_USED','EXTERNAL_SOURCE_CHANGED','EXTERNAL_MANAGEMENT_UNAVAILABLE','OPERATION_CANCELLED','EXTERNAL_DISPATCH_FAILED'])
const safeError=e=>knownErrors.has(e?.code)?e.code:'EXTERNAL_DISPATCH_FAILED'
const bounded=(x,n=MAX_EXCHANGE)=>{let b;try{b=Buffer.byteLength(JSON.stringify(x),'utf8')}catch{fail('INVALID_REQUEST')}if(b>n)fail('RESULT_TOO_LARGE');return x}
const scopeKeys=['projectId','taskId','sessionId','grantGeneration','selectionEpoch']
const stamp=s=>{
  if(!obj(s)||s.surface==='library-manager'||!scopeKeys.slice(0,3).every(k=>id(s[k]))||!scopeKeys.slice(3).every(k=>id(s[k])||Number.isSafeInteger(s[k])&&s[k]>=0))fail('EXTERNAL_GRANT_REQUIRED')
  return Object.freeze(Object.fromEntries(scopeKeys.map(k=>[k,s[k]])))
}
const sameStamp=(a,b)=>scopeKeys.every(k=>a?.[k]===b?.[k])
function exactKeys(x,keys){return obj(x)&&Object.keys(x).every(k=>keys.includes(k))}
function docs(v,{allowEmpty=true}={}){
  if(!Array.isArray(v)||(!allowEmpty&&!v.length)||v.length>64)fail('EXTERNAL_SCOPE_MISMATCH')
  const seen=new Set(),rows=[]
  for(const r of v){
    if(!exactKeys(r,['docId','versionId'])||!id(r.docId)||!id(r.versionId)||seen.has(key(r)))fail('EXTERNAL_SCOPE_MISMATCH')
    seen.add(key(r));rows.push(Object.freeze({docId:r.docId,versionId:r.versionId}))
  }
  return Object.freeze(rows)
}
const sameDocs=(a,b)=>a.length===b.length&&a.every(r=>b.some(x=>key(x)===key(r)))
const subset=(a,b)=>a.every(r=>b.some(x=>key(x)===key(r)))
const schema=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false})
const string=(maxLength=128)=>({type:'string',minLength:1,maxLength})
const integer=(minimum,maximum)=>({type:'integer',minimum,maximum})
const refAttrs={docId:string(),versionId:string(),anchorId:string()}
const specs={
  pair_kb_lite_scope:['Inspect only the granted task/vault/snapshot and selected immutable document versions. Cannot change authorization.',schema()],
  kc_list_notes:['List Wiki notes within the granted document-version projection.',schema({include_raw:{type:'boolean',const:false,default:false,description:'This read invitation does not grant raw source text.'}})],
  kc_query_vault:['Find candidate Wiki evidence in the selected snapshot. Verify original source and version before making a claim.',schema({query:string(300),limit:integer(1,25),expand_hops:integer(0,1),include_raw:{type:'boolean',const:false,default:false,description:'This read invitation does not grant raw source text.'}},['query'])],
  kc_read_note:['Read a Wiki note from the authorized published projection.',schema({path:string(240)},['path'])],
  kc_lint_vault:['Check Wiki structure; lint is not factual verification.',schema()],
  kc_get_graph_summary:['Use only when following relations, within the granted projection.',schema({top_k:integer(1,25)})],
  pair_kb_lite_evidence:['Resolve an exact source anchor in an allowed original version. Does not return raw file bytes.',schema(refAttrs,Object.keys(refAttrs))],
  pair_kb_lite_import_selected:['Import one file selected and explicitly approved by the human in PAIR. Use only an available opaque receipt from scope. No paths, text uploads or new authorization.',schema({receiptId:string()},['receiptId'])],
  pair_kb_lite_prepare_draft:['Create one private compile proposal for the exact source versions the human already opted to compile. Never publishes.',schema()],
  pair_kb_lite_list_draft_sources:['List selected source versions for one authorized compile draft.',schema({draftId:string()},['draftId'])],
  pair_kb_lite_read_draft_source:['Read one allowed source or exact anchor in the bound draft. No arbitrary file paths.',schema({draftId:string(),...refAttrs,offset:integer(0,4*1024*1024),limit:integer(1,64000)},['draftId','docId','versionId'])],
  pair_kb_lite_submit_draft:['Propose Wiki pages and explicit candidate removals for human review in PAIR. Does not publish or approve.',schema({draftId:string(),pages:{type:'array',maxItems:128,items:schema({path:string(240),markdown:{type:'string',maxLength:512*1024}},['path','markdown'])},deletePaths:{type:'array',maxItems:128,items:string(240)}},['draftId','pages'])]
}
const wikiTools=['kc_list_notes','kc_query_vault','kc_read_note','kc_lint_vault','kc_get_graph_summary']
const draftTools=['pair_kb_lite_list_draft_sources','pair_kb_lite_read_draft_source','pair_kb_lite_submit_draft']
const noArgs=['pair_kb_lite_scope','kc_lint_vault','pair_kb_lite_prepare_draft']
function argsFor(name,args){
  if(!obj(args)||!specs[name]||!exactKeys(args,Object.keys(specs[name][1].properties)))fail('INVALID_REQUEST')
  if(noArgs.includes(name))return {}
  if(name==='kc_list_notes'){if(args.include_raw!==undefined&&args.include_raw!==false)fail('READ_SCOPE_ONLY');return {}}
  if(name==='kc_get_graph_summary'){if(args.top_k!==undefined&&(!Number.isSafeInteger(args.top_k)||args.top_k<1||args.top_k>25))fail('INVALID_REQUEST');return {...args}}
  if(name==='kc_query_vault'){
    if(typeof args.query!=='string'||!args.query.trim()||args.query.length>300||args.limit!==undefined&&(!Number.isSafeInteger(args.limit)||args.limit<1||args.limit>25)||args.expand_hops!==undefined&&![0,1].includes(args.expand_hops)||args.include_raw!==undefined&&args.include_raw!==false)fail('INVALID_REQUEST')
    return {...args}
  }
  if(name==='kc_read_note'){if(args.path!=='index.md')wikiPath(args.path);return {path:args.path}}
  if(name==='pair_kb_lite_import_selected'){if(!id(args.receiptId))fail('INVALID_REQUEST');return {receiptId:args.receiptId}}
  if(name==='pair_kb_lite_evidence'){if(!Object.keys(refAttrs).every(k=>id(args[k])))fail('INVALID_REQUEST');return {...args}}
  if(!id(args.draftId))fail('INVALID_REQUEST')
  if(name==='pair_kb_lite_list_draft_sources')return {draftId:args.draftId}
  if(name==='pair_kb_lite_read_draft_source'){
    if(!id(args.docId)||!id(args.versionId)||args.anchorId!==undefined&&!id(args.anchorId)||args.offset!==undefined&&(!Number.isSafeInteger(args.offset)||args.offset<0||args.offset>4*1024*1024)||args.limit!==undefined&&(!Number.isSafeInteger(args.limit)||args.limit<1||args.limit>64000))fail('INVALID_REQUEST')
    return {...args}
  }
  if(name==='pair_kb_lite_submit_draft'){
    if(!Array.isArray(args.pages)||args.pages.length>128||args.deletePaths!==undefined&&(!Array.isArray(args.deletePaths)||args.deletePaths.length>128))fail('INVALID_REQUEST')
    const pages=args.pages.map(p=>{if(!exactKeys(p,['path','markdown'])||typeof p.markdown!=='string'||Buffer.byteLength(p.markdown)>512*1024)fail('INVALID_REQUEST');wikiPath(p.path);return {path:p.path,markdown:p.markdown}})
    const deletePaths=(args.deletePaths??[]).map(p=>{wikiPath(p);return p})
    if(pages.length+deletePaths.length>128||Buffer.byteLength(JSON.stringify(pages))>2*1024*1024)fail('DRAFT_TOO_LARGE')
    return {draftId:args.draftId,pages,deletePaths}
  }
  fail('TOOL_NOT_AVAILABLE')
}
const genericResult=x=>{bounded(x);return {content:[{type:'text',text:JSON.stringify(x)}],structuredContent:obj(x)?x:{items:x}}}
const toolFailure=e=>({content:[{type:'text',text:safeError(e)}],isError:true})
const nullId=req=>req?.id===undefined?null:req.id
const rpcError=(req,code,message)=>({jsonrpc:'2.0',id:nullId(req),error:{code,message}})
const rpcOk=(req,result)=>({jsonrpc:'2.0',id:req.id,result})
const validRpcId=x=>typeof x==='string'&&x.length>0&&x.length<=128||Number.isSafeInteger(x)

/**
 * Trusted Native Host ONLY. The grant is an in-memory object created after
 * explicit user selection and local external-agent authorization, never JSON
 * supplied to a browser/Agent tool or constructed by this module.
 */
export function createExternalMcpDispatcher({service,peer,agent,grant,validateGrant}={}){
  if(!service||usedGrants.has(grant)||typeof service.state!=='function'||!obj(peer)||!obj(agent)||!obj(grant)||!id(grant.grantId)||!id(grant.principal)||!id(grant.vaultId)||!id(grant.snapshotId)||typeof validateGrant!=='function'||
      !(grant.signal instanceof AbortSignal)||grant.signal.aborted||!Number.isSafeInteger(grant.expiresAt)||grant.expiresAt<=Date.now()||grant.expiresAt-Date.now()>30*60*1000)fail('EXTERNAL_GRANT_REQUIRED')
  const grantSignal=grant.signal,scope=stamp(grant.scope),allowed=docs(grant.docVersions),expected={ifScope:scope,expectedVaultId:grant.vaultId}
  const authority=Object.freeze({grantId:grant.grantId,principal:grant.principal,scope,vaultId:grant.vaultId,snapshotId:grant.snapshotId,docVersions:allowed,expiresAt:grant.expiresAt})
  const rights=Object.freeze(Object.fromEntries(['read','evidence','draft','prepare','import'].map(k=>[k,grant.rights?.[k]===true])))
  if((rights.read||rights.evidence||rights.draft)&&typeof service.agentCall!=='function'||
      rights.prepare&&(!rights.draft||typeof service.prepareExternalDraft!=='function')||rights.import&&typeof service.importDocument!=='function')fail('EXTERNAL_MANAGEMENT_UNAVAILABLE')
  const draftMap=new Map(),draftInstructions=new Map(),imports=new Map()
  if(!Array.isArray(grant.drafts??[])||(grant.drafts??[]).length>32||!Array.isArray(grant.imports??[])||(grant.imports??[]).length>32)fail('EXTERNAL_GRANT_REQUIRED')
  for(const d of grant.drafts??[]){
    if(!rights.draft||!id(d.draftId)||draftMap.has(d.draftId))fail('EXTERNAL_GRANT_REQUIRED')
    const versions=docs(d.docVersions,{allowEmpty:false});if(!subset(versions,allowed))fail('EXTERNAL_SCOPE_MISMATCH');draftMap.set(d.draftId,versions)
    if(typeof d.agentInstruction==='string'&&Buffer.byteLength(d.agentInstruction)<=128*1024)draftInstructions.set(d.draftId,d.agentInstruction)
  }
  let prepareVersions=null,prepared=false,totalBytes=0
  if(rights.prepare){prepareVersions=docs(grant.prepareDocVersions,{allowEmpty:false});if(!subset(prepareVersions,allowed))fail('EXTERNAL_SCOPE_MISMATCH')}
  for(const x of grant.imports??[]){
    if(!rights.import||!id(x.receiptId)||imports.has(x.receiptId)||typeof x.fileName!=='string'||!x.fileName.trim()||x.fileName.length>240||/[\\/\x00-\x1f]/.test(x.fileName)||
        !Buffer.isBuffer(x.bytes)||!x.bytes.length||x.bytes.length>MAX_SOURCE||!digest(x.sha256)||hash(x.bytes)!==x.sha256)fail('EXTERNAL_GRANT_REQUIRED')
    totalBytes+=x.bytes.length;if(totalBytes>64*1024*1024)fail('EXTERNAL_GRANT_REQUIRED')
    imports.set(x.receiptId,{fileName:x.fileName,bytes:Buffer.from(x.bytes),sha256:x.sha256,attempted:false})
  }
  const resourcesEnabled=rights.read&&typeof service.request==='function'
  const names=['pair_kb_lite_scope',...(rights.read?wikiTools:[]),...(rights.evidence?['pair_kb_lite_evidence']:[]),...(rights.import?['pair_kb_lite_import_selected']:[]),...(rights.prepare?['pair_kb_lite_prepare_draft']:[]),...(rights.draft?draftTools:[])]
  usedGrants.add(grant) // local single-use guard; native authority also owns receipt uniqueness.
  const lifetime=new AbortController()
  const expiry=setTimeout(()=>lifetime.abort(),Math.max(0,grant.expiresAt-Date.now()));expiry.unref()
  const abort=()=>lifetime.abort()
  grantSignal.addEventListener('abort',abort,{once:true})
  const release=()=>{
    clearTimeout(expiry);grantSignal.removeEventListener('abort',abort)
    for(const x of imports.values())x.bytes=null
    imports.clear();draftInstructions.clear();draftMap.clear()
    // Actual already-admitted service work retains its own internal handles;
    // this retired dispatcher has no permission or actor to start another.
    service=null;peer=null;agent=null;validateGrant=null;grant=null
  }
  lifetime.signal.addEventListener('abort',release,{once:true})
  if(grantSignal.aborted)abort()
  let initialized=false,ready=false,inFlight=false,retired=false
  const signalFor=s=>AbortSignal.any([lifetime.signal,grantSignal,AbortSignal.timeout(120000),...(s?[s]:[])])
  function alive(signal){if(Date.now()>=authority.expiresAt)fail('EXTERNAL_GRANT_EXPIRED');if(retired||lifetime.signal.aborted||grantSignal.aborted||signal?.aborted)fail('SCOPE_REVOKED')}
  async function verifyAuthority(proof,signal){
    const bounded=AbortSignal.any([signal,AbortSignal.timeout(5000)])
    return new Promise((resolve,reject)=>{
      const stop=()=>{bounded.removeEventListener('abort',stop);reject(new Fault('SCOPE_REVOKED'))}
      if(bounded.aborted){stop();return}
      bounded.addEventListener('abort',stop,{once:true})
      Promise.resolve().then(()=>bounded.aborted?false:validateGrant({...proof,signal:bounded})).then(
        v=>{bounded.removeEventListener('abort',stop);resolve(v)},
        ()=>{bounded.removeEventListener('abort',stop);reject(new Fault('SCOPE_REQUIRED'))})
    })
  }
  async function validate(toolName,phase,input,signal){
    alive(signal)
    // The actual trusted Host callback must check its live task authority, exact
    // agent/peer identity, user consent and per-purpose data-use authorization.
    const proof={...authority,rights,peer,agent,toolName,phase,
      ...(input?.receiptId?{receiptId:input.receiptId,sourceSha256:imports.get(input.receiptId)?.sha256}:{}),
      ...(input?.draftId?{draftId:input.draftId}:{}),
      ...(input?.docId?{docId:input.docId,versionId:input.versionId,anchorId:input.anchorId}:{}),
      ...(toolName==='pair_kb_lite_prepare_draft'?{prepareDocVersions:prepareVersions}:{}),signal}
    let state
    try{
      if(await verifyAuthority(proof,signal)!==true)fail('SCOPE_REVOKED')
      alive(signal)
      state=await service.state(peer,signal)
      alive(signal)
      if(state.scope?.surface==='library-manager'||!sameStamp(state.scope,scope)||state.selectedVaultId!==authority.vaultId||state.selectionMode!=='documents'||
          state.vault?.snapshotId!==authority.snapshotId||!sameDocs(docs(state.effectiveDocVersions),allowed)||
          !allowed.every(r=>state.vault?.documents?.some(d=>d.docId===r.docId&&d.archived!==true&&d.versions?.some(v=>v.versionId===r.versionId))))fail('EXTERNAL_SCOPE_MISMATCH')
    }catch(e){
      // A stale/revoked authority is never implicitly revived on a later call.
      // A completed mutation may still return its minimal real receipt.
      retired=true;release()
      throw e
    }
    return state
  }
  function tools(){return names.map(name=>({name,description:specs[name][0],inputSchema:specs[name][1]}))}
  function requireRef(r,rows=allowed){if(!rows.some(x=>key(x)===key(r)))fail('SOURCE_SCOPE_REQUIRED')}
  function requireDraft(did){const rows=draftMap.get(did);if(!rows)fail('DRAFT_NOT_IN_SCOPE');return rows}
  async function operation(name,input,signal,state){
    if(name==='pair_kb_lite_scope')return {vaultId:authority.vaultId,snapshotId:authority.snapshotId,template:state.vault?.template?{templateId:state.vault.template.templateId,version:state.vault.template.version}:null,docVersions:allowed,rights,drafts:[...draftMap].map(([draftId,docVersions])=>({draftId,docVersions,...(draftInstructions.has(draftId)?{agentInstruction:draftInstructions.get(draftId)}:{})})),imports:[...imports].map(([receiptId,x])=>({receiptId,displayName:x.fileName,sourceSha256:x.sha256,attempted:x.attempted})),prepareAvailable:rights.prepare&&!prepared,expiresAt:authority.expiresAt}
    if(wikiTools.includes(name)){
      const out=await service.agentCall(agent,name,input,signal,{expected})
      if(!obj(out))fail('EXTERNAL_DISPATCH_FAILED')
      return out
    }
    if(name==='pair_kb_lite_evidence'){requireRef(input);return service.agentCall(agent,name,input,signal,{expected})}
    if(name==='pair_kb_lite_import_selected'){
      const x=imports.get(input.receiptId);if(!x||x.attempted||!x.bytes)fail('EXTERNAL_RECEIPT_USED')
      if(hash(x.bytes)!==x.sha256)fail('EXTERNAL_SOURCE_CHANGED')
      // Receipt is single attempt even on error. No blind replay after an
      // uncertain commit; verify outcome in PAIR and issue a new human receipt.
      x.attempted=true
      const bytes=x.bytes;x.bytes=null
      const result=await service.importDocument(peer,{fileName:x.fileName,bytes,expectedVaultId:authority.vaultId,expectedScope:scope},signal)
      return result
    }
    if(name==='pair_kb_lite_prepare_draft'){
      if(prepared||!prepareVersions)fail('EXTERNAL_PREPARE_USED')
      prepared=true
      const r=await service.prepareExternalDraft(peer,{docVersions:prepareVersions,externalGrantId:authority.grantId,...expected},agent,signal)
      if(r?.scopeCurrent!==false&&id(r?.draftId)&&r?.draftCommitted===true){
        draftMap.set(r.draftId,prepareVersions)
        if(typeof r.agentInstruction==='string'&&Buffer.byteLength(r.agentInstruction)<=128*1024)draftInstructions.set(r.draftId,r.agentInstruction)
      }
      return r
    }
    const rows=requireDraft(input.draftId)
    if(name==='pair_kb_lite_read_draft_source')requireRef(input,rows)
    // Both the external grant and the existing service's actual selected
    // Agent/task/draft authorization must permit each operation.
    return service.agentCall(agent,name,input,signal,{expected})
  }
  async function dispatch(req,requestSignal){
    const signal=signalFor(requestSignal)
    if(!obj(req)||req.jsonrpc!=='2.0'||typeof req.method!=='string'||Object.keys(req).some(k=>!['jsonrpc','id','method','params'].includes(k))||req.id!==undefined&&!validRpcId(req.id))return rpcError(req,-32600,'INVALID_REQUEST')
    if(req.id===undefined){
      if(req.method==='notifications/initialized'&&initialized){try{await validate('initialize','notification',{},signal);ready=true}catch{ready=false}}
      return null
    }
    if(inFlight)return rpcError(req,-32000,'KC_BUSY')
    inFlight=true
    try{
      if(req.method==='initialize'){
        if(initialized||!obj(req.params)||typeof req.params.protocolVersion!=='string')return rpcError(req,-32602,'INVALID_REQUEST')
        await validate('initialize','before',{},signal);initialized=true
        return rpcOk(req,{protocolVersion:protocol,capabilities:{tools:{listChanged:false},...(resourcesEnabled?{resources:{subscribe:false,listChanged:false}}:{})},serverInfo:{name:'pair-kb-lite-scoped',version:'0.0.1'}})
      }
      if(!ready)return rpcError(req,-32002,'SCOPE_REQUIRED')
      if(req.method==='ping'){await validate('ping','before',{},signal);return rpcOk(req,{})}
      if(req.method==='tools/list'){await validate('tools/list','before',{},signal);return rpcOk(req,{tools:tools()})}
      if(resourcesEnabled&&['resources/list','resources/read'].includes(req.method)){
        const reading=req.method==='resources/read'
        if(reading?(!exactKeys(req.params,['uri'])||req.params.uri!==indexResourceUri):!exactKeys(req.params??{},[]))return rpcError(req,-32602,'INVALID_REQUEST')
        const state=await validate(req.method,'before',{},signal);alive(signal)
        const rpc={jsonrpc:'2.0',id:req.id,method:req.method,params:reading?{uri:indexResourceUri}:{}}
        // The native compare guard pins the actual turn as well as the grant
        // snapshot. Only use the trusted current state, never client input.
        const out=await service.request(peer,{rpc,...expected,ifScope:{...scope,turnId:state.scope?.turnId??null},expectedSnapshotId:authority.snapshotId},signal)
        await validate(req.method,'after',{},signal);alive(signal)
        const result=out?.result,items=reading?result?.contents:result?.resources
        if(!Array.isArray(items)||items.length!==1||items[0]?.uri!==indexResourceUri||items[0]?.mimeType!=='text/markdown'||reading&&typeof items[0]?.text!=='string')fail('EXTERNAL_DISPATCH_FAILED')
        return rpcOk(req,bounded(reading?{contents:[{uri:indexResourceUri,mimeType:'text/markdown',text:items[0].text}]}:{resources:[{uri:indexResourceUri,mimeType:'text/markdown',name:items[0].name,description:items[0].description}]}))
      }
      if(req.method!=='tools/call')return rpcError(req,-32601,'TOOL_NOT_AVAILABLE')
      try{
        if(!exactKeys(req.params,['name','arguments'])||typeof req.params.name!=='string'||!names.includes(req.params.name))fail('TOOL_NOT_AVAILABLE')
        const name=req.params.name,input=argsFor(name,req.params.arguments??{})
        bounded(input,3*1024*1024)
        const state=await validate(name,'before',input,signal)
        alive(signal)
        let out=await operation(name,input,signal,state)
        try{await validate(name,'after',input,signal)}catch(e){
          if(out?.committed===true)out={committed:true,scopeCurrent:false}
          else if(out?.draftCommitted===true)out={draftCommitted:true,scopeCurrent:false}
          else throw e
        }
        // No late private content once the grant has been retired.
        if(out?.scopeCurrent===false)out=out.committed===true?{committed:true,scopeCurrent:false}:out.draftCommitted===true?{draftCommitted:true,scopeCurrent:false}:fail('SCOPE_REVOKED')
        return rpcOk(req,wikiTools.includes(name)?bounded(out):genericResult(out))
      }catch(e){return rpcOk(req,toolFailure(e))}
    }catch(e){return rpcError(req,-32001,safeError(e))}finally{inFlight=false}
  }
  return Object.freeze({dispatch,signal:lifetime.signal,close:abort,get retired(){return retired||lifetime.signal.aborted}})
}

/** Spawn a dedicated stdio proxy using Node's inherited private IPC channel.
 * PAIR owns the only data/authority parent. Never bind TCP, expose shared
 * bearer tokens or put a root/credential in CLI flags/environment. */
export function spawnScopedExternalMcp(config){
  const dispatcher=createExternalMcpDispatcher(config)
  const env={}
  if(process.platform==='win32')for(const k of ['SYSTEMROOT','SystemRoot','WINDIR'])if(process.env[k])env[k]=process.env[k]
  const child=fork(worker,[],{cwd:here,execArgv:[],env,silent:true,stdio:['pipe','pipe','pipe','ipc'],windowsHide:true})
  let active=null,closed=false
  child.stderr.resume()
  const close=async()=>{
    if(closed){await Promise.allSettled([active,exited]);return}
    closed=true;dispatcher.close()
    if(child.connected)child.disconnect()
    if(!child.killed)child.kill()
    const force=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')},2000);force.unref()
    try{await Promise.allSettled([active,exited])}finally{clearTimeout(force)}
  }
  const exited=new Promise(resolve=>{child.once('exit',(code,signal)=>resolve({code,signal}));child.once('error',()=>resolve({code:null,signal:null}))})
  const onAbort=()=>{void close()}
  dispatcher.signal.addEventListener('abort',onAbort,{once:true})
  child.once('exit',()=>{closed=true;dispatcher.close()})
  child.once('error',()=>{closed=true;dispatcher.close()})
  child.on('disconnect',()=>{if(!closed)void close()})
  child.on('message',msg=>{
    if(closed)return
    if(!exactKeys(msg,['type','seq','request'])||msg.type!=='mcp-request'||!Number.isSafeInteger(msg.seq)||msg.seq<1||active){void close();return}
    try{bounded(msg,3*1024*1024)}catch{void close();return}
    const task=(async()=>{
      const response=await dispatcher.dispatch(msg.request)
      // Work is done before the reply is visible; allow the next sequential
      // stdio frame even if Node schedules the send callback afterwards.
      if(active===task)active=null
      if(!closed&&child.connected){
        const retire=dispatcher.retired
        // A detected mismatch closes the dedicated transport, after its
        // minimal receipt (or denial) is flushed by the child when possible.
        // The child cannot hold an expired grant open by ignoring retirement.
        if(retire){
          const force=setTimeout(()=>{void close()},2000);force.unref();void exited.finally(()=>clearTimeout(force))
        }
        await new Promise(resolve=>child.send({type:'mcp-response',seq:msg.seq,response,retire},()=>resolve()))
      }
    })().catch(()=>{void close()}).finally(()=>{if(active===task)active=null})
    active=task
  })
  return Object.freeze({stdin:child.stdin,stdout:child.stdout,close,exited})
}
