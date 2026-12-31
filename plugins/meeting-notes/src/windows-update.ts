/** Native Windows per-file Meeting update durability observation.
 * Bound to actual selected profile owner, sealed W0/native helper assets;
 * not an update launcher, permission grant or directory-fsync replacement.
 */
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { lstat, open, realpath } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { type Context, symbols } from '@deepseek-ai/cordis'
import { MeetingError } from './validation.ts'

const workerSha='59163d99b0b10ec5c21bab27fb31f6ec8b4e73544c8cd9008fefde730a245b8d'
const hostHelpers={
  'win_private_storage.py':'57205b3dcbcec60581254d7623029609ab8facca487cd063edc9e6f8f5f5fbd6',
  'win_selected_notes.py':'8666850226e5c742891b329258e40b6bd324ed996605ae49f8fe7e2b932618b4',
}
const runtimePins={
  'python.exe':'fc50e7da042c5afdf66de615ddeb8aeea12bbfe098edd81b82340dbd9d8d0da6',
  'python3.dll':'8077ff03aeee45e0c74e27be7444d5daab05912072446cd6a574fc7b95d81243',
  'python314.dll':'b197419fe856549a3615d2040de386aca089b8c4a76905079dd2fed2bad528b4',
}
const fail=(): never=>{throw new MeetingError('storage')}
const sha=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex')
const hash=/^[a-f0-9]{64}$/
const exact=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const below=(root:string,path:string)=>{const p=relative(root,path);return !!p&&!isAbsolute(p)&&p!=='..'&&!p.startsWith('..'+sep)}
export type WindowsMeetingPin=Readonly<{dev:string;ino:string;birth:string}>
export async function windowsMeetingPin(path:string,directory:boolean):Promise<WindowsMeetingPin>{
  const s=await lstat(path,{bigint:true})
  if(await realpath(path)!==path||s.isSymbolicLink()||s.ino<=0n||s.dev<0n||
    (directory?!s.isDirectory():!s.isFile()||s.nlink!==1n))fail()
  return {dev:String(s.dev),ino:String(s.ino),birth:String(s.birthtimeNs)}
}
interface Profile{ readonly name:string;readonly home:string;readonly dir:string;readonly installAnchor:string;readonly startedBundles:readonly string[] }
interface Resolved{readonly name:string;readonly version:string;readonly dir:string;readonly manifest:{readonly name:string;readonly version:string}}
interface Packages{
 readonly resolution:{readonly profileDir:string;readonly localPackageNames:readonly string[];readonly entries:readonly {readonly name:string;readonly scope:string;readonly packageDir:string;readonly version:string}[];readonly bundlePlugins?:readonly {readonly name:string;readonly bundleDir:string}[]}
 packageOf(name:string,parent:string):Resolved|undefined
}
const original=(x:unknown)=>x&&typeof x==='object'?Reflect.get(x,symbols.original)??x:x
export interface WindowsMeetingBinding{
 readonly profileRoot:string;readonly runtimeRoot:string;readonly packageDir:string;readonly dataRoot:string;readonly valid:()=>boolean
}
/** The host's genuine profileContext and native selected package instance
 * are the provenance, never a caller's folder, environment-only gate or tool.
 * The enclosing verified carrier separately authorizes whole-host update. */
export function bindWindowsMeetingOwner(ctx:Context,dataRoot:string):WindowsMeetingBinding{
 if(process.platform!=='win32'||process.arch!=='x64'||process.versions.node!=='24.22.3'||!process.connected)fail()
 const name='@pair/meeting-notes'
 const profile=ctx.get('profileContext',false) as Profile|undefined
 const packages=ctx.get('pluginPackages',false) as Packages|undefined
 if(!profile||!packages||profile.name!=='web'||basename(profile.home)!=='profile'||
   profile.dir!==join(profile.home,'profiles','web')||dataRoot!==join(profile.home,'pair','meetings')||
   !profile.startedBundles.includes(name))return fail()
 const selected=packages.packageOf(name,pathToFileURL(join(profile.dir,'package.json')).href)
 if(!selected||selected.name!==name||selected.manifest.name!==name||selected.manifest.version!==selected.version||!/^0\.4\.0-rc\.1-pair\.\d+$/.test(selected.version))return fail()
 const packageRoot=join(profile.dir,'node_modules')
 const packageDir=realpathSync(join(packageRoot,name))
 if(realpathSync(profile.home)!==profile.home||realpathSync(profile.dir)!==profile.dir||realpathSync(packageRoot)!==packageRoot||
    realpathSync(selected.dir)!==packageDir||!below(packageRoot,packageDir)||
    fileURLToPath(import.meta.url)!==join(packageDir,'lib','index.js'))fail()
 const runtimeRoot=dirname(dirname(dirname(dirname(profile.installAnchor))))
 if(profile.installAnchor!==join(runtimeRoot,'upstream','apps','cli','package.json'))fail()
 const liveProfile=original(profile),livePackages=original(packages),version=selected.version
 const valid=()=>{
  try{
   const current=ctx.get('profileContext',false) as Profile|undefined
   const ps=ctx.get('pluginPackages',false) as Packages|undefined
   if(!current||original(current)!==liveProfile||!ps||original(ps)!==livePackages||
     current.home!==profile.home||current.dir!==profile.dir||current.installAnchor!==profile.installAnchor||
     !current.startedBundles.includes(name)||ps.resolution.profileDir!==profile.dir||!ps.resolution.localPackageNames.includes(name))return false
   const rows=ps.resolution.entries.filter(row=>row.name===name)
   const bindings=(ps.resolution.bundlePlugins??[]).filter(row=>row.name===name)
   if(bindings.length>1||bindings.some(row=>realpathSync(row.bundleDir)!==packageDir)||rows.length>1||rows.some(row=>row.scope!=='profile'||row.version!==version||realpathSync(row.packageDir)!==packageDir))return false
   const now=ps.packageOf(name,pathToFileURL(join(profile.dir,'package.json')).href)
   return !!now&&now.name===name&&now.manifest.name===name&&now.version===version&&now.manifest.version===version&&realpathSync(now.dir)===packageDir
     &&realpathSync(profile.home)===profile.home&&realpathSync(profile.dir)===profile.dir
     &&realpathSync(packageRoot)===packageRoot&&realpathSync(join(packageRoot,name))===packageDir
  }catch{return false}
 }
 if(!valid())fail()
 return Object.freeze({profileRoot:profile.home,runtimeRoot,packageDir,dataRoot,valid})
}

async function checkPinned(path:string,digest:string,program=false):Promise<void>{
 const same=(a:Awaited<ReturnType<typeof lstat>>,b:Awaited<ReturnType<typeof lstat>>)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs&&a.nlink===b.nlink
 const before=await lstat(path)
 if(await realpath(path)!==path||!before.isFile()||before.isSymbolicLink()||before.size<1||before.size>16*1024*1024||(!program&&before.nlink!==1))fail()
 const fd=await open(path,'r')
 try{if(!same(before,await fd.stat())||sha(await fd.readFile())!==digest||!same(before,await fd.stat())||!same(before,await lstat(path)))fail()}finally{await fd.close()}
}
export type WindowsMeetingDirectory=readonly [path:string,pin:WindowsMeetingPin]
export type WindowsMeetingFile=readonly [path:string,pin:WindowsMeetingPin,digest:string]
interface Request{mode:'drain'|'before-release'|'released';pid:number;writer:WindowsMeetingPin|null;directories:readonly WindowsMeetingDirectory[];files:readonly WindowsMeetingFile[]}
/** An update flush is successful only after the actual worker exits and all
 * observed Node physical pins still agree with native held handles. */
export async function observeWindowsMeeting(binding:WindowsMeetingBinding,request:Request,signal:AbortSignal):Promise<string>{
 signal.throwIfAborted()
 if(process.platform!=='win32'||process.arch!=='x64'||process.versions.node!=='24.22.3'||!process.connected)fail()
 if(request.mode==='drain'&&!binding.valid())fail()
 const {runtimeRoot,profileRoot,dataRoot,packageDir}=binding
 const pyRoot=join(runtimeRoot,'native','document-processing','dependencies','python')
 const helpers=join(runtimeRoot,'pair-standard-profile','windows-verifier')
 const worker=join(packageDir,'assets','windows-meeting-update.py')
 for(const path of [runtimeRoot,profileRoot,dataRoot,packageDir,pyRoot,helpers]){
  if(await realpath(path)!==path||!(await lstat(path)).isDirectory())fail()
 }
 // The exact reviewed public native identity+ordinary ACL helpers are
 // already sealed and deployed by the carrier. No separate runtime/package.
 for(const [name,digest] of Object.entries(hostHelpers))await checkPinned(join(helpers,name),digest)
 for(const [name,digest] of Object.entries(runtimePins))await checkPinned(join(pyRoot,name),digest)
 await checkPinned(worker,workerSha,true)
 const writer=join(dataRoot,'writer.lock')
 const checkPaths=async()=>{
  signal.throwIfAborted()
  for(const [path,pin] of request.directories)if(!exact(await windowsMeetingPin(path,true),pin))fail()
  for(const [path,pin] of request.files)if(!exact(await windowsMeetingPin(path,false),pin))fail()
  if(request.writer!==null){if(!exact(await windowsMeetingPin(writer,false),request.writer))fail()}
  else try{await lstat(writer);fail()}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
 }
 await checkPaths()
 const raw=JSON.stringify({...request,profile:profileRoot,dataRoot})
 if(Buffer.byteLength(raw)>32*1024*1024)fail()
 const systemRoot=process.env.SystemRoot??process.env.SYSTEMROOT
 if(!systemRoot||!isAbsolute(systemRoot))return fail()
 const result=await new Promise<unknown>((resolve,reject)=>{
  const child=spawn(join(pyRoot,'python.exe'),['-I','-B','-X','utf8',worker,helpers],{cwd:dataRoot,
   env:{SystemRoot:systemRoot,WINDIR:systemRoot,DSH_HOME:profileRoot,HOME:profileRoot,USERPROFILE:profileRoot,TEMP:dataRoot,TMP:dataRoot},windowsHide:true,shell:false,stdio:['pipe','pipe','pipe']})
  let failed=false,total=0
  const chunks:Buffer[]=[]
  const stop=()=>{failed=true;try{child.kill()}catch{/* unknown worker exit: no receipt */}}
  signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop()
  child.on('error',()=>{failed=true})
  child.stdout.on('data',(b:Buffer)=>{total+=b.length;if(total>4096)stop();else chunks.push(b)})
  child.stderr.resume();child.stdin.on('error',()=>{})
  child.on('close',(code,exitSignal)=>{
   signal.removeEventListener('abort',stop)
   if(failed||signal.aborted||code!==0||exitSignal!==null){reject(new MeetingError('storage'));return}
   try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{reject(new MeetingError('storage'))}
  })
  child.stdin.end(raw)
 })
 const r=result as {ok?:boolean;mode?:string;files?:number;directories?:number;sha256?:string;directoryFsync?:boolean;powerLossQualified?:boolean}
 if(r?.ok!==true||r.mode!==request.mode||r.files!==request.files.length||r.directories!==request.directories.length||
   typeof r.sha256!=='string'||!hash.test(r.sha256)||r.directoryFsync!==false||r.powerLossQualified!==false)return fail()
 await checkPaths();signal.throwIfAborted()
 if(request.mode==='drain'&&!binding.valid())fail()
 return r.sha256
}
