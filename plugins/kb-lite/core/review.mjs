import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { CoreFault, fail, wikiPath, canonicalDir, directory, createDir, exclusiveWrite, secureRead, treeFiles, writeTree, sha256, digestTree, jsonBytes, uuid, MAX_NOTE, MAX_PAGES, MAX_STAGE, ensureAuthorized } from './common.mjs'
import { writeCanonicalTree } from './kc-parity-vault.mjs'
import { resolveTemplate } from './templates.mjs'
import { invokeWorker } from './ingestion.mjs'
import { evidenceIndex, extractBytes, verifyOriginal, verifyReferencedVisual } from './evidence.mjs'

export const noteFile=x=>x.path.startsWith('wiki/')&&x.path.endsWith('.md')&&!x.path.endsWith('/index.md')
const textFile=(path,text)=>{const bytes=Buffer.from(text,'utf8');return {path,bytes,sha:sha256(bytes)}}
const titleOf=(path)=>path.slice(5,-3).split('/').join(' · ')
const encodeRel=(p)=>p.split('/').map(x=>encodeURIComponent(x)).join('/')
export function indexFor(state,files){
  const rows=files.filter(noteFile).sort((a,b)=>a.path.localeCompare(b.path)).map(x=>'- ['+titleOf(x.path).replace(/[[\]]/g,'')+']('+encodeRel(x.path)+')')
  return textFile('index.md','---\nokf_version: "0.3"\ntitle: '+JSON.stringify(state.label)+'\ndescription: "PAIR KB Lite published local Wiki"\n---\n\n# '+state.label+'\n\n'+rows.join('\n')+'\n')
}
export function appendLog(previous,time,detail){
  const day=time.slice(0,10),entry='- **review** | '+detail.replace(/[\r\n]/g,' ')
  const log=previous?.toString('utf8')||'# Vault Activity Log\n'
  const heading='## '+day
  if(log.split(/\r?\n/).includes(heading))return textFile('log.md',log.replace(heading,heading+'\n\n'+entry))
  const first=log.search(/^## \d{4}-\d{2}-\d{2}$/m)
  const next=first>=0?log.slice(0,first)+heading+'\n\n'+entry+'\n\n'+log.slice(first):log+'\n'+heading+'\n\n'+entry+'\n'
  return textFile('log.md',next)
}
export const emptyPurpose=state=>textFile('purpose.md','# Purpose\n\n'+state.label+' — local evidence-based knowledge. Unverified, unknown or conflicting claims remain distinguishable.\n')
export function changeList(before,after){
  const a=new Map(before.filter(x=>!x.path.startsWith('raw/')).map(x=>[x.path,x]))
  const b=new Map(after.filter(x=>!x.path.startsWith('raw/')).map(x=>[x.path,x]))
  const out=[]
  for(const path of [...new Set([...a.keys(),...b.keys()])].sort()){
    const old=a.get(path),next=b.get(path)
    if(old?.sha===next?.sha)continue
    out.push({path,kind:!old?'added':!next?'deleted':'modified',before:old?.bytes?.toString('utf8')??null,after:next?.bytes?.toString('utf8')??null,beforeSha:old?.sha??null,afterSha:next?.sha??null})
  }
  return out
}
export function mergePages(base,pages,deletePaths=[],{kcCanonical=false}={}){
  if(!Array.isArray(pages)||!Array.isArray(deletePaths)||pages.length+deletePaths.length>MAX_PAGES)fail('INVALID_DRAFT_PAGES')
  const map=new Map(base.filter(x=>kcCanonical?!['index.md','log.md','purpose.md'].includes(x.path):x.path.startsWith('raw/')||noteFile(x)).map(x=>[x.path,x]))
  const input=new Set()
  for(const path of deletePaths){wikiPath(path);if(path.endsWith('/index.md')||input.has(path))fail('INVALID_DRAFT_PAGES');input.add(path);map.delete(path)}
  for(const u of pages){
    if(!u||typeof u.markdown!=='string')fail('INVALID_DRAFT_PAGES')
    wikiPath(u.path);if(u.path.endsWith('/index.md')||input.has(u.path))fail('INVALID_DRAFT_PAGES')
    input.add(u.path);const f=textFile(u.path,u.markdown)
    if(f.bytes.length>MAX_NOTE)fail('STAGE_LIMIT')
    map.set(u.path,f)
  }
  const files=[...map.values()]
  if(!kcCanonical&&(files.length>MAX_PAGES||files.reduce((n,x)=>n+x.bytes.length,0)>MAX_STAGE))fail('STAGE_LIMIT')
  const seen=new Set()
  for(const f of files){const key=f.path.normalize('NFC').toLowerCase();if(seen.has(key))fail('STAGE_PATH_COLLISION');seen.add(key)}
  return files
}
export async function stageWithDocs(root,state,published,selected,opts={}){
  const files=opts.publishedFiles??await treeFiles(published)
  const map=new Map(files.map(f=>[f.path,f]))
  const selectedEvidence=[],seen=new Set()
  if(!Array.isArray(selected)||selected.length===0||selected.length>64)fail('DRAFT_SOURCES_REQUIRED')
  const requested=opts.nativeRawDocVersions??[], exact=new Set(selected.map(r=>r.docId+'/'+r.versionId)),nativeRaw=new Set()
  if(!Array.isArray(requested)||requested.length>selected.length||requested.length&&typeof opts.guard!=='function')fail('NATIVE_RAW_SOURCE_SCOPE_INVALID')
  for(const r of requested){
    const key=r?.docId+'/'+r?.versionId
    if(!exact.has(key)||nativeRaw.has(key))fail('NATIVE_RAW_SOURCE_SCOPE_INVALID')
    nativeRaw.add(key)
  }
  for(const ref of selected){
    const k=ref.docId+'/'+ref.versionId
    if(seen.has(k))continue;seen.add(k);await ensureAuthorized(opts)
    const {v,anchors}=await evidenceIndex(root,state,ref.docId,ref.versionId)
    if(['failed','unparsed'].includes(v.parseState)&&(!nativeRaw.has(k)||!anchors.some(a=>a.anchorId==='file'&&a.locatorType==='file'&&a.locatorQuality==='file-level')))fail('SOURCE_EXTRACTION_UNAVAILABLE')
    const bytes=await extractBytes(root,state,ref.docId,ref.versionId)
    const path='raw/'+ref.docId+'/'+ref.versionId+'.md'
    map.set(path,{path,bytes,sha:sha256(bytes)})
    selectedEvidence.push({docId:ref.docId,versionId:ref.versionId,displayName:v.displayName,sourceSha256:v.sha256,sourceSize:v.size,coverage:v.coverage,...(v.kcRawPath?{nativeRawResource:'/'+v.kcRawPath}:{}),...(['failed','unparsed'].includes(v.parseState)?{nativeRawRequired:true}:{}),...(v.visualCoverage?{visualCoverage:v.visualCoverage}:{}),resource:'/'+path,anchorCount:anchors.length})
  }
  return {files:[...map.values()],selectedEvidence}
}
export async function inspectCandidate({root,state,files,base,selected,runtime,job,opts,restore=false,nativeOperation=false,nativeAuthoring=false,directories=[]}){
  const allowed={},known={},visualRefs=new Set()
  const chosen=new Set(selected.map(x=>x.docId+'/'+x.versionId))
  for(const doc of state.documents)for(const ver of doc.versions){
    await ensureAuthorized(opts)
    const k=doc.docId+'/'+ver.versionId,{anchors}=await evidenceIndex(root,state,doc.docId,ver.versionId)
    known[k]=anchors.map(x=>x.anchorId)
    for(const a of anchors)if(a.asset)visualRefs.add(k+'/'+a.anchorId)
    if(restore||nativeOperation||chosen.has(k))allowed[k]=known[k]
  }
  const changes=changeList(base,files), changed=changes.filter(noteFile).map(x=>x.path)
  const candidate=join(job,'candidate');await createDir(candidate);await createDir(join(candidate,'wiki'))
  if(state.kcCanonical)await writeCanonicalTree(candidate,{files,directories},opts)
  else await writeTree(candidate,files)
  const v=await invokeWorker(runtime,job,{kind:'inspect',templateId:state.template.templateId,templateSchema:resolveTemplate(state,state.template.templateId,state.template.version),known,allowed,changed:restore?[]:changed,nativeCanonical:state.kcCanonical===true,nativeOperation,nativeAuthoring},opts)
  const checked=new Set(),visualChecked=new Set()
  for(const note of v.notes??[])for(const ref of note.evidence??[]){
    const k=ref.docId+'/'+ref.versionId
    if(!checked.has(k)){checked.add(k);await verifyOriginal(root,state,ref.docId,ref.versionId);await ensureAuthorized(opts)}
    const a=k+'/'+ref.anchorId;if(visualRefs.has(a)&&!visualChecked.has(a)){visualChecked.add(a);await verifyReferencedVisual(root,state,ref,opts)}
  }
  return {...v,changes}
}
