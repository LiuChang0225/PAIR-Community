import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import * as fs from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createDocumentProcessor} from '../host/document-processor.mjs'
import {verifyDocumentArtifact,documentArtifactId,documentArtifactManifestBytes,normalizeDocumentSource,MAX_DOCUMENT_SOURCE_BYTES,MAX_DOCUMENT_RESULT_BYTES} from '../host/artifact.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const python=process.env.PAIR_DOCUMENT_TEST_PYTHON
async function setup(t){
 assert.ok(python,'Explicit qualified Python required')
 const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-doc-processing-test-')))
 t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const fixtures=join(root,'fixtures'), jobRoot=join(root,'jobs')
 await fs.mkdir(jobRoot,{mode:0o700})
 await promisify(execFile)(python,['-I','-B','-X','utf8',fileURLToPath(new URL('./fixtures.py',import.meta.url)),fixtures])
 const stop=new AbortController(),worker=createDocumentProcessor({pythonPath:python,jobRoot,signal:stop.signal})
 t.after(()=>worker.close())
 async function input(format,options={}){
  const bytes=await fs.readFile(join(fixtures,'source.'+format))
  return {source:{sourceId:'synthetic-doc',versionId:'synthetic-version',sha256:sha(bytes),size:bytes.length,format,displayName:'Synthetic source.'+format},bytes,processor:'pair-document-v1',options,guard:async()=>true}
 }
 return {input,worker,root,fixtures,jobRoot,stop}
}
function receipt(result,input){
 const {artifact,markdown,assetBytes}=result
 assert.equal(artifact.schema,'pair.document-processing/v1')
 assert.deepEqual(artifact.source,input.source)
 assert.equal(artifact.processor.id,input.processor)
 assert.match(artifact.artifactId,/^artifact-[a-f0-9]{64}$/)
 assert.equal(artifact.outputs.find(x=>x.kind==='markdown').sha256,sha(Buffer.from(markdown)))
 for(const asset of artifact.assets){const bytes=assetBytes.get(asset.assetId);assert.equal(bytes.length,asset.size);assert.equal(sha(bytes),asset.sha256)}
 assert.equal(sha(input.bytes),input.source.sha256)
 assert.ok(!JSON.stringify(artifact).includes('/tmp/'))
}
test('actual pypdf page slice has exact page-two text/locator, omits other pages with truthful coverage and reproducible artifact',async t=>{
 const {input,worker,jobRoot}=await setup(t),req=await input('pdf',{pages:[2]})
 const first=await worker.process(req);receipt(first,req)
 assert.match(first.markdown,/Exact page two clearance 1.20 mm/)
 assert.doesNotMatch(first.markdown,/Synthetic page one|Synthetic page three/)
 assert.deepEqual(first.artifact.anchors.filter(x=>x.locatorType==='pdf-page').map(x=>x.locator.page),[2])
 assert.equal(first.artifact.coverage.kind,'partial');assert.equal(first.artifact.coverage.omitted.pages,2)
 assert.equal((await worker.process(req)).artifact.artifactId,first.artifact.artifactId)
 await assert.rejects(worker.process({...req,options:{pages:[4]}}),{code:'DOCUMENT_SELECTION_INVALID'})
 assert.deepEqual(await fs.readdir(jobRoot),[])
})
test('actual python-docx preserves heading, paragraph/table source order and exact physical table cells',async t=>{
 const {input,worker}=await setup(t),req=await input('docx'),r=await worker.process(req);receipt(r,req)
 assert.match(r.markdown,/# Exact heading/)
 assert.ok(r.markdown.indexOf('Before table')<r.markdown.indexOf('A-31'))
 assert.ok(r.markdown.indexOf('A-31')<r.markdown.indexOf('After table'))
 const cell=r.artifact.anchors.find(x=>x.snippet==='1.20 mm')
 assert.equal(cell.locatorType,'docx-table-cell');assert.deepEqual([cell.locator.table,cell.locator.row,cell.locator.column],[1,2,2])
})
test('actual python-pptx selected slide notes and original embedded picture bytes with exact placement',async t=>{
 const {input,worker,fixtures}=await setup(t),req=await input('pptx',{slides:[2],notes:true}),r=await worker.process(req);receipt(r,req)
 assert.match(r.markdown,/Exact speaker note for slide two/)
 assert.doesNotMatch(r.markdown,/Synthetic slide 1/)
 const note=r.artifact.anchors.find(x=>x.locatorType==='pptx-notes')
 assert.equal(note.locator.slide,2)
 assert.ok(r.artifact.anchors.some(x=>x.locatorType==='pptx-slide'&&x.locator.slide===2))
 const image=r.artifact.assets[0]
 assert.ok(image);assert.equal(image.sha256,sha(await fs.readFile(join(fixtures,'fixture-image.png'))))
 assert.equal(image.locations[0].slide,2);assert.match(image.locations[0].shapeIdPath,/^[0-9.]+$/)
 assert.equal(r.artifact.coverage.omitted.slides,1)
 assert.equal(r.artifact.coverage.kind,'partial')
})
test('actual openpyxl selected sheets/range/maxRows retains exact addresses, formula intent and explicit omitted range',async t=>{
 const {input,worker}=await setup(t),req=await input('xlsx',{sheets:['Main','Other'],range:'A1:C4',maxRows:2,values:false}),r=await worker.process(req);receipt(r,req)
 assert.match(r.markdown,/Other sheet exact/);assert.match(r.markdown,/=1\+2/)
 assert.doesNotMatch(r.markdown,/Excluded row|A-2/)
 const formula=r.artifact.anchors.find(x=>x.locator.sheet==='Main'&&x.locator.cell==='B2')
 assert.equal(formula.snippet,'=1+2');assert.equal(formula.locator.valueKind,'formula')
 assert.equal(r.artifact.coverage.kind,'partial');assert.ok(r.artifact.coverage.warnings.includes('XLSX_MAX_ROWS_APPLIED'))
 const values=await worker.process({...req,options:{...req.options,values:true}})
 assert.ok(values.artifact.coverage.warnings.includes('XLSX_FORMULA_CACHE_MISSING'))
 assert.ok(!values.artifact.anchors.some(x=>x.locator.sheet==='Main'&&x.locator.cell==='B2'))
 await assert.rejects(worker.process({...req,options:{sheets:['Unknown']}}),{code:'DOCUMENT_SELECTION_INVALID'})
})
test('immutable input mismatch, unapproved options, denied/revoked scope and cleanup',async t=>{
 const {input,worker,jobRoot}=await setup(t),req=await input('pdf')
 await assert.rejects(worker.process({...req,source:{...req.source,sha256:'0'.repeat(64)}}),{code:'DOCUMENT_SOURCE_CHANGED'})
 await assert.rejects(worker.process({...req,options:{path:'/anything'}}),{code:'DOCUMENT_OPTIONS_INVALID'})
 await assert.rejects(worker.process({...req,guard:async()=>false}),{code:'SCOPE_REVOKED'})
 let n=0;await assert.rejects(worker.process({...req,guard:async()=>++n<3}),{code:'SCOPE_REVOKED'})
 assert.deepEqual(await fs.readdir(jobRoot),[])
})

test('same exported validator checks canonical manifest, selected source, full markdown, asset bytes and anchor consistency',async t=>{
 const {input,worker}=await setup(t), req=await input('pptx',{slides:[2],notes:true}),result=await worker.process(req)
 assert.equal(verifyDocumentArtifact(result,req.source),result)
 assert.equal(documentArtifactId(result.artifact),result.artifact.artifactId)
 assert.deepEqual(documentArtifactManifestBytes(result.artifact),documentArtifactManifestBytes(Object.fromEntries(Object.entries(result.artifact).reverse())))
 assert.throws(()=>verifyDocumentArtifact(result,{...req.source,versionId:'different-version'}),{code:'DOCUMENT_ARTIFACT_SOURCE_MISMATCH'})
 assert.throws(()=>verifyDocumentArtifact({...result,markdown:result.markdown+'unreviewed text'},req.source),{code:'DOCUMENT_ARTIFACT_INVALID'})
 const assets=new Map(result.assetBytes);assets.set(result.artifact.assets[0].assetId,Buffer.from('unreviewed bytes'))
 assert.throws(()=>verifyDocumentArtifact({...result,assetBytes:assets},req.source),{code:'DOCUMENT_ARTIFACT_INVALID'})
 const a=structuredClone(result.artifact);a.anchors.find(x=>x.locatorType==='pptx-image').locator.slide=1;a.artifactId=documentArtifactId(a)
 assert.throws(()=>verifyDocumentArtifact({...result,artifact:a},req.source),{code:'DOCUMENT_ARTIFACT_INVALID'})
})
test('all spreadsheet sheets/rows are default and narrowing is explicit, never a hidden first-sheet or 50-row cap',async t=>{
 const {input,worker}=await setup(t),req=await input('xlsx'),r=await worker.process(req)
 assert.match(r.markdown,/Other sheet exact/)
 assert.match(r.markdown,/Excluded row/)
 assert.match(r.markdown,/Beyond former fixed row cap/)
 assert.ok(r.artifact.anchors.some(x=>x.locator.sheet==='Main'&&x.locator.cell==='A60'))
 assert.equal(r.artifact.coverage.omitted.sheets,0)
 assert.equal(r.artifact.coverage.omitted.rowsBySheet.Main,0)
 assert.ok(r.artifact.anchors.some(x=>x.locator.sheet==='Main'&&x.locator.cell==='A4'))
 assert.ok(r.artifact.anchors.some(x=>x.locator.sheet==='Other'&&x.locator.cell==='C2'))
 await assert.rejects(worker.process({...req,options:{range:'A1:XFD1048576'}}),{code:'DOCUMENT_RANGE_TOO_LARGE'})
})
test('caller cancellation after private stage and owner close await scratch cleanup',async t=>{
 const {input,worker,jobRoot}=await setup(t),req=await input('pdf')
 const stop=new AbortController();let checks=0
 await assert.rejects(worker.process({...req,signal:stop.signal,guard:async()=>{if(++checks===3)setTimeout(()=>stop.abort(),5);return true}}),{code:'SCOPE_REVOKED'})
 assert.deepEqual(await fs.readdir(jobRoot),[])
 const pending=worker.process(req);const stopped=worker.close()
 await assert.rejects(pending,{code:'SCOPE_REVOKED'});await stopped
 assert.deepEqual(await fs.readdir(jobRoot),[])
})

test('generic processing uses native OfficeKit 50 MiB input/100 MiB combined output envelope rather than KB storage boundary',()=>{
 assert.equal(MAX_DOCUMENT_SOURCE_BYTES,50*1024*1024);assert.equal(MAX_DOCUMENT_RESULT_BYTES,100*1024*1024)
 const source={sourceId:'synthetic-doc',versionId:'version',format:'pdf',displayName:'Source.pdf',sha256:'0'.repeat(64),size:50*1024*1024}
 assert.equal(normalizeDocumentSource(source).size,source.size)
 assert.throws(()=>normalizeDocumentSource({...source,size:source.size+1}),{code:'DOCUMENT_SOURCE_INVALID'})
})
test('actual sparse XLSX cells determine extent despite stale, missing or inflated producer dimensions; explicit range and budget remain honest',async t=>{
 const {root,worker,jobRoot}=await setup(t)
 const script=String.raw`
from openpyxl import Workbook
from pathlib import Path
from zipfile import ZipFile
import re, sys
root=Path(sys.argv[1])
def book(name,address):
    w=Workbook(); s=w.active;s.title="Extent";s["A1"]="Start";s[address]="Decisive far cell"
    w.save(root/name)
def variant(origin,name,ref):
    with ZipFile(root/origin) as src, ZipFile(root/name,"w") as dst:
        for info in src.infolist():
            data=src.read(info.filename)
            if info.filename=="xl/worksheets/sheet1.xml":
                replacement=b"" if ref is None else ('<dimension ref="'+ref+'"/>').encode()
                data,n=re.subn(rb'<dimension ref="[^"]+"\s*/>',replacement,data,count=1)
                assert n==1
            dst.writestr(info,data)
book("actual.xlsx","C60")
variant("actual.xlsx","stale.xlsx","A1:A1")
variant("actual.xlsx","inflated.xlsx","A1:XFD1048576")
variant("actual.xlsx","missing.xlsx",None)
book("extreme-original.xlsx","XFD1048576")
variant("extreme-original.xlsx","extreme-stale.xlsx","A1:A1")
`
 await promisify(execFile)(python,['-I','-B','-X','utf8','-c',script,root])
 const request=async(name,options={})=>{
  const bytes=await fs.readFile(join(root,name))
  return {source:{sourceId:'extent-doc',versionId:name,sha256:sha(bytes),size:bytes.length,format:'xlsx',displayName:name},bytes,processor:'pair-document-v1',options,guard:()=>true}
 }
 for(const name of ['stale.xlsx','inflated.xlsx','missing.xlsx']){
  const req=await request(name),r=await worker.process(req);receipt(r,req)
  assert.match(r.markdown,/Decisive far cell/)
  assert.ok(r.artifact.anchors.some(a=>a.locator.sheet==='Extent'&&a.locator.cell==='C60'&&a.snippet==='Decisive far cell'))
  assert.equal(r.artifact.coverage.kind,'complete')
  assert.equal(r.artifact.coverage.processed.sheetRanges[0].originalExtent,'A1:C60')
  assert.equal(r.artifact.coverage.omitted.rowsBySheet.Extent,0)
 }
 const narrow=await worker.process(await request('stale.xlsx',{range:'A1:A1'}))
 assert.equal(narrow.artifact.coverage.kind,'partial')
 assert.ok(narrow.artifact.coverage.warnings.includes('XLSX_RANGE_PARTIAL'))
 assert.equal(narrow.artifact.coverage.omitted.rowsBySheet.Extent,59)
 assert.doesNotMatch(narrow.markdown,/Decisive far cell/)
 const capped=await worker.process(await request('stale.xlsx',{maxRows:10}))
 assert.equal(capped.artifact.coverage.kind,'partial')
 assert.ok(capped.artifact.coverage.warnings.includes('XLSX_MAX_ROWS_APPLIED'))
 assert.equal(capped.artifact.coverage.processed.sheetRanges[0].rowLimitOmitted,50)
 assert.equal(capped.artifact.coverage.omitted.rowsBySheet.Extent,50)
 assert.doesNotMatch(capped.markdown,/Decisive far cell/)
 await assert.rejects(worker.process(await request('extreme-stale.xlsx')),{code:'DOCUMENT_RANGE_TOO_LARGE'})
 const far=await request('extreme-stale.xlsx',{range:'XFD1048576:XFD1048576'})
 const selected=await worker.process(far);receipt(selected,far)
 assert.match(selected.markdown,/Decisive far cell/)
 assert.ok(selected.artifact.anchors.some(a=>a.locator.cell==='XFD1048576'))
 assert.equal(selected.artifact.coverage.processed.sheetRanges[0].originalExtent,'A1:XFD1048576')
 assert.equal(selected.artifact.coverage.kind,'partial')
 assert.equal(selected.artifact.coverage.omitted.rowsBySheet.Extent,1048575)
 assert.deepEqual(await fs.readdir(jobRoot),[])
})
