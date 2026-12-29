import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'

test('carrier source is not an installable old QA artifact; only generated exact pins are admitted',async()=>{
 const {sealedCarrier,release,runtimeSpace}=await import('../distribution/windows/pair-carrier.mjs')
 assert.equal(sealedCarrier,false)
 assert.equal(release.pair,'0'.repeat(40))
 assert.equal(release.archiveSha256,'0'.repeat(64))
 assert.equal(runtimeSpace.files,1)
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 assert.match(source,/assert\(sealedCarrier,/)
 assert.match(source,/assert\.equal\(value\.carrierSourceRevision,release\.pair,/)
 assert.doesNotMatch(source,/fee233c00d82c83f1bbd272b5415a2737a25088f|80746bd1ebffd51b7e0d3e3dc9a98530c32dbc4cae8999bf6ee9ad3e283b13d7/)
})
test('exact fresh source manifest builds carrier pins, rejects a derivative or mismatched archive/source',async()=>{
 const {makeCarrierPins,renderCarrierSource}=await import('../scripts/pair-delivery-pins.mjs')
 const identity={pairCommit:'a'.repeat(40),upstream:{commit:'b'.repeat(40),tree:'c'.repeat(40)},provider:{revision:'d'.repeat(40)}}
 const m={schema:1,kind:'PAIR-Web-Pi-runtime-prototype',platform:'win32',arch:'x64',node:'24.22.3',pair:identity.pairCommit,dsh:identity.upstream.commit,provider:identity.provider.revision,provenance:{dshTree:identity.upstream.tree},files:{'package/file':{size:4,sha256:'e'.repeat(64)}},links:{},linkTypes:{},logicalBytes:4,leanOptimization:{kind:'reviewed-file-only-native-source-build',sourcePair:identity.pairCommit,baseManifestSha256:'1'.repeat(64),policyLockSha256:'2'.repeat(64),retainedContentUnchanged:true,compiledGraphUnchanged:true,removedFiles:1,removedLogicalBytes:4}}
 const archive={sha256:'3'.repeat(64),bytes:900}
 const manifestSha256='4'.repeat(64)
 const lock={schema:1,kind:'PAIR-native-payload-admission',pair:identity.pairCommit,archive,manifestSha256,policyLockSha256:m.leanOptimization.policyLockSha256}
 const pins=makeCarrierPins(identity,m,lock,{archive,manifestSha256})
 assert.equal(pins.release.pair,identity.pairCommit);assert.equal(pins.release.archiveBytes,900)
 assert.deepEqual(pins.runtimeSpace,{logicalBytes:4,files:1,aliases:0})
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 const rendered=renderCarrierSource(source,pins)
 const actual=await import('data:text/javascript;base64,'+Buffer.from(rendered.replace('const here=dirname(fileURLToPath(import.meta.url))',"const here='.'")).toString('base64'))
 assert.equal(actual.sealedCarrier,true);assert.deepEqual(actual.release,pins.release);assert.deepEqual(actual.runtimeSpace,pins.runtimeSpace)
 assert.throws(()=>renderCarrierSource(rendered,pins),/exactly one/)
 for(const bad of [{...m,pair:'f'.repeat(40)}, {...m,derivative:{kind:'qa'}},{...m,logicalBytes:5},{...m,leanOptimization:undefined}])assert.throws(()=>makeCarrierPins(identity,bad,lock,{archive,manifestSha256}))
 assert.throws(()=>makeCarrierPins(identity,m,lock,{archive:{...archive,bytes:901},manifestSha256}))
 assert.throws(()=>makeCarrierPins(identity,m,{...lock,policyLockSha256:'9'.repeat(64)},{archive,manifestSha256}))
})
test('Mac launcher pins bundled Node, uses ordinary user work directory and never modifies OS policy',()=>{
 const source=readFileSync(new URL('../distribution/macos/Start.command',import.meta.url),'utf8')
 const lock=JSON.parse(readFileSync(new URL('../distribution/macos/node.lock.json',import.meta.url)))
 assert.match(source,/exec "\$root\/bin\/node"/)
 assert(source.includes(lock.nodeSha256));assert(source.includes('PAIR-data'))
 assert.match(source,/--open-browser/)
 assert.doesNotMatch(source,/sudo|xattr|spctl --master-disable|curl|wget/)
})
test('delivery stage evidence preserves source and records the license declared by the specific Provider build',async()=>{
 const {makeDeliveryEvidence}=await import('../scripts/pair-runtime-delivery.mjs')
 const manifest={pair:'a'.repeat(40),dsh:'b'.repeat(40),provider:'c'.repeat(40),platform:'darwin',arch:'arm64',node:'24.22.3',provenance:{baselineReceiptSha256:'d'.repeat(64),dshTree:'e'.repeat(40)},packages:[{name:'@pair/llm-provider',version:'0.1.0',path:'node_modules/@pair/llm-provider',license:'MIT'}],files:{'upstream/node_modules/@pair/llm-provider/package.json':{sha256:'f'.repeat(64),size:10}}}
 const identity={pairCommit:manifest.pair,upstream:{commit:manifest.dsh,tree:manifest.provenance.dshTree},provider:{revision:manifest.provider},packageVersion:'0.4.0-rc.2'}
 const receipt={pair:manifest.pair,provider:manifest.provider,platform:'darwin-arm64',node:'24.22.3',normalPrepare:true,buildGates:10,upstreamBuildGates:10,receiptHashes:{'build/pair-source-build.json':'1'.repeat(64)},localPath:'/private/not-for-release'}
 const v=makeDeliveryEvidence(manifest,identity,receipt,'d'.repeat(64))
 assert.equal(v.buildReceipt.sourceReceiptSha256,'d'.repeat(64));assert(!JSON.stringify(v).includes('/private/'))
 assert.equal(v.sbom.components[0].licenses[0].license.name,'MIT')
 const archived={...manifest,packages:manifest.packages.map(p=>({...p,license:'UNLICENSED'}))}
 assert.equal(makeDeliveryEvidence(archived,identity,receipt,'d'.repeat(64)).sbom.components[0].licenses[0].license.name,'UNLICENSED')
 assert.throws(()=>makeDeliveryEvidence(manifest,{...identity,pairCommit:'9'.repeat(40)},receipt,'d'.repeat(64)))
 assert.throws(()=>makeDeliveryEvidence(manifest,identity,receipt,'8'.repeat(64)))
 assert.throws(()=>makeDeliveryEvidence(manifest,identity,{...receipt,buildGates:9},'d'.repeat(64)))
 assert.throws(()=>makeDeliveryEvidence(manifest,identity,{...receipt,upstreamBuildGates:9},'d'.repeat(64)))
})
test('native lean admission verifies all retained manifest members, not just a new file count',async()=>{
 const {admitLeanManifest}=await import('../scripts/pair-delivery-pins.mjs')
 const id={pairCommit:'a'.repeat(40),upstream:{commit:'b'.repeat(40),tree:'c'.repeat(40)},provider:{revision:'d'.repeat(40)}}
 const base={pair:id.pairCommit,dsh:id.upstream.commit,provider:id.provider.revision,provenance:{dshTree:id.upstream.tree},platform:'win32',arch:'x64',node:'24.22.3',schema:1,kind:'PAIR-Web-Pi-runtime-prototype',packages:[{name:'p',version:'1',path:'p'}],files:{keep:{size:4,sha256:'a'.repeat(64)},omit:{size:2,sha256:'b'.repeat(64)}},links:{},linkTypes:{},logicalBytes:6}
 const sha='5'.repeat(64),policySha='6'.repeat(64)
 const review={platform:'win32-x64',baseline:{pair:base.pair,dsh:base.dsh,dshTree:base.provenance.dshTree,provider:base.provider,manifest:sha},packages:1,links:0,before:{files:2,logicalBytes:6},after:{files:1,logicalBytes:4},removed:{omit:{...base.files.omit,package:'p',version:'1',reason:'workspace TypeScript incremental build metadata'}}}
 const after={...base,files:{keep:base.files.keep},logicalBytes:4,leanOptimization:{kind:'reviewed-file-only-native-source-build',sourcePair:base.pair,baseManifestSha256:sha,policyLockSha256:policySha,removedFiles:1,removedLogicalBytes:2,compiledGraphUnchanged:true,retainedContentUnchanged:true}}
 assert.doesNotThrow(()=>admitLeanManifest(id,base,after,review,{baseManifestSha256:sha,policyLockSha256:policySha}))
 for(const v of [{...after,files:{keep:{...base.files.keep,sha256:'f'.repeat(64)}}},{...after,links:{changed:'keep'}},{...after,provider:'9'.repeat(40)}])assert.throws(()=>admitLeanManifest(id,base,v,review,{baseManifestSha256:sha,policyLockSha256:policySha}))
})
