import {test} from 'node:test'
import assert from 'node:assert/strict'
import {standardProfileStartupInventory} from '../scripts/pair-runtime-prototype.mjs'
const digest='1'.repeat(64),root='pair-standard-seeds/'
function fixture(){
 const names=['llm-provider-canonical','document-processing','kb-lite','meeting-notes','skill-center'],files={[root+'catalog.json']:{size:20,sha256:digest}},packages=names.map(n=>{
 const row={name:'@pair/'+n,version:'1.2.3-rc.1',archive:root+'pair-'+n+'-1.2.3-rc.1.tgz',sha256:digest,bytes:4,platforms:['win32-x64'],memberRoster:root+n+'.members.json',memberRosterSha256:digest,memberCount:1}
 files[row.archive]={size:4,sha256:digest};files[row.memberRoster]={size:5,sha256:digest};return row
 })
 for(const n of ['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml'])files[root+'profile-layers/'+n]={size:3,sha256:digest}
 return {platformScope:'win32-x64-rc3-standard-profile-candidate',releaseQualified:false,files,links:{},packages:[],profileStandardBundles:{schema:1,catalog:root+'catalog.json',catalogSha256:digest,packages}}
}
test('full profile only inventory has 14 independent pinned files',()=>assert.equal(standardProfileStartupInventory(fixture()).files.length,14))
test('rejects altered pin, roster, platform, scope, archive path, legacy owner and unexpected file/alias',()=>{
 const cases=[
 m=>m.profileStandardBundles.packages[0].sha256='2'.repeat(64),
 m=>m.profileStandardBundles.packages[1].memberRosterSha256='2'.repeat(64),
 m=>m.profileStandardBundles.packages[0].platforms=['darwin-arm64'],
 m=>m.platformScope='win32-x64-full-source-product',
 m=>m.profileStandardBundles.packages[1].archive=root+'../arbitrary.tgz',
 m=>m.packages.push({name:'@pair/meeting-notes'}),
 m=>m.links['upstream/node_modules/@pair/kb-lite']='upstream/other',
 m=>m.files['a/40-kb-lite.patch.yml']={size:1,sha256:digest},
 m=>m.files[root+'untrusted.tgz']={size:1,sha256:digest},
 m=>m.links[root.slice(0,-1)]='outside',
 m=>m.profileStandardBundles.packages.reverse(),
 m=>m.releaseQualified=true]
 for(const mutate of cases){const m=fixture();mutate(m);assert.throws(()=>standardProfileStartupInventory(m))}
})
import {startupVerification} from '../distribution/windows/pair-carrier.mjs'
function handshake(options={}){
 const seen=[],timeouts=[]
 const v=startupVerification({total:1,manifestSha256:digest,progress:()=>{},verified:()=>{},timeout:x=>timeouts.push(x),seedStage:x=>seen.push(x),...options})
 v.accept({type:'pair-runtime-verification-progress',completed:1,total:1})
 v.accept({type:'pair-runtime-verified',manifestSha256:digest})
 v.authorize()
 const frame=phase=>v.accept({type:'pair-runtime-standard-profile-stage',manifestSha256:digest,phase})
 return {v,frame,seen,timeouts}
}
test('RC3 seed IPC is authorized, exact ordered and first-run only; old daily startup cannot extend its boot budget',()=>{
 const old=handshake()
 try {assert.throws(()=>old.frame('prepare'))}finally{old.v.close()}
 const fresh=handshake({standardProfile:true})
 try {
  assert.throws(()=>fresh.frame('install'));fresh.frame('prepare')
  assert.throws(()=>fresh.frame('prepare'))
  assert.throws(()=>fresh.v.accept({type:'pair-runtime-standard-profile-stage',manifestSha256:'2'.repeat(64),phase:'install'}))
  assert.throws(()=>fresh.v.accept({type:'pair-runtime-boot-start',manifestSha256:digest}))
  fresh.frame('install');fresh.frame('verify');fresh.frame('ready')
  assert.throws(()=>fresh.frame('ready'))
  fresh.v.accept({type:'pair-runtime-boot-start',manifestSha256:digest});fresh.v.ready()
  assert.deepEqual(fresh.seen,['prepare','install','verify','ready'])
 }finally{fresh.v.close()}
 const daily=handshake({standardProfile:true})
 try{daily.v.accept({type:'pair-runtime-boot-start',manifestSha256:digest});daily.v.ready();assert.deepEqual(daily.seen,[])}finally{daily.v.close()}
})
test('RC3 seed stage proposal is bounded by one deadline, not renewed by additional phases',async()=>{
 const fresh=handshake({standardProfile:true,bootMs:5,seedMs:50})
 try{
  fresh.frame('prepare');await new Promise(r=>setTimeout(r,15));assert.deepEqual(fresh.timeouts,[])
  fresh.frame('install');await new Promise(r=>setTimeout(r,55));assert.deepEqual(fresh.timeouts,['seed-deadline'])
 }finally{fresh.v.close()}
})
test('RC3 failed admission is a closed, sanitized repair outcome and cannot admit ready',()=>{
 const reasons=[]
 const f=handshake({standardProfile:true,seedFailure:code=>reasons.push(code)})
 try {
   f.frame('prepare')
   f.v.accept({type:'pair-runtime-standard-profile-failed',manifestSha256:digest,code:'PAIR_RC3_EXPLICIT_LEGACY_OVERRIDE_REVIEW_REQUIRED'})
   assert.equal(f.v.canAcceptReady(),false)
   assert.deepEqual(reasons,['PAIR_RC3_EXPLICIT_LEGACY_OVERRIDE_REVIEW_REQUIRED'])
 }finally{f.v.close()}
 const f2=handshake({standardProfile:true,seedFailure:code=>reasons.push(code)})
 try{
  f2.v.accept({type:'pair-runtime-standard-profile-failed',manifestSha256:digest,code:'raw-user-secret-not-allowed'})
  assert.equal(reasons.at(-1),'PAIR_RC3_PROFILE_ADMISSION_FAILED')
  assert.equal(f2.v.canAcceptReady(),false)
 }finally{f2.v.close()}
})
test('schema2 inventory distinct six with actual bound receipt fields; old owner and mismatch refuse',()=>{
 const m=fixture(),d=m.profileStandardBundles,b=d.packages[0],name='llm-provider-models-ui'
 const u={...b,name:'@pair/'+name,archive:root+'pair-'+name+'-'+b.version+'.tgz',memberRoster:root+name+'.members.json'}
 m.platformScope='win32-x64-canonical-standard-profile-candidate';d.schema=2;d.packages.push(u)
 d.modelsPair={version:b.version,backend:b.name,backendSha256:b.sha256,ui:u.name,uiSha256:u.sha256,uiMemberRosterSha256:u.memberRosterSha256,uiMemberCount:u.memberCount,wireSha256:{azureSetup:digest,providerAccount:digest}}
 m.files[u.archive]={size:u.bytes,sha256:u.sha256};m.files[u.memberRoster]={size:5,sha256:u.memberRosterSha256}
 m.provenance={baselineReceiptSha256:digest};m.files['release-info/canonical-windows-source-candidate.json']={size:1,sha256:digest};m.files['release-info/canonical-windows-native-ntfs.tap']={size:1,sha256:digest}
 assert.equal(standardProfileStartupInventory(m).files.length,16)
 for(const mutate of [
  x=>x.platformScope='win32-x64-rc3-standard-profile-candidate',
  x=>x.profileStandardBundles.modelsPair.uiSha256='2'.repeat(64),
  x=>delete x.files['release-info/canonical-windows-native-ntfs.tap'],
  x=>x.packages.push({name:'@deepseek-ai/dsh-client-ui-settings-models'}),
  x=>x.packages.push({name:'@pair/llm-provider-models-ui'}),
 ]){const bad=structuredClone(m);mutate(bad);assert.throws(()=>standardProfileStartupInventory(bad))}
})
