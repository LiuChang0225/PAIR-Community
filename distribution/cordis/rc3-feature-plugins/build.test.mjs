import test from 'node:test'
import assert from 'node:assert/strict'
import { expectedVersion, validateStageMarker, verifyCompiledHashes, featureSourceSelection, manifestFor } from './build-rc3.mjs'
const commit='a'.repeat(40), digest='b'.repeat(64)
const upstream={commit:'a27af8b2726eccfcbdbffc1c79b5100248bb81bc',node:'24.22.3'}
const featureNativeBuild={meetingNotes:{indexSha256:digest,clientSha256:digest},skillCenter:{indexSha256:digest,clientSha256:digest}}
const state={commit,status:'staged-components',dshCommit:upstream.commit,node:upstream.node,platform:process.platform,arch:process.arch,featureNativeBuild}
test('RC3 packages have distinct immutable candidate identities',()=>assert.equal(expectedVersion,'0.4.0-rc.1-pair.4'))
test('requires new committed source and physical platform stage, never historical ready marker',()=>{
  assert.doesNotThrow(()=>validateStageMarker(state,commit))
  for(const changes of [{status:'ready'},{commit:'c'.repeat(40)},{dshCommit:'c'.repeat(40)},{node:'25.1.0'},{platform:'wrong'},{arch:'wrong'},{featureNativeBuild:undefined}])assert.throws(()=>validateStageMarker({...state,...changes},commit))
})
test('verifies per-feature actual compiler output digests',()=>{
  assert.doesNotThrow(()=>verifyCompiledHashes(state,'meeting-notes',{'lib/index.js':digest,'lib/client.js':digest}))
  assert.doesNotThrow(()=>verifyCompiledHashes(state,'skill-center',{'lib/index.js':digest,'lib/client.js':digest}))
  assert.throws(()=>verifyCompiledHashes(state,'meeting-notes',{'lib/index.js':'c'.repeat(64),'lib/client.js':digest}))
  assert.throws(()=>verifyCompiledHashes(state,'skill-center',{'lib/index.js':digest,'lib/client.js':undefined}))
})

test('current canonical native Meeting worker is one exact package asset, historical .pair.4 unchanged',()=>{
 const marker={product:'PAIR-Web-canonical/native-source-only',platform:'win32',canonicalHost:{kind:'canonical-product-source-not-packaged',productionActivation:false,defaultEngine:'pi',windowsSourceOnly:true,nativeSourceIntegrationComplete:false}}
 const current=featureSourceSelection(marker),legacy=featureSourceSelection({product:'historical'})
 assert.equal(current.trees['plugins/meeting-notes'],'2e0b74256e5882eedc4798a079902fad74e02eb0')
 assert.equal(current.versions['meeting-notes'],'0.4.0-rc.1-pair.12')
 assert.equal(legacy.trees['plugins/meeting-notes'],'3ecc08cd69b040127f16a1eefe47c9cd2308a4fd')
 assert.equal(legacy.versions['meeting-notes'],'0.4.0-rc.1-pair.4')
 const original={name:'@pair/meeting-notes',dsh:{client:{platform:'web'}}},peers={}
 const before=manifestFor('meeting-notes',original,peers,legacy.versions['meeting-notes'])
 const after=manifestFor('meeting-notes',original,peers,current.versions['meeting-notes'])
 assert.deepEqual(before.files,['lib/index.js','lib/client.js','meeting.svg','cordis.patch.yml','locale/*.json','notices','README.md','LICENSE','assets/capture-worklet.js'])
 assert.deepEqual(after.files,[...before.files,'assets/windows-meeting-update.py'])
 assert.equal(after.version,'0.4.0-rc.1-pair.12')
 assert.deepEqual(after.dsh,before.dsh)
 assert.equal(after.main,before.main)
 assert.deepEqual(after.exports,before.exports)
})
