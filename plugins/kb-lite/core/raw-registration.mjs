// PAIR registration of user-selected originals already admitted to a local KC
// snapshot. No file upload, extraction subprocess, Agent call, or vault write.
import {dirname, join, posix} from 'node:path'
import {MAX_SOURCE, canonicalDir, checkedChildren, confirmDir, fail, objectId, secureRead, sha256} from './common.mjs'
import {validateCanonicalRelative} from './kc-parity-vault.mjs'

const mime=Object.freeze({pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',md:'text/markdown',txt:'text/plain',csv:'text/csv',xls:'application/vnd.ms-excel',html:'application/octet-stream',mhtml:'application/octet-stream'})
export const inventoryFormat=path=>posix.extname(path).slice(1).toLowerCase()
export const rawRegistrationFormats=Object.freeze(Object.keys(mime))
export const rawOnlyProjection=()=>Buffer.from('# Original only\n\nNo extraction was requested. Use the selected original with an authorized document Skill or native source tool.\n')
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)

export function rawRegistrationReason(row,formats=rawRegistrationFormats,maxBytes=MAX_SOURCE){
  if(!['pair-original','raw-original'].includes(row.classification))return 'NOT_ORIGINAL'
  if(row.pairRef?.archived)return 'DOCUMENT_ARCHIVED'
  const format=inventoryFormat(row.path)
  if(!Object.hasOwn(mime,format)||!formats.includes(format))return 'FILE_NOT_SUPPORTED'
  if(!Number.isSafeInteger(row.size)||row.size<=0)return 'EMPTY_SOURCE'
  if(row.size>Math.min(MAX_SOURCE,maxBytes))return 'SOURCE_TOO_LARGE'
  return null
}

export function checkRawSelection(sources){
  if(!Array.isArray(sources)||!sources.length||sources.length>64)fail('DOCUMENT_SELECTION_REQUIRED')
  for(const x of sources){
    if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!['path','sha256'].includes(k))||typeof x.path!=='string'||x.path.length>8192||!x.path.startsWith('raw/')||!hex(x.sha256))fail('INVALID_SELECTION')
    validateCanonicalRelative(x.path)
  }
}

// One real file-level evidence anchor, never invented page, sheet, or text
// coverage. UTF-8 text uses the immutable original as its own projection.
export function registeredVersion(file,{snapshotId,snapshotDigest,rawPath,relativeSource}){
  const {bytes,displayName,versionId,importedAt}=file
  const format=inventoryFormat(rawPath)
  if(!Object.hasOwn(mime,format))fail('FORMAT_UNSUPPORTED')
  let text
  if(['txt','md'].includes(format)&&bytes.length<=4*1024*1024){
    try{const t=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(!t.includes('\u0000'))text=t}catch{/* binary or non-UTF8: keep the exact original */}
  }
  const src=sha256(bytes),projection=text===undefined?'native-original':'utf8-original'
  const anchors=[{anchorId:'file',locatorType:'file',locator:{display:'Original file'},locatorQuality:'file-level',snippet:text?.slice(0,320)??''}]
  return {anchors,version:{versionId,importedAt,displayName,format,mime:mime[format],sha256:src,size:bytes.length,
    parseState:text===undefined?'unparsed':'ready',coverage:text===undefined?{kind:'unavailable',textOnly:false,warnings:['KC_ORIGINAL_NOT_PREEXTRACTED']}:{kind:'complete',textOnly:true,warnings:['FILE_LEVEL_EVIDENCE']},
    kcRawPath:rawPath,kcRawSha256:src,anchorCount:1,extractSha256:text===undefined?sha256(rawOnlyProjection()):src,
    kcInventorySource:{kind:'kc-snapshot-raw-v1',snapshotId,snapshotDigest,path:rawPath,sha256:src,size:bytes.length,projection,...(relativeSource?{relativeSource}:{})}}}
}

// This is a reference to an immutable snapshot INSIDE PAIR's own library,
// never the bound user's directory or a caller-supplied filesystem path. The
// snapshot stays in history, so later imports or restores cannot retarget it.
export async function readRegisteredOriginal(root,v){
  const ref=v.kcInventorySource
  if(ref?.kind!=='kc-snapshot-raw-v1'||!objectId(ref.snapshotId)||!hex(ref.snapshotDigest)||!hex(ref.sha256)||ref.sha256!==v.sha256||ref.sha256!==v.kcRawSha256||
    !Number.isSafeInteger(ref.size)||ref.size!==v.size||ref.size<=0||ref.size>MAX_SOURCE||typeof ref.path!=='string'||!ref.path.startsWith('raw/')||ref.path!==v.kcRawPath||
    !Object.hasOwn(mime,v.format)||inventoryFormat(ref.path)!==v.format||!['utf8-original','native-original'].includes(ref.projection))fail('STATE_INVALID')
  const parts=validateCanonicalRelative(ref.path),snapshot=await checkedChildren(root,'snapshots',ref.snapshotId),path=join(snapshot,...parts),parent=await canonicalDir(dirname(path))
  const bytes=await secureRead(path,MAX_SOURCE)
  if(bytes.length!==ref.size||sha256(bytes)!==ref.sha256)fail('ORIGINAL_CHANGED')
  await confirmDir(parent);await confirmDir(root)
  return bytes
}
