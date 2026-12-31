// Verify freshly prepared RC3 source bytes and exact independent archive cohort.
// This is source assembly evidence, not publication, activation, or enterprise approval.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {lstatSync,readFileSync,realpathSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {canonicalLock} from '../../packages/host-integration/provider/canonical-runtime.mjs'
import {rc3ModelUIHashes,prepareRc3ModelsUI} from '../../packages/host-integration/prepare-rc3-models-ui.mjs'
import {factoryDigest} from '../../apps/pair-web/composition.mjs'
import {upstreamLock} from '../../apps/pair-web/upstream.mjs'
import {verifyWindowsDocumentComponent} from '../../apps/pair-web/windows-document-runtime.mjs'
import {observeWindowsAssemblySignatures} from '../../apps/pair-web/windows-product-assembly.mjs'
import {ownedPackageManager} from '../../apps/pair-web/owned-package-manager.mjs'
const root=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
const sha=b=>createHash('sha256').update(b).digest('hex')
const json=p=>JSON.parse(readFileSync(p))
const git=(at,args)=>execFileSync('git',['-C',at,...args],{encoding:'utf8',windowsHide:true}).trim()
export const RC3_SCOPE='win32-x64-rc3-standard-profile-candidate'
const catalogPath='pair-standard-seeds/catalog.json'
const docPin='777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595'
const seedNames=['@pair/llm-provider-canonical','@pair/document-processing','@pair/kb-lite','@pair/meeting-notes','@pair/skill-center']
const profileNames=['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml']
function physical(path){const s=lstatSync(path);assert(s.isFile()&&!s.isSymbolicLink()&&realpathSync(path)===path,'Nonphysical input');return readFileSync(path)}
export async function inspectRc3SourceBuild({source,build,prepareLog}){
 source=realpathSync(source);build=realpathSync(build)
 assert.equal(source,root);assert.equal(git(source,['status','--porcelain','--untracked-files=all']),'','Clean exact candidate source required')
 assert.equal(process.platform+'-'+process.arch+'-'+process.versions.node,'win32-x64-24.22.3')
 const pair=git(source,['rev-parse','HEAD']),upstream=join(build,'upstream'),markerFile=join(build,'pair-source-build.json'),marker=json(markerFile)
 assert.equal(marker.product,'PAIR-Web-0.4.0-rc.3/native-source');assert.equal(marker.status,'ready');assert.equal(marker.commit,pair)
 assert.equal(marker.platform,'win32');assert.equal(marker.arch,'x64');assert.equal(marker.node,'24.22.3')
 const dsh=json(join(source,'vendor/dsh-origin.json'))
 assert.equal(marker.dshCommit,dsh.commit);assert.equal(git(upstream,['rev-parse','HEAD^{tree}']),dsh.tree)
 assert.equal(git(source,['rev-parse','HEAD:vendor/dsh']),dsh.tree);assert.equal(dsh.tree,upstreamLock.tree)
 assert.equal(sha(physical(join(upstream,'pnpm-lock.yaml'))),upstreamLock.pnpmLockSha256)
 await ownedPackageManager({upstream})
 const {verifyRc3CoreReady}=await import('../../apps/pair-web/rc3-source-composition.mjs');await verifyRc3CoreReady({upstream,work:build})
 assert.equal(sha(physical(join(upstream,'.pair-factory/index.mjs'))),factoryDigest('win32'))
 assert.equal(prepareRc3ModelsUI({upstream,check:true}).phase,'final')
 assert.deepEqual(Object.keys(marker.profileLayers).sort(),[...profileNames].sort())
 const descriptor=marker.profileStandardBundles
 assert.equal(descriptor.schema,1);assert.equal(descriptor.catalog,catalogPath)
 const catalogBytes=physical(join(build,catalogPath)),catalog=JSON.parse(catalogBytes)
 assert.equal(sha(catalogBytes),descriptor.catalogSha256);assert.equal(catalog.cohort,'pair-v0.4.0-rc.3');assert.deepEqual(catalog.packages,descriptor.packages)
 assert.deepEqual(catalog.packages.map(x=>x.name),seedNames)
 const seedHashes={[catalogPath]:descriptor.catalogSha256}
 const {standardArchiveMemberRosterBytes}=await import('../../apps/pair-web/standard-archive-roster.mjs')
 for(const row of descriptor.packages){
  const stem=row.name.slice(6)
  assert.deepEqual(row.platforms,['win32-x64'])
  assert.equal(row.archive,'pair-standard-seeds/pair-'+stem+'-'+row.version+'.tgz')
  assert.equal(row.memberRoster,'pair-standard-seeds/'+stem+'.members.json')
  const archive=physical(join(build,row.archive))
  assert.equal(archive.length,row.bytes);assert.equal(sha(archive),row.sha256)
  const member=standardArchiveMemberRosterBytes({archiveBytes:archive,expectedName:row.name,expectedVersion:row.version,expectedArchiveSha256:row.sha256})
  assert(member.equals(physical(join(build,row.memberRoster))))
  assert.equal(sha(member),row.memberRosterSha256);assert.equal(JSON.parse(member).memberCount,row.memberCount)
  seedHashes[row.archive]=row.sha256;seedHashes[row.memberRoster]=row.memberRosterSha256
 }
 const p=descriptor.packages[0],doc=descriptor.packages[1],kb=descriptor.packages[2]
 assert.equal(p.version,canonicalLock.canonicalVersion);assert.equal(p.sha256,canonicalLock.archive.sha256);assert.equal(p.bytes,canonicalLock.archive.sizeBytes);assert.equal(p.memberCount,canonicalLock.archive.memberCount);assert.equal(p.memberRosterSha256,canonicalLock.archive.memberRosterSha256)
 assert.equal(doc.version,'0.1.3-community.1');assert.equal(kb.version,'0.1.0-community.1')
 assert.equal(doc.version,json(join(source,'plugins/document-processing/package.json')).version)
 assert.equal(kb.version,json(join(source,'plugins/kb-lite/package.json')).version)
 for(const n of profileNames){
  const b=physical(join(build,'rc3-profile-layers',n))
  assert.equal(sha(b),marker.profileLayers[n])
  seedHashes['pair-standard-seeds/profile-layers/'+n]=marker.profileLayers[n]
 }
 const docRuntime=marker.documentRuntime;assert.equal(docRuntime.manifestSha256,docPin)
 assert.equal((await verifyWindowsDocumentComponent(docRuntime.componentRoot)).manifestSha256,docPin)
 assert.deepEqual(observeWindowsAssemblySignatures(docRuntime.componentRoot),docRuntime.signatures)
 const log=physical(prepareLog)
 // A marker by itself cannot assert successful native source compilation.
 assert.match(log.toString('utf8'),/run-gates: 10 passed, 0 failed, 0 skipped in /)
 for(let i=1;i<=6;i++)assert(log.toString('utf8').includes('['+i+'/6]'),'Missing RC3 source preparation phase')
 assert.match(log.toString('utf8'),/PAIR v0\.4\.0-rc\.3 staged source candidate ready/)
 const result={schema:'pair-rc3-native-build-receipt/v1',scope:RC3_SCOPE,platform:'win32-x64',node:'24.22.3',pair,dsh:dsh.commit,provider:canonicalLock.providerInput,normalPrepare:true,upstreamBuildGates:10,releaseQualified:false,seedHashes,seedFiles:Object.keys(seedHashes),receiptHashes:{'build/pair-source-build.json':sha(physical(markerFile)),'prepare.log':sha(log)}}
 return result
}
export async function verifyRc3SourceBuild({source,build,receipt}){
 const evidence=json(receipt);assert.equal(evidence.schema,'pair-rc3-native-build-receipt/v1')
 const actual=await inspectRc3SourceBuild({source,build,prepareLog:join(dirname(build),'pair-rc3-prepare.log')})
 assert.deepEqual(actual,evidence,'Source or archive evidence changed since build')
 return {pairCommit:actual.pair,packageVersion:'0.4.0-rc.3',provider:{revision:actual.provider},providerHashes:canonicalLock.output,modelUiHashes:rc3ModelUIHashes,seedHashes:actual.seedHashes,seedFiles:actual.seedFiles}
}
/** Derive the new qualification-only sealed input from the native source
 * runner's retained physical evidence, not from an asserted marker alone. */
export async function verifyCanonicalSourceBuild({source,build,receipt}){
 source=realpathSync(source);build=realpathSync(build)
 assert.equal(source,root);assert.equal(git(source,['status','--porcelain','--untracked-files=all']),'')
 assert.equal(process.platform+'-'+process.arch+'-'+process.versions.node,'win32-x64-24.22.3')
 const upstream=join(build,'upstream'),markerFile=join(build,'pair-source-build.json'),markerBytes=physical(markerFile),marker=JSON.parse(markerBytes)
 const dsh=json(join(source,'vendor/dsh-origin.json')),pair=git(source,['rev-parse','HEAD'])
 assert.equal(marker.commit,pair);assert.equal(marker.dshCommit,dsh.commit)
 assert.equal(git(upstream,['rev-parse','HEAD^{tree}']),dsh.tree);assert.equal(git(source,['rev-parse','HEAD:vendor/dsh']),dsh.tree)
 const {verifyCanonicalNativePackageBuild}=await import('../../apps/pair-web/canonical-product-host.mjs')
 const {canonicalNativeSourcePlan,verifyCanonicalWorkspaceLock}=await import('../../packages/host-integration/canonical-native-sources/compose.mjs')
 const {verifyCanonicalWindowsSourceProfile}=await import('../../apps/pair-web/canonical-product-cohort.mjs')
 const plan=await canonicalNativeSourcePlan(),profile=verifyCanonicalWindowsSourceProfile(build,marker)
 const compiler=await verifyCanonicalNativePackageBuild({upstream})
 assert.deepEqual(compiler,marker.canonicalNativePackageBuild)
 assert.equal(plan.length,marker.canonicalNativeSources.sourceFiles)
 for(const row of plan)assert.equal(sha(physical(join(upstream,row.target))),row.after)
 assert.deepEqual(await verifyCanonicalWorkspaceLock({upstream}),marker.canonicalWorkspaceLock)
 const panelSource=join(source,'distribution/enterprise-update/native-panel'),panelBuild=join(build,'canonical-update-panel')
 const panel={packageSha256:sha(physical(join(panelBuild,'package.json'))),hostSha256:sha(physical(join(panelBuild,'index.mjs'))),
   clientSha256:sha(physical(join(panelBuild,'lib/client.js')))}
 assert.deepEqual(panel,marker.canonicalUpdatePanel)
 assert.equal(panel.packageSha256,sha(physical(join(panelSource,'package.json'))));assert.equal(panel.hostSha256,sha(physical(join(panelSource,'index.mjs'))))
 for(const name of ['index.ts','update-source.ts','panel.module.css'])
   assert.equal(sha(physical(join(panelBuild,'src/client',name))),sha(physical(join(panelSource,'src/client',name))))
 const panelClient=physical(join(panelBuild,'lib/client.js')).toString('utf8')
 assert(panelClient.includes('window.__ModuleLoader__.load(')&&panelClient.includes('@pair/enterprise-update-qualification'))
 const factorySha256=sha(physical(join(upstream,'.pair-factory/index.mjs')))
 assert.equal(factorySha256,marker.canonicalHost.factorySha256)
 const nativeReceipt=physical(receipt),ev=JSON.parse(nativeReceipt),transcript=physical(join(dirname(receipt),'native-ntfs.tap'))
 const {release}=await import('node:os'),osBuild=Number(release().split('.')[2])
 assert(osBuild>=26100)
 const expected={tests:10,pass:8,fail:0,skipped:2,cancelled:0,todo:0}
 for(const [key,value] of Object.entries(expected))assert.equal(Number(transcript.toString().match(new RegExp('^# '+key+' (\\d+)\\r?$','m'))?.[1]),value)
 const testPins=Object.fromEntries(['windows-native.test.mjs','windows-native-platform.test.mjs'].map(name=>[name,sha(physical(join(source,'packages/host-integration/session-authority',name)))]))
 assert.deepEqual(ev,{schema:'pair-canonical-win-source-ntfs/v2',scope:'win32-x64-canonical-schema2-source-candidate',source:pair,dsh:dsh.commit,platform:'win32-x64',node:process.versions.node,osBuild,fileSystem:'NTFS',
  sourceBuildSha256:sha(markerBytes),nativeCompilerSha256:sha(JSON.stringify(compiler)),sourcePlanSha256:sha(JSON.stringify(plan)),nativeFactorySha256:factorySha256,profile,
  ntfs:{...expected,transcriptSha256:sha(transcript),testPins},nativePrimitivesQualified:true,nativeSourceIntegrationComplete:false,productionActivation:false,releaseQualified:false,installAuthorized:false})
 const doc=marker.documentRuntime;assert.equal(doc.manifestSha256,docPin)
 assert.equal((await verifyWindowsDocumentComponent(doc.componentRoot)).manifestSha256,docPin)
 assert.deepEqual(observeWindowsAssemblySignatures(doc.componentRoot),doc.signatures)
 const seedHashes=Object.fromEntries([...Object.entries(profile.files).map(([name,row])=>[name,row.sha256]),...Object.values(profile.sourceLayers).map(row=>[row.futureRuntimePath,row.sha256])])
 return {pairCommit:pair,packageVersion:'0.4.0-rc.3',provider:{revision:canonicalLock.providerInput,profileVersion:profile.descriptor.packages[0].version,profileArchiveSha256:profile.descriptor.packages[0].sha256},providerHashes:canonicalLock.output,modelUiHashes:{},factorySha256,sourceBuildSha256:ev.sourceBuildSha256,nativeReceiptSha256:sha(nativeReceipt),catalogSha256:profile.descriptor.catalogSha256,
  dshLockSha256:sha(physical(join(upstream,'pnpm-lock.yaml'))),seedHashes,seedFiles:Object.keys(seedHashes)}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [build,receipt,extra]=process.argv.slice(2);assert(build&&receipt&&!extra)
 const result=await inspectRc3SourceBuild({source:root,build,prepareLog:join(dirname(build),'pair-rc3-prepare.log')})
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
 console.log(JSON.stringify(result))
}
