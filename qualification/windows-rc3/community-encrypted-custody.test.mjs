import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {authorized,custodyPlan,receiptFiles} from './community-encrypted-custody.mjs'
import {target} from './community-fresh-receipt.mjs'
const source='a'.repeat(40),hash='b'.repeat(64)
const env={GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:target.repo,GITHUB_REF:target.ref,GITHUB_ACTOR:'LiuChang0225',GITHUB_TRIGGERING_ACTOR:'LiuChang0225',PAIR_CUSTODY_MODE:'encrypted-custody-only',GITHUB_SHA:source,PAIR_SOURCE_SHA:source,PAIR_CUSTODY_SOURCE:source,GITHUB_RUN_ID:'1234',GITHUB_RUN_ATTEMPT:'1'}
const identity=authorized(env)
const members=Object.fromEntries(receiptFiles.map(n=>[n,{bytes:1,sha256:hash}]))
const facts={...identity,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false,sourceAndTermsReviewOutstanding:true,nonFileArchiveMetadataReviewOutstanding:true,outerSha256:hash,outerBytes:1,auditSha256:hash,manifestSha256:hash}
test('explicit owner/main/repository/dispatch/source gate',()=>{
 for(const k of Object.keys(env)){
  assert.throws(()=>authorized({...env,[k]:'invalid'}),undefined,k)
 }
 assert.deepEqual(identity,{source,run:'1234',attempt:'1'})
})
test('receipt transport binds exact complete local membership, preserves no public clearance',()=>{
 assert.equal(new Set(receiptFiles).size,receiptFiles.length)
 const p=custodyPlan(identity,facts,members,hash)
 assert.equal(p.custodyOnly,true);assert.equal(p.ciphertextTransportAuthorized,true)
 for(const k of ['publicTransportAuthorized','redistributionAuthorized','releaseQualified']){
  assert.equal(p[k],false);assert.throws(()=>custodyPlan(identity,{...facts,[k]:true},members,hash))
 }
 for(const k of ['sourceAndTermsReviewOutstanding','nonFileArchiveMetadataReviewOutstanding'])assert.throws(()=>custodyPlan(identity,{...facts,[k]:false},members,hash))
 for(const k of ['source','run','attempt','outerSha256','auditSha256','manifestSha256','outerBytes'])assert.throws(()=>custodyPlan(identity,{...facts,[k]:'invalid'},members,hash))
 assert.throws(()=>custodyPlan(identity,facts,{...members,unexpected:{bytes:1,sha256:hash}},hash))
 const missing={...members};delete missing[target.name];assert.throws(()=>custodyPlan(identity,facts,missing,hash))
 assert.throws(()=>custodyPlan(identity,facts,members,'invalid'))
})

test('pinned release and one native PQ public recipient',()=>{
 const lock=JSON.parse(readFileSync(new URL('community-custody-age-lock.json',import.meta.url)))
 const recipient=readFileSync(new URL('community-custody-recipient.txt',import.meta.url))
 assert.match(recipient.toString('ascii'),/^age1pq1[a-z0-9]+\n$/)
 assert.equal(createHash('sha256').update(recipient).digest('hex'),lock.recipientSha256)
 assert.equal(lock.version,'v1.4.0')
 for(const [k,name] of [['windows','windows-amd64.zip'],['mac','darwin-arm64.tar.gz']]){
  assert.equal(lock[k].url,lock.release.replace('/tag/','/download/')+'/age-'+lock.version+'-'+name)
  for(const row of [lock[k].archive,lock[k].executable]){assert(row.bytes>0);assert.match(row.sha256,/^[0-9a-f]{64}$/)}
 }
})

import {canonicalCustodyTarget,canonicalReceiptFiles,requireCanonicalCustodyResult} from './community-canonical-custody.mjs'
import {canonicalFreshChecks} from './community-fresh-receipt.mjs'
import {acceptedCanonicalUpdateQualification} from './delivery-identity.mjs'
import {custodyTransport} from './community-encrypted-custody.mjs'
const canonicalEnv={...env,GITHUB_REF:canonicalCustodyTarget.ref,PAIR_CUSTODY_PROFILE:'canonical-six-component-v2',PAIR_G_PRODUCT_CANDIDATE:'1',RUNNER_ENVIRONMENT:'github-hosted',REPOSITORY_PRIVATE:'false'}
const canonicalIdentity=authorized(canonicalEnv,true)
const canonicalMembers=Object.fromEntries(canonicalReceiptFiles.map(n=>[n,{bytes:1,sha256:hash}]))
const browserTraffic={contexts:8,observedPages:8,sameOriginHttpRequests:1,sameOriginWsConnections:1,sameOriginMuxFrames:1,nativeHttpSendAttempts:0,nativeMuxSendAttempts:0,nativeSendAttempts:0,nonlocalHttpAttempts:0,nonlocalWsAttempts:0,serverProviderNetworkQualified:false}
const canonicalFacts={...facts,kind:'PAIR-canonical-native-product-candidate',profileSchema:2,review:'HOLD',sourceTree:'c'.repeat(40),innerSha256:hash,
 acceptedUpdateQualification:acceptedCanonicalUpdateQualification,sourceBuildSha256:hash,nativeReceiptSha256:hash,
 installAuthorized:false,productionActivation:false,existingPrivateProfileMigrationQualified:false,communitySideBySideQualified:false,
 ordinaryNoFixture:true,freshDisposableDefault:true,foreignFixturePreserved:true,uninstallSelectionRefusal:true,officeFixtureOmitted:true,
 nativeChecks:[...canonicalFreshChecks],browserTraffic,records:canonicalMembers,
 noticeProvenance:{sourceRevision:source,provenanceSha256:hash,verifiedAssemblyManifestSha256:hash,releaseQualified:false,redistributionAuthorized:false,publicTransportAuthorized:false,sourceAndTermsReviewOutstanding:true},
 seedPackages:['llm-provider-canonical','document-processing','kb-lite','meeting-notes','skill-center','llm-provider-models-ui'].map(n=>({name:'@pair/'+n,version:'synthetic',archiveSha256:hash,memberRosterSha256:hash}))}
test('canonical owner custody requires reviewed explicit branch, source, hosted G only; ordinary and legacy cannot escalate',()=>{
 assert.deepEqual(canonicalIdentity,identity)
 for(const k of Object.keys(canonicalEnv))assert.throws(()=>authorized({...canonicalEnv,[k]:'invalid'},true),undefined,k)
 assert.throws(()=>authorized({...canonicalEnv,PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE:'1'},true))
 assert.throws(()=>authorized(env,true))
 assert.throws(()=>authorized(canonicalEnv))
})
test('canonical custody uses exact same-job G result, six seeds and fixed member roster; failed or mismatched evidence cannot pack',()=>{
 assert.equal(new Set(canonicalReceiptFiles).size,15)
 assert.equal(requireCanonicalCustodyResult(canonicalFacts),canonicalFacts)
 const plan=custodyPlan(canonicalIdentity,canonicalFacts,canonicalMembers,hash,true)
 assert.equal(plan.schema,'pair-community-canonical-encrypted-custody/v2');assert.equal(plan.profileSchema,2)
 assert.equal(plan.manifestSha256,hash);assert.equal(plan.noticeProvenanceSha256,hash);assert.equal(plan.seedPackages.length,6)
 for(const k of ['publicTransportAuthorized','redistributionAuthorized','releaseQualified','installAuthorized','productionActivation','existingPrivateProfileMigrationQualified','communitySideBySideQualified'])assert.throws(()=>custodyPlan(canonicalIdentity,{...canonicalFacts,[k]:true},canonicalMembers,hash,true),undefined,k)
 for(const k of ['sourceAndTermsReviewOutstanding','nonFileArchiveMetadataReviewOutstanding','ordinaryNoFixture','freshDisposableDefault','foreignFixturePreserved','uninstallSelectionRefusal','officeFixtureOmitted'])assert.throws(()=>custodyPlan(canonicalIdentity,{...canonicalFacts,[k]:false},canonicalMembers,hash,true),undefined,k)
 for(const changed of [{review:'passed'},{profileSchema:1},{source:'d'.repeat(40)},{run:'4321'},{attempt:'2'},{acceptedUpdateQualification:{...acceptedCanonicalUpdateQualification,run:'1'}},{outerSha256:'d'.repeat(64)},{manifestSha256:'d'.repeat(64)},{auditSha256:'d'.repeat(64)},{sourceBuildSha256:'d'.repeat(64)},{nativeReceiptSha256:'d'.repeat(64)},{nativeChecks:canonicalFreshChecks.slice(0,-1)},{seedPackages:canonicalFacts.seedPackages.slice(0,-1)},{seedPackages:[...canonicalFacts.seedPackages].reverse()},{browserTraffic:{...browserTraffic,nativeSendAttempts:1,nativeHttpSendAttempts:1}},{noticeProvenance:{...canonicalFacts.noticeProvenance,sourceRevision:'e'.repeat(40)}},{noticeProvenance:{...canonicalFacts.noticeProvenance,sourceAndTermsReviewOutstanding:false}}])assert.throws(()=>custodyPlan(canonicalIdentity,{...canonicalFacts,...changed},canonicalMembers,hash,true))
 const missing={...canonicalMembers};delete missing['gr/native-lifecycle.json']
 assert.throws(()=>custodyPlan(canonicalIdentity,{...canonicalFacts,records:missing},missing,hash,true))
 const extra={...canonicalMembers,'foreign-profile.json':{bytes:1,sha256:hash}}
 assert.throws(()=>custodyPlan(canonicalIdentity,{...canonicalFacts,records:extra},extra,hash,true))
 assert.throws(()=>custodyPlan(canonicalIdentity,canonicalFacts,{...canonicalMembers,'gr/binary-inventory.json':{bytes:1,sha256:'d'.repeat(64)}},hash,true))
 const transport=custodyTransport(canonicalIdentity,plan,{bytes:12,sha256:hash})
 assert.equal(transport.schema,'pair-community-canonical-custody-transport/v2');assert.equal(transport.custodyOnly,true);assert.equal(transport.publicTransportAuthorized,false)
 assert.notEqual(custodyTransport(canonicalIdentity,{...plan,members:{...plan.members,'w0-stage.json':{bytes:2,sha256:hash}}},{bytes:12,sha256:hash}).custodyMemberSetSha256,transport.custodyMemberSetSha256)
 assert.equal(Object.hasOwn(transport,'members'),false)
})
test('same native job only, normal caller read-only, both encrypted custody stages gated on actual success and exact owner, no other upload',()=>{
 const read=name=>readFileSync(new URL('../../.github/workflows/'+name,import.meta.url),'utf8')
 const caller=read('pair-win-canonical-ntfs-qualification.yml'),shared=read('pair-win-canonical-native-job.yml')
 const [ordinary,custody]=caller.split('  canonical-native-custody:\n')
 assert(ordinary&&custody)
 const callee='uses: ./.github/workflows/pair-win-canonical-native-job.yml'
 assert(ordinary.includes(callee)&&custody.includes(callee))
 assert.equal((caller.match(/^  canonical-native-(?:source|custody):$/gm)||[]).length,2)
 assert.match(ordinary,/permissions:\n      contents: read[\s\S]*custody_mode: none/)
 assert.doesNotMatch(ordinary,/contents: write|github\.token|upload-artifact|secrets:/)
 assert.match(custody,/permissions:\n      contents: write[\s\S]*custody_mode: encrypted-custody-only/)
 assert.match(custody,/github\.event_name == 'workflow_dispatch'/)
 assert.match(custody,/product_candidate: true/)
 assert.match(caller,/^permissions:\n  contents: read$/m)
 assert.doesNotMatch(custody,/pull_request|schedule:|secrets:|upload-artifact/)
 assert.equal((caller.match(/contents: write/g)||[]).length,1)
 assert.doesNotMatch(shared,/^permissions:|^    permissions:|secrets:|upload-artifact|continue-on-error|git push|gh release/m)
 assert.equal((shared.match(/scripts\/pair-web-rc3\.mjs prepare --canonical-source-only/g)||[]).length,1)
 assert.equal((shared.match(/community-canonical-product-candidate\.mjs \$root/g)||[]).length,1)
 const after=shared.split('      - name: Verify pinned official age and prepare canonical ciphertext after actual successful G')
 assert.equal(after.length,2);assert.doesNotMatch(after[0],/github\.token|GH_TOKEN:/)
 assert.equal((after[1].match(/if: \$\{\{ success\(\) && inputs\.custody_mode == 'encrypted-custody-only' && inputs\.product_candidate == true && github\.event_name == 'workflow_dispatch'[^\n]+github\.actor == 'LiuChang0225' && github\.triggering_actor == 'LiuChang0225' && github\.ref == 'refs\/heads\/feat\/g-rc5-canonical-product-candidate-custody' && inputs\.expected_commit == github\.sha/g)||[]).length,2)
 assert.match(after[1],/--prepare[\s\S]*GH_TOKEN: \$\{\{ github\.token \}\}[\s\S]*--upload/)
 assert.equal((shared.match(/GH_TOKEN:/g)||[]).length,1)
 const preflight=shared.split('      - name: Custody-only focused source and wrapper preflight (before full source build)')[1].split('      - name: Native publication diagnostics')[0]
 assert.match(preflight,/if: \$\{\{ inputs\.custody_mode == 'encrypted-custody-only' && inputs\.product_candidate == true \}\}/)
 assert.match(preflight,/--test qualification\/windows-rc3\/community-encrypted-custody\.test\.mjs[\s\S]*LASTEXITCODE[\s\S]*community-custody-archive\.test\.py[\s\S]*LASTEXITCODE/)
 assert.match(preflight,/Get-AuthenticodeSignature -LiteralPath \$env:PAIR_OFFICIAL_NODE_EXE[\s\S]*licenseSha256=\(Get-FileHash -LiteralPath \(Join-Path \$env:PAIR_OFFICIAL_NODE 'LICENSE'\)[\s\S]*verifyCanonicalCustodyNodeInput\(process\.argv\[1\],process\.argv\[2\]\)[\s\S]*PAIR_CUSTODY_NODE_PREFLIGHT=failed[\s\S]*LASTEXITCODE/)
 assert.doesNotMatch(preflight,/GH_TOKEN|GITHUB_TOKEN|github\.token|secrets:|^\s*env:/m)
 assert(shared.indexOf('Custody-only focused source and wrapper preflight')<shared.indexOf('scripts/pair-web-rc3.mjs prepare --canonical-source-only'))
 assert.match(shared,/git -c credential\.helper= -c http\.extraHeader= fetch --no-tags origin \$env:EXPECTED_COMMIT/)
 assert.match(shared,/python-version: '3\.12\.10'\n          token: ''/)
})


// Read the exact workflow conditions, not a duplicate production helper. The
// fixtures use typed dispatch booleans and distinct identities; this bounded
// local evaluation is not proof of GitHub's hosted expression engine.
import {runInNewContext} from 'node:vm'
test('active workflow dispatch selects exactly one job; every wrong owner/ref/source/mode is denied before privileged native work',()=>{
 const caller=readFileSync(new URL('../../.github/workflows/pair-win-canonical-ntfs-qualification.yml',import.meta.url),'utf8')
 const [ordinary,custody]=caller.split('  canonical-native-custody:\n')
 assert(ordinary&&custody)
 assert.match(ordinary,/custody_mode:\n        description: [^\n]+\n        type: choice\n        options:\n          - none\n          - encrypted-custody-only\n        default: none\n        required: false/)
 const ordinaryCondition=ordinary.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1]
 const custodyCondition=custody.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1]
 assert.equal(ordinaryCondition,"github.repository == 'LiuChang0225/PAIR-Community' && github.event.repository.private == false && ((github.event_name == 'workflow_dispatch' && inputs.custody_mode == 'none') || (github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.base.ref == 'main'))")
 assert.equal(custodyCondition,"github.repository == 'LiuChang0225/PAIR-Community' && github.event.repository.private == false && github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/feat/g-rc5-canonical-product-candidate-custody' && github.actor == 'LiuChang0225' && github.triggering_actor == 'LiuChang0225' && inputs.custody_mode == 'encrypted-custody-only' && inputs.product_candidate == true && inputs.expected_commit == github.sha")
 const github={repository:target.repo,event:{repository:{private:false},pull_request:{head:{repo:{full_name:target.repo}},base:{ref:'main'}}},event_name:'workflow_dispatch',ref:'refs/heads/feat/g-rc5-canonical-product-candidate-custody',actor:'LiuChang0225',triggering_actor:'LiuChang0225',sha:source}
 const inputs={custody_mode:'encrypted-custody-only',product_candidate:true,expected_commit:source}
 const classify=(g=github,i=inputs)=>[ordinaryCondition,custodyCondition].map(expr=>Boolean(runInNewContext(expr.replaceAll('==','==='),{github:g,inputs:i},{timeout:100,contextCodeGeneration:{strings:false,wasm:false}})))
 assert.deepEqual(classify(),[false,true])
 for(const product_candidate of [false,true]){
  assert.deepEqual(classify(github,{...inputs,custody_mode:'none',product_candidate}),[true,false])
  assert.deepEqual(classify({...github,event_name:'pull_request',actor:'other'},{custody_mode:undefined,product_candidate:undefined,expected_commit:undefined}),[true,false])
 }
 for(const patch of [{actor:'other'},{triggering_actor:'other'},{ref:'refs/heads/main'},{ref:'refs/heads/feat/g-canonical-product-candidate-custody'},{sha:'c'.repeat(40)},{repository:'foreign/repo'},{event:{...github.event,repository:{private:true}}},{event_name:'schedule'},{event_name:'push'}])assert.deepEqual(classify({...github,...patch}),[false,false],JSON.stringify(patch))
 for(const patch of [{custody_mode:'foreign'},{custody_mode:undefined},{product_candidate:false},{product_candidate:undefined},{expected_commit:'d'.repeat(40)},{expected_commit:undefined}])assert.deepEqual(classify(github,{...inputs,...patch}),[false,false],JSON.stringify(patch))
 assert.deepEqual(classify({...github,event_name:'pull_request'},{...inputs,custody_mode:'encrypted-custody-only'}),[true,false])
 assert.deepEqual(classify({...github,event_name:'pull_request',event:{...github.event,pull_request:{head:{repo:{full_name:'foreign/fork'}},base:{ref:'main'}}}},{}),[false,false])
 assert.deepEqual(classify({...github,event_name:'pull_request',event:{...github.event,pull_request:{...github.event.pull_request,base:{ref:'other'}}}},{}),[false,false])
})


import {bundledNode,validateNodeProof} from '../../distribution/windows/pair-carrier.mjs'
import {verifyCanonicalCustodyNodeProof,verifyCanonicalCustodyNodeInput,readCanonicalCustodyRoster} from './community-canonical-custody.mjs'
import {custodyPreparationFailure} from './community-encrypted-custody.mjs'
test('custody Node readback accepts the one authoritative carrier proof and rejects truncated digest and wrong physical facts',async()=>{
 const proof={schema:1,...Object.fromEntries(['version','platform','arch','source','archiveSha256','nodeSha256','licenseSha256'].map(key=>[key,bundledNode[key]])),authenticode:{status:'Valid',subject:'CN=OpenJS Foundation',issuer:'Synthetic issuer fixture',thumbprint:'387DC5A15A4B785E506DF9870ED4590FD794F267'}}
 const files={'node.exe':{bytes:bundledNode.nodeBytes,sha256:bundledNode.nodeSha256},'NODE-LICENSE.txt':{bytes:bundledNode.licenseBytes,sha256:bundledNode.licenseSha256}}
 // This is a descriptor fixture using the actual one authority; no Windows
 // signature observation or real binary is claimed by this test.
 validateNodeProof(proof)
 assert.equal(proof.licenseSha256.length,64)
 assert.doesNotThrow(()=>verifyCanonicalCustodyNodeProof(proof,files))
 const truncated='ed34dd8e3f0a78dbaf00d0444ce2e17880455f70370f8e9'
 assert.throws(()=>verifyCanonicalCustodyNodeProof({...proof,licenseSha256:truncated},files))
 for(const key of ['node.exe','NODE-LICENSE.txt']){
  assert.throws(()=>verifyCanonicalCustodyNodeProof(proof,{...files,[key]:{...files[key],bytes:files[key].bytes-1}}))
  assert.throws(()=>verifyCanonicalCustodyNodeProof(proof,{...files,[key]:{...files[key],sha256:'a'.repeat(64)}}))
  const missing={...files};delete missing[key]
  assert.throws(()=>verifyCanonicalCustodyNodeProof(proof,missing))
 }
 assert.throws(()=>verifyCanonicalCustodyNodeProof({...proof,authenticode:{...proof.authenticode,status:'NotSigned'}},files))
 const {mkdtemp,realpath,writeFile,rm}=await import('node:fs/promises')
 const {tmpdir}=await import('node:os'),{join}=await import('node:path')
 const parent=process.platform==='win32'&&process.env.GITHUB_ACTIONS==='true'?process.env.PAIR_CI_ROOT:tmpdir()
 if(process.platform==='win32'&&process.env.GITHUB_ACTIONS==='true')assert.equal(parent,'C:\\PAIR-QA')
 const scratch=await realpath(await mkdtemp(join(await realpath(parent),'pair-custody-node-')))
 try{
  const proofPath=join(scratch,'proof.json')
  await writeFile(proofPath,JSON.stringify(proof))
  await writeFile(join(scratch,'node.exe'),'fake node bytes')
  await writeFile(join(scratch,'LICENSE'),'fake license bytes')
  await assert.rejects(verifyCanonicalCustodyNodeInput(scratch,proofPath))
 }finally{await rm(scratch,{recursive:true,force:true})}
})
test('actual fixed custody roster reader hashes only its fifteen physical files and refuses a missing or linked member',async()=>{
 const {mkdtemp,realpath,mkdir,writeFile,unlink,link,rm}=await import('node:fs/promises')
 const {tmpdir}=await import('node:os'),{join,dirname}=await import('node:path')
 const parent=process.platform==='win32'&&process.env.GITHUB_ACTIONS==='true'?process.env.PAIR_CI_ROOT:tmpdir()
 if(process.platform==='win32'&&process.env.GITHUB_ACTIONS==='true')assert.equal(parent,'C:\\PAIR-QA')
 const root=await realpath(await mkdtemp(join(await realpath(parent),'pair-custody-roster-')))
 try{
  const expected={}
  for(const n of canonicalReceiptFiles){
   const path=join(root,n),bytes=Buffer.from('synthetic:'+n)
   await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes)
   expected[n]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
  }
  await writeFile(join(root,'unrelated-scratch.txt'),'not a custody member')
  assert.deepEqual(await readCanonicalCustodyRoster(root),expected)
  const member=join(root,'gr/native-lifecycle.json'),extra=join(root,'unrelated-scratch.txt')
  await unlink(member);await assert.rejects(readCanonicalCustodyRoster(root))
  await link(extra,member);await assert.rejects(readCanonicalCustodyRoster(root))
 }finally{await rm(root,{recursive:true,force:true})}
})
test('preparation diagnostic emits only fixed safe stage codes, never raw errors or paths',()=>{
 for(const stage of ['authorize','native-root','before-node-proof','before-source-receipt','after-node-proof','after-compare','roster','age','zip-wrapper','encrypt','ciphertext']){
  assert.equal(custodyPreparationFailure(stage),'Encrypted custody gate failed. Stage='+stage+'. No release approval.')
 }
 for(const raw of [new Error('private data'),'C:\\private\\profile','raw token=SECRET','before-node-proof\nextra'])assert.throws(()=>custodyPreparationFailure(raw))
})

import {afterVerifiedCustodyTransfer} from './community-encrypted-custody.mjs'
test('actual transfer admission invokes no network callback on failed readback, stale native result, mismatched outer/receipt/audit, wrong actor or ordinary mode',async()=>{
 const plan=custodyPlan(canonicalIdentity,canonicalFacts,canonicalMembers,hash,true)
 const cipher={bytes:12,sha256:hash},meta=custodyTransport(canonicalIdentity,plan,cipher)
 const baseline={facts:canonicalFacts,members:canonicalMembers,recipientSha256:hash,cipher,meta}
 let calls=0,reads=0
 const transfer=(safe,admitted)=>{calls++;assert.deepEqual(safe,meta);assert.deepEqual(admitted,canonicalIdentity);return 'synthetic-admitted'}
 const check=async(nextEnv,readback)=>{const before=calls;await assert.rejects(afterVerifiedCustodyTransfer(nextEnv,true,readback,transfer));assert.equal(calls,before)}
 const fixture=patch=>()=>{reads++;return Promise.resolve({...baseline,...patch})}
 assert.equal(await afterVerifiedCustodyTransfer(canonicalEnv,true,fixture({}),transfer),'synthetic-admitted')
 assert.equal(calls,1);assert.equal(reads,1)
 for(const patch of [{GITHUB_REF:target.ref},{GITHUB_ACTOR:'unapproved'},{GITHUB_TRIGGERING_ACTOR:'unapproved'},{PAIR_CUSTODY_MODE:'none'},{PAIR_G_PRODUCT_CANDIDATE:'0'},{PAIR_CUSTODY_SOURCE:'a'.repeat(39)+'0'},{GITHUB_EVENT_NAME:'pull_request'}]){
  const before=reads;await check({...canonicalEnv,...patch},fixture({}));assert.equal(reads,before)
 }
 for(const reason of ['failed G lifecycle','missing native receipt','missing final audit','missing original outer','changed source or actual original bytes']){
  await check(canonicalEnv,async()=>{reads++;throw Error(reason)})
 }
 for(const modified of [
  {facts:{...canonicalFacts,nativeChecks:canonicalFacts.nativeChecks.slice(0,-1)}},
  {facts:{...canonicalFacts,outerSha256:'0'.repeat(64)}},
  {facts:{...canonicalFacts,manifestSha256:'0'.repeat(64)}},
  {facts:{...canonicalFacts,auditSha256:'0'.repeat(64)}},
  {facts:{...canonicalFacts,source:'0'.repeat(40)}},
  {facts:{...canonicalFacts,nativeReceiptSha256:'0'.repeat(64)}},
  {facts:{...canonicalFacts,sourceBuildSha256:'0'.repeat(64)}},
  {facts:{...canonicalFacts,review:'failed'}},
  {facts:{...canonicalFacts,noticeProvenance:{...canonicalFacts.noticeProvenance,verifiedAssemblyManifestSha256:'0'.repeat(64)}}},
  {members:{...canonicalMembers,'gr/native-lifecycle.json':{bytes:2,sha256:hash}}},
  {recipientSha256:'0'.repeat(64)}, {cipher:{...cipher,sha256:'0'.repeat(64)}},
  {meta:{...meta,custodyMemberSetSha256:'0'.repeat(64)}}
 ])await check(canonicalEnv,fixture(modified))
 assert.equal(calls,1,'only the synthetic successful control can invoke the fake network callback')
})

import {custodyMemberSetSha256} from './community-encrypted-custody.mjs'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
test('canonical member-set digest matches independently read actual synthetic Python custody ZIP despite object-key reorder',()=>{
 const work=realpathSync(mkdtempSync(join(tmpdir(),'pair-custody-members-'))),root=join(work,'root'),planPath=join(work,'plan.json'),archive=join(work,'custody.zip')
 const python=process.env.PAIR_RC3_PACK_PYTHON||(process.platform==='win32'?'python':'python3')
 try{
  mkdirSync(root);const rows={}
  // Deliberate reverse insertion order; Python writes the encrypted manifest
  // wrapper metadata with sorted keys. Only tiny synthetic fixture bytes.
  for(const n of [...canonicalReceiptFiles].reverse()){
   const path=join(root,n),bytes=Buffer.from('synthetic qualification fixture '+n)
   mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes,{flag:'wx'})
   rows[n]={sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length}
  }
  writeFileSync(planPath,JSON.stringify({members:rows}),{flag:'wx'})
  const expected=custodyMemberSetSha256(rows)
  assert.equal(custodyMemberSetSha256(Object.fromEntries(Object.entries(rows).reverse())),expected)
  execFileSync(python,['-B',fileURLToPath(new URL('./community-custody-archive.py',import.meta.url)),'pack',root,planPath,archive],{stdio:['ignore','pipe','pipe'],windowsHide:true})
  const observed=execFileSync(python,['-B','-c',`
import hashlib,json,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
 rows=json.loads(z.read('custody-manifest.json'))['members']
 assert len(rows)==15
 tuples=[[name,rows[name]['bytes'],rows[name]['sha256']] for name in sorted(rows)]
 print(hashlib.sha256(json.dumps(tuples,separators=(',',':'),ensure_ascii=False).encode('utf8')).hexdigest())
`,archive],{encoding:'utf8',windowsHide:true}).trim()
  assert.equal(observed,expected)
  assert.notEqual(custodyMemberSetSha256({...rows,'w0-stage.json':{...rows['w0-stage.json'],bytes:rows['w0-stage.json'].bytes+1}}),expected)
 }finally{rmSync(work,{recursive:true,force:true})}
})
