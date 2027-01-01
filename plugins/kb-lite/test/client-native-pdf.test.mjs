import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {webcrypto} from 'node:crypto'
const src=readFileSync(new URL('../client/index.js',import.meta.url),'utf8')
const window={__ModuleLoader__:{load(m){window.factory=m.factory}}}
const expose=src.replace('  function Original(', '  window.probe={readBoundedBytes,pdfPage,openBytes,captureSidebarPdfReveal};\n  function Original(')
let response,requests=[]
vm.runInNewContext(expose,{window,console,URL,Map,Set,Date,Intl,DOMException,Blob,Uint8Array,crypto:webcrypto,fetch:async(path,opts)=>{requests.push({path,opts});return response}})
const get=()=>{window.factory(()=>({}));return window.probe}
const bytes=Buffer.from('%PDF-1.7\nsynthetic only\n')
const headers={'content-length':String(bytes.length),'content-type':'application/pdf'}
const make=(body=bytes,h=headers)=>new Response(body,{headers:h})
const signal=new AbortController().signal
const sha=Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex')
test('exact original PDF locator is strict, and partial or file references do not claim a page',()=>{
 const {pdfPage}=get()
 assert.equal(pdfPage({locatorType:'pdf-page',locatorQuality:'exact',locator:{page:2}}),2)
 assert.equal(pdfPage({locatorType:'pdf-page',locatorQuality:'exact',locator:2}),2)
 for(const page of [0,-1,2.5,'2',null,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>pdfPage({locatorType:'pdf-page',locatorQuality:'exact',locator:{page}}))
 assert.equal(pdfPage({locatorType:'pdf-page',locatorQuality:'partial',locator:{page:2}}),undefined)
 assert.equal(pdfPage({locatorType:'file',locatorQuality:'exact',locator:{page:2}}),undefined)
})
test('PDF response completeness has canonical length, bounded stream, independent SHA, actual optional size, and abort',async()=>{
 const {readBoundedBytes}=get()
 const verified=await readBoundedBytes(make(),signal,sha,bytes.length)
 assert.deepEqual(Buffer.from(verified),bytes)
 for(const [r,h,n] of [
  [make(bytes,{'content-type':'application/pdf'}),sha,undefined],
  [make(bytes,{...headers,'content-length':'02'}),sha,undefined],
  [make(bytes,{...headers,'content-length':String(bytes.length+1)}),sha,undefined],
  [make(bytes),sha,bytes.length+1],
  [make(bytes), '0'.repeat(64),undefined],
  [make(Buffer.concat([bytes,bytes])),sha,undefined],
  [make(bytes,{...headers,'content-length':String(32*1024*1024+1)}),sha,undefined],
 ]) await assert.rejects(readBoundedBytes(r,signal,h,n))
 const abort=new AbortController();abort.abort();await assert.rejects(readBoundedBytes(make(),abort.signal,sha))
})
test('module consumer uses only native byte renderer and explicit owner lifecycle, no original href page guess',()=>{
 assert.match(src,/require\('@deepseek-ai\/dsh-client-ui-sidebar-documentpreview\/client'\)/)
 assert.match(src,/h\(BytePdfPreview,\{data,signal,exactPage,t:pdfT\}\)/)
 assert.match(src,/owner\.current\?\.abort\(\)/)
 assert.doesNotMatch(src,/#page=\s*['"]?\+/)
 assert.match(src,/KS\(\{rawPath:r.path,sha256:r.sha256,snapshotId:vault.snapshotId,ifScope:scopeStamp\(data.scope\)\}\)/)
})

test('exact original route preserves scoped immutable ref and refuses PDF MIME or byte mismatch',async()=>{
 const {openBytes}=get(),ref={docId:'doc-fixture',versionId:'v-fixture',anchorId:'anchor-page2'}
 const guard={expectedVaultId:'vault-fixture',ifScope:{projectId:'project-fixture',taskId:'task-fixture',sessionId:'session-fixture',grantGeneration:2,selectionEpoch:1}}
 requests=[]
 await assert.rejects(openBytes(ref,signal,sha,{}),e=>e.code==='SCOPE_REVOKED')
 assert.equal(requests.length,0)
 response=make()
 const got=await openBytes(ref,signal,sha,guard)
 assert.equal(got.isPdf,true);assert.deepEqual(Buffer.from(got.bytes),bytes)
 assert.equal(requests.length,1);assert.equal(requests[0].path,'/api/pair-kc/v1/evidence/open')
 assert.deepEqual(JSON.parse(requests[0].opts.body),{...ref,...guard})
 assert.equal(requests[0].opts.headers['x-pair-kc-session'],'session-fixture')
 response=make(bytes,{...headers,'content-type':'application/octet-stream'})
 const file=await openBytes(ref,signal,sha,guard)
 assert.equal(file.isPdf,false);assert.equal(file.bytes,undefined)
 const invalid=Buffer.from('not PDF bytes')
 response=make(invalid,{'content-length':String(invalid.length),'content-type':'application/pdf'})
 const invalidSha=Buffer.from(await webcrypto.subtle.digest('SHA-256',invalid)).toString('hex')
 await assert.rejects(openBytes(ref,signal,invalidSha,guard),e=>e.code==='INVALID_RESPONSE')
 response=new Response('',{status:403})
 await assert.rejects(openBytes(ref,signal,sha,guard),e=>e.code==='NOT_AUTHORIZED')
})

test('exact sidebar preview reveals only its captured current owner once and clamps range',()=>{
 const {captureSidebarPdfReveal}=get()
 const listeners=new Set(),writes=[]
 const owner={isConnected:true,scrollTop:0,scrollHeight:1274,clientHeight:862,clientTop:0,
  getBoundingClientRect:()=>({top:38,bottom:900}),
  contains:el=>el?.parent===owner,addEventListener:(name,fn)=>{assert.equal(name,'scroll');listeners.add(fn)},
  removeEventListener:(name,fn)=>listeners.delete(fn),scrollTo:opts=>{writes.push(opts);owner.scrollTop=opts.top}}
 const button={parent:owner},ref={current:owner},preview={isConnected:true,parent:owner,getBoundingClientRect:()=>({top:707,bottom:1193})}
 const reveal=captureSidebarPdfReveal(ref,button)
 assert.equal(listeners.size,1)
 reveal.show(preview,new AbortController().signal)
 assert.equal(writes.length,1);assert.equal(writes[0].top,293);assert.equal(writes[0].behavior,'instant')
 assert.equal(listeners.size,0)
 reveal.show(preview,new AbortController().signal);assert.equal(writes.length,1)
 owner.scrollTop=0;owner.scrollHeight=1000
 captureSidebarPdfReveal(ref,button).show(preview,new AbortController().signal)
 assert.equal(writes.at(-1).top,138)
})
test('sidebar reveal refuses intervening user movement, cancellation, stale/foreign owner and already visible preview',()=>{
 const {captureSidebarPdfReveal}=get(),listeners=new Set(),writes=[]
 const owner={isConnected:true,scrollTop:0,scrollHeight:1274,clientHeight:862,clientTop:0,getBoundingClientRect:()=>({top:38,bottom:900}),
 contains:el=>el?.parent===owner,addEventListener:(_n,fn)=>listeners.add(fn),removeEventListener:(_n,fn)=>listeners.delete(fn),scrollTo:opts=>writes.push(opts)}
 const ref={current:owner},button={parent:owner},preview={isConnected:true,parent:owner,getBoundingClientRect:()=>({top:707,bottom:1193})}
 const live=new AbortController().signal
 let r=captureSidebarPdfReveal(ref,button);owner.scrollTop=10;for(const fn of [...listeners])fn();owner.scrollTop=0;r.show(preview,live)
 r=captureSidebarPdfReveal(ref,button);owner.scrollTop=1;r.show(preview,live);owner.scrollTop=0
 r=captureSidebarPdfReveal(ref,button);r.cancel();r.show(preview,live)
 r=captureSidebarPdfReveal(ref,button);r.show(preview,undefined)
 r=captureSidebarPdfReveal(ref,button);const abort=new AbortController();abort.abort();r.show(preview,abort.signal)
 r=captureSidebarPdfReveal(ref,button);ref.current={};r.show(preview,live);ref.current=owner
 r=captureSidebarPdfReveal(ref,button);r.show({...preview,isConnected:false},live)
 r=captureSidebarPdfReveal(ref,button);r.show({...preview,parent:{}},live)
 r=captureSidebarPdfReveal(ref,button);r.show({...preview,getBoundingClientRect:()=>({top:50,bottom:800})},live)
 assert.equal(captureSidebarPdfReveal(undefined,button),undefined)
 assert.equal(captureSidebarPdfReveal(ref,{}),undefined)
 assert.equal(writes.length,0);assert.equal(listeners.size,0)
})
