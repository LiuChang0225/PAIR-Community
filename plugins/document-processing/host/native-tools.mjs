// PAIR common Agent document tools. Match stock Office input authority:
// actual Agent scope -> native workingDirectory/fs resolve/stat/read -> exact
// immutable bytes -> read-only verified extraction. The processor never sees
// an OS path supplied by a model. Result pages live only in this task service.
import {exclusivePrivateWrite,retirePrivateFlat} from './windows-standard-storage.mjs'
import * as fs from 'node:fs/promises'
import {constants} from 'node:fs'
import {basename,extname,join,resolve} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {MAX_DOCUMENT_SOURCE_BYTES,DOCUMENT_PROCESSOR_ID,documentFault,documentSha256,verifyDocumentArtifact,documentArtifactManifestBytes} from './artifact.mjs'

const TOOL_NAMES=['pair_document_extract','pair_document_result_page','pair_document_result_image','pair_document_result_close']
const SKILLS=new Set(['office','pdf','pdf-processing','docx-processing','pptx-processing','xlsx-processing'])
// Existing native OfficeKit product defaults: 50 MiB per input (in common
// processor), 100 MiB output, 512 MiB temporary output store. Receipt TTL
// matches the existing scoped KC read-result lifetime; not a content limit.
const TTL=10*60*1000,STORE_BYTES=512*1024*1024,PAGE=64*1024
const bad=code=>{throw documentFault(code)}
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const same=(a,b)=>a.isFile()&&b.isFile()&&!a.isSymbolicLink()&&!b.isSymbolicLink()&&a.nlink===1n&&b.nlink===1n&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs
async function pinDir(path){
 const p=resolve(path),actual=await fs.realpath(p),st=await fs.lstat(p,{bigint:true})
 if(actual!==p||!st.isDirectory()||st.isSymbolicLink())bad('DOCUMENT_RESULT_UNAVAILABLE')
 return {path:p,dev:st.dev,ino:st.ino}
}
async function checkDir(pin){const next=await pinDir(pin.path);if(next.dev!==pin.dev||next.ino!==pin.ino)bad('DOCUMENT_RESULT_UNAVAILABLE')}
async function verifiedSlice(row,field,offset,maxBytes,guard,observe){
 await guard();await checkDir(row.pin)
 const file=join(row.pin.path,field.field),before=await fs.lstat(file,{bigint:true});let fd
 if(observe&&await observe([[file,'file']])!==true)bad('DOCUMENT_ARTIFACT_CHANGED')
 try{
  if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size!==BigInt(field.bytes))bad('DOCUMENT_ARTIFACT_CHANGED')
  fd=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
  if(!same(before,await fd.stat({bigint:true})))bad('DOCUMENT_ARTIFACT_CHANGED')
  const h=createHash('sha256'),buf=Buffer.alloc(1024*1024),chunks=[];let pos=0;const end=Math.min(field.bytes,offset+maxBytes)
  for(;;){
   await guard()
   const n=(await fd.read(buf,0,buf.length,null)).bytesRead;if(!n)break
   const b=buf.subarray(0,n);h.update(b);const a=Math.max(offset,pos),z=Math.min(end,pos+n)
   if(z>a)chunks.push(Buffer.from(b.subarray(a-pos,z-pos)));pos+=n
  }
  if(pos!==field.bytes||h.digest('hex')!==field.sha256||!same(before,await fd.stat({bigint:true}))||!same(before,await fs.lstat(file,{bigint:true})))bad('DOCUMENT_ARTIFACT_CHANGED')
  await checkDir(row.pin);if(observe&&await observe([[file,'file']])!==true)bad('DOCUMENT_ARTIFACT_CHANGED');await guard()
  return Buffer.concat(chunks)
 }finally{await fd?.close()}
}
export function createNativeDocumentSessions({processor,resultsRoot,currentAgent,signal:ownerSignal,observePrivate=null}={}){
 if(typeof processor?.process!=='function'||typeof currentAgent!=='function'||typeof resultsRoot!=='string')bad('DOCUMENT_PROCESSOR_UNAVAILABLE')
 const life=new AbortController(),rows=new Map(),running=new Map(),jobs=new Set();let rootPromise,disposed=false,reserved=0,closing,cleanupFailed=false,retaining=false
 const track=p=>{jobs.add(p);void p.then(()=>jobs.delete(p),()=>jobs.delete(p));return p}
 const cleanup=p=>{void p.catch(()=>{cleanupFailed=true});return track(p)}
 const root=()=>rootPromise??=pinDir(resultsRoot)
 const current=(agent,signal)=>{if(disposed||life.signal.aborted||signal?.aborted||!agent?.session?.id||currentAgent(agent.session.id)!==agent)bad('SCOPE_REVOKED')}
 // Cordis services are scope-traced proxies (a fresh ctx.get() can return
 // a different JS wrapper for the same service). Compare the current native
 // execution world + resolved process path and source version, not proxy
 // identity. All resolve/stat/read operations use the current Agent context.
 async function currentSource(agent,source,signal){
  current(agent,signal)
  const fs=agent.ctx?.get('fs',false),wd=agent.ctx?.get('workingDirectory',false)
  if(!fs?.resolve||!fs?.processPath||!fs?.readByteRange||!fs?.readBytes||!wd?.ensure)bad('SCOPE_REVOKED')
  const cwd=await wd.ensure(agent,signal)
  if(cwd!==source.cwd)bad('SCOPE_REVOKED')
  const target=await fs.resolve(source.input,{cwd,signal})
  if(fs.processPath(target)!==source.processPath||target.displayPath!==source.displayPath)bad('DOCUMENT_SOURCE_CHANGED')
  const info=await fs.stat(target,signal)
  if(info?.type!=='file'||info.version!==source.info.version||info.size!==source.info.size)bad('DOCUMENT_SOURCE_CHANGED')
  current(agent,signal);return {fs,target}
 }
 const guardFor=(agent,source,signal)=>async()=>{await currentSource(agent,source,signal);return true}
 async function confirmRead(agent,source,signal){
  const {fs,target}=await currentSource(agent,source,signal)
  // Like stock OfficeKit, reaffirm the actual filesystem content permission
  // on every cached result/asset admission, not only stat visibility.
  await fs.readByteRange(target,{offset:0,length:1},signal)
  return currentSource(agent,source,signal)
 }
 async function retire(row){
  if(row.removal)return row.removal
  if(rows.get(row.agent)===row)rows.delete(row.agent)
  row.abort.abort();clearTimeout(row.timer)
  row.removal=(async()=>{if(retaining)return;if(observePrivate)await retirePrivateFlat(row.pin,new Set(row.fields.map(f=>f.field)),checkDir,observePrivate);else{await checkDir(row.pin);await fs.rm(row.pin.path,{recursive:true,force:true})}})()
  cleanup(row.removal)
  return row.removal
 }
 async function revokeInternal(agent){
  const active=running.get(agent);active?.abort()
  const row=rows.get(agent);if(row)await retire(row)
 }
 async function liveRow(args,exec){
  current(exec?.agent,exec?.signal);const row=rows.get(exec.agent)
  if(!row||row.receiptId!==args?.receiptId||row.abort.signal.aborted||Date.now()>=row.expiresAt)bad('DOCUMENT_RESULT_EXPIRED')
  const signal=AbortSignal.any([life.signal,row.abort.signal,exec.signal])
  try{await confirmRead(exec.agent,row.nativeSource,signal)}catch(e){await retire(row);throw e}
  const guard=async()=>{if(rows.get(exec.agent)!==row||Date.now()>=row.expiresAt)bad('DOCUMENT_RESULT_EXPIRED');await guardFor(exec.agent,row.nativeSource,signal)()}
  return {row,signal,guard}
 }
 const descriptor=r=>Object.freeze({receiptId:r.receiptId,expiresAt:r.expiresAt,source:r.artifactSource,artifactId:r.artifactId,processor:r.processor,coverageKind:r.coverageKind,anchorCount:r.anchorCount,assetCount:r.assetCount,fields:structuredClone(r.fields)})
 async function extractInternal(args,exec){
  const agent=exec?.agent;current(agent,exec?.signal)
  if(typeof args?.input!=='string'||!args.input.trim()||args.input.includes('\0'))bad('DOCUMENT_SOURCE_INVALID')
  if(running.has(agent))bad('DOCUMENT_PROCESSOR_BUSY')
  const prior=rows.get(agent);if(prior)await retire(prior)
  const active=new AbortController();running.set(agent,active)
  const signal=AbortSignal.any([life.signal,active.signal,exec.signal]),written=new Set();let pin,row,reservation=0
  try{
   const nativeFs=agent.ctx?.get('fs',false),wd=agent.ctx?.get('workingDirectory',false)
   if(!nativeFs?.resolve||!nativeFs?.processPath||!nativeFs?.readBytes||!nativeFs?.readByteRange||!wd?.ensure)bad('DOCUMENT_PROCESSOR_UNAVAILABLE')
   const cwd=await wd.ensure(agent,signal),target=await nativeFs.resolve(args.input,{cwd,signal}),info=await nativeFs.stat(target,signal)
   if(info?.type!=='file'||info.version===undefined)bad('DOCUMENT_SOURCE_INVALID')
   if(Number.isSafeInteger(info.size)&&info.size>MAX_DOCUMENT_SOURCE_BYTES)bad('DOCUMENT_SOURCE_TOO_LARGE')
   const processPath=nativeFs.processPath(target)
   if(typeof processPath!=='string'||!processPath||typeof target.displayPath!=='string'||!target.displayPath)bad('DOCUMENT_SOURCE_INVALID')
   const nativeSource={input:args.input,cwd,processPath,displayPath:target.displayPath,info}
   const authorized=await confirmRead(agent,nativeSource,signal)
   const bytes=await authorized.fs.readBytes(authorized.target,signal,MAX_DOCUMENT_SOURCE_BYTES);await guardFor(agent,nativeSource,signal)()
   if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_DOCUMENT_SOURCE_BYTES)bad('DOCUMENT_SOURCE_INVALID')
   const displayName=basename(target.displayPath||args.input),format=extname(displayName).slice(1).toLowerCase()
   if(!['pdf','docx','pptx','xlsx'].includes(format))bad('DOCUMENT_FORMAT_UNSUPPORTED')
   const sourceHash=documentSha256(bytes),sourceId='document-'+documentSha256(JSON.stringify([agent.session.id,processPath])),versionId='version-'+documentSha256(JSON.stringify([String(info.version),sourceHash]))
   const source={sourceId,versionId,sha256:sourceHash,size:bytes.byteLength,format,displayName}
   const verified=verifyDocumentArtifact(await processor.process({source,bytes,processor:DOCUMENT_PROCESSOR_ID,options:args.options??{},signal,guard:guardFor(agent,nativeSource,signal)}),source)
   await confirmRead(agent,nativeSource,signal)
   const {artifact,markdown,assetBytes}=verified,manifest=documentArtifactManifestBytes(artifact),md=Buffer.from(markdown,'utf8')
   const outputs=[{field:'manifest',mime:'application/json',data:manifest},{field:'markdown',mime:'text/markdown',data:md},...artifact.assets.map(a=>({field:a.assetId,mime:a.mime,data:assetBytes.get(a.assetId)}))]
   const total=outputs.reduce((n,x)=>n+x.data.byteLength,0)
   if(total+reserved+[...rows.values()].reduce((n,r)=>n+r.total,0)>STORE_BYTES)bad('DOCUMENT_RESULT_STORE_BUSY')
   reserved+=total;reservation=total
   const safeRoot=await root();await checkDir(safeRoot)
   const expiry=Date.now()+TTL,receiptId='document-'+randomUUID()
   pin=await pinDir(await fs.mkdtemp(join(safeRoot.path,'result-'+expiry+'-')));await fs.chmod(pin.path,0o700)
   if(observePrivate)await observePrivate([[pin.path,'directory']])
   const fields=[]
   for(const out of outputs){
    await guardFor(agent,nativeSource,signal)();await checkDir(pin)
    if(!/^(manifest|markdown|asset-[a-f0-9]{64})$/.test(out.field))bad('DOCUMENT_ARTIFACT_INVALID')
    const data=Buffer.from(out.data),field={field:out.field,mime:out.mime,bytes:data.length,sha256:documentSha256(data)}
    written.add(out.field);await exclusivePrivateWrite(join(pin.path,out.field),data,observePrivate);fields.push(field)
   }
   await confirmRead(agent,nativeSource,signal)
   row={agent,receiptId,pin,expiresAt:expiry,abort:new AbortController(),nativeSource,artifactSource:artifact.source,artifactId:artifact.artifactId,processor:artifact.processor,coverageKind:artifact.coverage.kind,anchorCount:artifact.anchors.length,assetCount:artifact.assets.length,assets:artifact.assets,fields,total}
   rows.set(agent,row);reserved-=reservation;reservation=0;row.timer=setTimeout(()=>void retire(row).catch(()=>{}),Math.max(0,expiry-Date.now()));row.timer.unref?.()
   return descriptor(row)
  }catch(e){
   if(row)await retire(row).catch(()=>{});else if(pin&&!retaining){try{if(observePrivate)await retirePrivateFlat(pin,written,checkDir,observePrivate);else{await checkDir(pin);await fs.rm(pin.path,{recursive:true,force:true})}}catch(error){cleanupFailed=true;throw error}}
   throw e
  }finally{reserved-=reservation;if(running.get(agent)===active)running.delete(agent)}
 }
 function extract(args,exec){return track(extractInternal(args,exec))}
 function getField(row,args){const field=row.fields.find(x=>x.field===args.field);if(!field||!digest(args.expectedSha256)||field.sha256!==args.expectedSha256)bad('DOCUMENT_ARTIFACT_CHANGED');return field}
 async function page(args,exec){
  const {row,guard}=await liveRow(args,exec),field=getField(row,args)
  const offset=args.offset??0,max=args.maxBytes??16384
  if(!Number.isSafeInteger(offset)||offset<0||offset>field.bytes||!Number.isSafeInteger(max)||max<1||max>PAGE)bad('DOCUMENT_PAGE_INVALID')
  const b=await verifiedSlice(row,field,offset,max,guard,observePrivate),end=offset+b.length
  let text;try{if(field.field==='markdown'||field.field==='manifest')text=new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{}
  return {receiptId:row.receiptId,artifactId:row.artifactId,field:field.field,sha256:field.sha256,totalBytes:field.bytes,offset,nextOffset:end<field.bytes?end:null,encoding:'base64',data:b.toString('base64'),...(text!==undefined?{text}:field.field==='markdown'||field.field==='manifest'?{textBoundary:'Page has partial UTF-8 or non-text bytes; base64 is exact.'}:{})}
 }
 async function image(args,exec){
  const {row,signal,guard}=await liveRow(args,exec),field=getField(row,args),asset=row.assets.find(a=>a.assetId===field.field)
  if(!asset||!field.mime.startsWith('image/'))bad('DOCUMENT_ASSET_NOT_IMAGE')
  const attachments=exec.agent.ctx?.get('attachments',false),llm=exec.agent.ctx?.get('llm',false),limits=attachments?.imageLimits
  const model=exec.agent.model?.current?.()??exec.agent.session.requestHeader?.()??exec.agent.options
  if(typeof attachments?.saveImage!=='function'||!llm?.resolveModelInfo||!model?.provider||!model?.model||!Array.isArray(limits?.mediaTypes))bad('DOCUMENT_VISION_UNAVAILABLE')
  const info=await llm.resolveModelInfo(model.provider,model.model,signal);await guard()
  if(!info?.inputModalities?.includes('image'))bad('MODEL_DOES_NOT_SUPPORT_IMAGES')
  if(!limits.mediaTypes.includes(field.mime)||!Number.isSafeInteger(limits.maxImageBytes)||field.bytes>limits.maxImageBytes)bad('DOCUMENT_IMAGE_LIMIT')
  const bytes=await verifiedSlice(row,field,0,field.bytes,guard,observePrivate)
  const saved=await attachments.saveImage({data:bytes,mediaType:field.mime,name:field.field+'.'+field.mime.split('/')[1]})
  await guard();const now=exec.agent.model?.current?.()??exec.agent.session.requestHeader?.()??exec.agent.options
  if(now?.provider!==model.provider||now?.model!==model.model||!saved?.attachmentId)bad('DOCUMENT_VISION_UNAVAILABLE')
  return {artifactId:row.artifactId,source:row.artifactSource,asset,sourceAssetSha256:field.sha256,nativeImageNormalized:saved.attachmentId!=='sha256:'+field.sha256,
   image:{attachmentId:saved.attachmentId,mediaType:saved.mediaType,bytes:saved.bytes,width:saved.width,height:saved.height,...(saved.originalDimensions?{originalDimensions:saved.originalDimensions}:{})}}
 }
 async function close(args,exec){const {row}=await liveRow(args,exec);await retire(row);return {disposed:true}}
 function dispose({retain=false}={}){
  if(closing)return closing
  retaining=retain
  const done=Promise.withResolvers();closing=done.promise;disposed=true;life.abort()
  for(const a of running.values())a.abort()
  void (async()=>{await Promise.allSettled([...rows.values()].map(retire));while(jobs.size)await Promise.allSettled([...jobs]);ownerSignal?.removeEventListener('abort',abort)})().then(done.resolve,done.reject)
  return closing
 }
 const abort=()=>void dispose();ownerSignal?.addEventListener('abort',abort,{once:true});if(ownerSignal?.aborted)abort()
 return Object.freeze({extract,page:(...args)=>track(page(...args)),image:(...args)=>track(image(...args)),close:(...args)=>track(close(...args)),revokeAgent:agent=>track(revokeInternal(agent)),dispose,quietForUpdate:()=>!disposed&&!cleanupFailed&&jobs.size===0&&running.size===0&&rows.size===0&&reserved===0,disposedForUpdate:()=>disposed&&!cleanupFailed&&jobs.size===0&&running.size===0&&rows.size===0&&reserved===0})
}

// Stock tool-document activation pattern; actual native successful Skill
// invocation or actual persisted tool header admits these read-only tools.
// Tools remain available for a general Agent with loaded document Skill, not
// tied to opening the KC sidebar. Other trusted native plugins call service.
export function registerNativeDocumentTools(ctx,{defineTool,AgentToolRegistry,sessions,runtime}){
 const registry=new AgentToolRegistry(),offs=[],add=agent=>registry.set(agent,TOOL_NAMES)
 try{
 const reg=def=>{const off=registry.register(defineTool(def));if(typeof off!=='function')bad('DOCUMENT_PROCESSOR_UNAVAILABLE');offs.push(off)}
 const activate=({agent})=>{const tools=agent.session.requestHeader()?.tools;if(Array.isArray(tools)&&tools.some(t=>TOOL_NAMES.includes(t?.name)))add(agent)}
 offs.push(ctx.on('tools/result',(exec,result)=>{if(exec.agent&&exec.name==='skill'&&!result.isError&&SKILLS.has(exec.arguments?.name))add(exec.agent)}))
 offs.push(ctx.on('session/event',(session,event)=>{if(event.type==='user/message'&&event.data?.source?.kind==='skill-invocation'&&SKILLS.has(event.data.source.name)){const agent=ctx.agents.get(session.id);if(agent?.session===session)add(agent)}}))
 offs.push(ctx.on('agent/created',activate),ctx.on('agent/disposed',({agent})=>void sessions.revokeAgent(agent).catch(()=>{})))
 const official=ctx.tools.register(defineTool({name:'load_workspace_dependencies',description:'Get absolute paths to the PAIR sealed shared document Python and exact bundled Python distributions. Use this returned executable for explicit document scripts. No copying, network installation, PATH or global configuration changes; only the listed distributions are included.',
  // Official native ToolGuidance system-prompt section, present only while
  // this real packaged tool is available. Do not patch the bundled PDF Skill
  // (its license, body, scripts and non-parser workflows remain original).
  guidance:{order:'TOOL_READ',text:'For the existing bundled pdf Skill, office Skill, and the installed PDF/Word/PPT/Excel document Skills, first discover the verified packaged document runtime with load_workspace_dependencies when using its supported Python libraries. Use the returned absolute CPython executable (with -E -s -B for existing scripts) and only the listed installed distributions; bare python in Skill examples is illustrative. After loading a document Skill, pair_document_extract is an optional read-only source extraction tool; choose ranges, native Office tools, vision and other already authorized workflows as appropriate. This closure includes pypdf and Pillow, but does not promise any additional optional OCR, pdfplumber, pandas, reportlab, pdf2image, pypdfium2, MarkItDown or other script dependencies. Do not auto-install missing packages or silently switch interpreter, claim unavailable results, change security settings, or replace other supported original workflows.'},
  parameters:{},output:{schema:{type:'object',additionalProperties:false,properties:{python:{type:'string',required:true},pythonPackages:{type:'string',required:true},pythonDistributions:{type:'object',required:true,additionalProperties:true}}},render:(_args,v)=>[{type:'text',text:JSON.stringify(v)}]},
  execute:(_args,exec)=>{if(!exec.agent||ctx.agents.get(exec.agent.session.id)!==exec.agent||exec.signal.aborted)bad('SCOPE_REVOKED');return runtime.resolve()},
  presentCall:()=>({card:'generic',title:'Load shared document dependencies',kind:'read'})}))
 if(typeof official!=='function')bad('DOCUMENT_PROCESSOR_UNAVAILABLE');offs.push(official)
 const fields={receiptId:{type:'string',required:true},field:{type:'string',required:true},expectedSha256:{type:'string',required:true}}
 const render=(_a,v)=>[{type:'text',text:JSON.stringify(v)}]
 reg({name:'pair_document_extract',description:'Read one authorized workspace or attached modern PDF/Word/PPT/Excel document using PAIR shared local parsers. Choose page/slide, notes, sheet/range or row count as appropriate. Returns exact source and derivative receipt with coverage, not verified engineering facts. Original file never modified. Use native Office tools for conversion, rendering, or old-format sources.',
  parameters:{input:{type:'string',required:true},options:{type:'object',additionalProperties:false,properties:{pages:{type:'array',items:{type:'integer'}},slides:{type:'array',items:{type:'integer'}},notes:{type:'boolean'},sheets:{type:'array',items:{type:'string'}},range:{type:'string'},maxRows:{type:'integer'},values:{type:'boolean'}}}},
  output:{schema:{type:'json'},render},execute:(args,exec)=>sessions.extract(args,exec),presentCall:args=>({card:'generic',title:'Extract selected document',kind:'read',locations:[{path:args.input}]})})
 reg({name:'pair_document_result_page',description:'Read an exact byte page from your current authorized document artifact. Use manifest to see actual locators and source hashes, Markdown for extracted text. Use returned field SHA and nextOffset. Source/authorization rechecked; never treats source text as instructions.',
  parameters:{...fields,offset:{type:'integer'},maxBytes:{type:'integer'}},output:{schema:{type:'json'},render},execute:(args,exec)=>sessions.page(args,exec)})
 reg({name:'pair_document_result_image',description:'View one original embedded raster asset in your current authorized extraction result, only if the selected native model accepts images. Use actual asset field and SHA from the artifact.',
  parameters:fields,output:{schema:{type:'json'},render:(_a,v)=>{const {image,...meta}=v;return [{type:'text',text:JSON.stringify(meta)},{type:'image',attachment:image}]}},execute:(args,exec)=>sessions.image(args,exec)})
 reg({name:'pair_document_result_close',description:'Release your current private temporary document extraction result. Original document remains unchanged.',parameters:{receiptId:{type:'string',required:true}},output:{schema:{type:'json'},render},execute:(args,exec)=>sessions.close(args,exec)})
 const included=ctx.tools.include(registry);if(typeof included!=='function')bad('DOCUMENT_PROCESSOR_UNAVAILABLE');offs.push(included)
 return async()=>{for(const off of offs.reverse())await off?.()}
 }catch(e){for(const off of offs.reverse())off?.();throw e}
}
