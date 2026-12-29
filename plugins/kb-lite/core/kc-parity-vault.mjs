/**
 * Original KC vault files are the authoritative content, PAIR's CURRENT
 * transaction adds a revision/provenance envelope. No second content DB.
 * Private stage roots only; no command execution from Markdown/config.
 */
import * as fs from 'node:fs/promises'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, isAbsolute, relative, sep } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { pythonSystemEnvironment, canonicalDir, confirmDir, ensureAuthorized, exclusiveWrite, fail, jsonBytes, sha256, syncDir, uuid } from './common.mjs'
const md = p=>p.endsWith('.md') && (!p.includes('/')||p.startsWith('wiki/')||p.startsWith('raw/'))
function checkedRel(path) {
  if(typeof path!=='string'||!path||isAbsolute(path)||path.includes('\\')||path.includes('\0'))fail('KC_PATH_INVALID')
  const parts=path.split('/')
  if(parts.some(x=>!x||x==='.'||x==='..'||x.toLowerCase()==='.git'||/[\x00-\x1f<>:"|?*]/.test(x)||/[ .]$/.test(x)||/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(x)))fail('KC_PATH_INVALID')
  // Do not admit executable Obsidian plugin code/config into an exported
  // vault. Ordinary metadata, bases, templates, media and KC cache are data.
  if(parts[0].toLowerCase()==='.obsidian'&&['plugins','community-plugins.json'].includes(parts[1]?.toLowerCase()))fail('KC_EXTERNAL_PLUGIN_DATA_NOT_IMPORTED')
  return parts
}
export const validateCanonicalRelative=path=>checkedRel(path)
function same(a,b){return a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&b.nlink===1n&&b.isFile()}
async function verifyOwnedPrivateEntry(path,kind,opts,handle=null,empty=false){
  if(!opts.verifyPrivateEntry)return
  const st=await fs.lstat(path,{bigint:true}),opened=handle?await handle.stat({bigint:true}):st
  if(st.isSymbolicLink()||st.dev!==opened.dev||st.ino!==opened.ino||
     kind==='directory'&&!st.isDirectory()||kind==='file'&&(!st.isFile()||st.nlink!==1n||empty&&st.size!==0n))fail('PRIVATE_STORAGE_IDENTITY_CHANGED')
  await ensureAuthorized(opts)
  if(await opts.verifyPrivateEntry({path,kind,identity:[String(st.dev),String(st.ino)],signal:opts.signal})!==true)fail('PRIVATE_STORAGE_NATIVE_OBSERVATION_UNAVAILABLE')
  const latest=await fs.lstat(path,{bigint:true})
  if(latest.dev!==st.dev||latest.ino!==st.ino||latest.isSymbolicLink()||empty&&latest.size!==0n)fail('PRIVATE_STORAGE_IDENTITY_CHANGED')
  await ensureAuthorized(opts)
}
async function checkedFile(path,{readText=false,dest,expectedSha,expectedSize,opts={},parentPin}={}){
  let inp,out
  try{
    if(parentPin)await confirmDir(parentPin)
    const before=await fs.lstat(path,{bigint:true})
    if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n)fail('KC_FILE_NOT_ALLOWED')
    inp=await fs.open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
    if(!same(before,await inp.stat({bigint:true})))fail('KC_FILE_CHANGED')
    if(expectedSize!==undefined&&BigInt(expectedSize)!==before.size)fail('KC_FILE_CHANGED')
    if(dest){out=await fs.open(dest,'wx',0o600);await verifyOwnedPrivateEntry(dest,'file',opts,out,true)}
    const hash=createHash('sha256'),buffer=Buffer.alloc(Math.max(1,Number(before.size>1048576n?1048576n:before.size))),texts=[]
    let total=0
    for(;;){
      await ensureAuthorized(opts)
      const {bytesRead}=await inp.read(buffer,0,buffer.length,null);if(!bytesRead)break
      const chunk=buffer.subarray(0,bytesRead);total+=bytesRead;hash.update(chunk)
      if(readText)texts.push(Buffer.from(chunk))
      if(out){let off=0;while(off<bytesRead)off+=(await out.write(chunk,off,bytesRead-off,null)).bytesWritten}
    }
    if(!same(before,await inp.stat({bigint:true}))||!same(before,await fs.lstat(path,{bigint:true}))||BigInt(total)!==before.size)fail('KC_FILE_CHANGED')
    if(parentPin)await confirmDir(parentPin)
    const sha=hash.digest('hex')
    if(expectedSha!==undefined&&sha!==expectedSha)fail('KC_FILE_CHANGED')
    if(out){await out.sync();await verifyOwnedPrivateEntry(dest,'file',opts,out)}
    return {size:total,sha,...(readText?{bytes:Buffer.concat(texts)}:{})}
  }finally{await inp?.close();await out?.close()}
}

export async function readCanonicalTree(root,opts={}){
  const pin=await canonicalDir(root), files=[], dirs=[], excluded=[], names=new Set()
  const noteName=p=>p.normalize('NFC').toLowerCase()
  function record(rel){checkedRel(rel);const key=noteName(rel);if(names.has(key))fail('KC_PATH_COLLISION');names.add(key)}
  async function walk(directory,rel=''){
    await ensureAuthorized(opts)
    const current=await canonicalDir(directory)
    for(const e of (await fs.readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
      await ensureAuthorized(opts);await confirmDir(current)
      const path=join(directory,e.name),sub=rel?rel+'/'+e.name:e.name
      if(!rel&&e.name.toLowerCase()==='.git'&&opts.excludeGit===true){excluded.push('.git');continue}
      record(sub)
      if(sub==='PAIR-EXPORT-INCOMPLETE.txt')fail('KC_EXPORT_INCOMPLETE')
      if(e.isSymbolicLink())fail('KC_FILE_NOT_ALLOWED')
      if(e.isDirectory()){await verifyOwnedPrivateEntry(path,'directory',opts);dirs.push(sub);await walk(path,sub)}
      else if(e.isFile()){
        await verifyOwnedPrivateEntry(path,'file',opts)
        const data=await checkedFile(path,{readText:md(sub),opts,parentPin:current})
        await verifyOwnedPrivateEntry(path,'file',opts)
        files.push({path:sub,sourcePath:path,sourceParent:current,...data})
      }else fail('KC_FILE_NOT_ALLOWED')
    }
    await confirmDir(current)
  }
  await walk(pin.path);await confirmDir(pin);await ensureAuthorized(opts)
  return {files:files.sort((a,b)=>a.path.localeCompare(b.path)),directories:dirs.sort(),excluded}
}
export const canonicalDigest=tree=>sha256(jsonBytes({files:tree.files.map(x=>[x.path,x.sha]).sort((a,b)=>a[0].localeCompare(b[0])),directories:[...tree.directories].sort()}))
export async function writeCanonicalTree(root,{files,directories=[]},opts={}){
  const pin=await canonicalDir(root),dirs=new Set(directories)
  for(const f of files){
    const seg=checkedRel(f.path)
    for(let i=1;i<seg.length;i++)dirs.add(seg.slice(0,i).join('/'))
  }
  for(const name of [...dirs].sort((a,b)=>a.split('/').length-b.split('/').length||a.localeCompare(b))){
    await ensureAuthorized(opts);await confirmDir(pin)
    const path=join(root,...checkedRel(name))
    await fs.mkdir(path,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e});await canonicalDir(path);await verifyOwnedPrivateEntry(path,'directory',opts)
  }
  for(const f of files){
    await ensureAuthorized(opts);await confirmDir(pin)
    const path=join(root,...checkedRel(f.path));const parent=await canonicalDir(dirname(path))
    if(f.bytes!==undefined){
      if(!Buffer.isBuffer(f.bytes)||sha256(f.bytes)!==f.sha)fail('KC_FILE_CHANGED')
      if(opts.verifyPrivateEntry){
        const handle=await fs.open(path,'wx',0o600)
        try{await verifyOwnedPrivateEntry(path,'file',opts,handle,true);await handle.writeFile(f.bytes);await handle.sync();await verifyOwnedPrivateEntry(path,'file',opts,handle)}
        finally{await handle.close()}
      }else await exclusiveWrite(path,f.bytes)
    }else{
      if(!f.sourcePath||!f.sourceParent)fail('KC_FILE_CHANGED')
      await checkedFile(f.sourcePath,{dest:path,expectedSha:f.sha,expectedSize:f.size,opts,parentPin:f.sourceParent})
    }
    await confirmDir(parent)
  }
  for(const name of [...dirs].sort((a,b)=>b.split('/').length-a.split('/').length))await syncDir(join(root,...checkedRel(name)))
  await syncDir(root);await confirmDir(pin);await ensureAuthorized(opts)
}
export function canonicalChanges(before,after){
  const a=new Map(before.files.map(x=>[x.path,x])),b=new Map(after.files.map(x=>[x.path,x])),out=[]
  const text=x=>x?.bytes?.toString('utf8')??null
  for(const path of [...new Set([...a.keys(),...b.keys()])].sort()){
    const old=a.get(path),next=b.get(path);if(old?.sha===next?.sha)continue
    out.push({path,kind:!old?'added':!next?'deleted':'modified',before:text(old),after:text(next),beforeSha:old?.sha??null,afterSha:next?.sha??null,beforeSize:old?.size??old?.bytes?.length??null,afterSize:next?.size??next?.bytes?.length??null,beforeBytes:old?.size??old?.bytes?.length??null,afterBytes:next?.size??next?.bytes?.length??null,binary:!md(path),binaryOrNonNote:!md(path)})
  }
  const oldDirs=new Set(before.directories),newDirs=new Set(after.directories)
  for(const path of [...new Set([...oldDirs,...newDirs])].sort()){
    if(oldDirs.has(path)!==newDirs.has(path))out.push({path:path+'/',kind:oldDirs.has(path)?'deleted':'added',before:null,after:null,beforeSha:null,afterSha:null,beforeBytes:null,afterBytes:null,binary:false,directory:true})
  }
  return out
}
export async function unchangedRaw(before,after,{extraction=false,opts={}}={}){
  const next=new Map(after.files.map(x=>[x.path,x.sha])),old=new Map(before.files.map(x=>[x.path,x]))
  let cache={},revisions=[]
  if(extraction){
    const f=old.get('.ingest_cache.json')
    if(f&&!f.bytes&&f.sourcePath){
      await ensureAuthorized(opts)
      const bytes=await fs.readFile(f.sourcePath)
      if(sha256(bytes)!==f.sha)fail('KC_FILE_CHANGED')
      try{cache=JSON.parse(bytes.toString('utf8'))}catch{}
    }
  }
  for(const f of before.files.filter(x=>x.path.startsWith('raw/'))){
    if(next.get(f.path)===f.sha)continue
    // Original KC explicitly supports --force/maxRows. An old derived
    // markdown output can be replaced only when its actual pinned source
    // and original cache entry agree, and the derived frontmatter proves
    // that identity. No original raw bytes (including raw Markdown input,
    // PAIR reference files, or old media) are admitted as a derivative.
    let derived=false
    if(extraction&&next.has(f.path)&&/^raw\/[^/]+\.md$/.test(f.path)&&f.sourcePath){
      for(const [key,entry] of Object.entries(cache)){
        const source=old.get(key)
        if(!/^raw\/[^/]+\.(?:pptx|docx|pdf|xlsx|xls|csv)$/i.test(key)||entry?.output_md!==f.path||source?.sha!==entry?.sha256||next.get(key)!==entry.sha256)continue
        const fd=await fs.open(f.sourcePath,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
        try{
          const buffer=Buffer.alloc(4096),{bytesRead}=await fd.read(buffer,0,buffer.length,0)
          const head=buffer.subarray(0,bytesRead).toString('utf8')
          const front=head.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
          if(front&&front[1].split(/\r?\n/).some(line=>line===('source_sha256: '+source.sha)||line===('source_sha256: "'+source.sha+'"'))){derived=true;revisions.push({sourcePath:key,sourceSha256:source.sha,path:f.path,beforeSha:f.sha,afterSha:next.get(f.path)??null})}
        }finally{await fd.close()}
      }
    }
    if(!derived)fail('KC_SOURCE_CHANGED')
  }
  return revisions
}
export function mergeNativeSkillChanges(tree,changes){
  if(!Array.isArray(changes)||!changes.length)fail('KC_SKILL_CHANGES_REQUIRED')
  const files=new Map(tree.files.map(f=>[f.path,f])),seen=new Set()
  for(const change of changes){
    const path=change?.path,parts=checkedRel(path)
    if(!path.endsWith('.md')||!['purpose.md','index.md','log.md'].includes(path)&&!(parts[0]==='wiki'&&parts.length>1&&parts.every(p=>!p.startsWith('.'))))fail('KC_SKILL_PATH_REQUIRED')
    const key=path.normalize('NFC').toLowerCase()
    if(seen.has(key))fail('KC_PATH_COLLISION')
    seen.add(key)
    if(change.delete===true){
      if(Object.keys(change).some(k=>!['path','delete'].includes(k))||!files.has(path)||!path.startsWith('wiki/'))fail('KC_SKILL_CHANGES_INVALID')
      files.delete(path)
    }else{
      if(typeof change.markdown!=='string'||Object.keys(change).some(k=>!['path','markdown'].includes(k)))fail('KC_SKILL_CHANGES_INVALID')
      if(change.markdown.includes('\0'))fail('KC_SKILL_CHANGES_INVALID')
      const bytes=Buffer.from(change.markdown,'utf8')
      files.set(path,{path,bytes,sha:sha256(bytes),size:bytes.length})
    }
  }
  return {files:[...files.values()],directories:tree.directories}
}
export function originalCompletion(command,result){
  if(!result||!Number.isSafeInteger(result.exitCode))return null
  if(command==='vault-sanitize-check'){
    const d=result.data
    if(!d||typeof d.ok!=='boolean'||typeof d.fix!=='boolean'||typeof d.strict!=='boolean'||!Number.isSafeInteger(d.scanned_files)||d.scanned_files<0||
      !Array.isArray(d.fixed_files)||!d.fixed_files.every(x=>typeof x==='string')||!Array.isArray(d.rewritten_links)||!Array.isArray(d.violations)||
      d.violation_count!==d.violations.length||d.ok!==(d.violation_count===0)||result.exitCode!==(d.ok?0:1)||result.ok!==d.ok)return null
    return d.ok?'completed':'completed-sanitize-findings'
  }
  if(result.exitCode===0&&result.ok===true)return 'completed'
  if(command==='vault-lint'&&result.exitCode===1&&result.ok===false&&result.data?.success===true&&typeof result.data?.is_healthy==='boolean'&&['broken_links','orphan_notes','missing_from_index','conformance_errors'].every(k=>Array.isArray(result.data[k])))return 'completed-audit-findings'
  return null
}
const copyWorker=fileURLToPath(new URL('../runtime/kc-tree-copy.py',import.meta.url))
// The Win worker's Path.home() uses USERPROFILE, not HOME. It must see only
// the registry's existing private operation job, never the picked/exported tree or the user's profile.
export function copyJobEnvironment(job,platform=process.platform,host=process.env){
  return {...pythonSystemEnvironment(platform,host),HOME:job,...(platform==='win32'?{USERPROFILE:job,TMP:job,TEMP:job}:{}),LANG:'C.UTF-8',PYTHONUTF8:'1'}
}
/** A native file-operation result only describes success when its child also
 * completed normally. A structured refusal preserves its business error. */
export function nativeCopyProcessReceipt(code,signal,output){
  const denied={ok:false,error:'KC_DIRECTORY_COPY_FAILED'}
  if(signal!==null||!Number.isInteger(code))return denied
  let receipt;try{receipt=JSON.parse(output)}catch{return denied}
  return receipt?.ok===true?code===0?receipt:denied:receipt?.ok===false?receipt:denied
}
async function runCopy(runtime,request,opts){
  if(typeof opts.guard!=='function')fail('KC_DIRECTORY_GRANT_REQUIRED')
  await ensureAuthorized(opts)
  for(const pin of [request.source,request.destination]){
    if(!pin||typeof pin.path!=='string'||!Array.isArray(pin.identity)||pin.identity.length!==2)fail('KC_DIRECTORY_GRANT_REQUIRED')
    await confirmDir(pin)
  }
  const inside=(a,b)=>{const p=relative(a,b);return p===''||(!p.startsWith('..'+sep)&&p!=='..'&&!isAbsolute(p))}
  if(inside(request.source.path,request.destination.path)||inside(request.destination.path,request.source.path))fail('KC_DIRECTORY_OVERLAP')
  const usePrivateJob=!!(request.windowsNewExport||Object.values(nativeInboundRead).some(([,mode])=>request[mode]))
  const job=usePrivateJob?(await canonicalDir(opts.copyJobRoot)).path:request.destination.path
  if(usePrivateJob&&(job===request.source.path||job===request.destination.path))fail('KC_DIRECTORY_GRANT_REQUIRED')
  const result=await new Promise((resolve,reject)=>{
    let child,reason
    const chunks=[]
    try{child=spawn(runtime.python,['-I','-B','-X','utf8',copyWorker],{cwd:job,env:copyJobEnvironment(job),shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']})}
    catch{return reject(new Error('KC_DIRECTORY_COPY_FAILED'))}
    const cancel=()=>{reason='OPERATION_CANCELLED';child.kill('SIGKILL')}
    opts.signal?.addEventListener('abort',cancel,{once:true})
    if(opts.signal?.aborted)cancel()
    child.stdout.on('data',b=>chunks.push(b));child.stderr.resume();child.stdin.on('error',()=>{})
    child.on('error',()=>{opts.signal?.removeEventListener('abort',cancel);reject(new Error('KC_DIRECTORY_COPY_FAILED'))})
    child.on('close',(code,terminated)=>{
      opts.signal?.removeEventListener('abort',cancel)
      if(reason)return resolve({ok:false,error:reason})
      try{
        const output=Buffer.concat(chunks).toString('utf8')
        resolve(usePrivateJob?nativeCopyProcessReceipt(code,terminated,output):JSON.parse(output))
      }catch{resolve({ok:false,error:'KC_DIRECTORY_COPY_FAILED'})}
    })
    child.stdin.end(jsonBytes(request))
  })
  if(!result?.ok)fail(typeof result?.error==='string'&&/^[A-Z0-9_]+$/.test(result.error)?result.error:'KC_DIRECTORY_COPY_FAILED')
  if(request.finalize&&result.published===true){try{await ensureAuthorized(opts)}catch{return {...result,scopeCurrent:false}}}
  else await ensureAuthorized(opts)
  return result
}
/** Host passes the exact canonicalDir identity issued by an explicit local
 * directory pick, never a raw path supplied by an HTTP/Agent caller. */
const nativeInboundRead=Object.freeze({
  'import-vault':['kcImportSelection','windowsPrivateImport'],
  'ingest-directory':['kcDocumentSelection','windowsDocumentFolder'],
  'open-vault':['kcBoundSelection','windowsBoundRead'],
  'pattern-pull':['kcPatternSelection','windowsPatternPull'],
  'share-input':['kcShareInputSelection','windowsShareInput']
})
export async function captureCanonicalDirectory(runtime,sourceGrant,destination,opts={},readPurpose){
  const pin=await canonicalDir(destination)
  let nativeCopy={}
  const nativeSelected=process.platform==='win32'&&readPurpose!==undefined
  if(nativeSelected){
    if(!Object.hasOwn(nativeInboundRead,readPurpose)||typeof opts.guard!=='function')fail('KC_DIRECTORY_GRANT_REQUIRED')
    const [selection,mode]=nativeInboundRead[readPurpose]
    if(!sourceGrant?.[selection]?.windows)fail('KC_DIRECTORY_GRANT_REQUIRED')
    await ensureAuthorized(opts)
    const s=await fs.lstat(pin.path,{bigint:true})
    if(!s.isDirectory()||s.isSymbolicLink()||String(s.dev)!==pin.identity[0]||String(s.ino)!==pin.identity[1])fail('KC_DIRECTORY_CHANGED')
    nativeCopy={[mode]:{stageBirth:String(s.birthtimeNs),...(opts.verifyPrivateEntry?{verifyPrivateEntries:true}:{})}}
  }
  const receipt=await runCopy(runtime,{source:sourceGrant,destination:pin,excludeGit:true,...nativeCopy},opts)
  if(nativeSelected)await confirmDir(pin)
  const result=await readCanonicalTree(pin.path,opts)
  if(nativeSelected)await confirmDir(pin)
  if(canonicalDigest(result)!==canonicalDigest(receipt))fail('KC_FILE_CHANGED')
  const modes=new Map(receipt.files.map(x=>[x.path,x.mode]))
  return {...result,files:result.files.map(f=>({...f,externalMode:modes.get(f.path)})),excluded:receipt.excluded}
}
const nativeNamedCopy=Object.freeze({'export-vault':'kcExportSelection','share-output':'kcShareOutputSelection'})
export async function exportCanonicalDirectory(runtime,sourceRoot,destinationGrant,name,expectedDigest,opts={},{selectionPurpose}={}){
  if(typeof name!=='string'||checkedRel(name).length!==1||name.startsWith('.'))fail('KC_DIRECTORY_GRANT_REQUIRED')
  const pin=await canonicalDir(sourceRoot)
  const exportId=uuid('export')
  let windowsNewExport
  if(process.platform==='win32'&&selectionPurpose!==undefined){
    if(!Object.hasOwn(nativeNamedCopy,selectionPurpose)||typeof opts.guard!=='function'||!destinationGrant?.[nativeNamedCopy[selectionPurpose]]?.windows)fail('KC_DIRECTORY_GRANT_REQUIRED')
    await ensureAuthorized(opts)
    const s=await fs.lstat(pin.path,{bigint:true})
    if(!s.isDirectory()||s.isSymbolicLink()||String(s.dev)!==pin.identity[0]||String(s.ino)!==pin.identity[1])fail('KC_DIRECTORY_CHANGED')
    windowsNewExport={sourceBirth:String(s.birthtimeNs),purpose:selectionPurpose}
  }
  const request={source:pin,destination:destinationGrant,newName:name,exportId,...(windowsNewExport?{windowsNewExport}:{})}
  const receipt=await runCopy(runtime,request,opts)
  if(canonicalDigest(receipt)!==expectedDigest)fail('KC_FILE_CHANGED')
  const finalized=await runCopy(runtime,{...request,finalize:true,exportChildIdentity:receipt.exportChildIdentity,expectedFiles:receipt.files,expectedDirectories:receipt.directories,...(windowsNewExport?{sourceIdentity:receipt.sourceIdentity,markerIdentity:receipt.markerIdentity}:{})},opts)
  if(finalized.published!==true)fail('KC_EXPORT_INCOMPLETE')
  if(windowsNewExport&&!(finalized.warnings?.length===1&&finalized.warnings[0]==='DIRECTORY_SYNC_UNCONFIRMED'))fail('KC_EXPORT_INCOMPLETE')
  return {exported:true,name,snapshotDigest:expectedDigest,fileCount:receipt.files.length,directoryCount:receipt.directories.length,scopeCurrent:finalized.scopeCurrent!==false,...(windowsNewExport?{warnings:['DIRECTORY_SYNC_UNCONFIRMED']}:{})}
}

const writebackWorker=fileURLToPath(new URL('../runtime/kc-writeback.py',import.meta.url))
export async function applyReviewedCorrection(runtime,{binding,targetRoot,alternateTargetRoot,changes,resume=false},opts={}){
  if(typeof opts.guard!=='function'||!Array.isArray(changes)||!changes.length)fail('KC_WRITEBACK_GRANT_REQUIRED')
  await ensureAuthorized(opts);await confirmDir(binding)
  const target=await canonicalDir(targetRoot)
  const request={binding,target,resume,...(alternateTargetRoot?{alternateTarget:await canonicalDir(alternateTargetRoot)}:{}),changes:changes.map(({path,beforeSha,afterSha,temporary,kind,directory,beforeMode,afterMode})=>({path,beforeSha,afterSha,temporary,kind,directory,beforeMode,afterMode}))}
  return new Promise((resolve,reject)=>{
    const child=spawn(runtime.python,['-I','-B','-X','utf8',writebackWorker],{cwd:target.path,env:{...pythonSystemEnvironment(),HOME:target.path,LANG:'C.UTF-8',PYTHONUTF8:'1'},shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']})
    let reason=null,checking=false
    const chunks=[]
    const abort=()=>{reason='OPERATION_CANCELLED';child.kill('SIGKILL')}
    const timer=setInterval(async()=>{
      if(checking)return;checking=true
      try{await ensureAuthorized(opts)}catch{abort()}finally{checking=false}
    },100)
    const cleanup=()=>{clearInterval(timer);opts.signal?.removeEventListener('abort',abort)}
    opts.signal?.addEventListener('abort',abort,{once:true})
    if(opts.signal?.aborted)abort()
    child.stdout.on('data',b=>chunks.push(b));child.stderr.resume();child.stdin.on('error',()=>{})
    child.on('error',()=>{cleanup();reject(new Error('KC_WRITEBACK_INTERRUPTED'))})
    child.on('close',()=>{
      cleanup()
      if(reason)return resolve({ok:false,error:reason})
      try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{resolve({ok:false,error:'KC_WRITEBACK_INTERRUPTED'})}
    })
    child.stdin.end(jsonBytes(request))
  })
}
/** Exact original candidate delta admitted by operation type. This is a
 * write boundary, not a replacement for upstream query/repair/ingest logic. */
export function reviewedWritebackChanges(changes,operation){
  if(!Array.isArray(changes)||!changes.length||!operation)fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
  const kind=operation.kind,cmd=operation.command
  const skill=kind==='skill-draft',wikiskill=kind==='wikiskill-persistence',correct=kind==='cli'&&cmd==='vault-correct'
  const lint=kind==='cli'&&cmd==='vault-lint',sanitize=kind==='cli'&&cmd==='vault-sanitize-check',extract=kind==='cli'&&cmd==='vault-extract',folder=kind==='ingest-directory',fileImport=kind==='ingest-file',pattern=kind==='pattern-pull',artifact=kind==='document-artifact'
  if(!skill&&!wikiskill&&!correct&&!lint&&!sanitize&&!extract&&!folder&&!fileImport&&!pattern&&!artifact)fail('KC_BOUND_OPERATION_UNQUALIFIED')
  if(fileImport&&(changes.filter(x=>!x.directory).length!==1||!operation.fileImport))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
  let artifactFiles,artifactDirs
  if(artifact){
    const r=operation.documentArtifact
    if(!r||!Array.isArray(r.files)||!r.files.length||!/^artifact-[a-f0-9]{64}$/.test(r.artifactId)||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(r.docId)||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(r.versionId))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    const prefix='raw/pair-artifacts/'+r.docId+'/'+r.versionId+'/'+r.artifactId+'/'
    artifactFiles=new Map();artifactDirs=new Set()
    for(const f of r.files){
      if(typeof f?.path!=='string'||!f.path.startsWith(prefix)||artifactFiles.has(f.path)||
         !/^[a-f0-9]{64}$/.test(f.sha256)||!['manifest.json','extracted.md'].includes(f.path.slice(prefix.length))&&!/^assets\/asset-[a-f0-9]{64}$/.test(f.path.slice(prefix.length)))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
      artifactFiles.set(f.path,f.sha256)
      const segments=checkedRel(f.path)
      for(let i=1;i<segments.length;i++)artifactDirs.add(segments.slice(0,i).join('/'))
    }
    if(!artifactFiles.has(prefix+'manifest.json')||!artifactFiles.has(prefix+'extracted.md')||changes.filter(x=>!x.directory).length!==artifactFiles.size)fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
  }
  const seen=new Set(),out=[]
  const dig=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
  for(const x of changes){
    const directory=x.directory===true,path=directory?x.path.slice(0,-1):x.path
    if(directory&&!x.path.endsWith('/'))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    const parts=checkedRel(path)
    const key=path.normalize('NFC').toLowerCase()
    if(seen.has(key))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    seen.add(key)
    const wiki=parts[0]==='wiki'&&parts.length>1,rootMd=['index.md','purpose.md','log.md'].includes(path),raw=parts[0]==='raw'
    const md=!directory&&path.endsWith('.md')
    if(correct&&(!md||(!wiki&&!rootMd)||x.kind!=='modified'))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(skill&&(!wiki&&(!rootMd||directory)||(!directory&&!md)||rootMd&&x.kind==='deleted'))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(wikiskill&&!(directory?x.kind==='added'&&(path==='wiki/patterns'||path.startsWith('wiki/patterns/')):md&&x.kind!=='deleted'&&(['index.md','log.md','wiki/skill-impact.md'].includes(path)||/^wiki\/patterns\/.+\.md$/.test(path))))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    // Lint is a metadata/Wiki repair. Existing raw bytes are always protected;
    // generation of a dedup manifest must use a non-raw stage location.
    if(lint&&raw)fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(sanitize&&!(x.kind==='modified'&&!directory&&/^wiki\/(?:concepts|patterns)\/.+\.md$/i.test(path)))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(extract&&!raw&&path!=='.ingest_cache.json')fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(folder&&(!raw||x.kind!=='added'))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(fileImport&&!(x.kind==='added'&&(directory?path==='raw':path===operation.fileImport.kcRawPath&&x.afterSha===operation.fileImport.sha256)))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(artifact&&!(x.kind==='added'&&(directory?artifactDirs.has(path):artifactFiles.get(path)===x.afterSha&&artifactFiles.has(path))))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(pattern&&!(directory?['wiki/','wiki/concepts/','wiki/patterns/'].includes(x.path):md&&(['index.md','log.md'].includes(path)||/^wiki\/(?:concepts|patterns)\/.+\.md$/.test(path))))fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
    if(directory){
      if(!['added','deleted'].includes(x.kind)||x.beforeSha!==null||x.afterSha!==null)fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
      out.push({path:x.path,beforeSha:null,afterSha:null,kind:x.kind,directory:true})
    }else{
      if(x.kind==='added'?(x.beforeSha!==null||!dig(x.afterSha)):x.kind==='deleted'?(!dig(x.beforeSha)||x.afterSha!==null):x.kind==='modified'?(!dig(x.beforeSha)||!dig(x.afterSha)||x.beforeSha===x.afterSha):true)fail('KC_WRITEBACK_UNQUALIFIED_CHANGE')
      out.push({path:x.path,beforeSha:x.beforeSha,afterSha:x.afterSha,kind:x.kind})
    }
  }
  return out
}
export function inverseWritebackChanges(changes){
  return changes.map(x=>({...x,beforeSha:x.afterSha,afterSha:x.beforeSha,beforeMode:x.afterMode??null,afterMode:x.beforeMode??null,kind:x.kind==='added'?'deleted':x.kind==='deleted'?'added':'modified'}))
}
/** An interrupted transaction may leave an exact reviewed mixture of old and
 * new files or directory presence, plus only journal-named temp files. Any
 * unrelated content or path/type conflict refuses explicit recovery. */
export function assertWritebackMixed(actual,base,after,changes=[]){
  const temporaryPaths=new Set(changes.filter(x=>!x.directory).map(x=>x.path.slice(0,x.path.lastIndexOf('/')+1)+x.temporary))
  const a=new Map(actual.files.filter(f=>!temporaryPaths.has(f.path)).map(f=>[f.path,f.sha])),b=new Map(base.files.map(f=>[f.path,f.sha])),c=new Map(after.files.map(f=>[f.path,f.sha]))
  for(const path of new Set([...a.keys(),...b.keys(),...c.keys()])){
    const value=a.get(path)??null,old=b.get(path)??null,next=c.get(path)??null
    if(value!==old&&value!==next)fail('KC_BOUND_EXTERNAL_CHANGED')
  }
  const ad=new Set(actual.directories),bd=new Set(base.directories),cd=new Set(after.directories)
  for(const path of new Set([...ad,...bd,...cd])){
    if(ad.has(path)!==bd.has(path)&&ad.has(path)!==cd.has(path))fail('KC_BOUND_EXTERNAL_CHANGED')
    if(a.has(path)&&ad.has(path))fail('KC_BOUND_EXTERNAL_CHANGED')
  }
}
