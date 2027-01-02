/** One current canonical seed identity; deterministic catalog preparation, not
 * Windows admission, installation or a release. Native platform is observed. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {modelsSeedOrder,verifyStandardSeedArchives} from './standard-profile-seeds.mjs'
import {lstatSync,readFileSync,realpathSync,readdirSync} from 'node:fs'
import {join,isAbsolute} from 'node:path'
import {renderRc3StandardProfileSources} from './rc3-standard-profile-sources.mjs'
import {inspectStandardArchiveMembers} from './standard-archive-roster.mjs'
import {canonicalLock} from '../../packages/host-integration/provider/canonical-runtime.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
export const canonicalProductVersions=Object.freeze(Object.fromEntries(modelsSeedOrder.map((name,i)=>[name,['0.4.0-alpha.21','0.1.6','0.1.0-rc.10','0.4.0-rc.1-pair.12','0.4.0-rc.1-pair.7','0.4.0-alpha.21'][i]])))
export const canonicalModelsPairPins=Object.freeze({
 '@pair/llm-provider-canonical':'89ed6618ee83511e726a34db3a9fdc0b1cdcc792b064d619269e4dea331a9b2e',
 '@pair/llm-provider-models-ui':'845c08f3a32ed57513f6852f80bf1b1e165adef9115590787e45c07f01c5888b',
})
export const canonicalPortableSeedPins=Object.freeze({...canonicalModelsPairPins,'@pair/document-processing':'6642c83ce5fce0b353397398d67992facea8dda5b170e2c3ed69b8b6a011c6dd','@pair/kb-lite':'3811ea3b5078c2dee96aabe8e9bfa2f265e712ba0c1886c453c221e72d974cc9'})
const [backend,,,,,ui]=modelsSeedOrder
const wireNames=Object.freeze({providerAccount:'provider-account-wire.mjs',azureSetup:'azure-setup-wire.mjs'})
const wire=Object.freeze(Object.fromEntries(Object.entries(wireNames).map(([id,file])=>[id,canonicalLock.output[file]])))
/** Takes real already-built archives. The caller must separately bind an actual
 * native build receipt and signed outer inventory; this function grants none. */
export function renderCanonicalProductCohort({archives,platform=process.platform+'-'+process.arch}){
 assert.equal(platform,process.platform+'-'+process.arch,'Cannot label source archives as a different native platform')
 assert(['darwin-arm64','win32-x64'].includes(platform),'unsupported canonical source target')
 assert(archives instanceof Map);assert.deepEqual([...archives.keys()].sort(),[...modelsSeedOrder].sort(),'Exact six packages required')
 const files=new Map(),rows=[]
 for(const name of modelsSeedOrder){
  const bytes=archives.get(name),version=canonicalProductVersions[name],digest=sha(bytes)
  if(Object.hasOwn(canonicalPortableSeedPins,name))assert.equal(digest,canonicalPortableSeedPins[name],'Current portable archive identity differs')
  const selected=name===backend?Object.values(wireNames):name===ui?['lib/client.js.map']:[]
  const built=inspectStandardArchiveMembers({archiveBytes:bytes,expectedName:name,expectedVersion:version,expectedArchiveSha256:digest,selected})
  if(name===backend)for(const [id,file] of Object.entries(wireNames))assert.equal(sha(built.selectedBytes.get(file)),wire[id],'Backend wire differs')
  if(name===ui){
   const map=JSON.parse(built.selectedBytes.get('lib/client.js.map'))
   assert(Array.isArray(map.sources)&&Array.isArray(map.sourcesContent)&&map.sources.length===map.sourcesContent.length)
   for(const [id,file] of Object.entries(wireNames)){
    const indices=map.sources.flatMap((p,i)=>p==='../src/client/'+file?[i]:[])
    assert.equal(indices.length,1,'Missing/duplicate actual compiled Models source wire')
    assert.equal(sha(Buffer.from(map.sourcesContent[indices[0]])),wire[id],'Models UI wire differs')
   }
  }
  const stem=name.slice('@pair/'.length),archive='pair-standard-seeds/pair-'+stem+'-'+version+'.tgz',memberRoster='pair-standard-seeds/'+stem+'.members.json'
  rows.push({name,version,archive,sha256:digest,bytes:bytes.length,platforms:[platform],memberRoster,memberRosterSha256:sha(built.rosterBytes),memberCount:JSON.parse(built.rosterBytes).memberCount})
  files.set(memberRoster,built.rosterBytes)
 }
 const be=rows[0],front=rows.at(-1)
 const modelsPair={version:be.version,backend:be.name,backendSha256:be.sha256,ui:front.name,uiSha256:front.sha256,uiMemberRosterSha256:front.memberRosterSha256,uiMemberCount:front.memberCount,wireSha256:wire}
 // Keep the established schema-2 sealed-family identifier. It is a compatibility
 // protocol label, not the Models artifact version; the latter is explicit in
 // modelsPair and each exact package record, all bound by catalogSha256.
 const catalog={schema:2,cohort:'pair-canonical-sealed-alpha20',packages:rows,modelsPair}
 const catalogBytes=Buffer.from(JSON.stringify(catalog,null,2)+'\n'),catalogPath='pair-standard-seeds/catalog.json'
 files.set(catalogPath,catalogBytes)
 return {descriptor:{schema:2,catalog:catalogPath,catalogSha256:sha(catalogBytes),packages:rows,modelsPair},files}
}

/** Exact current schema-2 profile inventory. This is structural validation,
 * not a native storage/installation admission or a legacy v1 ready marker. */
export function canonicalStandardProfileInventory(descriptor,platform,meetingLineage){
 // Only the exact previously signed Darwin synthetic successor uses this
 // structural exception; actual lineage is independently required by its caller.
 if(meetingLineage)assert(platform==='darwin-arm64'&&meetingLineage.id==='@pair/meeting-notes'&&meetingLineage.version==='0.4.0-rc.1-pair.8')
 assert(['win32-x64','darwin-arm64'].includes(platform))
 const exact=(v,keys)=>assert.deepEqual(Object.keys(v).sort(),[...keys].sort(),'unexpected canonical schema-2 fields')
 const pin=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
 exact(descriptor,['schema','catalog','catalogSha256','packages','modelsPair'])
 assert.equal(descriptor.schema,2);assert.equal(descriptor.catalog,'pair-standard-seeds/catalog.json');assert(pin(descriptor.catalogSha256))
 assert.deepEqual(descriptor.packages.map(r=>r.name),modelsSeedOrder)
 const base='pair-standard-seeds/',expectedFiles=[descriptor.catalog]
 for(const row of descriptor.packages){
  exact(row,['name','version','archive','sha256','bytes','platforms','memberRoster','memberRosterSha256','memberCount'])
  const stem=row.name.slice(6),meeting=meetingLineage?.id===row.name?meetingLineage:undefined;assert.equal(row.version,meeting?.version??canonicalProductVersions[row.name])
  if(meeting)assert.deepEqual({id:row.name,version:row.version,bytes:row.bytes,archiveSha256:row.sha256,memberRosterSha256:row.memberRosterSha256},meeting)
  assert.equal(row.archive,base+'pair-'+stem+'-'+row.version+'.tgz')
  assert.equal(row.memberRoster,base+stem+'.members.json')
  assert.deepEqual(row.platforms,[platform]);assert(pin(row.sha256)&&pin(row.memberRosterSha256))
  assert(Number.isSafeInteger(row.bytes)&&row.bytes>0&&Number.isSafeInteger(row.memberCount)&&row.memberCount>0)
  if(Object.hasOwn(canonicalPortableSeedPins,row.name))assert.equal(row.sha256,canonicalPortableSeedPins[row.name])
  expectedFiles.push(row.archive,row.memberRoster)
 }
 const b=descriptor.packages[0],u=descriptor.packages.at(-1),m=descriptor.modelsPair
 exact(m,['version','backend','backendSha256','ui','uiSha256','uiMemberRosterSha256','uiMemberCount','wireSha256'])
 assert.deepEqual(m,{version:b.version,backend:b.name,backendSha256:b.sha256,ui:u.name,uiSha256:u.sha256,uiMemberRosterSha256:u.memberRosterSha256,uiMemberCount:u.memberCount,wireSha256:wire})
 assert.equal(new Set(expectedFiles).size,13)
 return Object.freeze(expectedFiles)
}

/** Read the actual native source build's complete six archive/roster closure
 * and three original profile layers. No installed profile or runtime manifest
 * is written; native package and NTFS qualification are separate observations. */
export function verifyCanonicalWindowsSourceProfile(build,marker){
 assert.equal(process.platform+'-'+process.arch,'win32-x64')
 assert(isAbsolute(build)&&realpathSync(build)===build&&lstatSync(build).isDirectory())
 assert.equal(marker.product,'PAIR-Web-canonical/native-source-only')
 assert.equal(marker.status,'canonical-source-components-only')
 assert.equal(marker.platform,'win32');assert.equal(marker.arch,'x64');assert.equal(marker.node,'24.22.3')
 assert.equal(marker.productionActivation,false);assert.equal(marker.releaseQualified,false)
 assert.equal(marker.canonicalHost?.nativeSourceIntegrationComplete,false)
 const descriptor=marker.profileStandardBundles,paths=canonicalStandardProfileInventory(descriptor,'win32-x64')
 const physical=rel=>{const p=join(build,rel),st=lstatSync(p);assert(st.isFile()&&!st.isSymbolicLink()&&realpathSync(p)===p);const bytes=readFileSync(p);assert.equal(bytes.length,st.size);return bytes}
 const files={}
 for(const rel of paths){const b=physical(rel);files[rel]={size:b.length,sha256:sha(b)}}
 assert.deepEqual(JSON.parse(physical('pair-standard-seeds/descriptor.json')),descriptor)
 assert.deepEqual(readdirSync(join(build,'pair-standard-seeds')).sort(),[...paths.map(p=>p.slice('pair-standard-seeds/'.length)),'descriptor.json'].sort())
 const verified=verifyStandardSeedArchives({runtimeRoot:build,outerManifest:{files},platform:'win32-x64',schema:2})
 assert.equal(verified.catalogSha256,descriptor.catalogSha256);assert.deepEqual(verified.modelsPair,descriptor.modelsPair)
 for(const [i,row] of verified.packages.entries())for(const key of ['name','version','archive','bytes','sha256','memberRoster','memberRosterSha256','memberCount'])assert.equal(row[key],descriptor.packages[i][key])
 const layers=renderRc3StandardProfileSources().runtimeLayers
 assert.deepEqual(Object.keys(marker.profileLayers).sort(),Object.keys(layers).sort())
 assert.deepEqual(readdirSync(join(build,'rc3-profile-layers')).sort(),Object.keys(layers).sort())
 const sourceLayers={}
 for(const [name,source] of Object.entries(layers)){
  const path='rc3-profile-layers/'+name,b=physical(path)
  assert(b.equals(Buffer.from(source)));assert.equal(sha(b),marker.profileLayers[name])
  sourceLayers[path]={size:b.length,sha256:sha(b),futureRuntimePath:'pair-standard-seeds/profile-layers/'+name}
 }
 return Object.freeze({schema:2,descriptor,files,sourceLayers})
}
