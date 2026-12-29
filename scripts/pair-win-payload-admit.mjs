#!/usr/bin/env node
/** Record an exact native delivery payload only after independent plan approval.
 * The caller supplies the trusted archive digest from the approved CI artifact.
 * This does not perform a feature test, sign or publish a release. */
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,lstatSync,realpathSync,statSync,createReadStream} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {join,resolve} from 'node:path'
import {localSourceIdentity,verifySourceIdentity} from './pair-release-manifest.mjs'
import {rc3DeliveryIdentity} from '../qualification/windows-rc3/delivery-identity.mjs'
import {verifyWindowsDocumentOuterManifest} from './pair-runtime-prototype.mjs'
import {admitLeanManifest,admitUnmodifiedManifest,makeCarrierPins} from './pair-delivery-pins.mjs'
const root=fileURLToPath(new URL('../',import.meta.url)),sha=b=>createHash('sha256').update(b).digest('hex')
const {values:v}=parseArgs({options:{inner:{type:'string'},identity:{type:'string'},'base-manifest':{type:'string'},reviewed:{type:'string'},'retain-complete':{type:'boolean'},'archive-sha256':{type:'string'},out:{type:'string'},python:{type:'string',default:'python'}}})
assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3','Native Windows approved builder')
assert(v.inner&&v.identity&&v['base-manifest']&&((!!v.reviewed)!==(v['retain-complete']===true))&&v.out&&/^[a-f0-9]{64}$/.test(v['archive-sha256']??''))
const id=JSON.parse(readFileSync(v.identity,'utf8'));const rc3=id.schema==='pair-rc3-source-candidate/v1';if(rc3)assert.deepEqual(id,rc3DeliveryIdentity());else verifySourceIdentity(localSourceIdentity(id.releaseTag,{candidate:id.scope==='private-native-candidate'}),id)
const input=resolve(v.inner);assert(lstatSync(input).isFile()&&!lstatSync(input).isSymbolicLink()&&realpathSync(input)===input)
const h=createHash('sha256');for await(const b of createReadStream(input))h.update(b)
const archive={bytes:statSync(input).size,sha256:h.digest('hex')};assert.equal(archive.sha256,v['archive-sha256'])
const raw=execFileSync(v.python,[join(root,'scripts/pair-runtime-win-archive.py'),'inspect',input,'--sha256',archive.sha256],{windowsHide:true,maxBuffer:64*1024*1024})
const base=readFileSync(v['base-manifest']),m=JSON.parse(raw),manifestSha256=sha(raw)
let lock
if(rc3){
  assert(v['retain-complete']===true&&!v.reviewed,'RC3 supports only complete unmodified private candidates')
  assert(base.equals(raw)&&m.platformScope==='win32-x64-rc3-standard-profile-candidate'&&m.releaseQualified===false&&!m.derivative&&!m.leanOptimization)
  assert.equal(m.pair,id.pairCommit);assert.equal(m.dsh,id.upstream.commit);assert.equal(m.provider,id.provider.revision)
  assert(verifyWindowsDocumentOuterManifest(m))
  lock={schema:1,kind:'PAIR-rc3-native-unmodified-candidate-admission',pair:id.pairCommit,archive,manifestSha256,originalManifestSha256:sha(base),releaseQualified:false}
}else if(v['retain-complete']===true){
  // No plan or omission is generated. Must preserve the original producer
  // manifest byte-for-byte (including its complete physical/alias graph).
  admitUnmodifiedManifest(id,base,raw)
  lock={schema:1,kind:'PAIR-native-unmodified-payload-admission',pair:id.pairCommit,archive,manifestSha256,originalManifestSha256:sha(base)}
}else{
  const review=readFileSync(v.reviewed),policyLockSha256=sha(review)
  admitLeanManifest(id,JSON.parse(base),m,JSON.parse(review),{baseManifestSha256:sha(base),policyLockSha256})
  lock={schema:1,kind:'PAIR-native-payload-admission',pair:id.pairCommit,archive,manifestSha256,policyLockSha256}
}
makeCarrierPins(id,m,lock,{archive,manifestSha256})
writeFileSync(resolve(v.out),JSON.stringify(lock,null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify(lock))
