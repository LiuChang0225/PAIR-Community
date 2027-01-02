import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {localSourceIdentity,verifySourceIdentity,communitySourceTag} from '../scripts/pair-release-manifest.mjs'
const root=fileURLToPath(new URL('../',import.meta.url)),file=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const expected={releaseTag:communitySourceTag,scope:'public-community-canonical-source-candidate',releaseQualified:false,installAuthorized:false,productionActivation:false,nativeSourceIntegrationComplete:false,sourcePackage:'pair-community-source',sourceVersion:'0.4.0-community.3',pairCommit:'a'.repeat(40),upstream:{tree:'b'.repeat(40)}}
test('public candidate is exact evidence, not a release or a private-tag upgrade',()=>{
 verifySourceIdentity(expected,structuredClone(expected))
 for(const k of ['pairCommit','scope','releaseTag','sourcePackage','sourceVersion','releaseQualified'])assert.throws(()=>verifySourceIdentity(expected,{...expected,[k]:'changed'}))
 assert.throws(()=>verifySourceIdentity({...expected,releaseQualified:true},{...expected,releaseQualified:true}))
 assert.throws(()=>verifySourceIdentity(expected,{...expected,foreign:'unexpected'}))
 for(const t of ['pair-v0.4.0-rc.1','pair-v0.4.0-rc.2','pair-v0.4.0-rc.3','community-source-0.4.0-canonical.1','latest'])assert.throws(()=>localSourceIdentity(t),/Community source/)
 assert.throws(()=>localSourceIdentity(communitySourceTag,{candidate:true}),/retired/)
})
test('source package, package lock and reproducible Community Provider identity are distinct from host ABI',()=>{
 const a=JSON.parse(file('package.json')),l=JSON.parse(file('package-lock.json')),p=JSON.parse(file('packages/host-integration/provider/canonical.lock.json'))
 assert.equal(a.name,expected.sourcePackage);assert.equal(a.version,expected.sourceVersion);assert.equal(l.name,a.name);assert.equal(l.packages[''].version,a.version);assert.equal(p.canonicalVersion,p.archive.version);assert.equal(a.license,'MIT');assert.equal(p.canonicalVersion,'0.4.0-community.2')
})
test('the old release CLI fails closed before asking for Git history or emitting an identity',()=>{
 for(const args of [['source','pair-v0.4.0-rc.2'],['candidate','pair-v0.4.0-rc.3'],['source','latest']]){const out=spawnSync(process.execPath,['scripts/pair-release-manifest.mjs',...args],{cwd:root,encoding:'utf8'});assert.notEqual(out.status,0);assert.equal(out.stdout,'')}
})
const sourceCheckout=spawnSync('git',['-C',root,'rev-parse','--show-toplevel'],{encoding:'utf8'})
test('fresh public checkout attests the exact committed tree and immutable upstream subtree', {skip:sourceCheckout.status!==0||sourceCheckout.stdout.trim().replaceAll('\\','/')!==root.replaceAll('\\','/').replace(/\/$/,'')},()=>{
 const r=localSourceIdentity(communitySourceTag);verifySourceIdentity(r,structuredClone(r));assert.match(r.pairCommit,/^[a-f0-9]{40}$/);assert.match(r.tree,/^[a-f0-9]{40}$/);assert.equal(r.upstream.tree,'432f09ce4b1e2da2c51a6e1c567bf2046d992018');assert.equal(r.product,'PAIR Community')
})
test('Windows candidate metadata must match the exact clean Community identity, not a matching file name',()=>{
 for(const [f,v] of [['scripts/pair-win-carrier-pack.mjs','identity'],['scripts/pair-win-payload-admit.mjs','id']])assert(file(f).includes('assert.deepEqual('+v+',rc3DeliveryIdentity())'))
})

test('current canonical identity binds actual clean Community source, not legacy v1 or mismatched qualification', {skip:sourceCheckout.status!==0||sourceCheckout.stdout.trim().replaceAll('\\','/')!==root.replaceAll('\\','/').replace(/\/$/,'')},async()=>{
 const {canonicalSealedQualificationIdentity,rc3DeliveryIdentity}=await import('../qualification/windows-rc3/delivery-identity.mjs')
 const {canonicalLock}=await import('../packages/host-integration/provider/canonical-runtime.mjs')
 const {canonicalProductVersions,canonicalPortableSeedPins}=await import('../apps/pair-web/canonical-product-cohort.mjs')
 const r=localSourceIdentity(communitySourceTag),backend=canonicalLock.canonicalPackage
 // Structural receipt fixture only: Windows verifier independently verifies the
 // real native source build before either producer may call this identity helper.
 const verified={pairCommit:r.pairCommit,packageVersion:'0.4.0-rc.3',provider:{revision:canonicalLock.providerInput,profileVersion:canonicalProductVersions[backend],profileArchiveSha256:canonicalPortableSeedPins[backend]},sourceBuildSha256:'1'.repeat(64),nativeReceiptSha256:'2'.repeat(64),factorySha256:'3'.repeat(64),dshLockSha256:'4'.repeat(64),catalogSha256:'5'.repeat(64)}
 const id=canonicalSealedQualificationIdentity(verified)
 assert.equal(id.sourceVersion,'0.4.0-community.3');assert.equal(id.pairCommit,r.pairCommit);assert.equal(id.tree,r.tree);assert.deepEqual(id.upstream,{commit:r.upstream.commit,tree:r.upstream.tree});assert.equal(id.provider.canonicalVersion,'0.4.0-alpha.21');assert.equal(id.provider.sourceAdapterVersion,'0.4.0-community.2');assert.equal(id.nativeReceiptSha256,verified.nativeReceiptSha256);assert.equal(id.releaseQualified,false)
 for(const invalid of [{...verified,pairCommit:'f'.repeat(40)},{...verified,nativeReceiptSha256:'fake'},{...verified,provider:{...verified.provider,profileVersion:'0.4.0-community.2'}},{...verified,provider:{...verified.provider,profileArchiveSha256:'f'.repeat(64)}}])assert.throws(()=>canonicalSealedQualificationIdentity(invalid))
 assert.throws(()=>rc3DeliveryIdentity()) // old immutable identity remains separate
})
