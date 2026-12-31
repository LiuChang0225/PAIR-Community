/** Windows x64 source-only physical authority acceptance runner.
 * Requires the existing freshly compiled canonical Windows source-only donor (no installs or CI
 * launch). Fresh local work root only. No actual installed PAIR/profile. */
import assert from 'node:assert/strict'
import {readFile,readdir,lstat,realpath,mkdir,copyFile,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join,dirname,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {spawnSync,execFileSync} from 'node:child_process'
import {release as osRelease} from 'node:os'
import {windowsPhysicalPath} from './windows-native.mjs'
import {linkDir} from '../../../apps/pair-web/composition.mjs'
import {verifyCanonicalNativePackageBuild} from '../../../apps/pair-web/canonical-product-host.mjs'
import {canonicalNativeSourcePlan,verifyCanonicalWorkspaceLock} from '../canonical-native-sources/compose.mjs'
import {verifyCanonicalWindowsSourceProfile} from '../../../apps/pair-web/canonical-product-cohort.mjs'
const [work,donor]=process.argv.slice(2)
assert.equal(process.platform,'win32','real Windows x64 runner required')
assert.equal(process.arch,'x64');assert.equal(process.versions.node,'24.22.3')
assert(work&&donor&&isAbsolute(work)&&isAbsolute(donor))
const source=fileURLToPath(new URL('../../../',import.meta.url))
const inside=(a,b)=>{const r=relative(a,b);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
assert.equal(await realpath(work),work);assert.equal(await realpath(donor),donor)
windowsPhysicalPath(work);windowsPhysicalPath(donor)
assert(!inside(work,source)&&!inside(source,work)&&!inside(work,donor)&&!inside(donor,work))
assert((await readdir(work)).length===0,'fresh empty scratch required')
for(const root of [work,donor,dirname(donor)])for(const marker of ['carrier.json','runtime.manifest.json','runtime-manifest.json','pair-runtime-prototype.json'])
 assert(!existsSync(join(root,marker)),'sealed/install root forbidden')
assert((await lstat(join(donor,'pnpm-workspace.yaml'))).isFile())
const json=async p=>JSON.parse(await readFile(p,'utf8'))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const git=(...args)=>execFileSync('git',['-C',source,...args])
const markerPath=join(dirname(donor),'pair-source-build.json'),markerBytes=await readFile(markerPath),marker=JSON.parse(markerBytes)
assert.equal(marker.product,'PAIR-Web-canonical/native-source-only')
assert.equal(marker.status,'canonical-source-components-only')
assert.equal(marker.commit,git('rev-parse','HEAD').toString().trim())
assert.equal(git('status','--porcelain').toString().trim(),'')
assert.equal(marker.platform,'win32');assert.equal(marker.arch,'x64');assert.equal(marker.node,'24.22.3')
assert.equal(marker.productionActivation,false);assert.equal(marker.releaseQualified,false)
assert.equal(marker.canonicalHost.windowsSourceOnly,true);assert.equal(marker.canonicalHost.nativeSourceIntegrationComplete,false)
assert.deepEqual(marker.canonicalNativePackageBuild,await verifyCanonicalNativePackageBuild({upstream:donor}))
const sourceProfile=verifyCanonicalWindowsSourceProfile(dirname(donor),marker)
const plan=await canonicalNativeSourcePlan()
assert.equal(marker.canonicalNativeSources.sourceFiles,plan.length)
assert.deepEqual(marker.canonicalWorkspaceLock,await verifyCanonicalWorkspaceLock({upstream:donor}))
for(const row of plan)assert.equal(sha(await readFile(join(donor,row.target))),row.after,'canonical native source drift '+row.target)

// Bind exact reviewed native source for the actual JSONL codec/lease and
// Win32 primitive; no Mac compiled output is treated as Windows evidence.
const pinned=['packages/session/session-persistence-jsonl/src/win32.ts','packages/session/session-persistence-jsonl/src/lease.ts',
 'packages/session/session-persistence-jsonl/src/format.ts','packages/session/session-persistence-jsonl/src/storage.ts',
 'packages/session/session-persistence-jsonl/src/index.ts','packages/session/session-persistence-jsonl/package.json']
const nativeHashes=new Map()
for(const rel of pinned){const digest=sha(await readFile(join(donor,rel)));const expected=plan.find(row=>row.target===rel)?.after??sha(git('show','HEAD:vendor/dsh/'+rel));assert.equal(digest,expected,'native source drift '+rel);nativeHashes.set(rel,digest)}
const modules=join(work,'node_modules'),scope=join(modules,'@deepseek-ai')
await mkdir(scope,{recursive:true})
const candidates=new Map()
for(const category of await readdir(join(donor,'packages'),{withFileTypes:true}))if(category.isDirectory()){
 for(const member of await readdir(join(donor,'packages',category.name),{withFileTypes:true}))if(member.isDirectory()){
  const dir=join(donor,'packages',category.name,member.name),manifest=join(dir,'package.json')
  if(existsSync(manifest)){const m=await json(manifest);if(m.name?.startsWith('@deepseek-ai/')){assert(!candidates.has(m.name));candidates.set(m.name,dir)}}
 }
}
for(const name of ['cordis','schemastery'])candidates.set('@deepseek-ai/'+name,join(donor,'vendor',name))
candidates.set('@deepseek-ai/node-addon-system',join(donor,'native/system/packages/entry'))
const required=['cordis','schemastery','dsh-session','dsh-session-store','dsh-session-data-persisted','dsh-session-persistence',
 'dsh-session-persistence-jsonl','dsh-storage','dsh-storage-json','dsh-storage-domain','dsh-workspace','node-addon-system']
for(const name of required){
 const full='@deepseek-ai/'+name,dir=candidates.get(full)
 assert(dir,'missing native peer '+full)
 const m=await json(join(dir,'package.json'));assert.equal(m.name,full)
 assert(typeof m.version==='string')
 if(m.main)assert((await lstat(join(dir,m.main))).isFile(),'built native peer required')
 await linkDir(dir,join(scope,name))
}
// The actual ordinary canonical package graph owns these packages. A clone of
// owner.mjs would duplicate the WeakMap publication authority.
for(const name of ['session-authority','session-metadata'])await linkDir(join(donor,'.pair-host-core',name),join(modules,'@pair',name))
for(const name of ['windows-native.test.mjs','windows-native-platform.test.mjs'])await copyFile(join(source,'packages/host-integration/session-authority',name),join(work,name))
const fixtures=join(work,'fixtures');await mkdir(fixtures)
const clean={PATH:process.env.PATH||'',SystemRoot:process.env.SystemRoot||'',TEMP:fixtures,TMP:fixtures,HOME:fixtures,USERPROFILE:fixtures,PAIR_WINDOWS_NATIVE_TEST_ROOT:fixtures}
console.log(JSON.stringify({qualification:'real-Windows-NTFS-source-only',node:process.versions.node,host:process.platform+'-'+process.arch,osRelease:osRelease(),directoryApiMinimumBuild:26100,
 pinnedNativeSources:pinned.map(rel=>({path:rel,sha256:nativeHashes.get(rel)})),productionActivation:false}))
const testFiles=['windows-native.test.mjs','windows-native-platform.test.mjs']
const testPins=Object.fromEntries(await Promise.all(testFiles.map(async name=>[name,sha(await readFile(join(work,name)))])))
const run=spawnSync(process.execPath,['--test','--test-reporter=tap',...testFiles.map(name=>join(work,name))],{
 cwd:work,env:clean,windowsHide:true,maxBuffer:4*1024*1024
})
if(run.error)throw run.error
const transcript=Buffer.from(run.stdout??[]);process.stdout.write(transcript);process.stderr.write(run.stderr??Buffer.alloc(0))
assert.equal(run.status,0)
// Older Windows runs prove the typed refusal only, never a native GO.
// Supported builds skip only the two explicit platform-negative tests.
const build=Number(osRelease().split('.')[2])
assert(build>=26100,'PAIR_WIN_DIRECTORY_API_UNQUALIFIED: actual NTFS qualification requires Windows build 26100+')
const expected={tests:10,pass:8,fail:0,skipped:2,cancelled:0,todo:0}
for(const [key,value] of Object.entries(expected))assert.equal(Number(transcript.toString().match(new RegExp('^# '+key+' (\\d+)\\r?$', 'm'))?.[1]),value,'native NTFS test result '+key)
assert.equal(sha(await readFile(markerPath)),sha(markerBytes),'native source marker changed during physical qualification')
assert.deepEqual(sourceProfile,verifyCanonicalWindowsSourceProfile(dirname(donor),marker))
assert.deepEqual(marker.canonicalNativePackageBuild,await verifyCanonicalNativePackageBuild({upstream:donor}))
for(const row of plan)assert.equal(sha(await readFile(join(donor,row.target))),row.after)
for(const [name,pin] of Object.entries(testPins))assert.equal(sha(await readFile(join(work,name))),pin)
assert.equal(git('status','--porcelain').toString().trim(),'')
await writeFile(join(work,'native-ntfs.tap'),transcript,{flag:'wx'})
const receipt={schema:'pair-canonical-win-source-ntfs/v2',scope:'win32-x64-canonical-schema2-source-candidate',source:marker.commit,dsh:marker.dshCommit,platform:'win32-x64',node:process.versions.node,osBuild:build,fileSystem:'NTFS',
 sourceBuildSha256:sha(markerBytes),nativeCompilerSha256:sha(JSON.stringify(marker.canonicalNativePackageBuild)),sourcePlanSha256:sha(JSON.stringify(plan)),nativeFactorySha256:marker.canonicalHost.factorySha256,
 profile:sourceProfile,ntfs:{...expected,transcriptSha256:sha(transcript),testPins},nativePrimitivesQualified:true,nativeSourceIntegrationComplete:false,productionActivation:false,releaseQualified:false,installAuthorized:false}
assert.equal(receipt.nativeFactorySha256,sha(await readFile(join(donor,'.pair-factory/index.mjs'))))
const receiptBytes=Buffer.from(JSON.stringify(receipt,null,2)+'\n')
await writeFile(join(work,'canonical-windows-source-candidate.json'),receiptBytes,{flag:'wx'})
console.log(JSON.stringify({schema:receipt.schema,scope:receipt.scope,source:receipt.source,sourceBuildSha256:receipt.sourceBuildSha256,sourceCandidateSha256:sha(receiptBytes),catalogSha256:sourceProfile.descriptor.catalogSha256,nativePrimitivesQualified:true,nativeSourceIntegrationComplete:false,productionActivation:false,releaseQualified:false,installAuthorized:false}))
console.log('CANONICAL_WINDOWS_NATIVE_PRIMITIVES_QUALIFIED_SOURCE_ONLY')
