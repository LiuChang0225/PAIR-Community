import { spawn } from 'node:child_process'
import * as fs from 'node:fs/promises'
import { join, isAbsolute, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CoreFault, fail, ensureAuthorized, createDir, exclusiveWrite, secureRead, readJson, sha256, MAX_SOURCE, MAX_STAGE, MAX_META, canonicalDir } from './common.mjs'
const worker=fileURLToPath(new URL('../runtime/extract_adapter.py',import.meta.url))
import extractLock from '../runtime/extract-lock.json' with {type:'json'}
export const EXTRACT_REVISION=extractLock.revision
const MAX_ANCHORS=1800
// Same existing source-size/metadata budgets and qualified native attachment
// input defaults. Actual native delivery's current store/model may be stricter.
export const VISUAL_LIMITS=Object.freeze({bytes:MAX_SOURCE,total:MAX_SOURCE,pixels:64000000,side:65535,assets:MAX_ANCHORS,occurrences:MAX_ANCHORS})
const visualExt=Object.freeze({'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp','image/gif':'.gif'})
export function checkedAsset(asset){
  if(!asset||typeof asset.sha256!=='string'||!/^[a-f0-9]{64}$/.test(asset.sha256)||asset.assetId!=='asset-'+asset.sha256
    ||!Object.hasOwn(visualExt,asset.mime)||!Number.isSafeInteger(asset.size)||asset.size<1||asset.size>VISUAL_LIMITS.bytes
    ||!Number.isSafeInteger(asset.width)||!Number.isSafeInteger(asset.height)||asset.width<1||asset.height<1
    ||asset.width>VISUAL_LIMITS.side||asset.height>VISUAL_LIMITS.side||asset.width*asset.height>VISUAL_LIMITS.pixels)fail('VISUAL_EVIDENCE_CHANGED')
  // Previously sealed PNG/JPEG assets may omit both fields. Never invent
  // animation metadata for an older original; new imports declare it explicitly.
  if(asset.animated!==undefined||asset.framePolicy!==undefined){
    if(typeof asset.animated!=='boolean'||asset.framePolicy!=='first-frame')fail('VISUAL_EVIDENCE_CHANGED')
  }else if(!['image/png','image/jpeg'].includes(asset.mime))fail('VISUAL_EVIDENCE_CHANGED')
  return {...asset,extension:visualExt[asset.mime]}
}
export const checkImageBytes=(asset,bytes)=>{
  const qualified=checkedAsset(asset)
  if(!Buffer.isBuffer(bytes)||bytes.length!==qualified.size||sha256(bytes)!==qualified.sha256)fail('VISUAL_EVIDENCE_CHANGED')
  const magic={
    'image/png':()=>bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
    'image/jpeg':()=>bytes.subarray(0,3).equals(Buffer.from([255,216,255])),
    'image/webp':()=>bytes.subarray(0,4).equals(Buffer.from('RIFF'))&&bytes.subarray(8,12).equals(Buffer.from('WEBP')),
    'image/gif':()=>['GIF87a','GIF89a'].includes(bytes.subarray(0,6).toString('ascii'))
  }
  if(!magic[qualified.mime]())fail('VISUAL_EVIDENCE_CHANGED')
}
async function checkedVisualExtraction(job,input,anchors,visualCoverage,opts){
  const visual=anchors.filter(a=>a?.visual!==undefined||a?.asset!==undefined)
  if(visualCoverage===undefined){if(visual.length)fail('INVALID_EXTRACTION_RESULT');return {assets:[]}}
  const c=visualCoverage,nat=n=>Number.isSafeInteger(n)&&n>=0
  if(!c||!nat(c.assetCount)||!nat(c.availableAnchorCount)||!nat(c.omittedCount)||c.understood!==false||c.availableAnchorCount!==visual.length)
    fail('INVALID_EXTRACTION_RESULT')
  const assets=new Map()
  if(c.kind==='document-pages'){
    if(input.format!=='pdf'||c.assetCount!==0||!nat(c.totalPageCount)||c.totalPageCount!==c.availableAnchorCount+c.omittedCount)fail('INVALID_EXTRACTION_RESULT')
    const pages=new Set()
    for(const a of visual){
      const page=a.locator?.page
      if(a.asset!==undefined||a.locatorType!=='pdf-page'||a.visual?.kind!=='document-page'||!Number.isSafeInteger(page)||page<1||page>c.totalPageCount
        ||a.visual?.page!==page||a.anchorId!=='page-'+page||a.locatorQuality!=='exact'||pages.has(page))fail('INVALID_EXTRACTION_RESULT')
      pages.add(page)
    }
  }else if(c.kind==='embedded-images'){
    if(input.format!=='pptx'||c.assetCount>VISUAL_LIMITS.assets||visual.length>VISUAL_LIMITS.occurrences||!nat(c.unmappedMediaCount)||typeof c.traversalLimited!=='boolean')fail('INVALID_EXTRACTION_RESULT')
    let total=0
    for(const a of visual){
      const page=a.locator?.slide,path=a.locator?.shapeIdPath
      if(a.locatorType!=='pptx-image'||a.locatorQuality!=='exact'||a.visual?.kind!=='embedded-image'||!Number.isSafeInteger(page)||page<1||
        typeof path!=='string'||!/^\d+(?:\.\d+){0,12}$/.test(path)||a.anchorId!=='slide-'+page+'-image-'+path.replaceAll('.','-'))fail('INVALID_EXTRACTION_RESULT')
      const m=checkedAsset(a.asset)
      const prior=assets.get(m.assetId)
      if(prior){
        if(['sha256','mime','size','width','height','animated','framePolicy'].some(k=>prior[k]!==m[k]))fail('INVALID_EXTRACTION_RESULT')
        continue
      }
      await ensureAuthorized(opts)
      const parent=await canonicalDir(join(job,'visual-assets'))
      const bytes=await secureRead(join(parent.path,m.assetId+m.extension),VISUAL_LIMITS.bytes)
      checkImageBytes(m,bytes);total+=bytes.length
      if(total>VISUAL_LIMITS.total||assets.size>=VISUAL_LIMITS.assets)fail('INVALID_EXTRACTION_RESULT')
      assets.set(m.assetId,{...m,bytes})
    }
    if(c.assetCount!==assets.size)fail('INVALID_EXTRACTION_RESULT')
  }else fail('INVALID_EXTRACTION_RESULT')
  await ensureAuthorized(opts)
  return {visualCoverage:c,assets:[...assets.values()]}
}
const MIME={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',md:'text/markdown',txt:'text/plain'}
export function sourceName(fileName){
  if(typeof fileName!=='string'||!fileName.trim()||fileName.length>240||/[\/\\\x00-\x1F]/.test(fileName))fail('INVALID_SOURCE_NAME')
  const format=extname(fileName).slice(1).toLowerCase()
  if(!Object.hasOwn(MIME,format))fail('FORMAT_UNSUPPORTED')
  return {fileName,format,mime:MIME[format]}
}
export function checkRuntime(r){
  if(!r||!isAbsolute(r.python)||!isAbsolute(r.upstream))fail('TRUSTED_RUNTIME_REQUIRED')
  return {python:r.python,upstream:r.upstream}
}
export async function invokeWorker(runtime,job,input,opts={}){
  checkRuntime(runtime);await ensureAuthorized(opts)
  const bytes=Buffer.from(JSON.stringify(input))
  if(bytes.length>8*1024*1024)fail('WORKER_INPUT_LIMIT')
  const env={HOME:job,USERPROFILE:job,TMPDIR:job,TEMP:job,TMP:job,LANG:'C.UTF-8',PYTHONUTF8:'1',LC_ALL:'C.UTF-8'}
  if(process.platform==='win32')for(const k of ['SYSTEMROOT','SystemRoot','WINDIR'])if(process.env[k])env[k]=process.env[k]
  const response=await new Promise((resolve,reject)=>{
    let n=0,why='',done=false;const chunks=[]
    const child=spawn(runtime.python,['-I','-B','-X','utf8',worker,job,runtime.upstream],{cwd:job,env,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']})
    const abort=()=>{why='OPERATION_CANCELLED';child.kill('SIGKILL')}
    const timer=setTimeout(()=>{why='PARSER_TIMEOUT';child.kill('SIGKILL')},60000)
    const finish=(err,value)=>{
      if(done)return;done=true;clearTimeout(timer);opts.signal?.removeEventListener('abort',abort)
      if(err)reject(err);else resolve(value)
    }
    opts.signal?.addEventListener('abort',abort,{once:true})
    if(opts.signal?.aborted)abort()
    child.stdout.on('data',b=>{n+=b.length;if(n>12*1024*1024){why='WORKER_RESULT_LIMIT';child.kill('SIGKILL')}else chunks.push(b)})
    child.stderr.resume();child.stdin.on('error',()=>{})
    child.on('error',()=>finish(new CoreFault('PARSER_UNAVAILABLE')))
    child.on('close',()=>{
      if(why)return finish(new CoreFault(why))
      try{const v=JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if(!v.ok)return finish(new CoreFault(typeof v.error==='string'&&/^[A-Z0-9_]{1,64}$/.test(v.error)?v.error:'LOCAL_PARSER_FAILED'))
        finish(null,v)
      }catch{finish(new CoreFault('LOCAL_PARSER_FAILED'))}
    })
    child.stdin.end(bytes)
  })
  await ensureAuthorized(opts);return response
}
export async function extractSource(runtime,{job,authorizedPath,fileName,bytes:prior},opts={}){
  const input=sourceName(fileName)
  await ensureAuthorized(opts)
  const bytes=prior??await secureRead(authorizedPath,MAX_SOURCE)
  if(!bytes.length||bytes.length>MAX_SOURCE)fail('SOURCE_SIZE_INVALID')
  await ensureAuthorized(opts)
  if(!await fs.stat(job).then(s=>s.isDirectory(),()=>false))fail('INVALID_RUNTIME')
  const original=join(job,'original.'+input.format)
  await exclusiveWrite(original,bytes)
  let parseState='ready',coverage,markdown,anchors,visualCoverage,assets=[]
  try{
    const result=await invokeWorker(runtime,job,{kind:'extract',format:input.format},opts)
    coverage=result.coverage
    markdown=await secureRead(join(job,'extracted.md'),4*1024*1024)
    anchors=await readJson(join(job,'anchors.json'),MAX_META)
    if(!Array.isArray(anchors)||anchors.length>MAX_ANCHORS+1||!['complete','partial','unavailable'].includes(coverage?.kind)||new Set(anchors.map(a=>a?.anchorId)).size!==anchors.length)fail('INVALID_EXTRACTION_RESULT')
    ;({visualCoverage,assets}=await checkedVisualExtraction(job,input,anchors,result.visualCoverage,opts))
    parseState=coverage.kind==='complete'?'ready':coverage.kind==='partial'?'partial':'failed'
  }catch(e){
    if(!(e instanceof CoreFault)||['OPERATION_CANCELLED','SCOPE_REVOKED','KC_PIN_MISMATCH','OFFLINE_OPERATION'].includes(e.code))throw e
    // Keep the immutable selected original with an explicit failure receipt, never a fabricated text layer.
    parseState='failed';coverage={kind:'unavailable',textOnly:true,warnings:[e.code]};visualCoverage=undefined;assets=[]
    markdown=Buffer.from('# Extraction unavailable\n')
    anchors=[{anchorId:'file',locatorType:'file',locator:{display:'Original file'},locatorQuality:'file-level',snippet:''}]
  }
  return {...input,bytes,sha256:sha256(bytes),markdown,anchors,parseState,coverage,...(visualCoverage?{visualCoverage}:{}),assets}
}
