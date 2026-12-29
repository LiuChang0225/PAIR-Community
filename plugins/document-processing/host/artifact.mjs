// Pure transport/receipt validation. No file access or additional authorization.
import {createHash} from 'node:crypto'
export const MAX_DOCUMENT_SOURCE_BYTES=50*1024*1024
export const MAX_DOCUMENT_RESULT_BYTES=100*1024*1024
export const DOCUMENT_PROCESSOR_ID='pair-document-v1'
export const DOCUMENT_PROCESSOR_VERSION='0.1.0'
export const DOCUMENT_ARTIFACT_SCHEMA='pair.document-processing/v1'
const formats=new Set(['pdf','docx','pptx','xlsx'])
const assetTypes=new Set(['image/png','image/jpeg','image/gif','image/webp'])
const locators=new Set(['pdf-page','docx-paragraph','docx-table-cell','pptx-slide','pptx-shape','pptx-table-cell','pptx-notes','pptx-image','xlsx-cell'])
export const documentSha256=bytes=>createHash('sha256').update(bytes).digest('hex')
export function documentFault(code){return Object.assign(new Error(code),{code})}
const bad=code=>{throw documentFault(code)}
const own=(x,k)=>Object.hasOwn(x,k)
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))
const exactKeys=(x,keys)=>record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k))
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const integer=x=>Number.isSafeInteger(x)&&x>=0
const positive=x=>integer(x)&&x>0
const id=x=>typeof x==='string'&&x.length<=256&&/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(x)
const plain=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x)
const keysAllowed=(x,keys)=>record(x)&&Object.keys(x).every(k=>keys.includes(k))
function canonical(x){
 if(x===null||typeof x==='string'||typeof x==='boolean')return x
 if(typeof x==='number'&&Number.isFinite(x))return x
 if(Array.isArray(x))return x.map(canonical)
 if(!record(x))bad('DOCUMENT_ARTIFACT_INVALID')
 return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]))
}
export function documentArtifactManifestBytes(artifact){return Buffer.from(JSON.stringify(canonical(artifact)),'utf8')}
export function documentArtifactId(artifact){const {artifactId:ignored,...manifest}=artifact;return 'artifact-'+documentSha256(documentArtifactManifestBytes(manifest))}
export function normalizeDocumentSource(source){
 if(!exactKeys(source,['sourceId','versionId','sha256','size','format','displayName'])||!id(source.sourceId)||!id(source.versionId)||!hash(source.sha256)||
 !positive(source.size)||source.size>MAX_DOCUMENT_SOURCE_BYTES||!formats.has(source.format)||!plain(source.displayName,512)||/[\\/]/.test(source.displayName))bad('DOCUMENT_SOURCE_INVALID')
 return {sourceId:source.sourceId,versionId:source.versionId,sha256:source.sha256,size:source.size,format:source.format,displayName:source.displayName}
}
export function normalizeDocumentOptions(format,options={}){
 const keys={pdf:['pages'],docx:[],pptx:['slides','notes'],xlsx:['sheets','range','maxRows','values']}[format]
 if(!keys||!keysAllowed(options,keys))bad('DOCUMENT_OPTIONS_INVALID')
 const x={}
 for(const k of keys)if(own(options,k)){
  const v=options[k]
  if(k==='pages'||k==='slides'){
   if(!Array.isArray(v)||!v.length||v.some(n=>!positive(n))||new Set(v).size!==v.length)bad('DOCUMENT_OPTIONS_INVALID')
   x[k]=[...v].sort((a,b)=>a-b)
  }else if(k==='sheets'){
   if(!Array.isArray(v)||!v.length||v.some(s=>!plain(s,31))||new Set(v).size!==v.length)bad('DOCUMENT_OPTIONS_INVALID')
   x[k]=[...v]
  }else if(k==='range'){
   if(typeof v!=='string'||!/^\$?[A-Za-z]{1,3}\$?[1-9][0-9]{0,6}:\$?[A-Za-z]{1,3}\$?[1-9][0-9]{0,6}$/.test(v))bad('DOCUMENT_OPTIONS_INVALID')
   x[k]=v.replaceAll('$','').toUpperCase()
  }else if(k==='maxRows'){
   if(!positive(v)||v>1048576)bad('DOCUMENT_OPTIONS_INVALID');x[k]=v
  }else{
   if(typeof v!=='boolean')bad('DOCUMENT_OPTIONS_INVALID');x[k]=v
  }
 }
 if(format==='pptx')x.notes??=false
 if(format==='xlsx')x.values??=false
 return x
}
function same(a,b){return documentArtifactManifestBytes(a).equals(documentArtifactManifestBytes(b))}
function sameLocator(type,loc,format){
 if(!record(loc))return false
 switch(type){
 case 'pdf-page':return format==='pdf'&&positive(loc.page)&&keysAllowed(loc,['page','display'])&&(!own(loc,'display')||plain(loc.display))
 case 'docx-paragraph':return format==='docx'&&positive(loc.paragraph)&&keysAllowed(loc,['paragraph','display','headingLevel'])&&(!own(loc,'headingLevel')||positive(loc.headingLevel)&&loc.headingLevel<=6)&&(!own(loc,'display')||plain(loc.display))
 case 'docx-table-cell':return format==='docx'&&positive(loc.table)&&positive(loc.row)&&positive(loc.column)&&loc.columnKind==='physical-cell-ordinal'&&keysAllowed(loc,['table','row','column','columnKind','display'])&&(!own(loc,'display')||plain(loc.display))
 case 'pptx-slide':
 case 'pptx-notes':return format==='pptx'&&positive(loc.slide)&&keysAllowed(loc,['slide','display'])&&(!own(loc,'display')||plain(loc.display))
 case 'pptx-image':
 case 'pptx-shape':
 case 'pptx-table-cell':return format==='pptx'&&positive(loc.slide)&&typeof loc.shapeIdPath==='string'&&/^[1-9][0-9]*(\.[1-9][0-9]*)*$/.test(loc.shapeIdPath)&&loc.shapeIdPath.length<=384&&
   (type==='pptx-table-cell'?positive(loc.row)&&positive(loc.column)&&exactKeys(loc,['slide','shapeIdPath','row','column']):exactKeys(loc,['slide','shapeIdPath']))
 case 'xlsx-cell':return format==='xlsx'&&plain(loc.sheet,31)&&/^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(loc.cell)&&['formula','cached-formula-value','cell-value'].includes(loc.valueKind)&&exactKeys(loc,['sheet','cell','valueKind'])
 default:return false
 }
}
function anchorIdFor(type,loc){
 switch(type){
 case 'pdf-page':return 'page-'+loc.page
 case 'docx-paragraph':return 'p-'+loc.paragraph
 case 'docx-table-cell':return `t-${loc.table}-r-${loc.row}-c-${loc.column}`
 case 'pptx-slide':return `slide-${loc.slide}`
 case 'pptx-notes':return `slide-${loc.slide}-notes`
 case 'pptx-image':return `slide-${loc.slide}-image-${loc.shapeIdPath.replaceAll('.','-')}`
 case 'pptx-shape':return `slide-${loc.slide}-shape-${loc.shapeIdPath.replaceAll('.','-')}`
 case 'pptx-table-cell':return `slide-${loc.slide}-shape-${loc.shapeIdPath.replaceAll('.','-')}-r-${loc.row}-c-${loc.column}`
 // Workbook order is not derivable from the artifact alone; the trusted
 // actual parser emits original sheet ordinal + exact sheet name/location.
 case 'xlsx-cell':return null
 }
}
function saneCoverage(c){
 return exactKeys(c,['kind','scope','warnings','requested','processed','omitted'])&&['complete','partial','unavailable'].includes(c.kind)&&
 c.scope==='structural-text-and-original-raster'&&Array.isArray(c.warnings)&&c.warnings.every(x=>typeof x==='string'&&/^[A-Z0-9_]+$/.test(x))&&
 new Set(c.warnings).size===c.warnings.length&&record(c.requested)&&record(c.processed)&&record(c.omitted)&&!(c.kind==='complete'&&c.warnings.length)
}
// Verify a processor result against the exact already authorized source.
// A revision/digest alone is NOT a license to access a source or trust an
// arbitrary model-supplied receipt: callers MUST obtain it from the trusted
// native processor, not accept artifact fields as tool arguments.
export function verifyDocumentArtifact(result,expectedSource){
 const fail=()=>bad('DOCUMENT_ARTIFACT_INVALID')
 if(!record(result)||!record(result.artifact)||typeof result.markdown!=='string'||!(result.assetBytes instanceof Map))fail()
 const {artifact:a,markdown,assetBytes}=result, source=normalizeDocumentSource(expectedSource)
 if(!exactKeys(a,['schema','artifactId','source','processor','anchors','assets','coverage','outputs'])||a.schema!==DOCUMENT_ARTIFACT_SCHEMA||
 !same(normalizeDocumentSource(a.source),source))bad('DOCUMENT_ARTIFACT_SOURCE_MISMATCH')
 if(!exactKeys(a.processor,['id','version','options'])||a.processor.id!==DOCUMENT_PROCESSOR_ID||a.processor.version!==DOCUMENT_PROCESSOR_VERSION||
 !same(a.processor.options,normalizeDocumentOptions(source.format,a.processor.options)))fail()
 if(!saneCoverage(a.coverage)||!Array.isArray(a.anchors)||!Array.isArray(a.assets)||!Array.isArray(a.outputs)||a.artifactId!==documentArtifactId(a))fail()
 const manifestBytes=documentArtifactManifestBytes(a).length
 if(manifestBytes>MAX_DOCUMENT_RESULT_BYTES)bad('DOCUMENT_RESULT_TOO_LARGE')
 const bytes=Buffer.from(markdown,'utf8')
 if(bytes.length+manifestBytes>MAX_DOCUMENT_RESULT_BYTES)bad('DOCUMENT_RESULT_TOO_LARGE')
 const assets=new Map()
 let assetTotal=0
 for(const asset of a.assets){
  if(!exactKeys(asset,['assetId','sha256','size','mime','width','height','animated','framePolicy','locations'])||!hash(asset.sha256)||asset.assetId!=='asset-'+asset.sha256||
   assets.has(asset.assetId)||!positive(asset.size)||!positive(asset.width)||!positive(asset.height)||asset.width>65535||asset.height>65535||asset.width*asset.height>64_000_000||
   !assetTypes.has(asset.mime)||typeof asset.animated!=='boolean'||asset.framePolicy!=='first-frame'||!Array.isArray(asset.locations)||!asset.locations.length||
   asset.locations.some(x=>!sameLocator('pptx-image',x,source.format)))fail()
  assetTotal+=asset.size;if(assetTotal+manifestBytes+bytes.length>MAX_DOCUMENT_RESULT_BYTES)bad('DOCUMENT_RESULT_TOO_LARGE')
  const data=assetBytes.get(asset.assetId)
  if(!(data instanceof Uint8Array)||data.length!==asset.size||documentSha256(data)!==asset.sha256)fail()
  assets.set(asset.assetId,asset)
 }
 if(assetBytes.size!==assets.size)fail()
 const seen=new Set(),imageLocations=new Map()
 for(const anchor of a.anchors){
  if(!keysAllowed(anchor,['anchorId','locatorType','locator','locatorQuality','snippet','textSha256','snippetTruncated','assetId'])||
   !id(anchor.anchorId)||seen.has(anchor.anchorId)||!locators.has(anchor.locatorType)||!sameLocator(anchor.locatorType,anchor.locator,source.format)||anchor.locatorQuality!=='exact'||
   typeof anchor.snippet!=='string'||[...anchor.snippet].length>1600||!hash(anchor.textSha256)||
   (own(anchor,'snippetTruncated')?anchor.snippetTruncated!==true||[...anchor.snippet].length!==1600:documentSha256(Buffer.from(anchor.snippet))!==anchor.textSha256))fail()
  seen.add(anchor.anchorId)
  const expected=anchorIdFor(anchor.locatorType,anchor.locator)
  if(expected?anchor.anchorId!==expected:!new RegExp('^sheet-[1-9][0-9]*-'+anchor.locator.cell+'$').test(anchor.anchorId))fail()
  if(anchor.locatorType==='pptx-image'){
   if(anchor.snippet!==''||!assets.has(anchor.assetId))fail()
   const rows=imageLocations.get(anchor.assetId)??[];rows.push(anchor.locator);imageLocations.set(anchor.assetId,rows)
  }else if(own(anchor,'assetId'))fail()
 }
 for(const [id,asset] of assets)if(!same(asset.locations,imageLocations.get(id)??[]))fail()
 const expectedOutputs=[{kind:'markdown',sha256:documentSha256(bytes),size:bytes.length},...a.assets.map(x=>({kind:'asset',assetId:x.assetId,sha256:x.sha256,size:x.size,mime:x.mime}))]
 if(!same(a.outputs,expectedOutputs))fail()
 return result
}
