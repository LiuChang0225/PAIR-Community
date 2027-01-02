// Hosted disposable qualification producer only. No production trust, install,
// private key persistence, arbitrary channel or second runtime build.
import assert from 'node:assert/strict'
import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import {createReadStream,existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,statSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {gunzipSync,gzipSync} from 'node:zlib'
import {inspectStandardArchiveMembers} from '../../apps/pair-web/standard-archive-roster.mjs'
import {modelsSeedOrder,verifyStandardSeedArchives} from '../../apps/pair-web/standard-profile-seeds.mjs'
import {publishLocalPluginRelease,observeLocalPluginChannel,verifyLocalPluginObjects} from '../../distribution/enterprise-update/local-source.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const json=p=>JSON.parse(readFileSync(p))
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const put=(p,value)=>writeFileSync(p,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600})
const scope=Object.freeze({productId:'pair-canonical-windows-qualification',channel:'canonical-native-sealed',platform:'win32',arch:'x64'})
const meeting='@pair/meeting-notes',kb='@pair/kb-lite'
const regular=b=>b[156]===0||b[156]===48
const field=b=>b.subarray(0,b.includes(0)?b.indexOf(0):b.length).toString('utf8')
const physicalDir=p=>assert(lstatSync(p).isDirectory()&&!lstatSync(p).isSymbolicLink()&&realpathSync(p)===p)
const physicalFile=p=>assert(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink()&&realpathSync(p)===p)
async function fileSha(p){physicalFile(p);const h=createHash('sha256');for await(const b of createReadStream(p))h.update(b);return h.digest('hex')}
export function qualificationMeetingVersion(version){
 const m=/^(0\.4\.0-rc\.1-pair\.)([1-9]\d*)$/.exec(version)
 assert(m&&Number.isSafeInteger(Number(m[2]))&&Number(m[2])<Number.MAX_SAFE_INTEGER,'Exact numbered native Meeting baseline required')
 return m[1]+(Number(m[2])+1)
}
/** Change the single archive member that declares its version. The original
 * complete bounded archive and target complete roster are verified by the
 * real source parser. No source code or bundled dependency is rebuilt. */
export function qualificationKbVersion(version){
 const m=/^(0\.1\.0-rc\.)([1-9]\d*)$/.exec(version)
 assert(m&&Number.isSafeInteger(Number(m[2]))&&Number(m[2])<Number.MAX_SAFE_INTEGER,'Exact numbered native KB baseline required')
 return m[1]+(Number(m[2])+1)
}
export function deriveQualificationMeetingArchive(input){return deriveQualificationArchive(input,meeting,qualificationMeetingVersion)}
export function deriveQualificationKbArchive(input){return deriveQualificationArchive(input,kb,qualificationKbVersion)}
function deriveQualificationArchive({archiveBytes,version,archiveSha256},component,nextIdentity){
 assert(Buffer.isBuffer(archiveBytes)&&digest(archiveSha256))
 const before=inspectStandardArchiveMembers({archiveBytes,expectedName:component,expectedVersion:version,expectedArchiveSha256:archiveSha256,selected:['package.json']})
 const original=JSON.parse(before.selectedBytes.get('package.json')),nextVersion=nextIdentity(version)
 assert.equal(original.name,component);assert.equal(original.version,version)
 const target={...original,version:nextVersion}
 const targetManifest=Buffer.from(JSON.stringify(target,null,2)+'\n')
 const tar=gunzipSync(archiveBytes,{maxOutputLength:384*1024*1024})
 const pieces=[];let offset=0,count=0
 while(offset+512<=tar.length){
  const header=tar.subarray(offset,offset+512)
  if(header.every(x=>x===0)){pieces.push(tar.subarray(offset));offset=tar.length;break}
  const amount=Number.parseInt(header.subarray(124,136).toString('ascii').replace(/[\0 ]/g,''),8)
  assert(Number.isSafeInteger(amount)&&amount>=0)
  const bodyStart=offset+512,end=bodyStart+Math.ceil(amount/512)*512
  assert(end<=tar.length)
  const path=[field(header.subarray(345,500)),field(header.subarray(0,100))].filter(Boolean).join('/')
  if(regular(header)&&path==='package/package.json'){
   assert.equal(++count,1)
   assert.deepEqual(tar.subarray(bodyStart,bodyStart+amount),before.selectedBytes.get('package.json'))
   const copy=Buffer.from(header);copy.write(targetManifest.length.toString(8).padStart(11,'0')+'\0',124,12,'ascii');copy.fill(32,148,156)
   copy.write(copy.reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148,8,'ascii')
   pieces.push(copy,targetManifest,Buffer.alloc((512-targetManifest.length%512)%512))
  }else pieces.push(tar.subarray(offset,end))
  offset=end
 }
 assert.equal(count,1);assert.equal(offset,tar.length)
 const bytes=gzipSync(Buffer.concat(pieces)),targetSha256=sha(bytes)
 const after=inspectStandardArchiveMembers({archiveBytes:bytes,expectedName:component,expectedVersion:nextVersion,expectedArchiveSha256:targetSha256,selected:['package.json']})
 const priorRoster=JSON.parse(before.rosterBytes),nextRoster=JSON.parse(after.rosterBytes)
 assert.deepEqual(Object.keys(nextRoster.files),Object.keys(priorRoster.files))
 assert.deepEqual(JSON.parse(after.selectedBytes.get('package.json')),target)
 for(const [name,value] of Object.entries(priorRoster.files))if(name!=='package.json')assert.deepEqual(nextRoster.files[name],value,'Fixture changed native payload '+name)
 assert.equal(sha(archiveBytes),archiveSha256)
 return {bytes,version:nextVersion,archiveSha256:targetSha256,memberRosterSha256:sha(after.rosterBytes),memberCount:nextRoster.memberCount}
}
export const qualificationSlot=({scenario,work,localAppData})=>{
 assert(['success','rollback'].includes(scenario))
 const rollback=scenario==='rollback'
 return Object.freeze({base:join(localAppData,rollback?'PAIR-C-R':'PAIR-C'),sourceRoot:join(work,rollback?'update-source-rollback':'update-source'),config:join(work,rollback?'canonical-update-owner-rollback.json':'canonical-update-owner.json'),targetRoot:join(work,rollback?'update-target-rollback':'update-target'),installRoot:join(work,rollback?'i3':'i2')})
}
function componentsFor(verified,host){
 const components=verified.packages.map(p=>({id:p.name,version:p.version,sourceRevision:host.sourceRevision,manifestSha256:p.memberRosterSha256,artifact:{format:'cordis-tgz',bytes:p.bytes,sha256:p.sha256},hostVersions:[host.version],hostAbi:host.abi,dependencies:[]}))
 assert.deepEqual(components.map(p=>p.id),modelsSeedOrder)
 for(const [consumer,provider] of [['@pair/llm-provider-models-ui','@pair/llm-provider-canonical'],['@pair/kb-lite','@pair/document-processing']]){
  const dep=components.find(p=>p.id===provider);components.find(p=>p.id===consumer).dependencies.push({id:dep.id,version:dep.version,manifestSha256:dep.manifestSha256})
 }
 return components
}
export async function prepareHostedUpdateFixture({work,scenario,group=false}){
 assert.equal(process.platform+'-'+process.arch+'-'+process.versions.node,'win32-x64-24.22.3')
 assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
 assert.equal(process.env.GITHUB_REPOSITORY,'LiuChang0225/PAIR-Community')
 assert.equal(work,'C:\\PAIR-QA');physicalDir(work)
 const slot=qualificationSlot({scenario,work,localAppData:realpathSync(process.env.LOCALAPPDATA)})
 const catalogRoot=join(work,'r'),inner=join(work,'p.zip'),carrier=join(work,'c'),manifestPath=join(catalogRoot,'pair-runtime-prototype.json')
 physicalDir(catalogRoot);physicalDir(carrier);physicalFile(manifestPath);physicalFile(inner);physicalDir(slot.base)
 for(const p of [slot.sourceRoot,slot.config,slot.targetRoot])assert(!existsSync(p),'Fresh fixture publication required')
 const manifestBytes=readFileSync(manifestPath),m=JSON.parse(manifestBytes),descriptor=json(join(carrier,'carrier.json'))
 assert.match(process.env.PAIR_SOURCE_SHA??'',/^[a-f0-9]{40}$/);assert.equal(m.pair,process.env.PAIR_SOURCE_SHA);assert.equal(m.platformScope,'win32-x64-canonical-standard-profile-candidate');assert.equal(m.releaseQualified,false)
 assert.equal(m.platform,'win32');assert.equal(m.arch,'x64');assert.equal(m.node,'24.22.3')
 const current=json(join(slot.base,'current.json'))
 const innerSha=await fileSha(inner),manifestSha=sha(manifestBytes)
 assert.equal(current.archiveSha256,innerSha,'Installed current archive is not the same-job exact baseline');assert.equal(current.manifestSha256,manifestSha);assert.equal(current.pair,m.pair)
 assert.equal(descriptor.release.profileMode,'standard-profile-v2')
 const verified=verifyStandardSeedArchives({runtimeRoot:catalogRoot,outerManifest:m,platform:'win32-x64',schema:2})
 assert.equal(verified.catalogSha256,m.profileStandardBundles.catalogSha256)
 const identity=json(join(work,'canonical-start-identity.json'));assert.equal(identity.pairCommit,m.pair);assert.equal(identity.schema,'pair-canonical-sealed-qualification/v2');assert.equal(identity.releaseQualified,false);const hostVersion=identity.packageVersion;assert.equal(hostVersion,'0.4.0-rc.3')
 const host={id:'pair-host',version:hostVersion,abi:'pair-native-windows-canonical-v2',dataSchema:'canonical-profile-v2',sourceRevision:m.pair,manifestSha256:manifestSha,artifact:{format:'windows-full-zip',bytes:statSync(inner).size,sha256:innerSha}}
 const components=componentsFor(verified,host)
 const baselineDescriptor={...scope,sequence:1,releaseVersion:hostVersion,host,components}
 const releaseSha256=sha(Buffer.from(JSON.stringify(baselineDescriptor)))
 const installed={...baselineDescriptor,releaseSha256}
 const highWater={...scope,sequence:1,channelSha256:sha(Buffer.from(JSON.stringify({kind:'same-job-disposable-predecessor',...scope,sequence:1,releaseSha256}))),releaseSha256}
 const ids=group?[kb,meeting]:[meeting]
 mkdirSync(slot.sourceRoot);mkdirSync(slot.targetRoot)
 const targets=ids.map(id=>{
  const old=verified.packages.find(p=>p.name===id),original=readFileSync(old.path)
  const derive=id===meeting?deriveQualificationMeetingArchive:deriveQualificationKbArchive
  const next=derive({archiveBytes:original,version:old.version,archiveSha256:old.sha256})
  writeFileSync(join(slot.targetRoot,'pair-'+id.slice(6)+'-'+next.version+'.tgz'),next.bytes,{flag:'wx'})
  const prior=components.find(p=>p.id===id)
  const target={...prior,version:next.version,manifestSha256:next.memberRosterSha256,artifact:{format:'cordis-tgz',bytes:next.bytes.length,sha256:next.archiveSha256}}
  return {prior,target}
 })
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),trust={...scope,publisherSpki:publicKey.export({format:'der',type:'spki'}).toString('base64')}
 const release={schema:'pair-update-release/v1',...scope,sequence:2,releaseVersion:hostVersion,allowedFrom:[{sequence:1,releaseSha256}],host,
  components:components.map(p=>targets.find(x=>x.target.id===p.id)?.target??p),notes:'Disposable same-job exact component qualification; no release.'}
 const nowMs=Date.now()
 const published=publishLocalPluginRelease({publisherRoot:slot.sourceRoot,catalogRoot,catalogManifestSha256:manifestSha,canonicalWindowsTargetRoot:slot.targetRoot,release,trust,installed,highWater,nowMs,issuedAt:nowMs-1000,expiresAt:nowMs+3600000,signPayload:b=>sign(null,b,privateKey),expectedCurrentChannelSha256:null})
 const observation=observeLocalPluginChannel({sourceRoot:slot.sourceRoot,trust,installed,highWater,nowMs})
 const verification=verifyLocalPluginObjects({sourceRoot:slot.sourceRoot,trust,installed,highWater:observation.proposedHighWater,nowMs})
 assert.deepEqual(verification.verifiedChanged.map(row=>[row.id,row.version,row.artifactSha256]),targets.map(({target})=>[target.id,target.version,target.artifact.sha256]))
 assert.equal(published.objects.filter(x=>x.endsWith('.tgz')).length,targets.length)
 put(slot.config,{schema:1,kind:'pair-canonical-windows-update-fixture',sourceRoot:slot.sourceRoot,trust,installed,highWater,scenario})
 const {prior,target}=targets.find(x=>x.target.id===meeting)
 return {slot,manifestSha256:manifestSha,catalogSha256:verified.catalogSha256,source:m.pair,prior,target,changes:targets,releaseIdentity:published.releaseSha256,changedArtifactBytes:targets.reduce((n,row)=>n+row.target.artifact.bytes,0),installAuthorized:false}
}
