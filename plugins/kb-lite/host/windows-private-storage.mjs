// Actual ordinary Windows owner/DACL observation, scoped to the current
// trusted PAIR launcher data root. Identity alone is NOT privacy. This
// supplies the private publisher's host-only observation contract; it is not
// a permission grant, Windows storage qualification, route or product gate.
import {spawn} from 'node:child_process'
import {lstat,realpath} from 'node:fs/promises'
import {dirname,relative,sep,isAbsolute,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {canonicalDir,confirmDir,pythonSystemEnvironment,fail} from '../core/common.mjs'
import {prepareWindowsProfileStorage,isExpectedWindowsProfileStorage} from './windows-profile-storage.mjs'

const worker=fileURLToPath(new URL('../runtime/win_private_storage.py',import.meta.url))
const reasons=new Set([
 'PRIVATE_STORAGE_PLATFORM_UNAVAILABLE','PRIVATE_STORAGE_OWNER_UNVERIFIED','PRIVATE_STORAGE_ACL_TYPE_UNSUPPORTED',
 'PRIVATE_STORAGE_OTHER_CONTENT_ACCESS','PRIVATE_STORAGE_CURRENT_ACCESS_DENIED','PRIVATE_STORAGE_OS_SID_UNAVAILABLE',
 'PRIVATE_STORAGE_TOKEN_UNAVAILABLE','PRIVATE_STORAGE_TOKEN_USER_UNAVAILABLE','PRIVATE_STORAGE_ORDINARY_TOKEN_UNAVAILABLE',
 'PRIVATE_STORAGE_BACKUP_PRIVILEGE_ENABLED','PRIVATE_STORAGE_ACCESSCHECK_UNAVAILABLE','PRIVATE_STORAGE_OWNER_DACL_UNAVAILABLE',
 'PRIVATE_STORAGE_DACL_UNAVAILABLE','PRIVATE_STORAGE_NULL_DACL','PRIVATE_STORAGE_ACL_ENTRY_UNAVAILABLE','PRIVATE_STORAGE_SID_UNAVAILABLE',
 'PRIVATE_STORAGE_REQUEST_INVALID','PRIVATE_STORAGE_SCOPE_INVALID','PRIVATE_STORAGE_DEPTH_UNSUPPORTED','PRIVATE_STORAGE_UNSUPPORTED_MEMBER',
 'PRIVATE_STORAGE_IDENTITY_CHANGED','PRIVATE_STORAGE_ACCESS_CHANGED','PRIVATE_STORAGE_NATIVE_OBSERVATION_UNAVAILABLE',
 'PRIVATE_STORAGE_READ_CONTROL_DENIED','PRIVATE_STORAGE_MEMBER_MISSING','PRIVATE_STORAGE_NATIVE_MEMBER_UNAVAILABLE','PRIVATE_STORAGE_UNSUPPORTED_VOLUME'
])
const unavailable='PRIVATE_STORAGE_NATIVE_OBSERVATION_UNAVAILABLE'
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const within=(root,path)=>{const p=relative(root,path);return p===''||!isAbsolute(p)&&p!=='..'&&!p.startsWith('..'+sep)}
const alive=signal=>{if(!(signal instanceof AbortSignal)||signal.aborted)fail('SCOPE_REVOKED')}
async function pin(path,kind){
 if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||await realpath(path).catch(()=>null)!==path)fail('PRIVATE_STORAGE_SCOPE_INVALID')
 const s=await lstat(path,{bigint:true})
 if(s.isSymbolicLink()||s.ino<=0n||s.dev<0n||(kind==='directory'?!s.isDirectory():!s.isFile()||s.nlink!==1n))fail('PRIVATE_STORAGE_UNSUPPORTED_MEMBER')
 return {dev:String(s.dev),ino:String(s.ino),birth:String(s.birthtimeNs)}
}
function checkedReceipt(raw,pins){
 if(!raw||raw.ok!==true){
  if(raw?.ok===false&&reasons.has(raw.reason))fail(raw.reason)
  fail(unavailable)
 }
 const keys=Object.keys(pins),members=raw.members
 if(raw.ordinaryReadWriteObserved!==true||raw.adminSystemIsolationClaimed!==false||typeof raw.tokenElevated!=='boolean'||!Number.isSafeInteger(raw.privateEntries)||raw.privateEntries<1||
    !members||Object.keys(members).length!==keys.length)fail(unavailable)
 for(const key of keys){
  const m=members[key],l=m?.legacy,f=m?.full
  if(!l||!same(l,pins[key])||typeof f?.volume!=='string'||!/^[a-f0-9]{16}$/.test(f.volume)||typeof f.id!=='string'||!/^[a-f0-9]{32}$/.test(f.id)||
     !['current-user','system','builtin-admin'].includes(m.ownerClass))fail('PRIVATE_STORAGE_IDENTITY_CHANGED')
 }
 return raw
}
async function run(python,profile,dataRoot,transactionRoot,request,signal){
 alive(signal)
 return new Promise((res,rej)=>{
  const child=spawn(python,['-I','-B','-X','utf8',worker],{shell:false,windowsHide:true,stdio:['pipe','pipe','pipe'],cwd:transactionRoot,
    env:{...pythonSystemEnvironment(),DSH_HOME:profile,PAIR_KB_LITE_DATA_ROOT:dataRoot,HOME:profile,USERPROFILE:profile,TMP:transactionRoot,TEMP:transactionRoot}})
  let bytes=0,launchError=false,deadline=false,tooLarge=false
  const chunks=[],stop=()=>child.kill('SIGKILL')
  signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop()
  const timer=setTimeout(()=>{deadline=true;stop()},10000)
  child.stdout.on('data',chunk=>{bytes+=chunk.length;if(bytes<=8192)chunks.push(chunk);else{tooLarge=true;stop()}})
  child.stderr.resume();child.stdin.on('error',()=>{})
  child.on('error',()=>{launchError=true})
  child.on('close',(code,exitSignal)=>{
   clearTimeout(timer);signal.removeEventListener('abort',stop)
   try{
    alive(signal)
    if(deadline)fail('PRIVATE_STORAGE_OBSERVATION_TIMEOUT')
    if(launchError||tooLarge||code!==0||exitSignal!==null)fail(unavailable)
    let receipt;try{receipt=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail(unavailable)}
    res(checkedReceipt(receipt,request.pins))
   }catch(e){rej(e)}
  })
  child.stdin.end(JSON.stringify(request))
 })
}

/** Trusted bootstrap only. Existing host composition supplies the exact
 * verified shared interpreter and launcher data root. No caller/path option
 * reaches here from a route or Agent, no arbitrary profile selection.
 * Product gate must be checked by the caller; this is an observation only.
 */
export async function prepareWindowsPrivateStorage({dataRoot,transactionRoot,python,signal}={}){
 if(process.platform!=='win32')fail('PRIVATE_STORAGE_PLATFORM_UNAVAILABLE')
 alive(signal)
 const profile=process.env.DSH_HOME,configured=process.env.PAIR_KB_LITE_DATA_ROOT
 if(!isExpectedWindowsProfileStorage(profile,configured,dataRoot)||typeof transactionRoot!=='string'||!isAbsolute(transactionRoot)||
   resolve(transactionRoot)!==transactionRoot||!within(dataRoot,transactionRoot)||typeof python!=='string'||!isAbsolute(python))fail('PRIVATE_STORAGE_SCOPE_INVALID')
 let existing,owned,profilePin,base,root
 try{
  existing=await prepareWindowsProfileStorage({dataRoot,python,signal})
  owned=await canonicalDir(dirname(profile));profilePin=await canonicalDir(profile)
  base=await canonicalDir(dataRoot);root=await canonicalDir(transactionRoot)
 }catch(e){if(signal.aborted)fail('SCOPE_REVOKED');throw e}
 async function observe(path,kind,identity,operationSignal){
  const lease=operationSignal?AbortSignal.any([signal,operationSignal]):signal
  alive(lease)
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||!within(root.path,path)||!['directory','file'].includes(kind)||
     !Array.isArray(identity)||identity.length!==2||identity.some(x=>typeof x!=='string'))fail('PRIVATE_STORAGE_SCOPE_INVALID')
  async function currentPins(){
   alive(lease)
   if(await existing.confirm()!==true)fail('PRIVATE_STORAGE_IDENTITY_CHANGED')
   for(const p of [owned,profilePin,base,root])await confirmDir(p)
   const pins={ownedWork:await pin(owned.path,'directory'),profile:await pin(profilePin.path,'directory'),dataRoot:await pin(base.path,'directory'),
    transactionRoot:await pin(root.path,'directory'),entry:await pin(path,kind)}
   if(!same([pins.entry.dev,pins.entry.ino],identity))fail('PRIVATE_STORAGE_IDENTITY_CHANGED')
   alive(lease);return pins
  }
  const pins=await currentPins()
  const receipt=await run(python,profile,base.path,root.path,{profile,dataRoot:base.path,transactionRoot:root.path,path,kind,pins},lease)
  const depth=relative(owned.path,path)
  if(receipt.privateEntries!==(depth?depth.split(sep).length+1:1))fail('PRIVATE_STORAGE_IDENTITY_CHANGED')
  if(!same(await currentPins(),pins))fail('PRIVATE_STORAGE_IDENTITY_CHANGED')
  alive(lease);return receipt
 }
 const initial=await observe(root.path,'directory',root.identity,signal)
 const rootNames=['ownedWork','profile','dataRoot','transactionRoot']
 return Object.freeze({
  transactionRoot:root.path,
  // Restricted to the host capability; no Agent/UI or authorization field.
  tokenElevated:initial.tokenElevated,
  async verifyPrivateEntry({path,kind,identity,signal:operationSignal}={}){
   const receipt=await observe(path,kind,identity,operationSignal)
   if(receipt.tokenElevated!==initial.tokenElevated)fail('PRIVATE_STORAGE_ACCESS_CHANGED')
   for(const key of rootNames)if(!same(receipt.members[key].full,initial.members[key].full)||
      !same(receipt.members[key].legacy,initial.members[key].legacy))fail('PRIVATE_STORAGE_IDENTITY_CHANGED')
   // The actual ACL/role observation is repeated for each root+private entry.
   // This is not a cached authorization and never changes a file's ACL.
   return true
  }
 })
}
