// Owner-dispatched ciphertext custody only. Not an update or a release approval.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {lstat,realpath,readFile,writeFile,mkdir,unlink,open} from 'node:fs/promises'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {verifiedCustodyFacts,noticeMembers,target} from './community-fresh-receipt.mjs'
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
export function authorized(env){
 for(const [key,value] of Object.entries({GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:target.repo,GITHUB_REF:target.ref,GITHUB_ACTOR:'LiuChang0225',GITHUB_TRIGGERING_ACTOR:'LiuChang0225',PAIR_CUSTODY_MODE:'encrypted-custody-only'}))assert.equal(env[key],value)
 assert(hex(env.GITHUB_SHA,40)&&env.GITHUB_SHA===env.PAIR_CUSTODY_SOURCE&&env.GITHUB_SHA===env.PAIR_SOURCE_SHA)
 assert(/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID)&&/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ATTEMPT))
 return Object.freeze({source:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT})
}
export function custodyPlan(identity,facts,members,recipientSha256){
 assert.equal(facts.source,identity.source);assert.equal(facts.run,identity.run);assert.equal(facts.attempt,identity.attempt)
 for(const key of ['publicTransportAuthorized','redistributionAuthorized','releaseQualified'])assert.equal(facts[key],false)
 assert.equal(facts.sourceAndTermsReviewOutstanding,true);assert.equal(facts.nonFileArchiveMetadataReviewOutstanding,true)
 assert.deepEqual(Object.keys(members).sort(),[...receiptFiles].sort())
 for(const row of Object.values(members))assert(Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<max&&hex(row.sha256))
 assert.deepEqual(members[target.name],{bytes:facts.outerBytes,sha256:facts.outerSha256})
 assert.equal(members['receipts/final-byte-audit.json'].sha256,facts.auditSha256)
 assert.equal(members['receipts/runtime-manifest.json'].sha256,facts.manifestSha256)
 assert(hex(recipientSha256))
 return {schema:'pair-community-encrypted-custody/v1',...identity,recipientSha256,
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
const transport=(identity,plan,cipher)=>({schema:'pair-community-custody-transport/v1',...identity,recipientSha256:plan.recipientSha256,
 asset,bytes:cipher.bytes,sha256:cipher.sha256,outerSha256:plan.outerSha256,auditSha256:plan.auditSha256,
 custodyOnly:true,ciphertextTransportAuthorized:true,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false})
async function prepare(root,identity){
 assert(!process.env.GH_TOKEN&&!process.env.GITHUB_TOKEN,'no GitHub token during preparation')
 const facts=await verifiedCustodyFacts(root)
 const recipient=join(here,'community-custody-recipient.txt'),recipientBytes=await readFile(recipient)
 assert(/^age1pq1[a-z0-9]+\n$/.test(recipientBytes.toString('ascii')),'expected one native post-quantum age recipient')
 const members={}
 for(const name of receiptFiles)members[name]=await fileFacts(join(root,name))
 const plan=custodyPlan(identity,facts,members,sha(recipientBytes))
 const out=join(root,'encrypted-custody');await mkdir(out,{recursive:false})
 const planPath=join(out,'plan.json'),plain=join(out,'custody-local.zip'),cipher=join(out,asset)
 const age=join(root,'custody-age','age','age.exe')
 const agePin=JSON.parse(await readFile(join(here,'community-custody-age-lock.json'),'utf8'))
 assert.equal(plan.recipientSha256,agePin.recipientSha256)
 assert.deepEqual(await fileFacts(age),agePin.windows.executable)
 assert.equal(run(age,['--version']).toString().trim(),agePin.version)
 try{
  await writeFile(planPath,JSON.stringify(plan)+'\n',{flag:'wx'})
  run(process.env.PAIR_RC3_PACK_PYTHON,[join(here,'community-custody-archive.py'),'pack',root,planPath,plain])
  // Recheck actual same-run evidence and each exact file after wrapper packing.
  assert.deepEqual(await verifiedCustodyFacts(root),facts)
  for(const name of receiptFiles)assert.deepEqual(await fileFacts(join(root,name)),members[name])
  run(age,['--encrypt','-R',recipient,'-o',cipher,plain])
 }finally{
  for(const path of [plain,planPath])try{await unlink(path)}catch(error){if(error.code!=='ENOENT')throw error}
 }
 const meta=transport(identity,plan,await ciphertextFacts(cipher))
 await writeFile(join(out,'transport.json'),JSON.stringify(meta)+'\n',{flag:'wx'})
 console.log(JSON.stringify(meta))
}
async function upload(root,identity){
 assert(process.env.GH_TOKEN&&!process.env.GITHUB_TOKEN)
 const out=join(root,'encrypted-custody'),cipher=join(out,asset)
 const meta=JSON.parse(await readFile(join(out,'transport.json'),'utf8'))
 const facts=await verifiedCustodyFacts(root)
 const recipientSha256=sha(await readFile(join(here,'community-custody-recipient.txt')))
 const safe=transport(identity,{recipientSha256,outerSha256:facts.outerSha256,auditSha256:facts.auditSha256},await ciphertextFacts(cipher))
 assert.deepEqual(meta,safe)
 const tag='community-custody-'+identity.run+'-'+identity.attempt
 const notes=JSON.stringify(safe)
 const list=()=>JSON.parse(run('gh',['api','repos/'+target.repo+'/releases?per_page=100','--jq','[.[] | select(.tag_name == '+JSON.stringify(tag)+')]']).toString())
 assert.deepEqual(list(),[],'unique custody draft required')
 // Explicit unique draft release, fixed ciphertext asset only; no publish,
 // no plaintext receipts or build output. No token passed as argument.
 run('gh',['release','create',tag,cipher,'--repo',target.repo,'--target',identity.source,'--draft',
  '--title','Encrypted temporary custody (NOT A RELEASE)','--notes',notes])
 const candidates=list();assert.equal(candidates.length,1)
 const remote=candidates[0]
 assert.equal(remote.draft,true);assert.equal(remote.tag_name,tag);assert.equal(remote.target_commitish,identity.source)
 assert.equal(remote.assets.length,1)
 const row=remote.assets[0];assert.equal(row.name,asset);assert.equal(row.size,safe.bytes);assert.equal(row.digest,'sha256:'+safe.sha256)
 console.log(JSON.stringify({...safe,draftTag:tag,draft:true,ciphertextVerified:true}))
}
async function main(){
 const identity=authorized(process.env)
 assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
 const root=resolve(process.env.PAIR_CI_ROOT);assert(await realpath(root)===root)
 assert(process.argv.length===3&&['--prepare','--upload'].includes(process.argv[2]))
 if(process.argv[2]==='--prepare')await prepare(root,identity)
 else await upload(root,identity)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error('Encrypted custody gate failed. No release approval.');process.exitCode=1})
