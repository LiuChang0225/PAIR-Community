// Verify exact local encoding and receipt semantics without network, data, Agent, or DOM.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const src=readFileSync(new URL('../client/index.js',import.meta.url),'utf8'),w={__ModuleLoader__:{load:m=>w.mod=m}}
vm.runInNewContext(src.replace('  const registrationReason = {','  window.batch={planInputChunks,packInputChunk,verifiedFileReceipt};\n  const registrationReason = {'),{window:w,Blob,TextEncoder,TextDecoder,ArrayBuffer,DataView,Intl,URL,document:{hidden:false},navigator:{onLine:true}})
w.mod.factory(()=>({createElement(){}}))
const {planInputChunks,packInputChunk,verifiedFileReceipt}=w.batch,json=x=>JSON.parse(JSON.stringify(x)),id='11111111-1111-4111-8111-111111111111',sha='a'.repeat(64)
function local(name,text){const f=new Blob([text]);Object.defineProperty(f,'name',{value:name});return f}
test('multi-file planner is bounded by real bytes and count, preserves order and rejects a single oversized item without reading it',()=>{
 const cap=32*1024*1024,files=[...Array.from({length:17},(_,i)=>({name:String(i),size:100})),{size:cap+1},{size:cap},{size:0},{size:1}]
 const plans=json(planInputChunks(files));assert.deepEqual(plans.map(row=>row.items?.length??row.code),[16,1,'SOURCE_TOO_LARGE',2,1])
 assert.deepEqual(plans.flatMap(g=>g.items??[g.excluded]),Array.from({length:files.length},(_,i)=>i))
})
test('multi-file body contains network-order header byte length, Unicode names and byte-exact originals without a second parser',async()=>{
 const files=[local('工程 Spec.md','真实😀\n'),local('源.md','second'),local('zero.txt','')]
 const raw=new Uint8Array(await packInputChunk(files,id).arrayBuffer()),len=new DataView(raw.buffer).getUint32(0,false),head=JSON.parse(new TextDecoder().decode(raw.slice(4,4+len)))
 assert.deepEqual(head,{batchId:id,files:files.map(x=>({fileName:x.name,size:x.size}))});assert.equal(new TextDecoder().decode(raw.slice(4+len)),'真实😀\nsecond')
 assert.throws(()=>packInputChunk(Array(17).fill(files[0]),id))
})
test('per-row receipts retain original index; missing/duplicate/bad hash/wrong batch fail closed and postcommit loss exposes no rows',()=>{
 const items=[{path:'1:a',name:'a'},{path:'2:b',name:'b'}],ok={index:0,status:'imported',docId:'D',versionId:'V',sha256:sha},no={index:1,status:'rejected',code:'EMPTY_SOURCE'}
 const r={batchId:id,committed:true,snapshotId:'S2',rows:[no,ok]}
 const x=verifiedFileReceipt(r,id,items);assert.deepEqual(json(x.rows),[{path:'1:a',displayName:'a',docId:'D',versionId:'V',sha256:sha,status:'registered'},{path:'2:b',displayName:'b',status:'excluded',reason:'EMPTY_SOURCE'}]);assert.equal(x.snapshotId,'S2')
 for(const invalid of [{...r,batchId:'wrong'},{...r,rows:[ok,ok]},{...r,rows:[ok]},{...r,rows:[{...ok,sha256:'bad'},no]},{...r,committed:false}])assert.throws(()=>verifiedFileReceipt(invalid,id,items))
 assert.deepEqual(json(verifiedFileReceipt({batchId:id,committed:true,scopeCurrent:false},id,items)),{revoked:true})
 assert.equal(verifiedFileReceipt({...r,committed:false,rows:[{...no,index:0},no]},id,items).rows.length,2)
})
test('admission excludes revisions, bound KC directories, single files, non-manager and unqualified older servers; reads never reissue a batch',()=>{
 assert.match(src,/files\.length>1&&expectedSessionId===null&&baseData\?\.scope\?\.surface==='library-manager'&&cap\.canImportBatch===true&&vault\?\.kcBound!==true&&!revisionTarget/)
 const recovery=src.slice(src.indexOf('    function checkImportResult(){'),src.indexOf('    const upload=()=>'))
 assert.match(recovery,/'documents\/import-batch\/status'/);assert(!recovery.includes("'documents/import-batch'"));assert(!recovery.includes('uploadProfileBatch('));assert.match(recovery,/return \{pending:true\}/);assert.match(src,/remaining:files\.length-submitted/)
})
