import test from 'node:test'
import assert from 'node:assert/strict'
import { expectedVersion, validateStageMarker, verifyCompiledHashes } from './build-rc3.mjs'
const commit='a'.repeat(40), digest='b'.repeat(64)
const upstream={commit:'a27af8b2726eccfcbdbffc1c79b5100248bb81bc',node:'24.22.3'}
const featureNativeBuild={meetingNotes:{indexSha256:digest,clientSha256:digest},skillCenter:{indexSha256:digest,clientSha256:digest}}
const state={commit,status:'staged-components',dshCommit:upstream.commit,node:upstream.node,platform:process.platform,arch:process.arch,featureNativeBuild}
test('RC3 packages have distinct immutable candidate identities',()=>assert.equal(expectedVersion,'0.4.0-rc.1-community.1'))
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
