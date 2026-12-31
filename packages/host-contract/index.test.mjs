import assert from 'node:assert/strict'
import {test} from 'node:test'
import {meetingNativeContribution as meeting, nativeHostContract as contract, checkNativeContribution} from './index.mjs'
const fixture=()=>{
 const manifest={
  name:meeting.name,version:'0.4.0-rc.1-pair.5',main:meeting.entry,
  exports:{'.':meeting.entry,'./client':meeting.clientEntry},
  dsh:{bundle:{patch:'./cordis.patch.yml'},client:{platform:'web',inject:[...meeting.clientModules]}},
  peerDependencies:{'@deepseek-ai/cordis':contract.cordis,'@deepseek-ai/schemastery':contract.schemastery,'@deepseek-ai/dsh-session':contract.hostSdk}
 }
 const versions=new Map([['@deepseek-ai/dsh-app-boot',contract.hostSdk],['@deepseek-ai/cordis',contract.cordis],['@deepseek-ai/schemastery',contract.schemastery],['@deepseek-ai/dsh-session',contract.hostSdk],...meeting.clientModules.map(x=>[x,contract.hostSdk])])
 let nativeCalled=0
 const native={getDshRuntimeVersion:()=>contract.hostSdk,evaluatePluginCompatibility:(m,exemptions,v)=>{
  assert.equal(m,manifest);assert.deepEqual(exemptions,{});assert.equal(v,contract.hostSdk);nativeCalled++;return undefined
 }}
 const input={native,manifest,resolveHostPackage:name=>versions.has(name)?{name,version:versions.get(name)}:undefined,contribution:meeting}
 return {input,manifest,versions,native,calls:()=>nativeCalled}
}
test('qualification delegates compatibility to native SDK without exemption; does not say activated',()=>{
 const f=fixture(),r=checkNativeContribution(f.input)
 assert.equal(f.calls(),1);assert.equal(r.compatibility,'native-compatible');assert.equal(r.activation,'not-observed')
 assert.equal(r.observedNativePackages['@deepseek-ai/cordis'],contract.cordis)
 assert(Object.isFrozen(r));assert(Object.isFrozen(r.observedNativePackages))
})
test('native reject and version mismatch both refuse',()=>{
 let f=fixture();f.native.evaluatePluginCompatibility=()=>({exempted:true});assert.throws(()=>checkNativeContribution(f.input),/compatibility refused/)
 f=fixture();f.native.getDshRuntimeVersion=()=> '0.5.0';assert.throws(()=>checkNativeContribution(f.input),/Unqualified host SDK/)
 f=fixture();f.versions.set('@deepseek-ai/cordis','4.2.1');assert.throws(()=>checkNativeContribution(f.input),/Cordis ABI/)
 f=fixture();f.versions.delete(meeting.clientModules[0]);assert.throws(()=>checkNativeContribution(f.input),/unavailable/)
})
test('bad or changed entry, bundle, declaration or ABI peer is rejected',()=>{
 for (const mutate of [
  m=>m.name='@pair/other',
  m=>m.exports['.']='./other.js',
  m=>m.dsh.bundle.patch='./../unsafe.yml',
  m=>m.dsh.client.inject.pop(),
  m=>m.dsh.client.inject.push(m.dsh.client.inject[0]),
  m=>m.peerDependencies['@deepseek-ai/cordis']='^4',
  m=>m.peerDependencies['@deepseek-ai/dsh-session']='*',
 ]) { const f=fixture();mutate(f.manifest);assert.throws(()=>checkNativeContribution(f.input)) }
})
