// Qualification-only public-safe aggregate of the already sealed exact notice
// receipt. No raw names, paths, license strings, notices or source content.
// A package metadata flag is not a finding of prohibited redistribution.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const isHash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
import {modelsSeedOrder} from '../../apps/pair-web/standard-profile-seeds.mjs'
const legacyLayers=Object.freeze(['host-runtime','provider-seed','document-seed','knowledge-seed','meeting-seed','skill-seed'])
const canonicalLayers=Object.freeze([...legacyLayers,'models-ui-seed'])
const codes=Object.freeze(['unclassified-package-identity','unclassified-nested-package-manifest','missing-or-unclassified-license-declaration','license-expression-or-special-terms-review','no-package-local-notice-located'])
const primary=Object.freeze(['identity-unclassified','license-declaration-unclassified','license-expression-or-special-terms','local-notice-missing'])
const zero=keys=>Object.fromEntries(keys.map(k=>[k,0]))
const MAX_ROWS=50000,MAX_NOTICE_HASHES=1024,MAX_GROUPS=512,PAGE_GROUPS=64
const primaryFor=mask=>primary[mask&3?0:mask&4?1:mask&8?2:3]
// Exact manifest bytes in the already reviewed canonical Provider archive.
const supplementalManifestPins=new Map([
 ['@aws-sdk/credential-provider-http','3.972.89','4b1ab7a79c45f0c6ed8efc92dad3e31ebcf7ea022210f39cfaa84bb4db2fc01b'],
 ['@aws-sdk/credential-provider-login','3.972.94','fd6fda931d721cd7171cc78b5f7b2529ffd713e42549cc97d13348b1ea128246'],
 ['@aws-sdk/nested-clients','3.998.5','11297e4a26f368b9142719d7a16797b7777afda3e04b4ac24da378a7eba39093'],
 ['fast-sha256','1.3.0','d312f1993364bfb4f217f820ff7f9e0a6b1d87930bfc2605138ab660e8d29806'],
 ['proxy-agent-negotiate','1.1.0','7b7c2579ea138d20d4f7699ca78ef16c526f35168dbf694f1d47cc861b0954d4'],
 ['standardwebhooks','1.4.1','6be5f813ec28913eae02d8ebcde3faf8e02221c9fc97f7b778993ec2f5e3f59e']
].map(([name,version,manifest])=>[digest([name,version]),manifest]))
function verifiedSupplementMap(provider,actual){
 const map=new Map()
 for(const p of provider.packages){
   if(p.supplementalLicenseFile===undefined)continue
   // Existing receipt binds exact public Provider archive and supplemental
   // bytes. Count links as evidence only; never remove local/special flags.
   assert(p.canonicalProviderMemberByteIdentityMatched===true&&isHash(p.supplementalLicenseSha256))
   const bytes=actual[p.supplementalLicenseFile]
   assert(bytes instanceof Uint8Array&&createHash('sha256').update(bytes).digest('hex')===p.supplementalLicenseSha256)
   const key=digest([p.name,p.version]),manifest=supplementalManifestPins.get(key);assert(isHash(manifest)&&!map.has(key));map.set(key,{manifest,notice:p.supplementalLicenseSha256})
 }
 return map
}
export function communityNoticeCensus(audit,provider,actual){
 assert(audit.releaseQualified===false&&audit.redistributionAuthorized===false&&provider.redistributionAuthorized===false)
 const canonical=audit.schema==='pair-community-candidate-notice-audit/v2'
 const layers=canonical?canonicalLayers:legacyLayers
 if(canonical){assert.equal(audit.profileSchema,2);assert.deepEqual(audit.embeddedStandardArchives.map(x=>x.name),modelsSeedOrder)}
 const rows=[{label:layers[0],components:audit.runtimePackages,auxiliary:0},...audit.embeddedStandardArchives.map((a,i)=>({label:layers[i+1],components:a.components,auxiliary:a.auxiliaryModuleDescriptors.length}))]
 assert.equal(rows.length,layers.length)
 const providerWholeArchiveMatched=audit.embeddedStandardArchives[0].archiveSha256===provider.canonicalProviderArchiveSha256
 if(!canonical)assert(providerWholeArchiveMatched)
 // For v2, the prior archive proof is never relabelled. Exact current manifest
 // digest links may identify the original notice text only, not whole packages.
 const supplements=verifiedSupplementMap(provider,actual),stats={},globalUnique=new Set(),unresolvedUnique=new Set(),groups=new Map()
 const total={components:0,auxiliaryDescriptors:0,unresolvedRows:0,unflaggedRows:0,reasonCounts:zero(codes),primaryBuckets:zero(primary),providerSupplementLinkedRows:0}
 for(const row of rows){
   const layer=row.label,layerUnique=new Set(),layerUnresolved=new Set()
   assert(Array.isArray(row.components)&&Number.isSafeInteger(row.auxiliary)&&row.auxiliary>=0&&row.auxiliary<=MAX_ROWS)
   const s={components:row.components.length,auxiliaryDescriptors:row.auxiliary,unresolvedRows:0,unflaggedRows:0,reasonCounts:zero(codes),primaryBuckets:zero(primary),providerSupplementLinkedRows:0}
   total.components+=s.components;total.auxiliaryDescriptors+=s.auxiliaryDescriptors;assert(total.components<=MAX_ROWS&&total.auxiliaryDescriptors<=MAX_ROWS)
   for(const c of row.components){
     assert(isHash(c.manifestSha256)&&Array.isArray(c.noticeFiles)&&c.noticeFiles.length<=MAX_NOTICE_HASHES&&c.noticeFiles.every(n=>isHash(n.sha256)))
     assert(Array.isArray(c.unresolved)&&new Set(c.unresolved).size===c.unresolved.length&&c.unresolved.every(x=>codes.includes(x)))
     globalUnique.add(c.manifestSha256);layerUnique.add(c.manifestSha256)
     if(!c.unresolved.length){s.unflaggedRows++;total.unflaggedRows++;continue}
     s.unresolvedRows++;total.unresolvedRows++;unresolvedUnique.add(c.manifestSha256);layerUnresolved.add(c.manifestSha256)
     let mask=0;for(const code of c.unresolved){mask|=1<<codes.indexOf(code);s.reasonCounts[code]++;total.reasonCounts[code]++}
     const bucket=primaryFor(mask);s.primaryBuckets[bucket]++;total.primaryBuckets[bucket]++
     const identitySha256=digest([typeof c.name==='string'?c.name:null,typeof c.version==='string'?c.version:null])
     const noticeHashes=c.noticeFiles.map(n=>n.sha256).sort(),noticeSetSha256=digest(noticeHashes)
     const candidateLink=layer==='provider-seed'?supplements.get(identitySha256):undefined
     const link=candidateLink?.manifest===c.manifestSha256?candidateLink.notice:null
     if(link){s.providerSupplementLinkedRows++;total.providerSupplementLinkedRows++}
     const id=digest([c.manifestSha256,identitySha256,noticeSetSha256,mask,link])
     if(!groups.has(id))groups.set(id,{id,manifestSha256:c.manifestSha256,identitySha256,reasonMask:mask,noticeSetSha256,noticeCount:noticeHashes.length,noticeSampleSha256:[...new Set(noticeHashes)].slice(0,4),supplementalNoticeSha256:link,instances:0,layers:zero(layers)})
     const group=groups.get(id);group.instances++;group.layers[layer]++
   }
   stats[layer]={...s,uniqueManifestDigests:layerUnique.size,uniqueUnresolvedManifestDigests:layerUnresolved.size}
 }
 assert.equal(total.components,audit.declaredComponentCount);assert.equal(total.unresolvedRows,audit.unresolvedPackageCount);assert.equal(total.auxiliaryDescriptors,audit.auxiliaryModuleDescriptorCount)
 const all=[...groups.values()].sort((a,b)=>a.id.localeCompare(b.id)),shown=all.slice(0,MAX_GROUPS),omitted=all.length-shown.length,pages=[]
 for(let i=0;i<shown.length;i+=PAGE_GROUPS){const items=shown.slice(i,i+PAGE_GROUPS);pages.push({result:'notice-census-hash-page',page:pages.length+1,groups:items,nextCursor:i+items.length<all.length?items.at(-1).id:null,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false})}
 return {summary:{...total,...(canonical?{providerWholeArchiveMatched,providerPriorManifestAssociationsOnly:!providerWholeArchiveMatched}:{}),uniqueManifestDigests:globalUnique.size,uniqueUnresolvedManifestDigests:unresolvedUnique.size,perLayer:stats,reasonBitOrder:codes,groupCount:all.length,emittedGroups:shown.length,omittedGroups:omitted,emittedInstances:shown.reduce((sum,g)=>sum+g.instances,0),omittedInstances:all.slice(MAX_GROUPS).reduce((sum,g)=>sum+g.instances,0),lastEmittedCursor:shown.at(-1)?.id??null,moreGroupsAfterCursor:omitted>0,pageSize:PAGE_GROUPS,maxGroups:MAX_GROUPS,sourceAndTermsReviewOutstanding:true,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false},pages}
}
