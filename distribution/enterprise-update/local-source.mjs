/** M0b plugin-only, local publication/observation qualification. No native
 * install, updater activation, Graph/OneDrive client, key storage or network. */
import {createHash,randomUUID} from 'node:crypto'
import {constants,closeSync,fstatSync,fsyncSync,lstatSync,mkdirSync,openSync,readSync,readdirSync,realpathSync,renameSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {basename,dirname,isAbsolute,join,relative,sep} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {standardSeedOrder,modelsSeedOrder,verifyStandardSeedArchives,verifyStandardSeedCatalog} from '../../apps/pair-web/standard-profile-seeds.mjs'
import {standardArchiveMemberRosterBytes} from '../../apps/pair-web/standard-archive-roster.mjs'
import {authenticatePublisherPredecessor,observeUpdateChannel,planReleaseUpdate,isAnyMacSourceQualification,isCanonicalSixQualification,isOrdinaryCanonicalWindowsRoster,isCanonicalWindowsQualification,isCanonicalWindowsQualificationChangeSet} from './release-contract.mjs'

const META=1024*1024,SEAL=64*1024*1024,ARCHIVE=96*1024*1024
const sha=b=>createHash('sha256').update(b).digest('hex')
const fail=code=>{const e=Error(code);e.code=code;throw e}
const check=(x,code)=>{if(!x)fail(code)}
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const scopeKeys=['productId','channel','platform','arch']
const shape=x=>Object.fromEntries(scopeKeys.map(k=>[k,x[k]]))
const inside=(root,p)=>{const r=relative(root,p);return r!==''&&r!=='..'&&!r.startsWith('..'+sep)&&!isAbsolute(r)}
const stable=(a,b)=>['dev','ino','size','mtimeNs','ctimeNs','mode','nlink'].every(k=>a[k]===b[k])
function io(fn){try{return fn()}catch(e){if(typeof e?.code==='string'&&e.code.startsWith('PAIR_UPDATE_'))throw e;fail(e?.code==='ENOENT'?'PAIR_UPDATE_LOCAL_INCOMPLETE':'PAIR_UPDATE_LOCAL_IO')}}
function directory(p){return io(()=>{check(typeof p==='string'&&isAbsolute(p),'PAIR_UPDATE_LOCAL_PATH');const s=lstatSync(p);check(s.isDirectory()&&!s.isSymbolicLink()&&realpathSync(p)===p,'PAIR_UPDATE_LOCAL_PATH');return p})}
function safePath(root,rel){
 const pieces=typeof rel==='string'?rel.split('/'):[];check(pieces.length>0&&pieces.every(x=>/^[A-Za-z0-9_.-]{1,255}$/.test(x)&&x!=='.'&&x!=='..'&&!x.endsWith('.')),'PAIR_UPDATE_LOCAL_PATH')
 let p=directory(root);for(const part of pieces.slice(0,-1))p=directory(join(p,part));const target=join(p,pieces.at(-1));check(inside(root,target),'PAIR_UPDATE_LOCAL_PATH');return target
}
function physical(root,rel,resolvePath=safePath){const path=resolvePath(root,rel),s=io(()=>lstatSync(path,{bigint:true}));check(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1n&&io(()=>realpathSync(path))===path,'PAIR_UPDATE_LOCAL_PATH');return {path,s}}
function readPhysical(root,rel,limit,wanted,readMeter,resolvePath=safePath){
 const kind=typeof rel==='string'&&rel.endsWith('.tgz')?'archive':'metadata';readMeter?.(kind,'attempt',0)
 const {path,s}=physical(root,rel,resolvePath);check(s.size>=1n&&s.size<=BigInt(limit),'PAIR_UPDATE_LOCAL_PIN')
 if(wanted)check(Number(s.size)===wanted.bytes&&hex(wanted.sha256),'PAIR_UPDATE_LOCAL_PIN')
 let fd;try{
  fd=io(()=>openSync(path,constants.O_RDONLY|(process.platform==='win32'?0:(constants.O_NOFOLLOW??0))))
  check(stable(s,io(()=>fstatSync(fd,{bigint:true}))),'PAIR_UPDATE_LOCAL_PATH')
  // Fixed bounded buffer, do not let a modified file grow an unbounded read.
  const b=Buffer.alloc(Number(s.size));let offset=0
  // readFileSync on a single descriptor can allocate after growth; use fixed reads.
  while(offset<b.length){const n=readChunk(fd,b,offset,b.length-offset);check(n>0,'PAIR_UPDATE_LOCAL_PIN');offset+=n}
  const after=physical(root,rel,resolvePath);check(stable(s,io(()=>fstatSync(fd,{bigint:true})))&&stable(s,after.s),'PAIR_UPDATE_LOCAL_PATH')
  readMeter?.(kind,'read',b.length);if(wanted)check(sha(b)===wanted.sha256,'PAIR_UPDATE_LOCAL_PIN');return b
 }finally{if(fd!==undefined)closeSync(fd)}
}
// Node's ordinary bounded descriptor read. Never interpret/archive-extract the
// synchronized bytes as executable content. Physical admission on Windows
// (including cloud placeholder/reparse attributes) remains separate.
const readChunk=(fd,b,offset,length)=>io(()=>readSync(fd,b,offset,length,null))
function optional(root,rel,limit,readMeter){try{return readPhysical(root,rel,limit,undefined,readMeter)}catch(e){if(e.code==='PAIR_UPDATE_LOCAL_INCOMPLETE')return null;throw e}}
function mkdirOrdinary(root,rel){const p=safePath(root,rel);try{mkdirSync(p,{mode:0o700})}catch(e){if(e?.code!=='EEXIST')fail('PAIR_UPDATE_LOCAL_IO')}return directory(p)}
function parse(b,code){try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b))}catch{fail(code)}}
function rosterChecked(bytes,component){
 check(bytes.length===component.artifact.bytes&&sha(bytes)===component.artifact.sha256,'PAIR_UPDATE_LOCAL_PIN')
 let roster;try{roster=standardArchiveMemberRosterBytes({archiveBytes:bytes,expectedName:component.id,expectedVersion:component.version,expectedArchiveSha256:component.artifact.sha256})}catch{fail('PAIR_UPDATE_LOCAL_ROSTER')}
 check(sha(roster)===component.manifestSha256,'PAIR_UPDATE_LOCAL_ROSTER')
}
function catalogRows({catalogRoot,catalogManifestSha256,release,rostersOnly=false}){
 check(hex(catalogManifestSha256),'PAIR_UPDATE_CATALOG');const raw=readPhysical(catalogRoot,'pair-runtime-prototype.json',SEAL);check(sha(raw)===catalogManifestSha256,'PAIR_UPDATE_LOCAL_PIN')
 const m=parse(raw,'PAIR_UPDATE_CATALOG'),platform=isAnyMacSourceQualification(release)?'darwin-arm64':'win32-x64',schema=isCanonicalSixQualification(release)?2:1,order=schema===2?modelsSeedOrder:standardSeedOrder;check(m?.platform===platform.split('-')[0]&&m.arch===platform.split('-')[1]&&m.node==='24.22.3'&&typeof m.pair==='string'&&/^[a-f0-9]{40}$/.test(m.pair),'PAIR_UPDATE_CATALOG')
 if(isCanonicalWindowsQualification(release)){
  // Publisher reads the original sealed baseline, not a fabricated full
  // target runtime. All target component changes are a separate archive.
  check(m.schema===1&&m.kind==='PAIR-Web-Pi-runtime-prototype'&&m.platformScope==='win32-x64-canonical-standard-profile-candidate'&&m.releaseQualified===false&&m.pair===release.host.sourceRevision&&catalogManifestSha256===release.host.manifestSha256,'PAIR_UPDATE_CATALOG')
 }else if(schema===2)check(m.releaseQualified===false&&m.productionActivation===false,'PAIR_UPDATE_CATALOG')
 const c=m.profileStandardBundles;check(c?.schema===schema&&c.catalog==='pair-standard-seeds/catalog.json'&&hex(c.catalogSha256)&&Array.isArray(c.packages)&&c.packages.length===order.length,'PAIR_UPDATE_CATALOG')
 let verified;try{verified=(rostersOnly?verifyStandardSeedCatalog:verifyStandardSeedArchives)({runtimeRoot:catalogRoot,outerManifest:m,platform,schema})}catch{fail('PAIR_UPDATE_CATALOG')}
 check(verified.catalogSha256===c.catalogSha256&&Array.isArray(release.components)&&release.components.length===order.length,'PAIR_UPDATE_CATALOG')
 const byId=new Map(release.components.map(p=>[p.id,p]));check(byId.size===order.length,'PAIR_UPDATE_CATALOG')
 if(schema===2)check(isDeepStrictEqual(c.modelsPair,verified.modelsPair),'PAIR_UPDATE_CATALOG')
 for(const r of verified.packages){const p=byId.get(r.name),s=c.packages.find(x=>x?.name===r.name);check(p&&s&&['name','version','archive','bytes','sha256','memberRoster','memberRosterSha256','memberCount'].every(k=>s[k]===r[k])&&p.version===r.version&&p.artifact?.format==='cordis-tgz'&&p.artifact.sha256===r.sha256&&p.artifact.bytes===r.bytes&&p.manifestSha256===r.memberRosterSha256,'PAIR_UPDATE_CATALOG')}
 return verified
}
function signed(body,trust,signPayload){
 const payload=Buffer.from(JSON.stringify(body)),signature=signPayload(Buffer.from(payload));check(Buffer.isBuffer(signature)&&signature.length===64,'PAIR_UPDATE_SIGNATURE')
 return Buffer.from(JSON.stringify({keyId:sha(Buffer.from(trust.publisherSpki,'base64')),payload:payload.toString('base64'),signature:signature.toString('base64')}))
}
function sameChannel(root,expected){const present=optional(root,'channel.json',META);check(present?hex(expected)&&sha(present)===expected:expected===null,'PAIR_UPDATE_PUBLISH_CONFLICT');return present}
function publishBytes(root,rel,bytes,{mutable=false,expectedCurrent=null,readMeter}={}){
 const wanted={bytes:bytes.length,sha256:sha(bytes)},old=optional(root,rel,bytes.length> META?ARCHIVE:META,readMeter)
 if(!mutable&&old){check(old.length===wanted.bytes&&sha(old)===wanted.sha256,'PAIR_UPDATE_LOCAL_PIN');return}
 const dest=safePath(root,rel),parent=dirname(dest),tmp=join(parent,'.m0b-'+randomUUID()+'.partial');let fd,created=false
 try{
  fd=io(()=>openSync(tmp,'wx',0o600));created=true;io(()=>writeFileSync(fd,bytes));io(()=>fsyncSync(fd));closeSync(fd);fd=undefined
  if(mutable)sameChannel(root,expectedCurrent);else check(optional(root,rel,ARCHIVE,readMeter)===null,'PAIR_UPDATE_PUBLISH_CONFLICT')
  // Publisher is single writer under a local lock. No cross-device or sync
  // atomicity implied. If replacement fails, never unlink the old pointer.
  directory(parent);io(()=>renameSync(tmp,dest));created=false
  readPhysical(root,rel,bytes.length> META?ARCHIVE:META,wanted,readMeter)
 }finally{if(fd!==undefined)closeSync(fd);if(created){try{unlinkSync(tmp)}catch{}}}
}
/** Create an approved plugin-only signed release in an isolated, single-writer
 * publication directory. `catalogManifestSha256` and `release` must come from
 * the maintainer's independently approved sealed build/metadata, not user
 * provided paths or self-supplied trust. No signing key is created/stored here. */
export function publishLocalPluginRelease({publisherRoot,catalogRoot,catalogManifestSha256,release,trust,installed,highWater,nowMs,issuedAt,expiresAt,signPayload,expectedCurrentChannelSha256,canonicalWindowsTargetRoot}){
 directory(publisherRoot);directory(catalogRoot);check(publisherRoot!==catalogRoot&&!inside(publisherRoot,catalogRoot)&&!inside(catalogRoot,publisherRoot),'PAIR_UPDATE_LOCAL_PATH')
 check(release&&isDeepStrictEqual(release.host,installed?.host),'PAIR_UPDATE_HOST_ADMISSION_REQUIRED')
 const prior=sameChannel(publisherRoot,expectedCurrentChannelSha256),priorHigh=prior?authenticatePublisherPredecessor({channelEnvelope:prior,trust,installed,highWater,nowMs}).predecessorHighWater:highWater
 const canonicalWindows=isCanonicalWindowsQualification(trust)
 if(canonicalWindows){
  directory(canonicalWindowsTargetRoot)
  check(isCanonicalWindowsQualification(installed)&&isCanonicalWindowsQualification(release)&&![publisherRoot,catalogRoot].some(root=>root===canonicalWindowsTargetRoot||inside(root,canonicalWindowsTargetRoot)||inside(canonicalWindowsTargetRoot,root)),'PAIR_UPDATE_CATALOG')
 }else check(canonicalWindowsTargetRoot===undefined,'PAIR_UPDATE_CATALOG')
 const verified=catalogRows({catalogRoot,catalogManifestSha256,release:canonicalWindows?installed:release})
 const releaseEnvelope=signed(release,trust,signPayload),channelEnvelope=signed({schema:'pair-update-channel/v1',...shape(trust),sequence:release.sequence,issuedAt,expiresAt,release:{sha256:sha(releaseEnvelope),bytes:releaseEnvelope.length}},trust,signPayload)
 const plan=planReleaseUpdate({channelEnvelope,releaseEnvelope,trust,installed,highWater:priorHigh,nowMs});check(plan.kind==='plugin-update','PAIR_UPDATE_HOST_ADMISSION_REQUIRED')
 const rows=new Map(verified.packages.map(r=>[r.name,r])),objects=[]
 // Validate all changed archive bytes before the first write.
 const bytes=plan.downloads.map(p=>{const row=rows.get(p.id);check(row,'PAIR_UPDATE_CATALOG');const b=canonicalWindows
    ?readPhysical(canonicalWindowsTargetRoot,'pair-'+p.id.slice('@pair/'.length)+'-'+p.version+'.tgz',ARCHIVE,p.artifact)
    :readPhysical(catalogRoot,row.archive,ARCHIVE,p.artifact)
  rosterChecked(b,p);return {p,b}})
 const lock=safePath(publisherRoot,'.m0b-publish-lock');try{mkdirSync(lock,{mode:0o700})}catch(e){fail(e?.code==='EEXIST'?'PAIR_UPDATE_PUBLISH_CONFLICT':'PAIR_UPDATE_LOCAL_IO')}
 try{
  sameChannel(publisherRoot,expectedCurrentChannelSha256);mkdirOrdinary(publisherRoot,'objects');mkdirOrdinary(publisherRoot,'objects/sha256')
  for(const {p,b} of bytes){publishBytes(publisherRoot,p.objectPath,b);objects.push(p.objectPath)}
  const releaseObjectPath=`objects/sha256/${sha(releaseEnvelope)}.json`;publishBytes(publisherRoot,releaseObjectPath,releaseEnvelope);objects.push(releaseObjectPath)
  publishBytes(publisherRoot,'channel.json',channelEnvelope,{mutable:true,expectedCurrent:expectedCurrentChannelSha256})
  return {kind:plan.kind,releaseSha256:sha(releaseEnvelope),releaseBytes:releaseEnvelope.length,channelSha256:sha(channelEnvelope),channelBytes:channelEnvelope.length,objects,publishedLocalObjectsVerified:true,installAuthorized:false,activationAuthorized:false}
 }finally{rmdirSync(lock)}
}
/** First observation; caller durably records proposedHighWater in its own
 * approved state before requesting release/assets. No source writes. */
export function observeLocalPluginChannel({sourceRoot,trust,installed,highWater,nowMs}){
 const channelEnvelope=readPhysical(sourceRoot,'channel.json',META);return observeUpdateChannel({channelEnvelope,trust,installed,highWater,nowMs})
}
/** Local synchronized bytes proof for selected changed plugin archives. Source
 * may change after this receipt: native stage/admission must verify again.
 * Installed unchanged bytes, Windows path/hydration and activation are not
 * established by this read-only operation. */
function verifyLocalPluginObjectsInternal({sourceRoot,trust,installed,highWater,nowMs,readMeter},stage){
 const channelEnvelope=readPhysical(sourceRoot,'channel.json',META,undefined,readMeter),obs=observeUpdateChannel({channelEnvelope,trust,installed,highWater,nowMs})
 check(isDeepStrictEqual(obs.proposedHighWater,highWater),'PAIR_UPDATE_HIGHWATER_REQUIRED')
 const releaseEnvelope=readPhysical(sourceRoot,obs.releaseObjectPath,META,{bytes:obs.releaseBytes,sha256:obs.releaseSha256},readMeter)
 const plan=planReleaseUpdate({channelEnvelope,releaseEnvelope,trust,installed,highWater,nowMs}),order=isCanonicalSixQualification(trust)||isOrdinaryCanonicalWindowsRoster(installed)?modelsSeedOrder:standardSeedOrder;check(plan.kind==='plugin-update'&&plan.downloads.every(p=>order.includes(p.id)),'PAIR_UPDATE_HOST_ADMISSION_REQUIRED')
 check(installed.components.length===order.length&&order.every(id=>installed.components.some(p=>p.id===id)),'PAIR_UPDATE_CATALOG')
 const verifiedChanged=[];for(const p of plan.downloads){const b=readPhysical(sourceRoot,p.objectPath,ARCHIVE,p.artifact,readMeter);rosterChecked(b,p);if(stage)publishBytes(stage,p.objectPath,b,{readMeter});verifiedChanged.push(Object.freeze({id:p.id,version:p.version,bytes:b.length,artifactSha256:p.artifact.sha256,memberRosterSha256:p.manifestSha256}))}
 check(sha(readPhysical(sourceRoot,'channel.json',META,undefined,readMeter))===sha(channelEnvelope),'PAIR_UPDATE_LOCAL_PIN')
 if(stage){publishBytes(stage,obs.releaseObjectPath,releaseEnvelope,{readMeter});publishBytes(stage,'channel.json',channelEnvelope,{readMeter})}
 return Object.freeze({releaseSha256:plan.releaseSha256,source:plan.source,verifiedChanged:Object.freeze(verifiedChanged),changedArtifactBytesVerified:true,unchangedInstalledBytesVerified:false,nativeReady:false,installAuthorized:false,activationAuthorized:false})
}

export function verifyLocalPluginObjects(input){return verifyLocalPluginObjectsInternal(input)}

/** M1c staging qualification: caller owns an exclusive new empty local
 * generation directory, never a live profile or synchronized source.
 * Copy exactly the verified source bytes (no second source read of tgz),
 * channel last; the caller verifies the entire local stage again and makes
 * it durable before journal promotion. A failed partial stage remains inert.
 * No installer, profile mutation, package execution or activation. */
export function stageLocalPluginObjects(input,stageRoot){
 const sourceRoot=directory(input.sourceRoot),stage=directory(stageRoot)
 check(sourceRoot!==stage&&!inside(sourceRoot,stage)&&!inside(stage,sourceRoot)&&io(()=>readdirSync(stage)).length===0,'PAIR_UPDATE_LOCAL_PATH')
 mkdirOrdinary(stage,'objects');mkdirOrdinary(stage,'objects/sha256')
 return verifyLocalPluginObjectsInternal(input,stage)
}

// Shared bounded physical read for the private startup qualification. Not a
// permission, Windows path observer, or public plugin service.
export function readUpdatePhysical(root,rel,limit,wanted,readMeter){return readPhysical(root,rel,limit,wanted,readMeter)}
export {directory as updatePhysicalDirectory}

// KC creates these four literal leaf names in a new vault's bases directory.
// Only the disposable KB retained-byte witness uses this exact exception;
// the synchronized update source's generic safePath remains unchanged.
const kcStarterBaseLeaves=new Set(['Architecture Catalog.base','Customer & Entity Directory.base','Recently Touched.base','Sources & Synthesis.base'])
export function readQualificationKbSnapshotPhysical(root,leaf,limit){
 return readPhysical(root,leaf,limit,undefined,undefined,(dir,name)=>{
  if(basename(dir)!=='bases'||!kcStarterBaseLeaves.has(name))return safePath(dir,name)
  const path=join(directory(dir),name);check(inside(dir,path),'PAIR_UPDATE_LOCAL_PATH');return path
 })
}

// Candidate rows only. The stopped native owner and its terminal journal
// must separately prove which selected physical rows actually exist. This
// function grants no native readiness or permission to change the initial
// seed journal, host payload or another component.
// One selection for staging, native owner and cold re-observation. It is
// derived exclusively from the authenticated complete changed group.
export function canonicalWindowsQualificationRows(installed,verified){
 check(isCanonicalWindowsQualification(installed)&&isCanonicalWindowsQualificationChangeSet(verified?.verifiedChanged),'PAIR_UPDATE_COMPONENT_SET')
 const prior=installed.components.map(r=>Object.freeze({id:r.id,version:r.version,bytes:r.artifact.bytes,archiveSha256:r.artifact.sha256,memberRosterSha256:r.manifestSha256}))
 check(prior.length===modelsSeedOrder.length&&prior.every((row,i)=>row.id===modelsSeedOrder[i]),'PAIR_UPDATE_COMPONENT_SET')
 const changed=verified.verifiedChanged.map(next=>{
   check(next&&Object.keys(next).sort().join('|')==='artifactSha256|bytes|id|memberRosterSha256|version'&&hex(next.artifactSha256)&&hex(next.memberRosterSha256)&&Number.isSafeInteger(next.bytes)&&next.bytes>0&&next.bytes<=ARCHIVE,'PAIR_UPDATE_COMPONENT_SET')
   const previous=prior.find(row=>row.id===next.id);check(previous&&previous.version!==next.version&&previous.archiveSha256!==next.artifactSha256,'PAIR_UPDATE_COMPONENT_SET')
   return Object.freeze({id:next.id,version:next.version,bytes:next.bytes,archiveSha256:next.artifactSha256,memberRosterSha256:next.memberRosterSha256})
 })
 const target=prior.map(row=>changed.find(next=>next.id===row.id)??row)
 return Object.freeze({prior:Object.freeze(prior),target:Object.freeze(target),changed:Object.freeze(changed)})
}
export function verifyCanonicalWindowsSelectedCandidate(input){
 check(isCanonicalWindowsQualification(input?.trust)&&isCanonicalWindowsQualification(input?.installed),'PAIR_UPDATE_HOST_ADMISSION_REQUIRED')
 const verified=verifyLocalPluginObjects(input),{prior,target}=canonicalWindowsQualificationRows(input.installed,verified)
 return Object.freeze({kind:'pair-canonical-windows-signed-component-candidate',source:verified.source,releaseSha256:verified.releaseSha256,priorRows:prior,targetRows:target,installAuthorized:false,nativeReady:false})
}

// The sealed, unchanged host catalog is authoritative for all six baseline
// owner identities. Cold selection needs original catalog and roster pins,
// not a new whole-host archive read. This remains read-only metadata proof;
// the original Windows native observer must verify actual selected owners.
export function verifyCanonicalWindowsBaseline({catalogRoot,catalogManifestSha256,installed}){
 check(isCanonicalWindowsQualification(installed),'PAIR_UPDATE_HOST_ADMISSION_REQUIRED')
 return catalogRows({catalogRoot,catalogManifestSha256,release:installed,rostersOnly:true})
}
