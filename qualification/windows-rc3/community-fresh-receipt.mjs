// Read-only proof from one source checkout, one fresh installation. No upload or publication.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {lstat,realpath,readFile,appendFile,readdir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {summarizeKbFailure} from './kb-gate-observer.mjs'
import {summarizeStartupDiagnostic} from './startup-observer.mjs'
export const target=Object.freeze({repo:'LiuChang0225/PAIR-Community',ref:'refs/heads/main',tag:'community-source-0.4.0-rc.3',name:'PAIR-Community-source-candidate-windows-x64.zip'})
const sha=b=>createHash('sha256').update(b).digest('hex')
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const revision=v=>typeof v==='string'&&/^[0-9a-f]{40}$/.test(v)
const size=n=>Number.isSafeInteger(n)&&n>0&&n<2**31
const steps=Object.freeze([
 'cancel-before-mutation','actual-confirmed-web-install-and-shortcut-created','installed-sealed-supervisor-ready',
 'five-exact-profile-selected-full-closure-no-installation-fallback','actual-native-canonical-models-and-azure-shared-settings',
 'actual-meeting-zero-audio-metadata-create-edit-reopen-delete','actual-skill-connector-catalog-and-readonly-native-details',
 'global-kb-original-approved-parser-wiki-graph-without-session','ordinary-stop','web-same-version-repair',
 'cold-profile-owner-and-global-original-preserved-no-reseed','normal-reopened-stop',
 'actual-web-uninstall-retained-profile-and-removed-shortcut','exact-distribution-source-and-fixture-unchanged'
])
export const freshChecks=steps
const allowedPhases=new Set(['cancel-install','install','start','actual-five-profile-owner','canonical-models','meeting-and-skill-connector','global-kb-and-original','stop','repair','cold-reopen','stop-reopened','uninstall','source-unchanged','normal-cleanup'])
const observerChecks=['publicProgramHardlinkAllowed','privateArchiveHardlinkRejected','modifiedProgramRejected','managedRootJunctionRejected','outOfScopePathRejected','ordinaryStoredCasingCanonicalized','carrierJunctionRejected']
const seedNames=['@pair/llm-provider-canonical','@pair/document-processing','@pair/kb-lite','@pair/meeting-notes','@pair/skill-center']
function lifecycle(v,source,manifest,archive){
 assert.equal(v.kind,'PAIR-actual-rc3-windows-standard-profile-lifecycle')
 assert.equal(v.sourceRevision,source);assert.equal(v.manifestSha256,manifest);assert.equal(v.archiveSha256,archive)
 assert.equal(v.failedPhase,null);assert.equal(v.releaseQualified,false);assert.equal(v.enterpriseQualified,false)
 assert.deepEqual(v.checks,freshChecks)
 const o=v.observations;assert.equal(o.differentVersionUpdate,false);assert.equal(o.cloudModelCalls,0)
 for(const k of ['explorerSetupDoubleClick','explorerShortcutDoubleClick','sharePointEnterprise'])assert.equal(o[k],false)
 assert(o.normalCleanupUnconfirmed===undefined||o.normalCleanupUnconfirmed===false)
 assert(!Object.hasOwn(o,'historicalDistributionUnchanged'))
}
export function verify(env,r){
 for(const [k,v] of Object.entries({GITHUB_REPOSITORY:target.repo,GITHUB_REF:target.ref,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTIONS:'true'}))assert.equal(env[k],v)
 assert(revision(env.GITHUB_SHA));assert.equal(env.PAIR_SOURCE_SHA,env.GITHUB_SHA);assert(/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID));assert(/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ATTEMPT))
 const source=env.GITHUB_SHA,{identity,build,manifest,manifestSha256,admission,delivery,zip,inner,fresh,observer,python,relocated,node}=r
 assert.equal(identity.schema,'pair-rc3-source-candidate/v1');assert.equal(identity.scope,'public-community-fresh-candidate');assert.equal(identity.releaseTag,target.tag);assert.equal(identity.packageVersion,'0.4.0-rc.3')
 assert.equal(identity.pairCommit,source);assert.equal(identity.releaseQualified,false);assert(revision(identity.tree))
 assert.equal(build.schema,'pair-rc3-native-build-receipt/v1');assert.equal(build.pair,source);assert.equal(build.scope,'win32-x64-rc3-standard-profile-candidate')
 assert.equal(build.platform,'win32-x64');assert.equal(build.node,'24.22.3');assert.equal(build.normalPrepare,true);assert.equal(build.upstreamBuildGates,10);assert.equal(build.releaseQualified,false)
 assert.equal(build.dsh,identity.upstream.commit);assert.equal(build.provider,identity.provider.revision)
 assert(hash(manifestSha256)&&hash(inner.sha256)&&hash(zip.sha256)&&size(inner.bytes)&&size(zip.bytes))
 assert.equal(manifest.pair,source);assert.equal(manifest.dsh,identity.upstream.commit);assert.equal(manifest.provider,identity.provider.revision);assert.equal(manifest.provenance?.dshTree,identity.upstream.tree);assert.equal(manifest.platform,'win32');assert.equal(manifest.arch,'x64');assert.equal(manifest.node,'24.22.3');assert.equal(manifest.releaseQualified,false)
 assert.equal(manifest.platformScope,build.scope)
 const cohort=manifest.profileStandardBundles;assert.equal(cohort.schema,1);assert.deepEqual(cohort.packages.map(x=>x.name),seedNames)
 assert.equal(cohort.packages[0].version,identity.provider.canonicalVersion)
 assert.equal(cohort.packages[1].version,'0.1.3-community.1');assert.equal(cohort.packages[2].version,'0.1.0-community.1')
 const names=[cohort.catalog,...cohort.packages.flatMap(p=>[p.archive,p.memberRoster]),...['product.patch.yml','30-settings.patch.yml','35-office-shared-environment.patch.yml'].map(k=>'pair-standard-seeds/profile-layers/'+k)]
 assert.deepEqual([...Object.keys(build.seedHashes)].sort(),[...names].sort());assert.deepEqual([...build.seedFiles].sort(),[...names].sort())
 assert.equal(cohort.catalogSha256,build.seedHashes[cohort.catalog])
 for(const p of cohort.packages){assert.deepEqual(p.platforms,['win32-x64']);assert.equal(p.sha256,build.seedHashes[p.archive]);assert.equal(p.memberRosterSha256,build.seedHashes[p.memberRoster]);assert.equal(manifest.files[p.archive].size,p.bytes);assert(Number.isSafeInteger(p.memberCount)&&p.memberCount>0)}
 for(const k of names){assert(hash(build.seedHashes[k]));assert.equal(manifest.files[k].sha256,build.seedHashes[k])}
 for(const [k,v] of [['release-info/source-identity.json',r.identitySha256],['release-info/build-receipt.json',r.buildSha256]]){assert(hash(v));assert.equal(manifest.files[k].sha256,v)}
 assert.equal(admission.kind,'PAIR-rc3-native-unmodified-candidate-admission');assert.equal(admission.pair,source);assert.equal(admission.releaseQualified,false);assert.deepEqual(admission.archive,inner);assert.equal(admission.manifestSha256,manifestSha256);assert.equal(admission.originalManifestSha256,manifestSha256)
 assert.equal(delivery.kind,'PAIR-native-windows-delivery-candidate');assert.equal(delivery.sourceRevision,source);assert.equal(delivery.release.pair,source);assert.equal(delivery.release.profileMode,'standard-profile-v1')
 for(const [k,v] of Object.entries({platform:'win32',arch:'x64',node:'24.22.3',manifestSha256,archiveSha256:inner.sha256,archiveBytes:inner.bytes}))assert.equal(delivery.release[k],v)
 assert.deepEqual(delivery.delivery,{name:target.name,...zip});assert.equal(r.actualDescriptor.kind,'PAIR-Windows-one-click-carrier');assert.equal(r.actualDescriptor.schema,1);assert.deepEqual(r.actualDescriptor.release,delivery.release);assert.equal(r.actualDescriptor.carrierSourceRevision,source);assert.deepEqual(r.actualDescriptor.files,delivery.files);assert.deepEqual(r.actualCarrierFiles,delivery.files);assert.deepEqual(delivery.files['payload.zip'],inner)
 assert(!Object.hasOwn(r,'upgrade'));lifecycle(fresh,source,manifestSha256,inner.sha256)
 assert.equal(observer.programMembersVerified,3);for(const k of observerChecks)assert.equal(observer[k],true)
 assert.equal(python.schema,'pair-full-native-w0-authenticode-observation/v1');assert.equal(python.pair,source);assert.equal(python.releaseQualified,false);assert.equal(python.productActivated,false)
 assert.equal(python.signatures.length,3);assert.deepEqual(relocated,python.signatures)
 for(const sig of python.signatures){assert.equal(sig.status,'Valid');assert.match(sig.subject,/(^|,\s*)CN=Python Software Foundation(,|$)/i);assert(hash(sig.sha256));assert.match(sig.thumbprint,/^[0-9a-f]{40}$/i)}
 assert.equal(node.nodeSha256,'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6');assert.equal(node.authenticode.status,'Valid');assert.equal(node.authenticode.thumbprint,'387DC5A15A4B785E506DF9870ED4590FD794F267')
 assert.equal(delivery.files['node.exe'].sha256,node.nodeSha256)
 return {source,manifestSha256,archiveSha256:inner.sha256,run:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,delivery:{name:target.name,...zip},
   seedPackages:cohort.packages.map(p=>({name:p.name,version:p.version,archiveSha256:p.sha256,memberRosterSha256:p.memberRosterSha256})),
   nativeChecks:[...freshChecks],upgradeQualified:false,releaseQualified:false,candidateOnly:true}
}
async function physicalFile(path){const s=await lstat(path);assert(s.isFile()&&!s.isSymbolicLink()&&await realpath(path)===path);return s}
async function digestFile(path){const s=await physicalFile(path),h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return {bytes:s.size,sha256:h.digest('hex')}}
async function read(path){await physicalFile(path);return readFile(path)}
async function local(root){
 const readReceipt=async n=>JSON.parse(await read(join(root,'receipts',n+'.json')))
 const manifestBytes=await read(join(root,'receipts','runtime-manifest.json')),buildBytes=await read(join(root,'receipts','build-receipt.json')),identityBytes=await read(join(root,'receipts','source-identity.json'))
 const file=join(root,target.name)
 const env=process.env
 assert.equal(await realpath(root),root);assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),env.GITHUB_SHA);assert.equal(execFileSync('git',['status','--porcelain','--untracked-files=all'],{encoding:'utf8'}).trim(),'')
 const shared=join(root,'shared');assert.equal(await realpath(shared),shared)
 const actualDescriptor=JSON.parse(await read(join(shared,'carrier.json'))),
 actualCarrierFiles={},listed=Object.keys(actualDescriptor.files)
 assert.deepEqual((await readdir(shared)).sort(),['carrier.json',...listed].sort())
 for(const name of listed){assert(/^[A-Za-z0-9_.-]+$/.test(name)&&name!=='.'&&name!=='..');actualCarrierFiles[name]=await digestFile(join(shared,name))}
 const r={identity:JSON.parse(identityBytes),identitySha256:sha(identityBytes),build:JSON.parse(buildBytes),buildSha256:sha(buildBytes),manifest:JSON.parse(manifestBytes),manifestSha256:sha(manifestBytes),
  zip:await digestFile(file),inner:await digestFile(join(root,'native.zip')),actualDescriptor,actualCarrierFiles,
  admission:await readReceipt('runtime-admission'),delivery:await readReceipt('delivery-receipt'),fresh:await readReceipt('native-lifecycle'),
  observer:await readReceipt('native-observer-fixture'),python:await readReceipt('w0-authenticode'),relocated:await readReceipt('relocated-python-authenticode'),node:JSON.parse(await read(join(root,'official-node-proof.json')))}
 return {file,proof:verify(env,r)}
}
// Failed candidate diagnostics contain only known phase names and check IDs,
// never raw exception text, opaque response bodies, credentials or paths.
export async function sanitizedDiagnostics(root){
 const result={}
 for(const name of ['native-lifecycle']){
  try{const x=JSON.parse(await read(join(root,'receipts',name+'.json')));result[name]={sourceRevision:revision(x.sourceRevision)?x.sourceRevision:null,failedPhase:x.failedPhase===null?null:allowedPhases.has(x.failedPhase)?x.failedPhase:'unclassified',checks:(Array.isArray(x.checks)?x.checks:[]).filter(k=>freshChecks.includes(k)).slice(0,32),startupFailure:summarizeStartupDiagnostic(x.observations?.startupFailure),kbFailure:['global-kb-and-original','cold-reopen'].includes(x.failedPhase)?summarizeKbFailure(x.observations?.kbFailure):null}}catch{result[name]={receipt:'not available'}}
 }
 return result
}
async function writeSummary(text){console.log(text);if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,text+'\n','utf8')}
async function main(){
 const root=resolve(process.env.PAIR_CI_ROOT??'');assert(process.env.GITHUB_ACTIONS==='true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'24.22.3')
 if(process.argv[2]==='--diagnostics'){await writeSummary('Native RC3 diagnostic checks: '+JSON.stringify(await sanitizedDiagnostics(root)));return}
 assert.deepEqual(process.argv.slice(2),['--verify-fresh'])
 const {proof}=await local(root)
 await writeSummary(JSON.stringify({result:'fresh-install-only',source:proof.source,checks:proof.nativeChecks.length,delivery:proof.delivery,upgradeQualified:false,releaseQualified:false}))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error('Community native evidence unavailable or inconsistent');process.exitCode=1})
