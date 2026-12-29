import { join } from 'node:path'
import { checkedChildren, secureRead, readJson, requireId, sha256, fail, ensureAuthorized, MAX_SOURCE, MAX_META, canonicalDir } from './common.mjs'
import {readRegisteredOriginal,rawOnlyProjection} from './raw-registration.mjs'
import {checkedAsset,checkImageBytes,VISUAL_LIMITS} from './ingestion.mjs'
const visualFields=a=>({...a.asset?{asset:a.asset}:{},...a.visual?{visual:a.visual}:{}})
export const publicAnchor=a=>({anchorId:a.anchorId,locatorType:a.locatorType,locatorQuality:a.locatorQuality,locator:a.locator,...visualFields(a)})
export function sourceVersion(state,docId,versionId){
  requireId(docId);requireId(versionId)
  const doc=state.documents.find(d=>d.docId===docId),v=doc?.versions.find(x=>x.versionId===versionId)
  if(!doc||!v)fail('EVIDENCE_NOT_FOUND')
  return {doc,v}
}
export async function versionDir(root,state,docId,versionId){
  const {doc,v}=sourceVersion(state,docId,versionId)
  // A provisional excerpt exists only inside a trusted draft. This marker is
  // produced internally by the draft reader; it is never accepted from callers
  // or stored in the authoritative document ledger.
  const dir=doc.draftSourceId
    ? await checkedChildren(root,'drafts',requireId(doc.draftSourceId),'sources',docId,versionId)
    : await checkedChildren(root,'sources',docId,versionId)
  return {doc,v,dir}
}
export async function evidenceIndex(root,state,docId,versionId){
  const {doc,v,dir}=await versionDir(root,state,docId,versionId)
  const bytes=await secureRead(join(dir,'anchors.json'),MAX_META)
  if(sha256(bytes)!==v.anchorSha256)fail('EVIDENCE_CHANGED')
  const anchors=JSON.parse(bytes.toString('utf8'))
  if(!Array.isArray(anchors)||anchors.length!==v.anchorCount)fail('STATE_INVALID')
  return {doc,v,dir,anchors}
}
export async function verifyOriginal(root,state,docId,versionId){
  const {v,dir}=await versionDir(root,state,docId,versionId)
  if(v.kcInventorySource!==undefined)return await readRegisteredOriginal(root,v)
  const legacy=/^(pdf|docx|xlsx|pptx|md|txt)$/.test(v.format)
  const native=/^(csv|html|mhtml|xls)$/.test(v.format)&&v.kcRawPath==='raw/pair-'+docId+'-'+versionId+'.'+v.format&&v.kcRawSha256===v.sha256
  if(!legacy&&!native)fail('STATE_INVALID')
  const bytes=await secureRead(join(dir,'original.'+v.format),MAX_SOURCE)
  if(sha256(bytes)!==v.sha256)fail('ORIGINAL_CHANGED')
  return bytes
}
export async function extractBytes(root,state,docId,versionId){
  const original=await verifyOriginal(root,state,docId,versionId)
  const {v,dir}=await versionDir(root,state,docId,versionId)
  const bytes=v.kcInventorySource?(v.kcInventorySource.projection==='utf8-original'?original:rawOnlyProjection()):await secureRead(join(dir,'extracted.md'),4*1024*1024)
  if(sha256(bytes)!==v.extractSha256)fail('EVIDENCE_CHANGED')
  return bytes
}
async function visualAssetBytes(dir,anchor,opts){
  await ensureAuthorized(opts)
  const asset=checkedAsset(anchor.asset)
  if(anchor.locatorType!=='pptx-image'||anchor.visual?.kind!=='embedded-image'||anchor.locatorQuality!=='exact')fail('VISUAL_EVIDENCE_CHANGED')
  try{
    const assets=await canonicalDir(join(dir,'assets'))
    const bytes=await secureRead(join(assets.path,asset.assetId+asset.extension),VISUAL_LIMITS.bytes)
    checkImageBytes(asset,bytes)
    await ensureAuthorized(opts);return bytes
  }catch(e){if(['OPERATION_CANCELLED','SCOPE_REVOKED'].includes(e?.code))throw e;fail('VISUAL_EVIDENCE_CHANGED')}
}
export async function verifyReferencedVisual(root,state,ref,opts={}){
  await ensureAuthorized(opts)
  const {dir,anchors}=await evidenceIndex(root,state,ref.docId,ref.versionId)
  const a=anchors.find(x=>x.anchorId===ref.anchorId)
  if(!a)fail('EVIDENCE_NOT_FOUND')
  if(a.asset)await visualAssetBytes(dir,a,opts)
}
export async function resolveEvidenceInternal(root,state,ref,opts={}){
  await ensureAuthorized(opts)
  const {doc,v,anchors,dir}=await evidenceIndex(root,state,ref.docId,ref.versionId)
  const anchor=anchors.find(x=>x.anchorId===ref.anchorId)
  if(!anchor)fail('EVIDENCE_NOT_FOUND')
  const bytes=await verifyOriginal(root,state,ref.docId,ref.versionId)
  await ensureAuthorized(opts)
  const dto={docId:doc.docId,versionId:v.versionId,archived:doc.archived===true,sourceKind:v.sourceKind??'file',...publicAnchor(anchor),snippet:anchor.snippet,displayName:v.displayName,sourceSha256:v.sha256,sourceSize:v.size}
  return {dto,bytes,mime:v.mime}
}
export async function readVisualInternal(root,state,ref,opts={}){
  // This method returns document/image bytes only to the trusted native
  // renderer/attachment caller, never a generic text tool.
  if(typeof opts.guard!=='function')fail('SCOPE_REQUIRED')
  await ensureAuthorized(opts)
  const {dto,bytes,mime}=await resolveEvidenceInternal(root,state,ref,opts)
  if(dto.visual?.kind==='embedded-image'&&dto.asset){
    const {dir,v}=await versionDir(root,state,ref.docId,ref.versionId)
    if(v.format!=='pptx'||v.visualCoverage?.kind!=='embedded-images')fail('VISUAL_EVIDENCE_CHANGED')
    const data=await visualAssetBytes(dir,dto,opts)
    await ensureAuthorized(opts)
    return {evidence:dto,bytes:data,mime:dto.asset.mime}
  }
  if(dto.visual?.kind==='document-page'){
    const {v}=sourceVersion(state,ref.docId,ref.versionId),page=dto.visual.page
    if(v.format!=='pdf'||mime!=='application/pdf'||dto.locatorType!=='pdf-page'||dto.locatorQuality!=='exact'||
      v.visualCoverage?.kind!=='document-pages'||!Number.isSafeInteger(page)||page<1||page>v.visualCoverage.totalPageCount||
      dto.locator?.page!==page||dto.anchorId!=='page-'+page)fail('VISUAL_EVIDENCE_CHANGED')
    await ensureAuthorized(opts);return {evidence:dto,bytes,mime,render:{page}}
  }
  fail('VISUAL_EVIDENCE_UNAVAILABLE')
}
export async function documentList(root,state,{signal,guard,metadataOnly=false,versionRefs}={}){
  await ensureAuthorized({signal,guard})
  const selected=versionRefs===undefined?null:new Set(versionRefs.map(({docId,versionId})=>requireId(docId)+'/'+requireId(versionId)))
  const docs=[]
  for(const doc of state.documents){
    const versions=[]
    for(const v of doc.versions){
      if(selected&&!selected.has(doc.docId+'/'+v.versionId))continue
      if(metadataOnly){versions.push(v);continue}
      await ensureAuthorized({signal,guard})
      const {anchors}=await evidenceIndex(root,state,doc.docId,v.versionId)
      versions.push({...v,anchors:anchors.slice(0,128).map(publicAnchor)})
    }
    if(versions.length||!selected)docs.push({docId:doc.docId,title:doc.title,activeVersionId:doc.activeVersionId,archived:doc.archived===true,archivedAt:doc.archivedAt??null,versions})
  }
  await ensureAuthorized({signal,guard});return docs
}
