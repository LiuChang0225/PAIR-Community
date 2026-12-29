import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createDocumentProcessor} from '../host/document-processor.mjs'
import {createNativeDocumentSessions} from '../host/native-tools.mjs'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
const python=process.env.PAIR_TEST_DOCUMENT_PYTHON||process.env.PAIR_KC_PYTHON
const fixturePath=fileURLToPath(new URL('./fixtures.py',import.meta.url))
const sha=b=>createHash('sha256').update(b).digest('hex')
test('controlled native document-session adapter: real PDF page2 processor, exact complete receipt, source drift/revoke/foreign agent denied',{skip:!python},async t=>{
 const raw=await fs.mkdtemp(join(process.env.PAIR_TEST_SCRATCH||tmpdir(),'pair-doc-native-tools-'));const root=await fs.realpath(raw);t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const fixtures=join(root,'fixtures'),jobs=join(root,'jobs'),results=join(root,'results');for(const p of [fixtures,jobs,results])await fs.mkdir(p,{mode:0o700})
 const p=spawnSync(python,['-I','-B',fixturePath,fixtures],{encoding:'utf8'});assert.equal(p.status,0,p.stderr)
 const pdf=(await fs.readdir(fixtures)).find(x=>x.endsWith('.pdf'));assert(pdf)
 const file=join(fixtures,pdf),original=await fs.readFile(file),originalSha=sha(original)
 let generation='v1',allowed=true,mappedPath;const actor={id:'owner',session:{id:'owner',requestHeader:()=>null}},other={id:'other',session:{id:'other'}},agents=new Map([['owner',actor],['other',other]])
 const scopedFs={resolve:async(input)=>({displayPath:input,opaque:mappedPath??input}),processPath:t=>t.opaque,stat:async()=>({type:'file',size:original.length,version:generation}),readByteRange:async()=>{if(!allowed)throw Error('DENIED');return original.subarray(0,1)},readBytes:async()=>{if(!allowed)throw Error('DENIED');return original}}
 // Actual Cordis traces a fresh service Proxy per access; same native world, not same JS object.
 const get=k=>k==='fs'?new Proxy(scopedFs,{}):k==='workingDirectory'?{ensure:async()=>fixtures}:undefined;actor.ctx={get};other.ctx={get}
 const processor=createDocumentProcessor({pythonPath:python,jobRoot:jobs}),session=createNativeDocumentSessions({processor,resultsRoot:results,currentAgent:id=>agents.get(id)});t.after(async()=>{await session.dispose();await processor.close()})
 const exec={agent:actor,signal:new AbortController().signal}
 const r=await session.extract({input:file,options:{pages:[2]}},exec)
 assert.equal(r.source.sha256,originalSha);assert.equal(r.processor.id,'pair-document-v1');assert.equal(r.coverageKind,'partial');assert(r.fields.some(x=>x.field==='markdown'))
 const field=r.fields.find(x=>x.field==='manifest'),req={receiptId:r.receiptId,field:field.field,expectedSha256:field.sha256,offset:0,maxBytes:65536}
 const page=await session.page(req,exec);assert.equal(sha(Buffer.from(page.data,'base64')),field.sha256)
 assert.equal(JSON.parse(Buffer.from(page.data,'base64').toString()).anchors[0].locator.page,2)
 await assert.rejects(session.page(req,{...exec,agent:other}))
 mappedPath=join(fixtures,'different.pdf');await assert.rejects(session.page(req,exec),{code:'DOCUMENT_SOURCE_CHANGED'})
 mappedPath=undefined;generation='v2';await assert.rejects(session.extract({input:file,options:{pages:[2]}},exec).then(async replacement=>{generation='v3';return session.page({...req,receiptId:replacement.receiptId,expectedSha256:replacement.fields.find(x=>x.field==='manifest').sha256},exec)}),{code:'DOCUMENT_SOURCE_CHANGED'})
 await session.revokeAgent(actor);assert.deepEqual(await fs.readdir(results),[])
 assert.equal(sha(await fs.readFile(file)),originalSha)
})
