// Owner-dispatched ciphertext custody only. Not an update or a release approval.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {lstat,realpath,readFile,writeFile,mkdir,unlink,open} from 'node:fs/promises'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {verifiedCustodyFacts,noticeMembers,target} from './community-fresh-receipt.mjs'
import {canonicalCustodyTarget,canonicalReceiptFiles,requireCanonicalCustodyResult,verifiedCanonicalCustodyFacts,readCanonicalCustodyRoster,canonicalCustodyReadbackStages} from './community-canonical-custody.mjs'
const here=dirname(fileURLToPath(import.meta.url))
const hex=(n,l=64)=>typeof n==='string'&&n.length===l&&/^[0-9a-f]+$/.test(n)
const max=2**31-1
const asset='PAIR-Community-custody.zip.age'
const sha=b=>createHash('sha256').update(b).digest('hex')
export const receiptFiles=Object.freeze([
 target.name,'official-node-proof.json',
 ...['w0-stage','w0-authenticode','build-receipt','source-identity','community-binary-inventory','runtime-manifest','runtime-sbom','runtime-admission','delivery-receipt','native-observer-fixture','relocated-python-authenticode','native-lifecycle','final-byte-audit'].map(n=>'receipts/'+n+'.json'),
 ...noticeMembers.map(n=>'receipts/notice-members/'+n.slice('release-info/'.length))
])
export function authorized(env,canonical=false){
 const t=canonical?canonicalCustodyTarget:target
 if(canonical){assert.equal(env.PAIR_CUSTODY_PROFILE,'canonical-six-component-v2');assert.equal(env.PAIR_G_PRODUCT_CANDIDATE,'1');assert.equal(env.RUNNER_ENVIRONMENT,'github-hosted');assert.equal(env.REPOSITORY_PRIVATE,'false');assert.equal(env.PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE,undefined)}
 else assert.equal(env.PAIR_CUSTODY_PROFILE,undefined)
 for(const [key,value] of Object.entries({GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:t.repo,GITHUB_REF:t.ref,GITHUB_ACTOR:'LiuChang0225',GITHUB_TRIGGERING_ACTOR:'LiuChang0225',PAIR_CUSTODY_MODE:'encrypted-custody-only'}))assert.equal(env[key],value)
 assert(hex(env.GITHUB_SHA,40)&&env.GITHUB_SHA===env.PAIR_CUSTODY_SOURCE&&env.GITHUB_SHA===env.PAIR_SOURCE_SHA)
 assert(/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID)&&/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ATTEMPT))
 return Object.freeze({source:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT})
}
export function custodyPlan(identity,facts,members,recipientSha256,canonical=false){
 const names=canonical?canonicalReceiptFiles:receiptFiles,t=canonical?canonicalCustodyTarget:target
 if(canonical){
  requireCanonicalCustodyResult(facts)
  assert.deepEqual(members,facts.records)
  assert.equal(members['g/pair-runtime-prototype.json'].sha256,facts.manifestSha256)
  assert.equal(members['b/pair-source-build.json'].sha256,facts.sourceBuildSha256)
  assert.equal(members['ntfs/canonical-windows-source-candidate.json'].sha256,facts.nativeReceiptSha256)
  assert(hex(facts.sourceBuildSha256)&&hex(facts.nativeReceiptSha256))
 }
 assert.equal(facts.source,identity.source);assert.equal(facts.run,identity.run);assert.equal(facts.attempt,identity.attempt)
 for(const key of ['publicTransportAuthorized','redistributionAuthorized','releaseQualified'])assert.equal(facts[key],false)
 assert.equal(facts.sourceAndTermsReviewOutstanding,true);assert.equal(facts.nonFileArchiveMetadataReviewOutstanding,true)
 assert.deepEqual(Object.keys(members).sort(),[...names].sort())
 for(const row of Object.values(members))assert(Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<max&&hex(row.sha256))
 assert.deepEqual(members[t.name],{bytes:facts.outerBytes,sha256:facts.outerSha256})
 assert.equal(members[canonical?'gr/final-byte-audit.json':'receipts/final-byte-audit.json'].sha256,facts.auditSha256)
 if(!canonical)assert.equal(members['receipts/runtime-manifest.json'].sha256,facts.manifestSha256)
 assert(hex(recipientSha256))
 return {schema:canonical?'pair-community-canonical-encrypted-custody/v2':'pair-community-encrypted-custody/v1',...identity,recipientSha256,
  ...(canonical?{profileSchema:2,sourceTree:facts.sourceTree,innerSha256:facts.innerSha256,manifestSha256:facts.manifestSha256,verifiedAssemblyManifestSha256:facts.noticeProvenance.verifiedAssemblyManifestSha256,sourceBuildSha256:facts.sourceBuildSha256,nativeReceiptSha256:facts.nativeReceiptSha256,noticeProvenanceSha256:facts.noticeProvenance.provenanceSha256,seedPackages:facts.seedPackages,acceptedUpdateQualification:facts.acceptedUpdateQualification}:{}),
  custodyOnly:true,ciphertextTransportAuthorized:true,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false,
  sourceAndTermsReviewOutstanding:true,nonFileArchiveMetadataReviewOutstanding:true,outerSha256:facts.outerSha256,auditSha256:facts.auditSha256,members}
}
async function fileFacts(path){
 const s=await lstat(path)
 assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&await realpath(path)===path)
 const h=createHash('sha256');let bytes=0
 for await(const chunk of createReadStream(path)){bytes+=chunk.length;assert(bytes<max);h.update(chunk)}
 assert(bytes===s.size&&bytes>0)
 return {bytes,sha256:h.digest('hex')}
}
async function ciphertextFacts(path){
 const handle=await open(path,'r')
 try {
  const header=Buffer.alloc(4096),{bytesRead}=await handle.read(header,0,header.length,0)
  const prefix=header.subarray(0,bytesRead).toString('latin1')
  assert(prefix.startsWith('age-encryption.org/v1\n')&&/\n-> mlkem768x25519 /u.test(prefix),'expected official native PQ age ciphertext')
 }finally{await handle.close()}
 return fileFacts(path)
}
function run(exe,args,env=process.env){return execFileSync(exe,args,{env,windowsHide:true,stdio:['ignore','pipe','pipe'],maxBuffer:4*1024*1024})}
// Stable across JavaScript insertion order and the Python ZIP manifest's
// sorted JSON object keys; every name, byte count and member digest is bound.
export const custodyMemberSetSha256=members=>sha(Buffer.from(JSON.stringify(Object.keys(members).sort().map(n=>[n,members[n].bytes,members[n].sha256]))))
export const custodyTransport=(identity,plan,cipher)=>({schema:plan.profileSchema===2?'pair-community-canonical-custody-transport/v2':'pair-community-custody-transport/v1',...identity,recipientSha256:plan.recipientSha256,
 ...(plan.profileSchema===2?{profileSchema:2,custodyMemberSetSha256:custodyMemberSetSha256(plan.members),sourceTree:plan.sourceTree,innerSha256:plan.innerSha256,manifestSha256:plan.manifestSha256,verifiedAssemblyManifestSha256:plan.verifiedAssemblyManifestSha256,sourceBuildSha256:plan.sourceBuildSha256,nativeReceiptSha256:plan.nativeReceiptSha256,noticeProvenanceSha256:plan.noticeProvenanceSha256}:{}),
 asset,bytes:cipher.bytes,sha256:cipher.sha256,outerSha256:plan.outerSha256,auditSha256:plan.auditSha256,
 custodyOnly:true,ciphertextTransportAuthorized:true,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false})
// Diagnostic vocabulary is closed and contains no paths, error messages,
// tokens, hashes or arbitrary operator values. Only preparation reports it.
const preparationStages=new Set(['authorize','native-root','token-free','recipient','roster','plan','output','age','zip-wrapper','after-compare','roster-after','encrypt','cleanup','ciphertext',...['before','after'].flatMap(phase=>canonicalCustodyReadbackStages.map(stage=>phase+'-'+stage))])
export function custodyPreparationFailure(stage){
 assert(preparationStages.has(stage))
 return 'Encrypted custody gate failed. Stage='+stage+'. No release approval.'
}
let preparationStage='authorize'
const canonicalPreparation=()=>process.env.PAIR_CUSTODY_PROFILE==='canonical-six-component-v2'&&process.argv.length===3&&process.argv[2]==='--prepare'
const markPreparation=stage=>{assert(preparationStages.has(stage));preparationStage=stage}
async function prepare(root,identity,canonical){
 const mark=canonical?markPreparation:()=>{}
 const verify=canonical?verifiedCanonicalCustodyFacts:verifiedCustodyFacts,names=canonical?canonicalReceiptFiles:receiptFiles
 mark('token-free')
 assert(!process.env.GH_TOKEN&&!process.env.GITHUB_TOKEN,'no GitHub token during preparation')
 const readback=phase=>canonical?verify(root,process.env,stage=>mark(phase+'-'+stage)):verify(root)
 const facts=await readback('before')
 mark('recipient')
 const recipient=join(here,'community-custody-recipient.txt'),recipientBytes=await readFile(recipient)
 assert(/^age1pq1[a-z0-9]+\n$/.test(recipientBytes.toString('ascii')),'expected one native post-quantum age recipient')
 mark('roster')
 const members=canonical?await readCanonicalCustodyRoster(root):{}
 if(!canonical)for(const name of names)members[name]=await fileFacts(join(root,name))
 mark('plan')
 const plan=custodyPlan(identity,facts,members,sha(recipientBytes),canonical)
 mark('output')
 const out=join(root,'encrypted-custody');await mkdir(out,{recursive:false})
 const planPath=join(out,'plan.json'),plain=join(out,'custody-local.zip'),cipher=join(out,asset)
 mark('age')
 const age=join(root,'custody-age','age','age.exe')
 const agePin=JSON.parse(await readFile(join(here,'community-custody-age-lock.json'),'utf8'))
 assert.equal(plan.recipientSha256,agePin.recipientSha256)
 assert.deepEqual(await fileFacts(age),agePin.windows.executable)
 assert.equal(run(age,['--version']).toString().trim(),agePin.version)
 try{
  mark('zip-wrapper')
  await writeFile(planPath,JSON.stringify(plan)+'\n',{flag:'wx'})
  run(process.env.PAIR_RC3_PACK_PYTHON,[join(here,'community-custody-archive.py'),'pack',root,planPath,plain])
  // Recheck actual same-run evidence and each exact file after wrapper packing.
  const rechecked=await readback('after');mark('after-compare');assert.deepEqual(rechecked,facts)
  mark('roster-after')
  if(canonical)assert.deepEqual(await readCanonicalCustodyRoster(root),members)
  else for(const name of names)assert.deepEqual(await fileFacts(join(root,name)),members[name])
  mark('encrypt')
  run(age,['--encrypt','-R',recipient,'-o',cipher,plain])
 }finally{
  for(const path of [plain,planPath])try{await unlink(path)}catch(error){if(error.code!=='ENOENT'){mark('cleanup');throw error}}
 }
 mark('ciphertext')
 const meta=custodyTransport(identity,plan,await ciphertextFacts(cipher))
 await writeFile(join(out,'transport.json'),JSON.stringify(meta)+'\n',{flag:'wx'})
 console.log(JSON.stringify(meta))
}
// One fail-closed admission immediately before the only network effect.
// Production supplies physical same-run readback; tests can reject synthetic
// records without ever starting gh, opening actual artifacts or using a token.
export async function afterVerifiedCustodyTransfer(env,canonical,readback,transfer){
 const identity=authorized(env,canonical)
 const {facts,members,recipientSha256,cipher,meta}=await readback()
 const plan=custodyPlan(identity,facts,members,recipientSha256,canonical)
 const safe=custodyTransport(identity,plan,cipher)
 assert(hex(cipher.sha256)&&Number.isSafeInteger(cipher.bytes)&&cipher.bytes>0&&cipher.bytes<max)
 assert.deepEqual(meta,safe)
 return transfer(safe,identity)
}
async function upload(root,identity,canonical){
 // Only the final network calls receive the existing job token. In
 // particular rechecking native/source evidence must never pass it to git,
 // Python, or other locally executed source tools.
 const token=process.env.GH_TOKEN;assert(token&&!process.env.GITHUB_TOKEN);delete process.env.GH_TOKEN
 const verify=canonical?verifiedCanonicalCustodyFacts:verifiedCustodyFacts,names=canonical?canonicalReceiptFiles:receiptFiles
 const out=join(root,'encrypted-custody'),cipher=join(out,asset)
 return afterVerifiedCustodyTransfer(process.env,canonical,async()=>{
  const metaPath=join(out,'transport.json'),metaBefore=await fileFacts(metaPath),meta=JSON.parse(await readFile(metaPath,'utf8'))
  assert.deepEqual(await fileFacts(metaPath),metaBefore)
  const facts=await verify(root),members={}
  for(const n of names)members[n]=await fileFacts(join(root,n))
  const recipientSha256=sha(await readFile(join(here,'community-custody-recipient.txt')))
  const agePin=JSON.parse(await readFile(join(here,'community-custody-age-lock.json'),'utf8'))
  assert.equal(recipientSha256,agePin.recipientSha256)
  return {facts,members,recipientSha256,cipher:await ciphertextFacts(cipher),meta}
 },(safe,admitted)=>{
 assert.deepEqual(identity,admitted)
 const networkEnv={...process.env,GH_TOKEN:token}
 const tag='community-custody-'+identity.run+'-'+identity.attempt
 const notes=JSON.stringify(safe)
 const list=()=>JSON.parse(run('gh',['api','repos/'+target.repo+'/releases?per_page=100','--jq','[.[] | select(.tag_name == '+JSON.stringify(tag)+')]'],networkEnv).toString())
 assert.deepEqual(list(),[],'unique custody draft required')
 // Explicit unique draft release, fixed ciphertext asset only; no publish,
 // no plaintext receipts or build output. No token passed as argument.
 run('gh',['release','create',tag,cipher,'--repo',target.repo,'--target',identity.source,'--draft',
  '--title','Encrypted temporary custody (NOT A RELEASE)','--notes',notes],networkEnv)
 const candidates=list();assert.equal(candidates.length,1)
 const remote=candidates[0]
 assert.equal(remote.draft,true);assert.equal(remote.tag_name,tag);assert.equal(remote.target_commitish,identity.source)
 assert.equal(remote.assets.length,1)
 const row=remote.assets[0];assert.equal(row.name,asset);assert.equal(row.size,safe.bytes);assert.equal(row.digest,'sha256:'+safe.sha256)
 console.log(JSON.stringify({...safe,draftTag:tag,draft:true,ciphertextVerified:true}))
 })
}
async function main(){
 const canonical=process.env.PAIR_CUSTODY_PROFILE==='canonical-six-component-v2',identity=authorized(process.env,canonical)
 if(canonicalPreparation())markPreparation('native-root')
 assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
 const root=resolve(process.env.PAIR_CI_ROOT);assert(await realpath(root)===root)
 assert(process.argv.length===3&&['--prepare','--upload'].includes(process.argv[2]))
 if(process.argv[2]==='--prepare')await prepare(root,identity,canonical)
 else await upload(root,identity,canonical)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error(canonicalPreparation()?custodyPreparationFailure(preparationStage):'Encrypted custody gate failed. No release approval.');process.exitCode=1})
