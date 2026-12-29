// Native-only proof on a fresh normal per-user LocalAppData fixture. No ACL
// or OS/policy changes; no corporate data/real profile; no activation.
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join,isAbsolute,resolve,relative,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'

assert.equal(process.platform,'win32')
assert.equal(process.arch,'x64')
assert.equal(process.versions.node,'24.22.3')
const pluginRoot=await fs.realpath(process.env.PAIR_PRIVATE_PLUGIN_ROOT)
const python=await fs.realpath(process.env.PAIR_KC_PYTHON)
const appData=await fs.realpath(process.env.LOCALAPPDATA)
assert.equal(process.argv.length,3)
const receipt=resolve(process.argv[2])
assert.ok(isAbsolute(receipt))
await assert.rejects(fs.lstat(receipt),{code:'ENOENT'})
const root=join(appData,'PAIR-private-qualification-'+randomUUID())
const profile=join(root,'profile'),dataRoot=join(profile,'pair-kb-lite'),transactionRoot=join(dataRoot,'kc-wikiskill-activation')
const receiptRel=relative(root,receipt);assert.ok(receiptRel==='..'||receiptRel.startsWith('..'+sep)||isAbsolute(receiptRel))
for(const p of [root,profile,dataRoot,transactionRoot])await fs.mkdir(p)
assert.equal(await fs.realpath(root),root)
const oldProfile=process.env.DSH_HOME,oldData=process.env.PAIR_KB_LITE_DATA_ROOT
// Process-local only, matching ordinary launcher's synthetic private data.
process.env.DSH_HOME=profile;process.env.PAIR_KB_LITE_DATA_ROOT=dataRoot
const ac=new AbortController()
const {prepareWindowsPrivateStorage}=await import(pathToFileURL(join(pluginRoot,'host/windows-private-storage.mjs')))
const ident=s=>[String(s.dev),String(s.ino)]
let tokenElevated=null
try{
 const t0=performance.now(),storage=await prepareWindowsPrivateStorage({dataRoot,transactionRoot,python,signal:ac.signal}),initialMs=performance.now()-t0
 assert.equal(storage.transactionRoot,transactionRoot)
 assert.equal(typeof storage.tokenElevated,'boolean');tokenElevated=storage.tokenElevated
 const dirIdentity=ident(await fs.lstat(transactionRoot,{bigint:true})),t1=performance.now()
 assert.equal(await storage.verifyPrivateEntry({path:transactionRoot,kind:'directory',identity:dirIdentity,signal:ac.signal}),true)
 const dirVerifyMs=performance.now()-t1
 let emptyFileVerifyMs
 // What the actual private publisher requires: an empty ordinary newly
 // opened file's real owner/access observed while its write handle is open.
 const file=join(transactionRoot,'empty-fixture.json'),handle=await fs.open(file,'wx')
 try{
  const before=await handle.stat({bigint:true});assert.equal(before.size,0n)
  const t2=performance.now();assert.equal(await storage.verifyPrivateEntry({path:file,kind:'file',identity:ident(before),signal:ac.signal}),true);emptyFileVerifyMs=performance.now()-t2
  assert.equal((await handle.stat({bigint:true})).size,0n)
 }finally{await handle.close()}
 const result={scope:'actual ordinary current launcher-style private local app data and empty file, read-only OS access observation',platform:'win32-x64',
  currentProfilePrivacyObserved:true,emptyOpenFilePrivacyObserved:true,actualCurrentRoleDaclAccessObserved:true,tokenElevated,adminSystemIsolationClaimed:false,
  timingsMs:{initial:initialMs,directory:dirVerifyMs,emptyFile:emptyFileVerifyMs},
  productStorageQualified:false,powerLossQualified:false,releaseQualified:false,productActivationChanged:false}
 await fs.writeFile(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result))
}catch(error){
 const code=typeof error?.code==='string'&&/^(?:PRIVATE_STORAGE_[A-Z_]+|WINDOWS_PROFILE_STORAGE_UNAVAILABLE|NATIVE_KC_DIRECTORY_UNAVAILABLE|INVALID_VAULT|SCOPE_REVOKED)$/.test(error.code)?error.code:'PRIVATE_STORAGE_NATIVE_OBSERVATION_UNAVAILABLE'
 const result={scope:'ordinary private root observation refused; no fallback or ACL changes',platform:'win32-x64',reason:code,
  currentProfilePrivacyObserved:false,tokenElevated,productStorageQualified:false,powerLossQualified:false,releaseQualified:false,productActivationChanged:false}
 await fs.writeFile(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));process.exitCode=1
}finally{
 ac.abort()
 if(oldProfile===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=oldProfile
 if(oldData===undefined)delete process.env.PAIR_KB_LITE_DATA_ROOT;else process.env.PAIR_KB_LITE_DATA_ROOT=oldData
 // Runner-local synthetic directory retained for the controlled QA run.
 // No automatic recursive removal of unknown/replaced entry.
}
