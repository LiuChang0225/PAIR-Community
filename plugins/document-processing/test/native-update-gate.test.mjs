import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join} from 'node:path'
import {createRequire,syncBuiltinESMExports} from 'node:module'
import fsDefault from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {apply,inject} from '../host/native-plugin.mjs'

const anchor=process.env.PAIR_TEST_NATIVE_DOC_ANCHOR
const scratch=process.env.PAIR_TEST_SCRATCH
const sha=x=>createHash('sha256').update(x).digest('hex')
const digest=/^[0-9a-f]{64}$/
const deferred=()=>Promise.withResolvers()
function pdf(){
 const stream='BT /F1 12 Tf 36 100 Td (PAIR gate synthetic page) Tj ET\n'
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream']
 let body='%PDF-1.4\n';const offsets=[0]
 for(const [i,o] of objs.entries()){offsets.push(Buffer.byteLength(body));body+=(i+1)+' 0 obj\n'+o+'\nendobj\n'}
 const xref=Buffer.byteLength(body)
 body+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n'
 return Buffer.from(body)
}
const options={skip:!anchor||!scratch,timeout:120000}
async function assertInert(root){
 const base=join(root,'pair-shared-document-toolbox'),entries=await fs.readdir(base)
 assert.equal(entries.length,2)
 const run=join(base,entries.find(x=>x.startsWith('document-run-')))
 const thin=join(base,entries.find(x=>x.startsWith('thin-env-')))
 assert.deepEqual((await fs.readdir(run)).sort(),['jobs','results'])
 assert.deepEqual(await fs.readdir(join(run,'jobs')),[])
 assert.deepEqual(await fs.readdir(join(run,'results')),[])
 assert.deepEqual((await fs.readdir(thin)).sort(),['bin','lib','pyvenv.cfg'])
}
async function mount(t){
 const root=await fs.realpath(await fs.mkdtemp(join(scratch,'doc-update-')))
 const require=createRequire(anchor),load=async name=>import(pathToFileURL(require.resolve(name)).href)
 const {Context}=await load('@deepseek-ai/cordis')
 const ctx=new Context();t.after(async()=>{await ctx.fiber.dispose();await fs.rm(root,{recursive:true,force:true})})
 for(const pkg of ['@deepseek-ai/dsh-session-data-persisted','@deepseek-ai/dsh-session-projection','@deepseek-ai/dsh-system-prompt','@deepseek-ai/dsh-tools'])await ctx.plugin((await load(pkg)).default)
 const {NativeToolRegistry}=await load('@deepseek-ai/dsh-tools/pipeline');ctx.tools.setRoot(new NativeToolRegistry())
 const bytes=pdf(),inputPath=join(root,'synthetic.pdf')
 await fs.writeFile(inputPath,bytes,{flag:'wx'})
 const nativeFs={resolve:async input=>({displayPath:input,opaque:input}),processPath:t=>t.opaque,stat:async()=>({type:'file',size:bytes.length,version:'v1'}),readByteRange:async()=>bytes.subarray(0,1),readBytes:async()=>bytes}
 const agent={id:'fixture',session:{id:'fixture',requestHeader:()=>({tools:[{name:'pair_document_extract'}]})},ctx}
 ctx.provide('fs',nativeFs);ctx.provide('workingDirectory',{ensure:async()=>root});ctx.provide('agents',{get:id=>id===agent.id?agent:undefined})
 ctx.provide('profileContext',{home:root,installAnchor:anchor})
 const fiber=ctx.plugin({name:'native-doc-gate-proof',inject,apply},{standardBundle:true})
 await fiber.await()
 for(let i=0;i<200&&!ctx.get('pairDocumentProcessing',false);i++)await new Promise(r=>setTimeout(r,25))
 const processing=ctx.get('pairDocumentProcessing'),runtime=ctx.get('pairDocumentRuntime')
 assert(processing&&runtime,'actual native mounted services required')
 ctx.emit('agent/created',{agent})
 const signal=new AbortController().signal
 const request={processor:'pair-document-v1',source:{sourceId:'proof',versionId:'v1',sha256:sha(bytes),size:bytes.length,format:'pdf',displayName:'synthetic.pdf'},bytes,options:{pages:[1]},signal,guard:async()=>true}
 return {ctx,fiber,root,bytes,processing,runtime,request,signal,agent,inputPath,nativeFs}
}
test('actual mounted native owner: accepted PDF settles while fenced, new roots reject, reversible reopen, original disposer proves exact inert retention',options,async t=>{
 const {ctx,fiber,root,processing,runtime,request,signal}=await mount(t)
 const thin=(await runtime.resolveVerified()).root
 const entered=deferred(),release=deferred()
 let work
 try{
  work=processing.process({...request,guard:async()=>{entered.resolve();await release.promise;return true}})
  await entered.promise
  const p=processing.fenceForUpdate()
  assert.match(p.epoch,/^[0-9a-f-]{36}$/);assert(p.valid());assert.equal(p.quiet(),false)
  const rejected=Promise.all([assert.rejects(processing.process(request)),assert.rejects(runtime.resolve()),assert.rejects(runtime.resolveVerified())])
  const short=new AbortController();const pendingDrain=p.drain(short.signal);short.abort(new Error('deadline'))
  await assert.rejects(pendingDrain);await rejected
  assert.equal(p.quiet(),false);assert(p.valid());p.reopen();assert.equal(p.valid(),false)
  const q=processing.fenceForUpdate();assert.equal(q.quiet(),false)
  release.resolve()
  const out=await work;assert.match(out.markdown,/PAIR gate synthetic page/)
  assert.match(await q.drain(signal),digest);assert(q.quiet())
  await assert.rejects(q.confirmDisposed(signal))
  await fiber.dispose()
  assert.match(await q.confirmDisposed(signal),digest)
  assert.equal(ctx.get('pairDocumentProcessing',false),undefined)
  assert.equal(ctx.get('pairDocumentRuntime',false),undefined)
  assert((await fs.lstat(thin)).isDirectory())
  await assertInert(root)
  assert.equal(q.valid(),false);assert.throws(()=>q.reopen())
 }finally{release.resolve();await work?.catch(()=>{})}
})

test('actual native registered extract continues through its nested processor under the fence; result page and runtime roots stop',options,async t=>{
 const {ctx,fiber,root,processing,runtime,signal,agent,inputPath,nativeFs}=await mount(t)
 const tool=ctx.tools.get('pair_document_extract',agent),page=ctx.tools.get('pair_document_result_page',agent),load=ctx.tools.get('load_workspace_dependencies',agent)
 assert(tool&&page&&load,'native Tool entries must exist for this admitted synthetic Agent')
 const exec={agent,signal};const entered=deferred(),release=deferred();const read=nativeFs.readBytes
 nativeFs.readBytes=async(...args)=>{entered.resolve();await release.promise;return read(...args)}
 let work
 try{
  work=tool.execute({input:inputPath,options:{pages:[1]}},exec)
  await entered.promise
  const p=processing.fenceForUpdate();assert.equal(p.quiet(),false)
  await assert.rejects(tool.execute({input:inputPath},exec),{code:'DOCUMENT_UPDATE_FENCED'})
  await assert.rejects(load.execute({},exec),{code:'DOCUMENT_UPDATE_FENCED'})
  release.resolve()
  const result=await work;const field=result.fields.find(x=>x.field==='markdown')
  const readResult={receiptId:result.receiptId,field:field.field,expectedSha256:field.sha256,offset:0,maxBytes:65536}
  await assert.rejects(page.execute(readResult,exec),{code:'DOCUMENT_UPDATE_FENCED'})
  assert.equal(p.quiet(),false);p.reopen()
  const detail=await page.execute(readResult,exec);assert.match(detail.text,/PAIR gate synthetic page/)
  assert.equal(sha(Buffer.from(detail.data,'base64')),field.sha256)
  const cached=processing.fenceForUpdate();assert.equal(cached.quiet(),false)
  const budget=new AbortController(),waiting=cached.drain(budget.signal);budget.abort(new Error('cached result still live'))
  await assert.rejects(waiting);cached.reopen()
  const close=ctx.tools.get('pair_document_result_close',agent)
  await close.execute({receiptId:result.receiptId},exec)
  const q=processing.fenceForUpdate();assert.match(await q.drain(signal),digest)
  await ctx.fiber.dispose() // whole native root path used by controlled stop
  assert.match(await q.confirmDisposed(signal),digest)
  await assertInert(root)
 }finally{release.resolve();await work?.catch(()=>{});nativeFs.readBytes=read}
})
test('physical original disposer failure cannot manufacture a positive receipt despite Cordis returning',options,async t=>{
 const {fiber,root,processing,signal}=await mount(t)
 const p=processing.fenceForUpdate();assert.match(await p.drain(signal),digest)
 const parent=join(root,'pair-shared-document-toolbox')
 const run=join(parent,(await fs.readdir(parent)).find(n=>n.startsWith('document-run-')))
 await fs.rename(join(run,'jobs'),join(run,'jobs-original'))
 await fs.mkdir(join(run,'jobs'),{mode:0o700}) // synthetic replaced physical generation
 await fiber.dispose()
 await assert.rejects(p.confirmDisposed(signal))
 assert.throws(()=>p.reopen())
})

// Reproduce the independent final-delete boundary exactly: if the former
// recursive path deletion is attempted, swap the actual generation and insert
// foreign content. A safe updater must not enter that operation at all.
test('actual native update never invokes final recursive rm of either generation',options,async t=>{
 const {fiber,root,processing,runtime,signal}=await mount(t)
 const thin=(await runtime.resolveVerified()).root,p=processing.fenceForUpdate()
 assert.match(await p.drain(signal),digest)
 const parent=join(root,'pair-shared-document-toolbox'),run=join(parent,(await fs.readdir(parent)).find(n=>n.startsWith('document-run-')))
 const ordinaryRm=fsDefault.rm,swaps=[]
 fsDefault.rm=async(path,opts)=>{
  if([run,thin].includes(path)&&!swaps.includes(path)){
   swaps.push(path);await fs.rename(path,path+'-actual-original');await fs.mkdir(path,{mode:0o700})
   await fs.writeFile(join(path,'foreign-synthetic-marker'),'do not delete',{flag:'wx'})
  }
  return ordinaryRm(path,opts)
 }
 syncBuiltinESMExports()
 try{
  await fiber.dispose()
  let outcome
  try{outcome=await p.confirmDisposed(signal)}catch(error){outcome=error.code||error.message}
  console.log('ACTUAL_FINAL_DELETE_BOUNDARY',JSON.stringify({swaps,outcome,retainedRun:!!await fs.lstat(run).catch(()=>null),retainedThin:!!await fs.lstat(thin).catch(()=>null)}))
  assert.deepEqual(swaps,[],'the reviewed unsafe final deletion must not be invoked')
  assert.match(outcome,digest);await assertInert(root)
 }finally{fsDefault.rm=ordinaryRm;syncBuiltinESMExports()}
})
test('actual native update refuses a replaced retained thin environment after original owner closure, preserving foreign bytes',options,async t=>{
 const {fiber,root,processing,runtime,signal}=await mount(t)
 const thin=(await runtime.resolveVerified()).root,p=processing.fenceForUpdate()
 assert.match(await p.drain(signal),digest)
 await fiber.dispose()
 const original=thin+'-original',foreign=join(thin,'foreign-synthetic-marker')
 await fs.rename(thin,original);await fs.mkdir(thin,{mode:0o700});await fs.writeFile(foreign,'do not delete',{flag:'wx'})
 await assert.rejects(p.confirmDisposed(signal))
 assert.equal(await fs.readFile(foreign,'utf8'),'do not delete')
 assert((await fs.lstat(original)).isDirectory())
 assert.throws(()=>p.reopen())
})
