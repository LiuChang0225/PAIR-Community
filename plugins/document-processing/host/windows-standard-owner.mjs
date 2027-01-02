// Shipped byte-for-byte in both independent packages. Only read the module that
// this very Node process started. Neither a browser/config path nor the later
// process.argv rewrite for DSH's CLI is a source of launcher authority.
import {lstat,open,realpath} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {APPROVED_STANDARD_LAUNCHER_SHA256} from './windows-standard-launcher-pin.mjs'
import {isAbsolute,join,relative,sep,win32} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const abs=v=>typeof v==='string'&&/^[a-z]:\\/i.test(v)&&win32.normalize(v)===v&&v.length>3&&v.slice(3).split('\\').every(k=>
 !!k&&!/[<>:"|?*\x00-\x1f]/.test(k)&&!/[ .]$/.test(k)&&!/^(?:con|nul|prn|aux|(?:com|lpt)[1-9])(?:\.|$)/i.test(k))
const inTree=(a,b)=>{const r=win32.relative(a,b);return r===''||!win32.isAbsolute(r)&&r!=='..'&&!r.startsWith('..\\')}
const fail=()=>{throw Error('WINDOWS_STANDARD_OWNER_UNQUALIFIED')}
const below=(a,b)=>{const r=relative(a,b);return !!r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
const legacyLauncher='e1506af237e64ee0a68c56b5e71aa9200e6cc9251e042ed24b6a14a0935e8091'
const pin='777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595'
const packageNames=new Set(['@pair/document-processing','@pair/kb-lite'])
let observed
export function carrierStartCommand(commandLine,cliArgv){
 // process.report's original, OS-recorded command line is not the rewritten
 // process.argv. No credentials/messages/environment are logged or retained.
 if(!Array.isArray(commandLine)||!Array.isArray(cliArgv)||commandLine.length<9||commandLine.length>12)return null
 const [node,launcher,action,rflag,root,wflag,work,mflag,manifest]=commandLine
 if(!abs(node)||!abs(root)||!abs(work)||!abs(launcher)||action!=='start'||rflag!=='--runtime'||wflag!=='--work'||
  mflag!=='--manifest-sha256'||!hash(manifest)||
  inTree(root,work)||inTree(work,root)||node!==cliArgv[0]||launcher!==win32.join(root,'pair-runtime-prototype.mjs')||cliArgv[1]!==win32.join(root,'upstream','apps','cli','lib','bin.js')||
  cliArgv[2]!=='--profile'||cliArgv[3]!=='web')return null
 // The actual Carrier's replacement child appends its prior local origin's
 // port to the ordinary command (after the optional full verification flag).
 // Match this exact closed suffix against the rewritten native CLI tail.
 const suffix=commandLine.slice(9)
 if(suffix[0]==='--full-verify')suffix.shift()
 let port='0'
 if(suffix.length){
  if(suffix.length!==2||suffix[0]!=='--port'||typeof suffix[1]!=='string'||!/^[1-9][0-9]{0,4}$/.test(suffix[1])||Number(suffix[1])>65535)return null
  port=suffix[1]
 }
 const cliTail=cliArgv.slice(4)
 while(cliTail[0]==='--patch'){
  if(!abs(cliTail[1]))return null
  cliTail.splice(0,2)
 }
 if(cliTail.length!==5||cliTail[0]!=='--no-open'||cliTail[1]!=='--host'||cliTail[2]!=='127.0.0.1'||cliTail[3]!=='--port'||cliTail[4]!==port)return null
 return {launcher,root,home:win32.join(work,'profile'),manifest}
}
// The new package can live in a user profile; unlike the historical sealed
// path, argv by itself cannot designate code to import. Require reviewed
// launcher *bytes* before import. This reader does not grant admission.
export async function matchesPackagedLauncher(path,{legacy=false}={}){
 if(!hash(APPROVED_STANDARD_LAUNCHER_SHA256))return false
 try{
  const before=await lstat(path,{bigint:true}),same=n=>n.isFile()&&!n.isSymbolicLink()&&n.nlink===1n&&n.dev===before.dev&&n.ino===before.ino&&n.birthtimeNs===before.birthtimeNs&&n.ctimeNs===before.ctimeNs&&n.mtimeNs===before.mtimeNs&&n.size===before.size
  if(!same(before)||before.ino<=0n||before.size<1n||before.size>2097152n||await realpath(path)!==path)return false
  const fd=await open(path,'r')
  try{
   if(!same(await fd.stat({bigint:true})))return false
   const b=await fd.readFile(),h=createHash('sha256').update(b).digest('hex')
   return BigInt(b.length)===before.size&&same(await fd.stat({bigint:true}))&&same(await lstat(path,{bigint:true}))&&await realpath(path)===path&&
     (h===APPROVED_STANDARD_LAUNCHER_SHA256||(legacy&&h===legacyLauncher))
  }finally{await fd.close()}
 }catch{return false}
}
async function lookup(allowLegacy=false){
 if(process.platform!=='win32'||process.arch!=='x64'||process.connected!==true||process.versions.node!=='24.22.3')return null
 if(process.argv[0]!==process.execPath)return null
 if(!observed){
  const original=carrierStartCommand(process.report?.getReport()?.header?.commandLine,process.argv)
  if(!original||await realpath(original.root)!==original.root||await realpath(original.launcher)!==original.launcher)return null
  const st=await lstat(original.launcher)
  if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||!await matchesPackagedLauncher(original.launcher,{legacy:allowLegacy}))return null
  const {currentVerifiedWindowsNativeProduct:query}=await import(pathToFileURL(original.launcher).href)
  if(typeof query!=='function')return null
  observed={original,query}
 }
 const {original,query}=observed,v=query()
 if(!v||!Object.isFrozen(v)||v.runtimeRoot!==original.root||v.profileRoot!==original.home||
  v.manifestSha256!==original.manifest||v.documentRuntimeManifestSha256!==pin||
  process.argv[1]!==join(v.runtimeRoot,'upstream','apps','cli','lib','bin.js')||process.argv[2]!=='--profile'||process.argv[3]!=='web')return null
 return {value:v,query}
}
function record(v,name){
 if(!v.standardOwners||!Object.isFrozen(v.standardOwners)||!packageNames.has(name)||!Object.hasOwn(v.standardOwners,name))fail()
 const owner=v.standardOwners[name],store=join(v.profileRoot,'profiles','web','node_modules')
 if(!owner||!Object.isFrozen(owner)||owner.name!==name||typeof owner.version!=='string'||!/^\d+\.\d+\.\d+(?:[-+.][\w.-]+)?$/.test(owner.version)||!abs(owner.packageDir)||
    !below(store,owner.packageDir)||!hash(owner.archiveSha256)||!hash(owner.memberRosterSha256))fail()
 return owner
}
export async function standardSelfAdmission(name){
 try{
  const host=await lookup();if(!host)return null
  const owner=record(host.value,name),self=fileURLToPath(import.meta.url)
  if(self!==join(owner.packageDir,'host','windows-standard-owner.mjs')||await realpath(self)!==self)return null
  return host
 }catch{return null}
}
export async function confirmStandardPackage(ctx,value,name){
 const live=await lookup();if(!live||live.value!==value)fail()
 const owner=record(value,name),p=ctx.get('profileContext'),pkgs=ctx.get('pluginPackages'),r=pkgs?.resolution
 if(!p||p.name!=='web'||p.home!==value.profileRoot||p.dir!==join(p.home,'profiles','web')||
    p.installAnchor!==join(value.runtimeRoot,'upstream','apps','cli','package.json')||
    !Array.isArray(p.startedBundles)||!p.startedBundles.includes(name)||r?.profileDir!==p.dir||
    !Array.isArray(r?.entries)||!r.localPackageNames?.includes(name))fail()
 const entries=r.entries.filter(row=>row.name===name),bindings=(r.bundlePlugins??[]).filter(row=>row.name===name)
 if(entries.length>1||bindings.length>1)fail()
 const root=join(p.dir,'node_modules'),dir=await realpath(join(root,name))
 if(dir!==owner.packageDir||await realpath(root)!==root||await realpath(p.dir)!==p.dir||await realpath(p.home)!==p.home||
   (entries.length&&(entries[0].scope!=='profile'||entries[0].version!==owner.version||await realpath(entries[0].packageDir)!==dir))||
   (bindings.length&&await realpath(bindings[0].bundleDir)!==dir))fail()
 const selected=pkgs.packageOf(name,pathToFileURL(join(p.dir,'package.json')).href)
 if(!selected||selected.name!==name||selected.version!==owner.version||selected.manifest?.name!==name||
    selected.manifest?.version!==owner.version||await realpath(selected.dir)!==dir||live.query()!==value)fail()
 return owner
}

export async function isLegacyToolboxModule(moduleUrl){
 try{
  const a=await lookup(true);if(!a||Object.hasOwn(a.value,'standardOwners'))return false
  const path=fileURLToPath(moduleUrl)
  return path===join(a.value.runtimeRoot,'upstream','.pair-plugins','document-processing','host','native-plugin.mjs')&&await realpath(path)===path
 }catch{return false}
}
