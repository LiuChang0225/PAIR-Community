import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {makeNoticeFeed} from './canonical-update-notice-topology-probe.mjs'
import {observeUpdateChannel,planReleaseUpdate} from '../../distribution/enterprise-update/release-contract.mjs'
import {requireWindowsUpdatePublication} from '../../distribution/enterprise-update/windows-update-publication.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const nowMs=1800000000000
test('actual canonical signed synthetic metadata sequence is valid, only Meeting changes, no artifact authority',()=>{
 const f=makeNoticeFeed(nowMs)
 const observed=observeUpdateChannel({...f,nowMs})
 assert.equal(f.highWater.sequence,1);assert.equal(observed.sequence,2)
 assert.equal(observed.releaseSha256,sha(f.releaseEnvelope));assert.equal(observed.releaseBytes,f.releaseEnvelope.length)
 assert.equal(observed.proposedHighWater.channelSha256,sha(f.channelEnvelope))
 const p=planReleaseUpdate({...f,highWater:observed.proposedHighWater,nowMs})
 assert.equal(p.kind,'plugin-update')
 assert.deepEqual(p.downloads.map(x=>[x.id,x.version]),[['@pair/meeting-notes','0.4.0-rc.1-pair.13']])
 assert.equal(p.unchanged.length,6)
 assert.equal(p.artifactBytesVerified,false);assert.equal(p.installAuthorized,false);assert.equal(p.activationAuthorized,false)
 const bad=Buffer.from(f.releaseEnvelope);bad[10]^=1
 assert.throws(()=>planReleaseUpdate({...f,releaseEnvelope:bad,highWater:observed.proposedHighWater,nowMs}))
 const different=makeNoticeFeed(nowMs)
 assert.throws(()=>observeUpdateChannel({...f,channelEnvelope:different.channelEnvelope,nowMs}),{code:'PAIR_UPDATE_TRUST'})
})
test('dedicated native topology workflow is exact branch read-only, two exact dependencies, no artifacts or authority',()=>{
 const y=readFileSync(new URL('../../.github/workflows/pair-win-update-notice-topology-probe.yml',import.meta.url),'utf8')
 assert.match(y,/branches: \[qualification\/windows-update-notice-topology-probe\]/)
 assert.match(y,/permissions:\n  contents: read/)
 assert.match(y,/runs-on: windows-2025/)
 assert.match(y,/persist-credentials: false/)
 assert.match(y,/git rev-parse HEAD/)
 assert.doesNotMatch(y,/upload-artifact|pull_request|secrets\.|npm (?:install|ci)|workflow_dispatch/)
 assert.equal((y.match(/registry\.npmjs\.org\//g)||[]).length,2)
 const s=readFileSync(new URL('../../distribution/enterprise-update/windows-update-publication.mjs',import.meta.url),'utf8')
 const probe=s.slice(s.indexOf('export function createWindowsUpdateMetadataProbe'))
 assert.match(probe,/qualification\/windows-update-notice-topology-probe/)
 assert.match(probe,/path\.join\(local,'PAIR-QA-Notice-Topology-Probe','data','profile'\)/)
 assert.doesNotMatch(probe,/productWriters\.set|createWindowsUpdateMetadataPublication\(/)
 if(process.platform!=='win32')assert.throws(()=>requireWindowsUpdatePublication({},'fake'),{code:'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED'})
})

test('native diagnostic observes separately but never relaxes the published-file guard or product writer',()=>{
 const source=readFileSync(new URL('../../distribution/enterprise-update/windows-update-publication.mjs',import.meta.url),'utf8')
 assert.match(source,/if\(probeCase\)try\{console\.log\(JSON\.stringify\(probeFinalObservation\(/)
 const strict="check(same(prepared.identity,final.identity)&&final.security===(prior??prepared).security&&final.digest===wanted&&absent(stage),'PAIR_UPDATE_WIN_PUBLISHED_CHANGED')"
 assert.equal(source.split(strict).length,2)
 assert.match(source,/if\(entered\|\|attempted\)\{poisoned=true;/)
 assert.match(source,/const writer=makeWriter\(api\(createRequire\(nativePackage\)\),profileRoot,assertOwnerHeld\)/)
 assert.match(source,/return makeWriter\(api\(req,topology\),profileRoot,assertOwnerHeld,topology\?\(control\?'c-control':'localappdata'\):undefined\)/)
 assert.match(source,/probeAclInfo:a\('GetAclInformation'/)
 assert.match(source,/probeGetAce:a\('GetAce'/)
 assert.match(source,/if\(probeDiagnostic\)try\{diagnostic=\{/)
 assert.match(source,/catch\{\/\* Optional introspection unavailable;/)
 assert.match(source,/catch\{try\{probeCapture\(null\)\}catch\{\}\}/)
 assert.match(source,/check\(exact\.equals\(raw\.subarray\(total,total\+bytes\)\)/)
 assert.match(source,/nativeAceMetadataAvailable:both,aclRevisionEqual:both\?a\.aclRevision===b\.aclRevision:null/)
 assert.match(source,/ownerSidEqual:a\.owner===b\.owner,rawDaclEqual:a\.raw===b\.raw,securityControlEqual:a\.control===b\.control/)
 assert.match(source,/orderedAceBytesEqual:both\?a\.orderedAceBytes===b\.orderedAceBytes:null/)
 assert.match(source,/unusedPaddingBytesEqual:both\?a\.unused===b\.unused:null/)
 const report=source.slice(source.indexOf('function probeFinalObservation'),source.indexOf('const productWriters'))
 assert.match(report,/fileIdSameAsPrepared:prepared\.identity\.id===final\.identity\.id/)
 assert.match(report,/securityFingerprintEqual:final\.security===expected\.security,digestEqual:final\.digest===wanted,stageAbsent/)
 assert.match(report,/finalVsPriorAcl:prior===null\?null:probeAclCompare/)
 assert.match(report,/finalVsPreparedAcl:probeAclCompare/)
 assert.doesNotMatch(report,/\b(?:owner|dacl|hash|sid|path|identity|digest):/)
 const probe=readFileSync(new URL('./canonical-update-notice-topology-probe.mjs',import.meta.url),'utf8')
 assert.match(probe,/const writer=createWindowsUpdateMetadataProbe\(\{control:true,assertOwnerHeld/)
 assert.match(probe,/cControl\(feed,prior,owner\)/)
 assert.match(probe,/mark\('both-controls'\);assert\(cControlPassed\)/)
})
