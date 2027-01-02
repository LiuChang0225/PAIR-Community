/** M0 enterprise update planning: signed metadata only. No I/O, installation,
 * profile writes, key generation, download or production activation entry. */
import {createHash,createPublicKey,verify} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {modelsSeedOrder} from '../../apps/pair-web/standard-profile-seeds.mjs'

const LIMIT=1024*1024, PAYLOAD_LIMIT=256*1024, MAX_COMPONENTS=64
const sha=b=>createHash('sha256').update(b).digest('hex')
const fail=code=>{const e=Error(code);e.code=code;throw e}
const require=(condition,code='PAIR_UPDATE_SCHEMA')=>{if(!condition)fail(code)}
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype
const keys=(x,k,code='PAIR_UPDATE_SCHEMA')=>require(object(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v)),code)
const str=(s,re)=>typeof s==='string'&&re.test(s)
const digest=x=>str(x,/^[a-f0-9]{64}$/)
const source=x=>str(x,/^[a-f0-9]{40}$/)
const seq=x=>Number.isSafeInteger(x)&&x>=1
const label=x=>str(x,/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/)
const pluginId=x=>str(x,/^@pair\/[a-z][a-z0-9-]{0,63}$/)
const scopeFields=['productId','channel','platform','arch']
// Explicit development qualification only: no product ID/channel, Windows
// host, or real Mac delivery can use the source-fixture host artifact format.
export function isMacSourceQualification(x){return process.platform==='darwin'&&process.arch==='arm64'&&x?.productId==='pair-mac-qualification'&&x.channel==='m2b-native'&&x.platform==='darwin'&&x.arch==='arm64'}
// Distinct current six-component native source qualification; never a migration
// of the historical five-component source fixture or a production trust scope.
export function isCanonicalMacSourceQualification(x){return process.platform==='darwin'&&process.arch==='arm64'&&x?.productId==='pair-canonical-mac-qualification'&&x.channel==='canonical-native-source'&&x.platform==='darwin'&&x.arch==='arm64'}
export function isAnyMacSourceQualification(x){return isMacSourceQualification(x)||isCanonicalMacSourceQualification(x)}
// Pure signed metadata scope only. Native Win qualification/installation
// requires its independent sealed Carrier owner capability; these predicates
// never authorize platform access or any runtime action.
export function isCanonicalWindowsQualification(x){return x?.productId==='pair-canonical-windows-qualification'&&x.channel==='canonical-native-sealed'&&x.platform==='win32'&&x.arch==='x64'}
export function isCanonicalSixQualification(x){return isCanonicalMacSourceQualification(x)||isCanonicalWindowsQualification(x)}
// One legacy Meeting or this exact two-component compatibility qualification.
// This is intentionally not general component activation or product trust.
export function isCanonicalWindowsQualificationChangeSet(rows){
 if(!Array.isArray(rows))return false
 const ids=rows.map(row=>row?.id)
 return ids.length===1&&ids[0]==='@pair/meeting-notes'||ids.length===2&&ids[0]==='@pair/kb-lite'&&ids[1]==='@pair/meeting-notes'
}

const windowsScope=x=>x?.platform==='win32'&&x.arch==='x64'&&!['pair-mac-qualification','pair-canonical-mac-qualification','pair-canonical-windows-qualification'].includes(x.productId)&&!['m2b-native','canonical-native-source','canonical-native-sealed'].includes(x.channel)
// Recognize an already admitted ordinary Windows six-owner state. The
// caller must still supply independently trusted install and publisher state;
// these metadata predicates cannot confer native/production authority.
export function isOrdinaryCanonicalWindowsRoster(x){
 return windowsScope(x)&&Array.isArray(x.components)&&x.components.length===modelsSeedOrder.length&&x.components.every((row,i)=>row?.id===modelsSeedOrder[i])
}
function scoped(x,expected){require(scopeFields.every(k=>x[k]===expected[k]),'PAIR_UPDATE_SCOPE')}
function scope(x){return Object.fromEntries(scopeFields.map(k=>[k,x[k]]))}
function frozen(x){if(x&&typeof x==='object'){for(const v of Object.values(x))frozen(v);Object.freeze(x)}return x}
function json(bytes,max=LIMIT){
 require(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=max,'PAIR_UPDATE_PARSE')
 let value,compact;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));if(object(value))compact=Buffer.from(JSON.stringify(value))}catch{fail('PAIR_UPDATE_PARSE')}
 // Exact compact JSON serialization rejects duplicate keys, alternate numeric
 // or escape spellings and BOM/trailing data. Sign original bytes, never a
 // reserialization. This is the producer's compact-JSON contract, not JCS.
 require(compact?.equals(bytes),'PAIR_UPDATE_PARSE')
 return value
}
function b64(s,limit){
 require(typeof s==='string'&&s.length>0&&s.length<=4*Math.ceil(limit/3)&&s.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(s),'PAIR_UPDATE_PARSE')
 const b=Buffer.from(s,'base64');require(b.length<=limit&&b.toString('base64')===s,'PAIR_UPDATE_PARSE');return b
}
function pubkey(trust){
 keys(trust,[...scopeFields,'publisherSpki'],'PAIR_UPDATE_TRUST')
 require(label(trust.productId)&&label(trust.channel)&&(windowsScope(trust)||isAnyMacSourceQualification(trust)||isCanonicalWindowsQualification(trust)),'PAIR_UPDATE_TRUST')
 const spki=b64(trust.publisherSpki,256);let key
 try{key=createPublicKey({key:spki,format:'der',type:'spki'})}catch{fail('PAIR_UPDATE_TRUST')}
 require(key.type==='public'&&key.asymmetricKeyType==='ed25519'&&key.export({format:'der',type:'spki'}).equals(spki),'PAIR_UPDATE_TRUST')
 return {key,id:sha(spki)}
}
function envelope(bytes,publisher){
 const e=json(bytes);keys(e,['keyId','payload','signature'],'PAIR_UPDATE_PARSE')
 require(e.keyId===publisher.id,'PAIR_UPDATE_TRUST')
 const payload=b64(e.payload,PAYLOAD_LIMIT),sig=b64(e.signature,64)
 require(sig.length===64&&verify(null,payload,publisher.key,sig),'PAIR_UPDATE_SIGNATURE');return json(payload,PAYLOAD_LIMIT)
}
function version(s){
 require(typeof s==='string'&&s.length<=128)
 const m=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(s)
 require(m);const pre=m[4]?.split('.')??null
 require(!pre?.some(x=>/^0\d+$/.test(x)));return {main:m.slice(1,4).map(BigInt),pre}
}
function cmp(a,b){
 a=version(a);b=version(b)
 for(let i=0;i<3;i++)if(a.main[i]!==b.main[i])return a.main[i]>b.main[i]?1:-1
 if(a.pre===null||b.pre===null)return a.pre===b.pre?0:a.pre===null?1:-1
 for(let i=0;i<Math.min(a.pre.length,b.pre.length);i++){
  const x=a.pre[i],y=b.pre[i];if(x===y)continue
  const xn=/^\d+$/.test(x),yn=/^\d+$/.test(y)
  if(xn&&yn)return BigInt(x)>BigInt(y)?1:-1
  if(xn!==yn)return xn?-1:1
  return x>y?1:-1
 }
 return Math.sign(a.pre.length-b.pre.length)
}
function identity(x){version(x.version);require(source(x.sourceRevision)&&digest(x.manifestSha256))}
function artifact(a,format){keys(a,['sha256','bytes','format']);require(digest(a.sha256)&&Number.isSafeInteger(a.bytes)&&a.bytes>0&&a.bytes<=2_000_000_000&&a.format===format)}
function hostShape(h,release){keys(h,['id','version','abi','dataSchema','sourceRevision','manifestSha256','artifact']);require(h.id==='pair-host'&&label(h.abi)&&label(h.dataSchema));identity(h);artifact(h.artifact,isAnyMacSourceQualification(release)?'macos-source-fixture':'windows-full-zip')}
function componentShape(p){keys(p,['id','version','sourceRevision','manifestSha256','artifact','hostVersions','hostAbi','dependencies']);require(pluginId(p.id)&&label(p.hostAbi));identity(p);artifact(p.artifact,'cordis-tgz')
 require(Array.isArray(p.hostVersions)&&p.hostVersions.length>0&&p.hostVersions.length<=MAX_COMPONENTS&&new Set(p.hostVersions).size===p.hostVersions.length);p.hostVersions.forEach(version)
 require(Array.isArray(p.dependencies)&&p.dependencies.length<=MAX_COMPONENTS)
 const ids=new Set();for(const d of p.dependencies){keys(d,['id','version','manifestSha256']);require(pluginId(d.id)&&d.id!==p.id&&!ids.has(d.id)&&digest(d.manifestSha256));version(d.version);ids.add(d.id)}
}
function releaseSet(x){
 version(x.releaseVersion);hostShape(x.host,x);require(x.releaseVersion===x.host.version)
 require(Array.isArray(x.components)&&x.components.length>0&&x.components.length<=MAX_COMPONENTS)
 const ids=new Map(),archives=new Set([x.host.artifact.sha256]);for(const p of x.components){componentShape(p);require(!ids.has(p.id)&&!archives.has(p.artifact.sha256));ids.set(p.id,p);archives.add(p.artifact.sha256)}
 const visited=new Set(),stack=new Set();function visit(p){require(!stack.has(p.id),'PAIR_UPDATE_COMPATIBILITY');if(visited.has(p.id))return;stack.add(p.id)
  require(p.hostVersions.includes(x.host.version)&&p.hostAbi===x.host.abi,'PAIR_UPDATE_COMPATIBILITY')
  for(const d of p.dependencies){const dep=ids.get(d.id);require(dep&&dep.version===d.version&&dep.manifestSha256===d.manifestSha256,'PAIR_UPDATE_COMPATIBILITY');visit(dep)}
  stack.delete(p.id);visited.add(p.id)
 }
 for(const p of x.components)visit(p)
 // Ordinary signed split Models releases must retain the exact same full
 // roster and pair bindings; never infer them from the mutable source.
 const ordinarySplitModels=windowsScope(x)&&ids.has(modelsSeedOrder.at(-1))
 if(isCanonicalSixQualification(x)||ordinarySplitModels){
  require(ids.size===modelsSeedOrder.length&&modelsSeedOrder.every(id=>ids.has(id)),'PAIR_UPDATE_COMPONENT_SET')
  if(ordinarySplitModels)require(isOrdinaryCanonicalWindowsRoster(x),'PAIR_UPDATE_COMPONENT_SET')
  if(isCanonicalWindowsQualification(x))require(x.components.every((row,i)=>row.id===modelsSeedOrder[i]),'PAIR_UPDATE_COMPONENT_SET')
  const backend=ids.get(modelsSeedOrder[0]),ui=ids.get(modelsSeedOrder.at(-1)),doc=ids.get('@pair/document-processing'),kb=ids.get('@pair/kb-lite')
  const binds=(consumer,provider)=>consumer.dependencies.some(d=>d.id===provider.id&&d.version===provider.version&&d.manifestSha256===provider.manifestSha256)
  require(backend.version===ui.version&&binds(ui,backend)&&binds(kb,doc),'PAIR_UPDATE_COMPATIBILITY')
 }
 return ids
}
function installedState(installed,highWater,trust){
 keys(installed,[...scopeFields,'sequence','releaseSha256','releaseVersion','host','components'],'PAIR_UPDATE_STATE');scoped(installed,trust);require(seq(installed.sequence)&&digest(installed.releaseSha256),'PAIR_UPDATE_STATE');releaseSet(installed)
 keys(highWater,[...scopeFields,'sequence','channelSha256','releaseSha256'],'PAIR_UPDATE_STATE');scoped(highWater,trust);require(seq(highWater.sequence)&&digest(highWater.channelSha256)&&digest(highWater.releaseSha256),'PAIR_UPDATE_STATE')
 require(highWater.sequence>=installed.sequence&&(highWater.sequence!==installed.sequence||highWater.releaseSha256===installed.releaseSha256),'PAIR_UPDATE_STATE')
}
/** M1 must durably commit proposedHighWater (scope-specific, from its trusted
 * local state) immediately after observing a valid newer channel and before
 * seeking release bytes, preventing a partial-sync feed from rolling back.
 * Atomic journal, replay protection across restarts, trusted clock and exact
 * installed state/owner evidence are the caller's responsibilities. */
function inspectUpdateChannel({channelEnvelope,trust,installed,highWater,nowMs},publisherHistory){
 const publisher=pubkey(trust);installedState(installed,highWater,trust)
 require(Buffer.isBuffer(channelEnvelope),'PAIR_UPDATE_INCOMPLETE');require(channelEnvelope.length>0&&channelEnvelope.length<=LIMIT,'PAIR_UPDATE_PARSE');channelEnvelope=Buffer.from(channelEnvelope)
 const ch=envelope(channelEnvelope,publisher);keys(ch,['schema',...scopeFields,'sequence','issuedAt','expiresAt','release']);require(ch.schema==='pair-update-channel/v1');scoped(ch,trust)
 require(seq(ch.sequence));keys(ch.release,['sha256','bytes']);require(digest(ch.release.sha256)&&seq(ch.release.bytes)&&ch.release.bytes<=LIMIT)
 require(Number.isSafeInteger(nowMs)&&Number.isSafeInteger(ch.issuedAt)&&Number.isSafeInteger(ch.expiresAt)&&ch.issuedAt>=0&&ch.issuedAt<=nowMs&&ch.expiresAt>ch.issuedAt&&(publisherHistory||nowMs<ch.expiresAt),'PAIR_UPDATE_TIME')
 const channelSha256=sha(channelEnvelope)
 require(ch.sequence>=highWater.sequence,'PAIR_UPDATE_ROLLBACK')
 if(ch.sequence===highWater.sequence)require(channelSha256===highWater.channelSha256&&ch.release.sha256===highWater.releaseSha256,'PAIR_UPDATE_EQUIVOCATION')
 return frozen({sequence:ch.sequence,releaseSha256:ch.release.sha256,releaseBytes:ch.release.bytes,releaseObjectPath:`objects/sha256/${ch.release.sha256}.json`,...(publisherHistory?{issuedAt:ch.issuedAt}:{}),proposedHighWater:{...scope(trust),sequence:ch.sequence,channelSha256,releaseSha256:ch.release.sha256},artifactBytesVerified:false,installAuthorized:false,activationAuthorized:false})
}
export function observeUpdateChannel(input){return inspectUpdateChannel(input,false)}
/** Historical publisher CAS only. Authentication and monotonic identity are
 * strict; an expired but otherwise genuine predecessor can be renewed by a
 * later fresh signed channel. Cannot be used as an eligible client release. */
export function authenticatePublisherPredecessor(input){
 const observed=inspectUpdateChannel(input,true)
 return frozen({predecessorHighWater:observed.proposedHighWater,issuedAt:observed.issuedAt,clientEligible:false,installAuthorized:false,activationAuthorized:false})
}
function approvedFrom(r,installed){
 require(Array.isArray(r.allowedFrom)&&r.allowedFrom.length>0&&r.allowedFrom.length<=MAX_COMPONENTS)
 const from=new Set();for(const v of r.allowedFrom){keys(v,['sequence','releaseSha256']);require(seq(v.sequence)&&v.sequence<r.sequence&&digest(v.releaseSha256)&&!from.has(v.sequence));from.add(v.sequence)}
 if(r.sequence!==installed.sequence)require(r.allowedFrom.some(x=>x.sequence===installed.sequence&&x.releaseSha256===installed.releaseSha256),'PAIR_UPDATE_SOURCE')
}
function equalOrUpgrade(old,next){
 if(isDeepStrictEqual(old,next))return false
 require(cmp(next.version,old.version)>0,'PAIR_UPDATE_VERSION');return true
}
function planItem(p){return {...structuredClone(p),objectPath:`objects/sha256/${p.artifact.sha256}.${p.artifact.format==='cordis-tgz'?'tgz':p.artifact.format==='macos-source-fixture'?'json':'zip'}`}}
/** Pure plan after feed observation. No readiness, stop, activation, artifact
 * archive admission, package-manager/host API call or UI permission inferred. */
export function planReleaseUpdate({channelEnvelope,releaseEnvelope,trust,installed,highWater,nowMs}){
 const obs=observeUpdateChannel({channelEnvelope,trust,installed,highWater,nowMs})
 require(Buffer.isBuffer(releaseEnvelope),'PAIR_UPDATE_INCOMPLETE');require(releaseEnvelope.length===obs.releaseBytes,'PAIR_UPDATE_RELEASE_PIN');releaseEnvelope=Buffer.from(releaseEnvelope);require(sha(releaseEnvelope)===obs.releaseSha256,'PAIR_UPDATE_RELEASE_PIN')
 const r=envelope(releaseEnvelope,pubkey(trust));keys(r,['schema',...scopeFields,'sequence','releaseVersion','allowedFrom','host','components','notes']);require(r.schema==='pair-update-release/v1'&&r.sequence===obs.sequence);scoped(r,trust)
 require(typeof r.notes==='string'&&r.notes.length<=16384&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(r.notes))
 const ids=releaseSet(r);approvedFrom(r,installed)
 const oldIds=new Map(installed.components.map(x=>[x.id,x]));require(ids.size===oldIds.size&&[...ids.keys()].every(k=>oldIds.has(k)),'PAIR_UPDATE_COMPONENT_SET')
 const downloads=[],unchanged=[]
 if(isAnyMacSourceQualification(trust)||isCanonicalWindowsQualification(trust))require(isDeepStrictEqual(installed.host,r.host),'PAIR_UPDATE_HOST_ADMISSION_REQUIRED');
 const hostChange=equalOrUpgrade(installed.host,r.host);(hostChange?downloads:unchanged).push(planItem(r.host))
 for(const p of r.components){const changed=equalOrUpgrade(oldIds.get(p.id),p);(changed?downloads:unchanged).push(planItem(p))}
 if(isCanonicalWindowsQualification(trust))require(downloads.length===0||isCanonicalWindowsQualificationChangeSet(downloads),'PAIR_UPDATE_COMPONENT_SET')
 if(r.sequence===installed.sequence)require(obs.releaseSha256===installed.releaseSha256&&downloads.length===0&&r.releaseVersion===installed.releaseVersion,'PAIR_UPDATE_STATE')
 return frozen({kind:hostChange?'host-update':downloads.length?'plugin-update':r.sequence===installed.sequence?'current':'metadata-only',...scope(trust),sequence:r.sequence,releaseSha256:obs.releaseSha256,releaseVersion:r.releaseVersion,source:{sequence:installed.sequence,releaseSha256:installed.releaseSha256},proposedHighWater:obs.proposedHighWater,notes:r.notes,downloads,unchanged,hostDataSchemaChanged:r.host.dataSchema!==installed.host.dataSchema,artifactBytesVerified:false,installAuthorized:false,activationAuthorized:false})
}
