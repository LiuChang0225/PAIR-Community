import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import * as native from '../host/pair-native-plugin.mjs'
import {installNativeLiteBootstrap} from '../host/native-bootstrap.mjs'
import {createWindowsRetainedCoordinator,isWindowsRetainedCoordinator} from '../host/windows-retained-coordinator.mjs'
import {nativeExistingWritebackUnavailableReason,nativeStorageUnavailableReason,resolveWindowsNativeProductAdmission,matchesWindowsNativeProduct} from '../host/native-qualification.mjs'
import {createNativeExternalAuthority} from '../host/native-external-authority.mjs'
import {offerExternalMcpConnection} from '../host/external-connector.mjs'

// This is a platform-branch unit test only, NOT Windows filesystem qualification.
function windowsForFixture(t){
 const descriptor=Object.getOwnPropertyDescriptor(process,'platform')
 Object.defineProperty(process,'platform',{...descriptor,value:'win32'})
 t.after(()=>Object.defineProperty(process,'platform',descriptor))
}

test('unqualified Windows native plugin mounts only an unavailable message before touching configuration or the registry',async t=>{
 windowsForFixture(t)
 let route,cleanup,disposed=false,origin,activePeer
 const ctx={webServer:{getOrigin:()=>origin,register:r=>{route=r;return()=>{disposed=true}}},effect:fn=>{cleanup=fn()}}
 const config=new Proxy({}, {get(){throw Error('Configuration must not be touched on unqualified Windows')}})
 await native.apply(ctx,config)
 assert.equal(route?.auth,'required')
 assert.equal(route?.path,'/api/pair-kc/v1')
 const peer={principal:{kind:'owner'},interactions:'answer',ctx:{},signal:new AbortController().signal}
 activePeer=peer
 const server=createServer((req,res)=>void route.handler(req,res,activePeer))
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port
 t.after(()=>new Promise(r=>server.close(r)))
 const status=await fetch(origin+'/api/pair-kc/v1/authority/status')
 assert.equal(status.status,200)
 assert.deepEqual(await status.json(),{supported:false,canBindCurrentSession:false,canBindWorkspace:false,reason:'WINDOWS_STORAGE_UNQUALIFIED'})
 const scope=await fetch(origin+'/api/pair-kc/v1/scope')
 assert.equal(scope.status,403);assert.deepEqual(await scope.json(),{error:'WINDOWS_STORAGE_UNQUALIFIED'})
 const create=await fetch(origin+'/api/pair-kc/v1/create',{method:'POST',headers:{origin,'content-type':'application/json','x-pair-kc':'1'},body:'{}'})
 assert.equal(create.status,403);assert.deepEqual(await create.json(),{error:'WINDOWS_STORAGE_UNQUALIFIED'})
 for(const invalid of [null,{...peer,interactions:'request'},{...peer,ctx:null},{...peer,signal:AbortSignal.abort()}]){
   activePeer=invalid;const denied=await fetch(origin+'/api/pair-kc/v1/authority/status');assert.equal(denied.status,403);assert.deepEqual(await denied.json(),{error:'SCOPE_REQUIRED'})
 }
 activePeer=peer
 const deniedPost=await fetch(origin+'/api/pair-kc/v1/create',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})
 assert.equal(deniedPost.status,403);assert.deepEqual(await deniedPost.json(),{error:'SCOPE_REQUIRED'})
 assert.equal(disposed,false);cleanup();assert.equal(disposed,true)
 const client=await readFile(new URL('../client/index.js',import.meta.url),'utf8')
 assert.match(client,/WINDOWS_STORAGE_UNQUALIFIED:/)
})

test('direct native bootstrap refuses unqualified Windows before registry initialization',async t=>{
 windowsForFixture(t)
 await assert.rejects(installNativeLiteBootstrap({},new Proxy({}, {get(){throw Error('Bootstrap configuration must not be touched')}})),{code:'WINDOWS_STORAGE_UNQUALIFIED'})
})

// An approved transport-specific fixture does not make the product or its
// separate external build action available on Windows.
test('unqualified Windows external authority still refuses offering even with trusted composition flags',async t=>{
 windowsForFixture(t)
 const peer={},signal=new AbortController().signal
 const nativeScope={principal:'owner',project:'project',session:'session',task:'task',grantGeneration:'gen',signal}
 const base={status(){},resolveUiScope:p=>p===peer?nativeScope:null,resolveAgentScope(){return null},authorizeSourceRead(){return false},close(){}}
 let offered=false
 const raw=Object.freeze({runtimeRoot:'C:\\PAIR',profileRoot:'C:\\PAIR-data\\profile',documentRuntimeManifestSha256:'777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595',manifestSha256:'a'.repeat(64)})
 const authority=createNativeExternalAuthority(base,{qualified:true,buildQualified:true,windowsAdmission:raw,offerConnection:async()=>{offered=true;throw Error('must not offer')}})
 try{
  const status=authority.statusExternal(peer)
  assert.equal(status.supported,false);assert.equal(status.buildSupported,false);assert.equal(status.taskBound,true)
  await assert.rejects(authority.issueExternalConnection(peer,{},{}),{code:'EXTERNAL_CONNECTOR_UNQUALIFIED'})
  assert.equal(offered,false)
  await assert.rejects(offerExternalMcpConnection({}),{code:'LOCAL_CONNECTOR_PLATFORM_UNVERIFIED'})
 }finally{await authority.close()}
})


test('native existing-directory writer remains separately unqualified; caller configuration is not an admitted capability',async t=>{
 windowsForFixture(t)
 assert.equal(nativeExistingWritebackUnavailableReason(),'KC_BOUND_OPERATION_UNQUALIFIED')
 assert.equal(isWindowsRetainedCoordinator({open(){},publishRecord(){}}),false)
 assert.throws(()=>createWindowsRetainedCoordinator({dataRoot:'/not-a-product-profile',nativeModuleRoot:'/not-a-product-runtime',python:'/no-interpreter',signal:new AbortController().signal}),{code:'KC_BOUND_OPERATION_UNQUALIFIED'})
})

test('a complete-looking immutable descriptor is not live same-process product admission',async t=>{
 windowsForFixture(t)
 const raw=Object.freeze({runtimeRoot:'C:\\PAIR',profileRoot:'C:\\PAIR-data\\profile',
  documentRuntimeManifestSha256:'777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595',manifestSha256:'a'.repeat(64)})
 assert.equal(await resolveWindowsNativeProductAdmission(),null)
 assert.equal(nativeStorageUnavailableReason(raw),'WINDOWS_STORAGE_UNQUALIFIED')
 assert.equal(nativeExistingWritebackUnavailableReason(raw),'KC_BOUND_OPERATION_UNQUALIFIED')
 assert.equal(matchesWindowsNativeProduct(raw,{dataRoot:'C:\\PAIR-data\\profile\\pair-kb-lite'}),false)
})
