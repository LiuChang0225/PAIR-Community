// Additive bridge to the trusted shared document processor. The provider
// owns extraction and artifact-format verification; this module binds that
// receipt to KC's exact source version and private reviewed canonical tree.
import { fail, sha256, jsonBytes, ensureAuthorized, secureRead } from './common.mjs'
import { sourceVersion, verifyOriginal, evidenceIndex } from './evidence.mjs'
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const artifactId=x=>typeof x==='string'&&/^artifact-[a-f0-9]{64}$/.test(x)
const assetId=x=>typeof x==='string'&&/^asset-[a-f0-9]{64}$/.test(x)
const equal=(a,b)=>sha256(jsonBytes(a))===sha256(jsonBytes(b))
export function artifactSource(state,docId,versionId,expectedSourceSha256,{allowArchived=false}={}){
  const {doc,v}=sourceVersion(state,docId,versionId)
  if(doc.archived&&!allowArchived)fail('DOCUMENT_ARCHIVED')
  if(!digest(expectedSourceSha256)||v.sha256!==expectedSourceSha256)fail('DOCUMENT_ARTIFACT_SOURCE_MISMATCH')
  return {sourceId:docId,versionId,sha256:v.sha256,size:v.size,format:v.format,displayName:v.displayName}
}
export function artifactBase({docId,versionId,artifactId:id}){
  if(!artifactId(id)||typeof docId!=='string'||typeof versionId!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(docId)||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(versionId))fail('DOCUMENT_ARTIFACT_INVALID')
  return 'raw/pair-artifacts/'+docId+'/'+versionId+'/'+id
}
function providerReady(provider){
  if(typeof provider?.verifyDocumentArtifact!=='function'||typeof provider?.documentArtifactManifestBytes!=='function')fail('DOCUMENT_PROCESSOR_UNQUALIFIED')
}
function entry(base,name,kind,bytes,mime){
  if(!Buffer.isBuffer(bytes))fail('DOCUMENT_ARTIFACT_INVALID')
  return {path:base+'/'+name,kind,mime,sha256:sha256(bytes),size:bytes.length,bytes}
}
export async function sealDocumentArtifact(provider,result,source,opts={}){
  providerReady(provider);await ensureAuthorized(opts)
  let value
  try{value=await provider.verifyDocumentArtifact(result,source)}catch(e){fail(typeof e?.code==='string'&&/^DOCUMENT_[A-Z0-9_]+$/.test(e.code)?e.code:'DOCUMENT_ARTIFACT_INVALID')}
  const {artifact,markdown,assetBytes}=value??{}
  if(!artifact||!artifactId(artifact.artifactId)||typeof markdown!=='string'||!(assetBytes instanceof Map)||
     artifact.schema!=='pair.document-processing/v1'||!['sourceId','versionId','sha256','size','format','displayName'].every(k=>artifact.source?.[k]===source[k]))fail('DOCUMENT_ARTIFACT_SOURCE_MISMATCH')
  const base=artifactBase({docId:source.sourceId,versionId:source.versionId,artifactId:artifact.artifactId})
  const manifest=provider.documentArtifactManifestBytes(artifact)
  if(!Buffer.isBuffer(manifest))fail('DOCUMENT_ARTIFACT_INVALID')
  const normalized=JSON.parse(manifest.toString('utf8'))
  const {artifactId:ignored,...idContent}=normalized
  if(ignored!==artifact.artifactId||'artifact-'+sha256(provider.documentArtifactManifestBytes(idContent))!==artifact.artifactId)fail('DOCUMENT_ARTIFACT_INVALID')
  const entries=[entry(base,'manifest.json','manifest',manifest,'application/json'),entry(base,'extracted.md','markdown',Buffer.from(markdown,'utf8'),'text/markdown')]
  for(const asset of artifact.assets){
    if(!assetId(asset.assetId))fail('DOCUMENT_ARTIFACT_INVALID')
    const data=assetBytes.get(asset.assetId)
    if(!(data instanceof Uint8Array))fail('DOCUMENT_ARTIFACT_INVALID')
    const v=entry(base,'assets/'+asset.assetId,'asset',Buffer.from(data),asset.mime)
    if(v.sha256!==asset.sha256||v.size!==asset.size)fail('DOCUMENT_ARTIFACT_INVALID')
    entries.push(v)
  }
  if(entries.length!==assetBytes.size+2||new Set(entries.map(e=>e.path)).size!==entries.length)fail('DOCUMENT_ARTIFACT_INVALID')
  const markdownMeta=artifact.outputs.find(x=>x.kind==='markdown')
  if(!markdownMeta||markdownMeta.sha256!==entries[1].sha256||markdownMeta.size!==entries[1].size||
    artifact.outputs.length!==entries.length-1||entries.filter(e=>e.kind==='asset').some(e=>!artifact.outputs.some(o=>o.kind==='asset'&&o.assetId===e.path.split('/').at(-1)&&o.sha256===e.sha256&&o.size===e.size&&o.mime===e.mime)))fail('DOCUMENT_ARTIFACT_INVALID')
  // The immutable artifact manifest contains all locator and coverage details.
  // Return a bounded summary rather than repeating large text/anchor bodies.
  const receipt={schema:artifact.schema,artifactId:artifact.artifactId,docId:source.sourceId,versionId:source.versionId,sourceSha256:source.sha256,
    sourceSize:source.size,processor:normalized.processor,coverageKind:artifact.coverage.kind,
    anchorCount:artifact.anchors.length,assetCount:artifact.assets.length,
    evidencePolicy:{kind:'separate-common-locators',commonIdsAreNotEvidenceIds:true,sourceEvidenceFallback:'existing-file-anchor-only'},files:entries.map(({bytes,...e})=>e)}
  await ensureAuthorized(opts)
  return {receipt,entries,artifact}
}
export async function processExactArtifact({provider,verifyArtifact,root,state,source,ownerTask,opts}){
  providerReady(provider)
  if(typeof verifyArtifact!=='function')fail('DOCUMENT_PROCESSOR_UNQUALIFIED')
  const {anchors}=await evidenceIndex(root,state,source.sourceId,source.versionId)
  if(!anchors.some(a=>a.anchorId==='file'&&a.locatorType==='file'&&a.locatorQuality==='file-level'))fail('DOCUMENT_ARTIFACT_SOURCE_MISMATCH')
  const bytes=await verifyOriginal(root,state,source.sourceId,source.versionId)
  if(bytes.length!==source.size||sha256(bytes)!==source.sha256)fail('ORIGINAL_CHANGED')
  await ensureAuthorized(opts)
  let result
  try{result=await verifyArtifact({source:structuredClone(source),bytes,ownerTask,principal:state.principal,project:state.project,vaultId:state.vaultId,snapshotId:state.snapshotId,guard:opts.guard,signal:opts.signal})}
  catch(e){fail(typeof e?.code==='string'&&/^(?:DOCUMENT_[A-Z0-9_]+|SCOPE_REVOKED|OPERATION_CANCELLED)$/.test(e.code)?e.code:'DOCUMENT_PROCESS_FAILED')}
  const sealed=await sealDocumentArtifact(provider,result,source,opts)
  await verifyOriginal(root,state,source.sourceId,source.versionId);await ensureAuthorized(opts)
  return sealed
}
export async function verifyArtifactInTree({provider,receipt,source,tree,opts}){
  if(!receipt||receipt.docId!==source.sourceId||receipt.versionId!==source.versionId||receipt.sourceSha256!==source.sha256||
    receipt.sourceSize!==source.size||!Array.isArray(receipt.files))fail('DOCUMENT_ARTIFACT_INVALID')
  const base=artifactBase(receipt),prefix=base+'/',byPath=new Map(tree.files.map(f=>[f.path,f]))
  if(tree.files.filter(f=>f.path.startsWith(prefix)).length!==receipt.files.length)fail('DOCUMENT_ARTIFACT_CHANGED')
  let artifact,markdown
  const assetBytes=new Map()
  for(const f of receipt.files){
    await ensureAuthorized(opts)
    const file=byPath.get(f.path)
    if(!file||!f.path.startsWith(prefix)||f.sha256!==file.sha||f.size!==file.size)fail('DOCUMENT_ARTIFACT_CHANGED')
    const bytes=file.bytes??await secureRead(file.sourcePath,f.size)
    if(bytes.length!==f.size||sha256(bytes)!==f.sha256)fail('DOCUMENT_ARTIFACT_CHANGED')
    if(f.path===prefix+'manifest.json'&&f.kind==='manifest'){
      try{artifact=JSON.parse(bytes.toString('utf8'))}catch{fail('DOCUMENT_ARTIFACT_CHANGED')}
    }else if(f.path===prefix+'extracted.md'&&f.kind==='markdown'){
      markdown=bytes.toString('utf8')
      if(!Buffer.from(markdown,'utf8').equals(bytes))fail('DOCUMENT_ARTIFACT_CHANGED')
    }
    else if(f.kind==='asset'&&f.path.startsWith(prefix+'assets/')&&assetId(f.path.slice((prefix+'assets/').length)))assetBytes.set(f.path.slice((prefix+'assets/').length),bytes)
    else fail('DOCUMENT_ARTIFACT_CHANGED')
  }
  const sealed=await sealDocumentArtifact(provider,{artifact,markdown,assetBytes},source,opts)
  if(!equal(receipt,sealed.receipt))fail('DOCUMENT_ARTIFACT_CHANGED')
  return sealed
}
