#!/usr/bin/env node
/** Builder-only receipt. The actual clean prepared tree and log are required.
 * No cloud/enterprise acceptance, publishing or policy changes are implied. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,realpath,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {factoryDigest,verifyReady} from '../apps/pair-web/composition.mjs'
import {upstreamLock} from '../apps/pair-web/upstream.mjs'
import {verifyVendoredCheckout} from '../apps/pair-web/upstream/vendor-source.mjs'
import {ownedPackageManager} from '../apps/pair-web/owned-package-manager.mjs'
import {verifyNativeProviderStage} from '../packages/host-integration/build-provider.mjs'
import {verifyProviderPiTarget} from '../packages/host-integration/provider/pi/runtime.mjs'
import {localSourceIdentity} from './pair-release-manifest.mjs'
import {verifyDocumentProcessingPlugin} from '../apps/pair-web/document-processing-runtime.mjs'
import {verifyKcLiteNativeStage} from '../apps/pair-web/kb-lite-native.mjs'
import {verifyWindowsSourceAssembly} from './pair-web.mjs'
import {WINDOWS_ASSEMBLY_SCOPE,WINDOWS_PRODUCT_SCOPE} from '../apps/pair-web/windows-product-assembly.mjs'
const root=fileURLToPath(new URL('../',import.meta.url)),sha=b=>createHash('sha256').update(b).digest('hex')
const json=async p=>JSON.parse(await readFile(p,'utf8'))
const gates=['factory','native-cli','agent-factory','llm-provider','brand','skill-center','meeting-notes','workflow-history','base-patch','sdk-minimal-patch']
const [arg,logFile,out,...extra]=process.argv.slice(2)
assert(arg&&logFile&&out&&!extra.length&&process.versions.node===upstreamLock.node)
const build=await realpath(arg), upstream=await realpath(join(build,'upstream')), id=localSourceIdentity('pair-v0.4.0-rc.2',{candidate:true})
assert.equal(build,resolve(arg));assert(['darwin-arm64','win32-x64'].includes(process.platform+'-'+process.arch))
const markerFile=join(build,'pair-source-build.json'),marker=await json(markerFile),log=await readFile(logFile)
assert.equal(marker.product,'PAIR-Web-0.4.0-rc.2/native-source');assert.equal(marker.status,'ready');assert.equal(marker.commit,id.pairCommit)
assert.equal(marker.dshCommit,id.upstream.commit);assert.equal(marker.platform,process.platform);assert.equal(marker.arch,process.arch);assert.equal(marker.node,process.versions.node)
const logText=log.toString('utf8')
for(const n of [1,2,3,4,5])assert(logText.includes('['+n+'/5]'),'Missing ordinary preparation phase '+n)
assert.match(logText,/run-gates: 10 passed, 0 failed, 0 skipped in /)
assert.match(logText,/PAIR v0\.4\.0-rc\.2 prepared\./)
await verifyVendoredCheckout(upstream,upstreamLock)
const origin=join(upstream,'.pair-upstream-origin.json')
assert.deepEqual(await json(origin),{source:'vendored-git-tree',commit:upstreamLock.commit,tree:upstreamLock.tree,lock:upstreamLock.pnpmLockSha256})
assert.equal(sha(await readFile(join(upstream,'pnpm-lock.yaml'))),upstreamLock.pnpmLockSha256)
await verifyReady({upstream});await ownedPackageManager({upstream})
const provider=await json(join(root,'packages/host-integration/provider/source.lock.json')),stage=join(upstream,'node_modules/@pair/llm-provider')
for(const [name,pin] of Object.entries(provider.output))assert.equal(sha(await readFile(join(stage,name))),pin)
await verifyNativeProviderStage(stage)
const factoryAi=await realpath(join(upstream,'.pair-factory/node_modules/@earendil-works/pi-ai'))
const providerAi=await realpath(join(stage,'node_modules/@earendil-works/pi-ai'))
assert.notEqual(factoryAi,providerAi)
await verifyProviderPiTarget(providerAi)
const donorAi=await realpath(join(upstream,'packages/llm/llm-pi-ai/node_modules/@earendil-works/pi-ai'))
assert.notEqual(donorAi,factoryAi);assert.notEqual(donorAi,providerAi)
assert.equal((await json(join(donorAi,'package.json'))).version,'1.11.0')
for(const [name,pin] of Object.entries(await json(join(root,'packages/host-integration/models-ui/outputs.json'))))assert.equal(sha(await readFile(join(upstream,'packages/client/ui-settings-models/src/client',name))),pin)
const candidateScope=marker.documentRuntime?'full-mac-local-qualification':marker.windowsAssembly?marker.windowsAssembly.scope:'core-only-windows'
if(marker.windowsAssembly)assert([WINDOWS_ASSEMBLY_SCOPE,WINDOWS_PRODUCT_SCOPE].includes(candidateScope),'Unknown native full-source scope')
if(marker.platform==='darwin'){
 assert(marker.documentRuntime&&marker.kbLite?.prepared)
 await verifyDocumentProcessingPlugin({source:root,upstream})
 await verifyKcLiteNativeStage({sourceRoot:join(root,'plugins/kb-lite'),stagedRoot:join(upstream,'.pair-plugins/kb-lite')})
}else{
 assert(!marker.documentRuntime&&!marker.kbLite)
 if(marker.windowsAssembly)await verifyWindowsSourceAssembly({marker:marker.windowsAssembly,work:build,upstream})
}
const receipt={schema:'pair-native-build-receipt/v2',pair:marker.commit,dsh:marker.dshCommit,provider:provider.providerRevision,platform:marker.platform+'-'+marker.arch,node:marker.node,
 normalPrepare:true,buildGates:gates.length,gates,upstreamBuildGates:10,scope:candidateScope,providerStandaloneReference:{revision:provider.piRuntime.standaloneCandidateRevision,published:false},
 islands:{factory:'1.12.0',nativeProvider:'1.12.0',stockDonor:'1.11.0',distinct:true},factorySha256:factoryDigest(process.platform),
 receiptHashes:{'build/pair-source-build.json':sha(await readFile(markerFile)),'build/upstream/.pair-upstream-origin.json':sha(await readFile(origin)),'prepare.log':sha(log)}}
await writeFile(out,JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600})
console.log(JSON.stringify(receipt))
