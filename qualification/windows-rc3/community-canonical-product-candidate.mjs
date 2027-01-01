// Same-job, native, ordinary Community product candidate. Never uploads,
// installs to a real profile, creates real update authority or publishes.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {createReadStream,existsSync,lstatSync,readFileSync,realpathSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {verifyCanonicalSourceBuild} from './source-build-receipt.mjs'
import {canonicalProductCandidateIdentity} from './delivery-identity.mjs'
import {canonicalNoticeMembers,verifyCanonicalCandidate,verifyFinalByteAudit} from './community-fresh-receipt.mjs'
import {inventoryFromStage} from './community-distribution-inventory.mjs'
import {windowsPhysicalPath} from '../../packages/host-integration/session-authority/windows-native.mjs'
const root=realpathSync(fileURLToPath(new URL('../../',import.meta.url))),[work,nodeDir,nodeProof,extra]=process.argv.slice(2)
assert(!extra&&work==='C:\\PAIR-QA'&&realpathSync(work)===work&&nodeDir&&nodeProof)
assert.equal(process.platform+'-'+process.arch+'-'+process.versions.node,'win32-x64-24.22.3')
assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');assert.equal(process.env.GITHUB_REPOSITORY,'LiuChang0225/PAIR-Community');assert.equal(process.env.PAIR_G_PRODUCT_CANDIDATE,'1');assert.equal(process.env.PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE,undefined)
assert.equal(process.env.PAIR_CI_ROOT,work);windowsPhysicalPath(work)
const local=realpathSync(process.env.LOCALAPPDATA),build=join(work,'b'),receipt=join(work,'ntfs','canonical-windows-source-candidate.json')
const dirs=['g','gc','gs','gr','gx'],[stage,carrier,shared,receipts,scratch]=dirs.map(n=>join(work,n))
const innerPath=join(work,'g-payload.zip'),outer=join(work,'PAIR-Community-Windows-x64-product-candidate.zip'),fixture=join(work,'g-product.docx')
for(const p of [...dirs.map(n=>join(work,n)),innerPath,outer,fixture,join(local,'PAIR-C'),join(local,'PAIR-C-R'),join(local,'PAIR'),join(work,'canonical-update-owner.json'),join(work,'canonical-update-owner-rollback.json'),join(work,'update-source'),join(work,'update-source-rollback')])assert(!existsSync(p),'fresh disposable candidate required')
const sha=b=>createHash('sha256').update(b).digest('hex'),json=p=>JSON.parse(readFileSync(p)),encode=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
const command=(exe,args,{timeout=1200000,env=process.env,stdio='inherit'}={})=>execFileSync(exe,args,{cwd:root,windowsHide:true,timeout,maxBuffer:64*1024*1024,env,stdio})
const physical=p=>{const s=lstatSync(p);assert(s.isFile()&&!s.isSymbolicLink()&&realpathSync(p)===p);return s}
async function fileDigest(p){const before=physical(p),h=createHash('sha256');for await(const b of createReadStream(p))h.update(b);const after=physical(p);assert.equal(before.size,after.size);assert.equal(before.ino,after.ino);assert.equal(before.mtimeMs,after.mtimeMs);return {bytes:before.size,sha256:h.digest('hex')}}
const write=(name,value)=>{const p=join(receipts,name);writeFileSync(p,encode(value),{flag:'wx'});return p}
const python=realpathSync(process.env.PAIR_RC3_PACK_PYTHON)
const verified=await verifyCanonicalSourceBuild({source:root,build,receipt}),identity=canonicalProductCandidateIdentity(verified)
assert.equal(identity.pairCommit,process.env.PAIR_SOURCE_SHA)
mkdirSync(receipts)
console.log('PAIR canonical product candidate — native source verified')
command(process.execPath,[join(root,'scripts/pair-runtime-prototype.mjs'),'assemble','--source',root,'--build',build,'--out',stage,'--receipt',receipt])
const verifiedAssemblyManifestSha256=sha(readFileSync(join(stage,'pair-runtime-prototype.json')))
const identityPath=join(receipts,'source-identity.json')
command(process.execPath,[join(root,'qualification/windows-rc3/seal-delivery.mjs'),stage,receipt,nodeDir,nodeProof,identityPath,build])
assert.deepEqual(json(identityPath),identity)
const manifestPath=join(stage,'pair-runtime-prototype.json'),manifestBytes=readFileSync(manifestPath),manifest=JSON.parse(manifestBytes),manifestSha256=sha(manifestBytes)
assert.equal(json(join(stage,'release-info/community-notice-provenance.json')).verifiedAssemblyManifestSha256,verifiedAssemblyManifestSha256)
// Read the exact post-seal inventory and bounded notice/Provider metadata.
// Do this before packing/lifecycle; it is not another native install, full-runtime verification, or build.
let provenanceCheck
try{
 provenanceCheck=JSON.parse(command(python,[ '-B',join(root,'qualification/windows-rc3/community_notice_provenance.py'),root,
  '--source-revision',identity.pairCommit,'--check-stage',stage,'--verified-inventory-sha256',manifestSha256,'--verified-assembly-sha256',verifiedAssemblyManifestSha256],
 {timeout:180000,stdio:['ignore','pipe','ignore']}))
}catch{throw Error('Actual relocated source/seed notice provenance refused (HOLD)')}
const inventory=inventoryFromStage(stage);assert.equal(inventory.embeddedStandardBundles,6);assert.equal(inventory.releaseQualified,false);write('binary-inventory.json',inventory)
command(python,[join(root,'scripts/pair-runtime-win-archive.py'),'pack',stage,innerPath])
const inner=await fileDigest(innerPath)
const lock={schema:2,kind:'PAIR-canonical-native-product-candidate-admission',pair:identity.pairCommit,releaseQualified:false,productionActivation:false,installAuthorized:false,redistributionAuthorized:false,noticeReviewSha256:manifest.files['release-info/canonical-notice-review.json'].sha256,noticeProvenanceSha256:manifest.files['release-info/community-notice-provenance.json'].sha256,verifiedAssemblyManifestSha256,originalManifestSha256:manifestSha256,manifestSha256,archive:inner}
const lockPath=write('runtime-admission.json',lock)
command(process.execPath,[join(root,'scripts/pair-win-carrier-pack.mjs'),'--inner',innerPath,'--identity',identityPath,'--runtime-lock',lockPath,'--node-dir',nodeDir,'--node-proof',nodeProof,'--out',carrier,'--python',python,'--qualification-build',build,'--qualification-receipt',receipt])
// Exactly the ordinary carrier files, not CI scratch, profile, trust or test
// data; external transport is deliberately excluded even after green gates.
const ps=realpathSync(join(process.env.ProgramFiles,'PowerShell','7','pwsh.exe'))
command(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Compress-Archive -Path (Join-Path $env:PAIR_G_CARRIER '*') -DestinationPath $env:PAIR_G_OUTER -CompressionLevel Fastest; Expand-Archive -LiteralPath $env:PAIR_G_OUTER -DestinationPath $env:PAIR_G_EXTRACTED"],{env:{...process.env,PAIR_G_CARRIER:carrier,PAIR_G_OUTER:outer,PAIR_G_EXTRACTED:shared}})
const d=json(join(shared,'carrier.json')),original=json(join(carrier,'carrier.json')),zip=await fileDigest(outer)
assert.deepEqual(d,original);assert.deepEqual(readdirSync(shared).sort(),['carrier.json',...Object.keys(d.files)].sort())
const actualCarrierFiles={};for(const name of Object.keys(d.files)){assert(/^[A-Za-z0-9._-]+$/.test(name)&&name!=='.'&&name!=='..');actualCarrierFiles[name]=await fileDigest(join(shared,name))}
assert.deepEqual(actualCarrierFiles,d.files);assert.deepEqual(actualCarrierFiles['payload.zip'],inner)
const delivery={kind:'PAIR-native-windows-canonical-product-candidate',sourceRevision:identity.pairCommit,verifiedAssemblyManifestSha256,carrierVersion:d.carrierVersion,release:d.release,files:d.files,delivery:{name:'PAIR-Community-Windows-x64-product-candidate.zip',...zip},scope:'Ordinary Community candidate; fresh install only; HOLD external distribution',releaseQualified:false,productionActivation:false,installAuthorized:false,redistributionAuthorized:false}
const deliveryPath=write('delivery-receipt.json',delivery),freshPath=join(receipts,'native-lifecycle.json')
console.log('PAIR canonical product candidate — exact outer assembled, beginning ordinary lifecycle')
command(python,[join(root,'scripts/pair-ci-docx.py'),fixture])
const pw=realpathSync(join(build,'upstream','node_modules','.pnpm','playwright-core@1.61.1','node_modules','playwright-core')),edge=realpathSync(join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe'))
command(join(shared,'node.exe'),[join(root,'qualification/windows-rc3/native-e2e.mjs'),shared,deliveryPath,manifestPath,fixture,scratch,freshPath],{timeout:3600000,env:{...process.env,PAIR_WEB_UI_PLAYWRIGHT:pw,PAIR_WEB_UI_BROWSER:edge}})
assert.deepEqual(await fileDigest(outer),zip,'Exact tested outer bytes changed')
const noticeMembers=Object.fromEntries(canonicalNoticeMembers.map(name=>[name,readFileSync(join(stage,name))]))
const proof=verifyCanonicalCandidate(process.env,{identity,verified,manifest,manifestSha256,admission:lock,delivery,zip,inner,fresh:json(freshPath),actualDescriptor:d,actualCarrierFiles,noticeMembers,provenanceCheck,identitySha256:sha(readFileSync(identityPath)),buildSha256:sha(readFileSync(receipt)),pythonSignatures:json(join(stage,'release-info/windows-rc3-signed-components.json')).signatures})
write('native-product-candidate-proof.json',proof)
const auditPath=join(receipts,'final-byte-audit.json')
console.log('PAIR canonical product candidate — exact final outer byte and notice audit (HOLD)')
command(python,['-B',join(root,'qualification/windows-rc3/community-final-byte-audit.py'),outer,manifestPath,deliveryPath,identity.pairCommit,auditPath])
const report=verifyFinalByteAudit(json(auditPath),proof,process.env)
// Report bounded metadata only, no raw paths, contents, private findings or
// artifact transport. The complete review evidence stays in this native job.
const result={...report,kind:'PAIR-canonical-native-product-candidate',sourceTree:identity.tree,acceptedUpdateQualification:identity.acceptedUpdateQualification,nativeChecks:proof.nativeChecks,seedPackages:proof.seedPackages,ordinaryNoFixture:true,browserTraffic:proof.browserTraffic,freshDisposableDefault:true,foreignFixturePreserved:true,existingPrivateProfileMigrationQualified:false,communitySideBySideQualified:false,auditSha256:sha(readFileSync(auditPath)),review:'HOLD',installAuthorized:false,productionActivation:false}
write('canonical-product-candidate-result.json',result)
console.log(JSON.stringify(result))
