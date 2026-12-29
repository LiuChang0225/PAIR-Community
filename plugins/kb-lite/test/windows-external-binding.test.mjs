// Trusted source wiring only. The fixture cannot activate a Windows product,
// obtain a native owner lease, invoke the pipe or change the platform gate.
import test from 'node:test'
import assert from 'node:assert/strict'
import {win32 as path} from 'node:path'
import {readFile} from 'node:fs/promises'
import {bindWindowsExternalOffer,isWindowsBoundExternalOffer} from '../host/win-external-connector.mjs'
import {nativeStorageUnavailableReason} from '../host/native-qualification.mjs'
import {Fault} from '../host/bridge.mjs'

const root='D:\\PAIR fixture\\native\\document-processing'
const profile='D:\\PAIR fixture data\\profile\\pair-kb-lite'
const python=path.join(root,'dependencies','python','python.exe')
const approved=Object.freeze({root,pythonPath:python,pythonVersion:'3.14.11',manifestSha256:'a'.repeat(64),
  workspaceDependencies:Object.freeze({python,pythonPackages:path.join(root,'dependencies','python','Lib','site-packages')})})
// A successful metadata binding is not a claim of actual Windows identity,
// product storage approval or a user's consent. Native receipt is separate.
test('trusted component and profile are rechecked before the existing local offer boundary',async()=>{
  let next=approved,profilePass=true,runtimeChecks=0,profileChecks=0
  const binding=bindWindowsExternalOffer({verifiedRuntime:approved,privateRoot:profile,resolveVerified:async()=>{runtimeChecks++;return next},confirmProfile:async()=>{profileChecks++;return profilePass}})
  assert.equal(isWindowsBoundExternalOffer(binding.offer),true)
  assert.equal(isWindowsBoundExternalOffer(()=>true),false)
  assert.equal(await binding.confirm(new AbortController().signal),true)
  assert.equal(runtimeChecks,1);assert.equal(profileChecks,1)
  next={...approved,manifestSha256:'b'.repeat(64)}
  await assert.rejects(binding.confirm(new AbortController().signal),{code:'LOCAL_CONNECTOR_UNAVAILABLE'})
  assert.equal(profileChecks,1)
  next=approved;profilePass=false
  await assert.rejects(binding.confirm(new AbortController().signal),{code:'LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED'})
  assert.equal(profileChecks,2)
  await assert.rejects(binding.confirm(AbortSignal.abort()),{code:'EXTERNAL_GRANT_REQUIRED'})
  assert.equal(runtimeChecks,3)
  const own=process.platform==='win32'
  if(!own){await assert.rejects(binding.offer({}),{code:'LOCAL_CONNECTOR_PLATFORM_UNVERIFIED'});assert.equal(runtimeChecks,3)}
  else assert.equal(nativeStorageUnavailableReason(),'WINDOWS_STORAGE_UNQUALIFIED')
})
test('normal scope end during trusted revalidation refuses before observing the profile again',async()=>{
  const grant=new AbortController();let observed=0
  const binding=bindWindowsExternalOffer({verifiedRuntime:approved,privateRoot:profile,
    resolveVerified:async()=>{grant.abort();return approved},
    confirmProfile:async()=>{observed++;return true}})
  await assert.rejects(binding.confirm(grant.signal),{code:'EXTERNAL_GRANT_REQUIRED'})
  assert.equal(observed,0)
  const profileRevoked=bindWindowsExternalOffer({verifiedRuntime:approved,privateRoot:profile,
    resolveVerified:async()=>approved,confirmProfile:async()=>{throw new Fault('WINDOWS_PROFILE_STORAGE_UNAVAILABLE')}})
  await assert.rejects(profileRevoked.confirm(new AbortController().signal),{code:'LOCAL_CONNECTOR_PRIVATE_ROOT_REQUIRED'})
})
test('product profile callback is private and the admitted native transport still requires real live host context',async()=>{
  const contents=await Promise.all(['../host/pair-native-plugin.mjs','../host/native-bootstrap.mjs','../host/native-external-authority.mjs','../package.json'].map(rel=>readFile(new URL(rel,import.meta.url),'utf8')))
  const [host,bootstrap,authority,pkgText]=contents,pkg=JSON.parse(pkgText)
  assert.ok(host.indexOf('nativeStorageUnavailableReason(windowsAdmission)')<host.indexOf("config.personalMode!==true"))
  assert.match(host,/scope\.get\('pairDocumentRuntime'\)\.resolveVerified\(\)/)
  assert.match(host,/resolveVerified:\(\)=>ctx\.get\('pairDocumentRuntime'\)\.resolveVerified\(\)/)
  assert.match(host,/confirmProfile:async\(\)=>typeof boot\?\.confirmExternalProfile==='function'&&await boot\.confirmExternalProfile\(\)/)
  assert.match(bootstrap,/const profileStorage=process\.platform==='win32'\?await prepareWindowsProfileStorage/)
  assert.match(bootstrap,/await profileStorage\.recheck\(\)!==true\|\|await privateRootStorage\.verifyPrivateEntry/)
  assert.match(host,/const externalMcpQualified=!!windowsBinding\|\|\(process\.platform==='darwin'&&config\.externalLocalConnectorQualified===true\)/)
  assert.match(authority,/!nativeStorageUnavailableReason\(windowsAdmission\)&&isWindowsBoundExternalOffer\(offerConnection\)/)
  assert.ok(!Object.values(pkg.exports).includes('./host/win-external-connector.mjs'))
})
