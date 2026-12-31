// Local common document provider. Trusted native Host calls it with explicit
// authorized bytes, never browser/model supplied paths or interpreter options.
import {exclusivePrivateWrite,retirePrivateFlat} from './windows-standard-storage.mjs'
import * as fs from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {isAbsolute,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {
 MAX_DOCUMENT_SOURCE_BYTES,MAX_DOCUMENT_RESULT_BYTES,DOCUMENT_PROCESSOR_ID,DOCUMENT_PROCESSOR_VERSION,DOCUMENT_ARTIFACT_SCHEMA,
 documentFault,documentSha256,documentArtifactId,normalizeDocumentSource,normalizeDocumentOptions,verifyDocumentArtifact
} from './artifact.mjs'
export {verifyDocumentArtifact,documentArtifactManifestBytes,documentArtifactId} from './artifact.mjs'
const defaultProcessor=fileURLToPath(new URL('../runtime/document_processor.py',import.meta.url))
const bad=code=>{throw documentFault(code)}
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const validError=x=>typeof x==='string'&&/^DOCUMENT_[A-Z0-9_]+$/.test(x)
async function pinDirectory(path){
 const actual=await fs.realpath(path),st=await fs.lstat(actual)
 if(!st.isDirectory()||st.isSymbolicLink())bad('DOCUMENT_PROCESSOR_UNAVAILABLE')
 return {path:actual,dev:st.dev,ino:st.ino}
}
async function confirmDir(pin){
 const actual=await fs.realpath(pin.path),st=await fs.lstat(pin.path)
 if(actual!==pin.path||!st.isDirectory()||st.isSymbolicLink()||st.dev!==pin.dev||st.ino!==pin.ino)bad('DOCUMENT_PROCESSOR_UNAVAILABLE')
}
async function readOutput(path,size,observer){
 if(observer){
  if(await observer([[path,'file']])!==true)bad('DOCUMENT_ARTIFACT_INVALID')
  const st=await fs.lstat(path,{bigint:true})
  const same=n=>n.isFile()&&n.nlink===1n&&n.ino===st.ino&&n.dev===st.dev&&n.birthtimeNs===st.birthtimeNs&&n.ctimeNs===st.ctimeNs&&n.mtimeNs===st.mtimeNs&&n.size===BigInt(size)
  if(!same(st))bad('DOCUMENT_ARTIFACT_INVALID')
  const f=await fs.open(path,'r');try{
   if(!same(await f.stat({bigint:true})))bad('DOCUMENT_ARTIFACT_INVALID')
   const bytes=await f.readFile()
   if(bytes.byteLength!==size||!same(await f.stat({bigint:true}))||!same(await fs.lstat(path,{bigint:true}))||await observer([[path,'file']])!==true)bad('DOCUMENT_ARTIFACT_INVALID')
   return bytes
  }finally{await f.close()}
 }
 const st=await fs.lstat(path)
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size!==size)bad('DOCUMENT_ARTIFACT_INVALID')
 return fs.readFile(path)
}
function run({python,script,job,request,signal}){
 return new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(documentFault('SCOPE_REVOKED'))
  let child,done=false,n=0,large=false,childError=false
  const chunks=[]
  const finish=(err,value)=>{if(done)return;done=true;signal.removeEventListener('abort',abort);err?reject(err):resolve(value)}
  const abort=()=>child?.kill('SIGKILL')
  try{
   // The portable interpreter is supplied by the sealed product runtime
   // resolver. No PATH, HOME, global packages, arbitrary command or shell.
   const env={HOME:job,USERPROFILE:job,TMPDIR:job,TEMP:job,TMP:job,LANG:'C.UTF-8',PYTHONUTF8:'1'}
   child=spawn(python,['-I','-B','-X','utf8',script],{cwd:job,env,stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true})
  }catch{return finish(documentFault('DOCUMENT_PROCESSOR_UNAVAILABLE'))}
  signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort()
  child.stdout.on('data',b=>{n+=b.length;if(n>2*MAX_DOCUMENT_RESULT_BYTES+65536){large=true;child.kill('SIGKILL')}else chunks.push(b)})
  child.stderr.resume();child.stdin.on('error',()=>{})
  // The close event, not an early error notification, proves child and stdio closed.
  child.on('error',()=>{childError=true})
  child.on('close',code=>{
   if(signal.aborted)return finish(documentFault('SCOPE_REVOKED'))
   if(childError)return finish(documentFault('DOCUMENT_PROCESSOR_UNAVAILABLE'))
   if(large)return finish(documentFault('DOCUMENT_RESULT_TOO_LARGE'))
   if(code!==0)return finish(documentFault('DOCUMENT_PROCESS_FAILED'))
   let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return finish(documentFault('DOCUMENT_PROCESS_FAILED'))}
   if(!data?.ok)return finish(documentFault(validError(data?.error)?data.error:'DOCUMENT_PROCESS_FAILED'))
   finish(null,data)
  })
  child.stdin.end(JSON.stringify(request))
 })
}
export function createDocumentProcessor({pythonPath,processorPath=defaultProcessor,jobRoot,signal:ownerSignal,observePrivate=null}={}){
 if(![pythonPath,processorPath,jobRoot].every(x=>typeof x==='string'&&isAbsolute(x)))bad('DOCUMENT_PROCESSOR_UNAVAILABLE')
 if(ownerSignal!==undefined&&!(ownerSignal instanceof AbortSignal))bad('DOCUMENT_PROCESSOR_UNAVAILABLE')
 const life=new AbortController(),pending=new Set()
 let closed=false,closing,cleanupFailed=false,retaining=false
 async function assertScope(input,signal){
  if(closed||signal.aborted||typeof input.guard!=='function')bad('SCOPE_REVOKED')
  let allowed=false;try{allowed=await input.guard()===true}catch{}
  if(!allowed||signal.aborted||closed)bad('SCOPE_REVOKED')
 }
 async function work(input){
  if(!input||!(input.bytes instanceof Uint8Array)||input.processor!==DOCUMENT_PROCESSOR_ID||
    input.signal!==undefined&&!(input.signal instanceof AbortSignal))bad('DOCUMENT_SOURCE_INVALID')
  const source=normalizeDocumentSource(input.source),options=normalizeDocumentOptions(source.format,input.options)
  const signal=AbortSignal.any([life.signal,...(input.signal?[input.signal]:[]),...(ownerSignal?[ownerSignal]:[])])
  await assertScope(input,signal)
  if(input.bytes.byteLength!==source.size||input.bytes.byteLength>MAX_DOCUMENT_SOURCE_BYTES)bad('DOCUMENT_SOURCE_CHANGED')
  const original=Buffer.from(input.bytes)
  if(documentSha256(original)!==source.sha256)bad('DOCUMENT_SOURCE_CHANGED')
  const root=await pinDirectory(jobRoot)
  await assertScope(input,signal)
  await confirmDir(root)
  const job=await pinDirectory(await fs.mkdtemp(join(root.path,'document-')))
  await fs.chmod(job.path,0o700)
  const owned=new Set(['original'])
  try{
   if(observePrivate)await observePrivate([[job.path,'directory']])
   await exclusivePrivateWrite(join(job.path,'original'),original,observePrivate)
   await assertScope(input,signal)
   const data=await run({python:pythonPath,script:processorPath,job:job.path,signal,request:{source,options}})
   await assertScope(input,signal)
   await confirmDir(job)
   if(documentSha256(await readOutput(join(job.path,'original'),source.size,observePrivate))!==source.sha256)bad('DOCUMENT_SOURCE_CHANGED')
   const {markdown,anchors,assets,coverage}=data
   if(typeof markdown!=='string'||!Array.isArray(anchors)||!Array.isArray(assets)||!coverage)bad('DOCUMENT_ARTIFACT_INVALID')
   const assetBytes=new Map()
   let assetTotal=0
   for(const asset of assets){
    if(typeof asset?.assetId!=='string'||!hash(asset.sha256)||asset.assetId!=='asset-'+asset.sha256||assetBytes.has(asset.assetId)||!Number.isSafeInteger(asset.size)||asset.size<=0)bad('DOCUMENT_ARTIFACT_INVALID')
    assetTotal+=asset.size;if(assetTotal>MAX_DOCUMENT_RESULT_BYTES)bad('DOCUMENT_RESULT_TOO_LARGE')
    const bytes=await readOutput(join(job.path,asset.assetId),asset.size,observePrivate)
    if(documentSha256(bytes)!==asset.sha256)bad('DOCUMENT_ARTIFACT_INVALID')
    assetBytes.set(asset.assetId,bytes);owned.add(asset.assetId)
   }
   const entries=await fs.readdir(job.path)
   if(entries.length!==assetBytes.size+1||entries.some(x=>x!=='original'&&!assetBytes.has(x)))bad('DOCUMENT_ARTIFACT_INVALID')
   const md=Buffer.from(markdown,'utf8')
   const artifact={schema:DOCUMENT_ARTIFACT_SCHEMA,source,processor:{id:DOCUMENT_PROCESSOR_ID,version:DOCUMENT_PROCESSOR_VERSION,options},anchors,assets,coverage,
    outputs:[{kind:'markdown',sha256:documentSha256(md),size:md.length},...assets.map(x=>({kind:'asset',assetId:x.assetId,sha256:x.sha256,size:x.size,mime:x.mime}))]}
   artifact.artifactId=documentArtifactId(artifact)
   const result=verifyDocumentArtifact({artifact,markdown,assetBytes},source)
   await assertScope(input,signal)
   return result
  }finally{try{if(retaining){/* incomplete native update disposal: preserve unknown scratch */}else if(observePrivate)await retirePrivateFlat(job,owned,confirmDir,observePrivate);else{await confirmDir(job);await fs.rm(job.path,{recursive:true,force:true})}}catch(error){cleanupFailed=true;throw error}}
 }
 function process(input){
  if(closed)return Promise.reject(documentFault('SCOPE_REVOKED'))
  const p=work(input);pending.add(p)
  void p.then(()=>pending.delete(p),()=>pending.delete(p));return p
 }
 function close({retain=false}={}){
  if(closing)return closing
  retaining=retain
  closed=true;life.abort();ownerSignal?.removeEventListener('abort',abort)
  closing=Promise.allSettled([...pending]).then(()=>undefined)
  return closing
 }
 const abort=()=>void close()
 ownerSignal?.addEventListener('abort',abort,{once:true});if(ownerSignal?.aborted)abort()
 return {process,close,quietForUpdate:()=>!closed&&!cleanupFailed&&pending.size===0,disposedForUpdate:()=>closed&&!cleanupFailed&&pending.size===0}
}
