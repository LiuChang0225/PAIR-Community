// Real compiled stock RC1 resolver + actually staged plugin + its exact
// Windows interpreter. The host used for ABI checks is never changed/launched.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {mkdir,realpath,writeFile,readFile} from 'node:fs/promises'
import {stageKcLiteNativePlugin,qualifyKcLitePython} from '../../apps/pair-web/kb-lite-native.mjs'
import {stageDocumentProcessingPlugin} from '../../apps/pair-web/document-processing-runtime.mjs'
import {verifyWindowsDocumentComponent} from '../../apps/pair-web/windows-document-runtime.mjs'
import {WIN_DISTS,WIN_PY,WIN_SITE,WIN_SIGNED,sha256} from '../../plugins/document-processing/host/windows-runtime-contract.mjs'

assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
assert.equal(process.argv.length,6,'Expected product-fixture root, exact relocated b974 core, fresh synthetic scratch, fresh result path')
const [product,core,scratch,receipt]=process.argv.slice(2).map(p=>resolve(p))
const source=fileURLToPath(new URL('../../',import.meta.url)),component=join(product,'native/document-processing')
await verifyWindowsDocumentComponent(component)
await mkdir(scratch);const host=join(scratch,'host')
await mkdir(join(host,'apps/cli'),{recursive:true});await mkdir(join(host,'.pair-plugins'))
await writeFile(join(host,'apps/cli/package.json'),JSON.stringify({name:'@pair/agent-runtime',version:'0.4.0-rc.1'}),{flag:'wx'})
const pluginReceipt=await stageDocumentProcessingPlugin({source,upstream:host})
const kbStage=await stageKcLiteNativePlugin({root:source,upstream:host});assert.equal(kbStage.revision,'d79386923d6ada7de9c1deb3a5ae93e5a688bd59')
const cli=createRequire(join(host,'apps/cli/package.json')),stockCli=createRequire(join(core,'upstream/apps/cli/package.json'))
const coreManifestPath=join(core,'pair-runtime-prototype.json')
assert.equal(sha256(await readFile(coreManifestPath)),'51898823189b59ce6ce2e38432e5b4ba425b2f9d029bb6fc6aca293089e59c70')
const originalPkg=stockCli('@deepseek-ai/dsh-tool-workspace-dependencies/package.json')
assert.equal(originalPkg.version,'0.4.0-rc.1')
const {resolvePrimaryRuntime}=await import(pathToFileURL(stockCli.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')).href)
const {createSharedDocumentRuntime}=await import(pathToFileURL(cli.resolve('@pair/document-processing/runtime')).href)
const {manifestSha256}=await verifyWindowsDocumentComponent(component)
const provider=createSharedDocumentRuntime({runtimeRoot:product,manifestSha256,resolvePrimaryRuntime})
const a=await provider.resolveVerified(),b=await provider.resolve()
assert.equal(a.pythonPath,join(component,WIN_PY));assert.equal(b.python,a.pythonPath);assert.equal(await realpath(b.python),a.pythonPath)
assert.equal(b.pythonPackages,join(component,WIN_SITE));assert.deepEqual(b.pythonDistributions,WIN_DISTS)
assert.equal(sha256(await readFile(a.pythonPath)),WIN_SIGNED['python.exe'].sha256)
const kc=await qualifyKcLitePython({pythonPath:a.pythonPath,runtimeRoot:product,manifestSha256,stagedRoot:kbStage.root,resolvePrimaryRuntime})
assert.equal(kc.version,'3.14.11');assert.equal(kc.dependencyCount,10);assert.equal(kc.path,b.python)
const env={SystemRoot:process.env.SystemRoot,USERPROFILE:scratch,HOME:scratch,TMP:scratch,TEMP:scratch}
const consumer=join(scratch,'receipts.json'),script=fileURLToPath(new URL('consumer.py',import.meta.url))
execFileSync(a.pythonPath,['-I','-B','-X','utf8',script,'--root',component,'--staged-kc',kbStage.upstreamRoot,'--work',join(scratch,'synthetic-fixtures'),'--receipt',consumer],{cwd:scratch,env,timeout:120000,stdio:'inherit',windowsHide:true,shell:false})
// Exercise the distributed Node-to-Python document adapter too, not just a
// Python-level function. The original Skill/KC remain independent consumers.
const {createDocumentProcessor}=await import(pathToFileURL(cli.resolve('@pair/document-processing/processor')).href)
const jobs=join(scratch,'node-jobs');await mkdir(jobs)
const fixture=await readFile(join(scratch,'synthetic-fixtures/sources/source.pdf'))
const worker=createDocumentProcessor({pythonPath:a.pythonPath,jobRoot:jobs})
try{
 const doc=await worker.process({source:{sourceId:'qualification',versionId:'fixture1',format:'pdf',displayName:'Synthetic source.pdf',size:fixture.length,sha256:sha256(fixture)},bytes:fixture,processor:'pair-document-v1',options:{pages:[2]},guard:async()=>true})
 assert.match(doc.markdown,/Exact page two clearance 1\.20 mm/)
}finally{await worker.close()}
const parsed=JSON.parse(await readFile(consumer))
assert.equal(parsed.pythonSha256,WIN_SIGNED['python.exe'].sha256);assert.equal(parsed.releaseQualified,false)
assert.equal((await verifyWindowsDocumentComponent(component)).manifestSha256,manifestSha256)
await writeFile(receipt,JSON.stringify({source:process.env.GITHUB_SHA,manifestSha256,stockResolver:originalPkg.name+'@'+originalPkg.version,realWindowsPlatform:process.platform+'-'+process.arch,pluginStaged:Boolean(pluginReceipt.files),kcFiles:kbStage.files,kcSource:kbStage.revision,kcSourceProvenance:kbStage.sourceProvenance,kcLibraryResolver:true,actualNodeDocumentAdapter:true,pluginMounted:false,releaseQualified:false,consumers:parsed},null,2)+'\n',{flag:'wx'})
