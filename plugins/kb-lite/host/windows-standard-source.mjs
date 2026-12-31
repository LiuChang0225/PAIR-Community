// The profile never grants executable provenance. Only a live, admitted pair
// of standard bundles can publish the exact public KC program into this
// fixed private program cache. No library, arbitrary source/root or Python is
// accepted from SDK clients, users, environment overrides or an Agent.
import * as fs from 'node:fs/promises'
import {constants as C} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {standardSelfAdmission,confirmStandardPackage} from './windows-standard-owner.mjs'
import {prepareWindowsPrivateStorage} from './windows-private-storage.mjs'
import {createWindowsPrivatePublication} from './windows-private-publication.mjs'
import {canonicalDir} from '../core/common.mjs'
const lockSha='ea3dcc0314a4ac96717b54008452b72d5dd78b394b9fa6656f5aa82cb006875a'
const cacheName='.pair-kc-code',versionDir='kc147-'+lockSha.slice(0,12),leases=new WeakMap()
const sha=b=>createHash('sha256').update(b).digest('hex')
const fail=()=>{throw Error('KC_STANDARD_SOURCE_UNAVAILABLE')}
const stKeys=['dev','ino','size','nlink','ctimeNs','mtimeNs','mode']
async function checked(path,expected,allowPackageLinks){
 const before=await fs.lstat(path,{bigint:true}),same=a=>stKeys.every(k=>a[k]===before[k])
 if(before.isSymbolicLink()||!before.isFile()||before.ino<=0n||(!allowPackageLinks&&before.nlink!==1n)||before.size>20971520n||
    (expected.bytes!==undefined&&before.size!==BigInt(expected.bytes))||await fs.realpath(path)!==path)fail()
 const fd=await fs.open(path,C.O_RDONLY|(C.O_NOFOLLOW||0));try{
  if(!same(await fd.stat({bigint:true})))fail()
  const bytes=await fd.readFile()
  if(BigInt(bytes.length)!==before.size||sha(bytes)!==expected.sha256||!same(await fd.stat({bigint:true}))||!same(await fs.lstat(path,{bigint:true}))||await fs.realpath(path)!==path)fail()
  return bytes
 }finally{await fd.close()}
}
function roster(lock){
 if(!Array.isArray(lock)&&lock?.version==='1.4.7'&&Object.keys(lock.files??{}).length===165){
  const dirs=new Set(['']),files=new Map()
  for(const [key,v] of Object.entries(lock.files)){
   if(!key||key.split('/').some(n=>!n||n==='.'||n==='..'||/[\\:<>"|?*\x00-\x1f]/.test(n))||
      v.type!=='file'||!Number.isSafeInteger(v.bytes)||v.bytes<0||!['100755','100644'].includes(v.mode)||!/^[a-f0-9]{64}$/.test(v.sha256))fail()
   const segments=key.split('/');segments.pop()
   while(segments.length){dirs.add(segments.join('/'));segments.pop()}
   files.set(key,v)
  }
  return {dirs,files}
 }
 fail()
}
async function inspect(root,listed,packageLinks,signal){
 const found=[],entries=[],contents=new Map()
 async function visit(key){
  signal.throwIfAborted();const path=key?join(root,...key.split('/')):root
  const st=await fs.lstat(path);if(!st.isDirectory()||st.isSymbolicLink()||await fs.realpath(path)!==path)fail()
  entries.push([path,'directory'])
  for(const e of await fs.readdir(path,{withFileTypes:true})){
   signal.throwIfAborted()
   const k=key?key+'/'+e.name:e.name,p=join(path,e.name)
   if(e.isDirectory()&&!e.isSymbolicLink()&&listed.dirs.has(k)){await visit(k);continue}
   const expected=listed.files.get(k)
   if(!expected||!e.isFile()||e.isSymbolicLink())fail()
   const b=await checked(p,expected,packageLinks)
   found.push(k);entries.push([p,'file']);if(packageLinks)contents.set(k,b)
  }
 }
 await visit('')
 if(found.length!==listed.files.size||new Set(found).size!==listed.files.size||entries.length!==listed.files.size+listed.dirs.size)fail()
 return {entries,contents}
}
// Pure read-only audit of a KC program tree against this package's immutable
// upstream lock. It cannot create a lease or authorize execution.
export async function inspectStandardProgram(root,{privateProjection=false,signal}={}){
 if(!(signal instanceof AbortSignal))fail()
 const lock=JSON.parse(await checked(fileURLToPath(new URL('../runtime/kc-original-source-lock.json',import.meta.url)),{sha256:lockSha},true))
 const expected=roster(lock)
 const {entries}=await inspect(root,expected,!privateProjection,signal)
 return {files:expected.files.size,entries}
}
export async function currentWindowsStandardToolbox(ctx,runtime,processing){
 const host=await standardSelfAdmission('@pair/kb-lite');if(!host)fail()
 const value=host.value,doc=await confirmStandardPackage(ctx,value,'@pair/document-processing')
 const docEntry=join(doc.packageDir,'host','native-plugin.mjs')
 if(await fs.realpath(docEntry)!==docEntry||!(await fs.lstat(docEntry)).isFile())fail()
 const tools=await import(pathToFileURL(docEntry).href)
 if(tools.ownsWindowsStandardServices(runtime,processing,value)!==true)throw Error('KC_SHARED_DOCUMENT_TOOLBOX_INCOMPATIBLE')
 return tools
}
export function matchesWindowsStandardSource(value,path){
 const group=leases.get(value)
 return !!group&&[...group].some(x=>x.path===path&&!x.signal.aborted&&x.check()===value)
}
export async function prepareWindowsStandardKcSource(ctx,runtime,processing,verified,signal){
 const host=await standardSelfAdmission('@pair/kb-lite');if(!host||!(signal instanceof AbortSignal))fail()
 const value=host.value,[kb,doc]=await Promise.all(['@pair/kb-lite','@pair/document-processing'].map(n=>confirmStandardPackage(ctx,value,n)))
 const data=join(value.profileRoot,'pair-kb-lite'),native=join(value.runtimeRoot,'upstream','apps','cli'),component=join(value.runtimeRoot,'native','document-processing')
 if(fileURLToPath(import.meta.url)!==join(kb.packageDir,'host','windows-standard-source.mjs')||
    verified?.root!==component||verified.manifestSha256!==value.documentRuntimeManifestSha256||verified.pythonVersion!=='3.14.11'||
    verified.pythonPath!==join(component,'dependencies','python','python.exe')||verified.workspaceDependencies?.python!==verified.pythonPath)fail()
 const {observeKcStandardProgram,ownsWindowsStandardServices}=await currentWindowsStandardToolbox(ctx,runtime,processing)
 const observe=async entries=>{if(await observeKcStandardProgram(runtime,processing,value,entries,signal)!==true)fail()}
 const guard=async()=>{signal.throwIfAborted();if(host.query()!==value||await ownsWindowsStandardServices(runtime,processing,value)!==true)fail();return true}
 await guard();await observe([[value.profileRoot,'directory']])
 try{await fs.mkdir(data,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
 await observe([[data,'directory']])
 const src=join(kb.packageDir,'vendor','knowledge-compiler'),cache=join(data,cacheName),root=join(cache,versionDir)
 const lock=JSON.parse(await checked(join(kb.packageDir,'runtime','kc-original-source-lock.json'),{sha256:lockSha},true))
 const expected=roster(lock),publicFiles=await inspect(src,expected,true,signal)
 try{await fs.mkdir(cache,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
 await observe([[cache,'directory']])
 const actual=async p=>{const audited=await inspect(p,expected,false,signal);await observe(audited.entries);await inspect(p,expected,false,signal);await guard()}
 let stage
 try{
  const present=await fs.lstat(root).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e})
  if(!present){
   // Only the public, locked KC distribution is copied, exclusively, into a
   // fresh directory. Nonempty provisionals never become execution roots.
   stage=await fs.mkdtemp(join(cache,'.prepare-kc-'))
   await observe([[stage,'directory']])
   const dirs=[...expected.dirs].filter(Boolean).sort((a,b)=>a.split('/').length-b.split('/').length)
   for(const k of dirs){signal.throwIfAborted();await fs.mkdir(join(stage,...k.split('/')),{mode:0o700})}
   for(const [k,bytes] of publicFiles.contents){signal.throwIfAborted();await fs.writeFile(join(stage,...k.split('/')),bytes,{flag:'wx',mode:0o600})}
   await actual(stage)
   const privateStorage=await prepareWindowsPrivateStorage({dataRoot:data,transactionRoot:cache,python:verified.pythonPath,signal})
   const writer=await createWindowsPrivatePublication({transactionRoot:cache,nativeModuleRoot:native,privateStorage})
   // Stock no-replacement publication. If a concurrent host won, we accept
   // only its independently reverified *complete* code tree.
   try{await writer.publishPreparedDirectory(await canonicalDir(cache),await canonicalDir(stage),versionDir,{signal,guard});stage=undefined}
   catch(e){if(!await fs.lstat(root).then(x=>x.isDirectory()&&!x.isSymbolicLink(),()=>false))throw e}
  }
  await actual(root)
 }finally{
  // Never recursively delete or repair unknown paths. A killed process may
  // leave a non-admitted private directory with public release bytes only.
  if(stage){try{
   await actual(stage)
   for(const k of expected.files.keys())await fs.unlink(join(stage,...k.split('/')))
   for(const k of [...expected.dirs].sort((a,b)=>b.split('/').length-a.split('/').length).filter(Boolean))await fs.rmdir(join(stage,...k.split('/')))
   await fs.rmdir(stage)
  }catch{/* unknown/changed members are not removed */}}
 }
 await guard()
 const entry={path:root,signal,check:host.query},group=leases.get(value)??new Set()
 leases.set(value,group);group.add(entry)
 return Object.freeze({root,copied:true,qualification:Object.freeze({kind:'windows-standard-kc-v1',kbVersion:kb.version,toolboxVersion:doc.version,kcVersion:lock.version,sourceMembers:expected.files.size,pythonVersion:verified.pythonVersion}),dispose:async()=>{group.delete(entry)},updateReady:async()=>group.size===1&&group.has(entry)&&(await fs.readdir(cache)).every(x=>x===versionDir),updateDisposed:async()=>group.size===0&&!group.has(entry)&&(await fs.readdir(cache)).every(x=>x===versionDir)})
}
