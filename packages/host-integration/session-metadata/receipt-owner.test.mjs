import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,appendFile,open,writeFile,rename} from 'node:fs/promises'
import {join,basename} from 'node:path'
import {randomUUID} from 'node:crypto'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {generationLogPath} from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {acquireMetadataLease} from './index.mjs'
import {decodeV5Body} from '@pair/session-authority/body'
import {encodeV5Header} from '@pair/session-authority'
import {decodeV5Header as previousDecode} from './previous-envelope.mjs'
import {seedLegacy,id} from './native-fixture.mjs'
import {activateMetadata,activateRoot,ownerContext} from './owner-fixture.mjs'
const scratch=process.env.PAIR_B21E_FIXTURE_ROOT
const code=code=>({code})
const b=()=>({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
const expected=(id,binding)=>({kind:'v5',id,binding})
const locator=(root,sid)=>generationLogPath(join(root,'sessions-v5'),undefined,sid,5,'none')
async function fixture(){
 const root=await mkdtemp(join(scratch,'receipt-')),seed=await seedLegacy(root),lease=await acquireMetadataLease(root)
 try{await activateMetadata(root,lease);await activateRoot(lease)}finally{await lease.release()}
 return {root,seed}
}
async function withOwner(root,receiptQualification,fn){
 const lease=await acquireMetadataLease(root);let ctx
 try{ctx=await ownerContext(root,lease,{receiptQualification,workspace:receiptQualification===undefined});return await fn(ctx.sessionPersistence)}finally{try{await ctx?.fiber.dispose()}finally{await lease.release()}}
}

test('receipt-only capability explicitly admits one physical generation, native append refused, durable C23 projection and current revision',async()=>{
 const {root,seed}=await fixture(),sid=id(),binding=b(),header=buildSessionHeader(sid),path=locator(root,sid)
 const {receiptQualification}=await import('./receipt-qualification-fixture.mjs')
 const old=await Promise.all(seed.paths.map(p=>readFile(p)))
 await withOwner(root,undefined,async owner=>{
  await assert.rejects(owner.createReceiptV5(header,binding),code('PAIR_RECEIPT_QUALIFICATION_REQUIRED'))
 })
 let last,firstAttempt,generation
 await withOwner(root,receiptQualification,async owner=>{
  const w=await owner.createReceiptV5(header,binding),h=w.handle
  try{
   const first=await h.beginAttempt('dispatch-intent');firstAttempt=first.scope.attemptId;generation=first.scope.generation
   const firstBytes=await readFile(path);const firstHeader=firstBytes.subarray(0,firstBytes.indexOf(10)+1);assert.equal(JSON.parse(firstHeader.toString()).hostReceiptSchema,1)
   assert.throws(()=>previousDecode(firstHeader,sid),code('PAIR_SESSION_HEADER_INVALID'))
   assert.equal(first.scope.binding.sessionId,sid);assert.equal(first.scope.binding.recoveryId,binding.recoveryId)
   assert.equal(first.entries[0].kind,'dispatch-intent');assert.equal(first.decision.status,'unresolved-no-replay')
   await assert.rejects(h.append([{type:'turn/start',seq:0,time:2,data:{turn:1}}]),code('PAIR_RECEIPT_NATIVE_APPEND_UNSUPPORTED'))
   await assert.rejects(h.beginAttempt('dispatch-intent'),code('PAIR_RECEIPT_ACTIVE_ATTEMPT'))
   await assert.rejects(h.appendReceipt({},first.scope.revision,{kind:'tool-intent',callId:'fixture-call'}),code('PAIR_RECEIPT_PERMIT_INVALID'))
   last=await h.appendReceipt(first.permit,first.scope.revision,{kind:'tool-intent',callId:'fixture-call'})
   assert.notEqual(last.scope.revision,first.scope.revision);assert.equal(last.scope.generation,generation)
   await assert.rejects(h.appendReceipt(first.permit,first.scope.revision,{kind:'tool-full-receipt',callId:'fixture-call',content:'result',detailedContent:'detail'}),code('PAIR_RECEIPT_REVISION_CHANGED'))
   await assert.rejects(h.appendReceipt(first.permit,last.scope.revision,{kind:'terminal-committed',finalContent:'bad'},'fixture-terminal'),code('PAIR_RECEIPT_EVIDENCE_INVALID'))
   for(const e of [{kind:'tool-full-receipt',callId:'fixture-call',content:'result',detailedContent:'detail'}, {kind:'tool-authorized',callId:'fixture-call'}, {kind:'tool-result-dispatched',callId:'fixture-call'}]) last=await h.appendReceipt(first.permit,last.scope.revision,e)
   last=await h.appendReceipt(first.permit,last.scope.revision,{kind:'terminal-committed',finalContent:'answer'},'fixture-terminal')
   assert.equal(last.decision.status,'complete');assert.equal(last.terminalEventId,'fixture-terminal');assert.equal(last.entries[2].detailedContent,'detail')
   await h.flush();assert.deepEqual(await h.receiptProjections(),[last])
   await assert.rejects(h.appendReceipt(first.permit,last.scope.revision,{kind:'tool-intent',callId:'late'}),code('PAIR_RECEIPT_PERMIT_INVALID'))
  }finally{await h.close()}
  const obs=await owner.resolveOwner(sid)
  await assert.rejects(owner.openOwnedWriter(obs,expected(sid,binding)),code('PAIR_RECEIPT_TYPED_WRITER_REQUIRED'))
  await assert.rejects(owner.open(sid,'read'),code('PAIR_RECEIPT_TYPED_WRITER_REQUIRED'))
 })
 const durable=await readFile(path)
 await assert.rejects(withOwner(root,undefined,async()=>assert.fail('default owner must refuse receipt capability')),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))
 const profileLease=await acquireMetadataLease(root)
 try{await assert.rejects(ownerContext(root,profileLease,{receiptQualification,workspace:true}),code('PAIR_RECEIPT_WORKSPACE_UNQUALIFIED'))}finally{await profileLease.release()}
 assert.deepEqual(await readFile(path),durable)
 await withOwner(root,receiptQualification,async owner=>{
  const obs=await owner.resolveOwner(sid)
  await assert.rejects(owner.openReceiptWriter({...obs},expected(sid,binding)),code('PAIR_SESSION_OBSERVATION_INVALID'))
  await assert.rejects(owner.openReceiptWriter(obs,expected(sid,b())),code('PAIR_SESSION_OWNER_MISMATCH'))
  const h=(await owner.openReceiptWriter(obs,expected(sid,binding))).handle
  try{
   const [cold]=await h.receiptProjections();assert.deepEqual(cold,last);assert.equal(cold.scope.attemptId,firstAttempt)
   assert.equal(cold.scope.generation,generation);assert.equal(cold.terminalEventId,'fixture-terminal')
   const confirmed=await h.beginAttempt('no-send-confirmed');assert.equal(confirmed.decision.status,'not-started-confirmed');assert.ok(!('permit' in confirmed));assert.notEqual(confirmed.scope.attemptId,firstAttempt)
  }finally{await h.close()}
 })
 for(let i=0;i<seed.paths.length;i++)assert.deepEqual(await readFile(seed.paths[i]),old[i])
})

test('actual killed writer leaves durable unresolved intent, no new attempt or cold append; physical tail never auto-trimmed',async()=>{
 const {root}=await fixture(),sid=id(),binding=b(),path=locator(root,sid)
 const {receiptQualification}=await import('./receipt-qualification-fixture.mjs')
 const child=fork(fileURLToPath(new URL('./receipt-owner-child.mjs',import.meta.url)),['crash',basename(root),sid,JSON.stringify(binding)],{stdio:['ignore','pipe','pipe','ipc'],execArgv:['--experimental-transform-types']})
 let stderr='';child.stderr.on('data',c=>{stderr=(stderr+c).slice(-4000)});child.stdout.resume()
 const exit=once(child,'exit');let timer
 try{
  const message=await Promise.race([once(child,'message').then(x=>x[0]),exit.then(()=>{throw Error('receipt fixture child exited '+stderr)}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('receipt fixture child timeout')),15000)})])
  assert.equal(message.decision.status,'unresolved-no-replay');await assert.rejects(acquireMetadataLease(root),code('PAIR_METADATA_LEASE_BUSY'))
 }finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await exit}
 const durable=await readFile(path)
 await withOwner(root,receiptQualification,async owner=>{
  const h=(await owner.openReceiptWriter(await owner.resolveOwner(sid),expected(sid,binding))).handle
  try{const [p]=await h.receiptProjections();assert.equal(p.decision.status,'unresolved-no-replay');await assert.rejects(h.beginAttempt('dispatch-intent'),code('PAIR_RECEIPT_ACTIVE_ATTEMPT'));await assert.rejects(h.appendReceipt({},p.scope.revision,{kind:'terminal-committed',finalContent:'false'},'fixture-false'),code('PAIR_RECEIPT_PERMIT_INVALID'))}finally{await h.close()}
 })
 assert.deepEqual(await readFile(path),durable)
 await appendFile(path,'{"type":"pair/required-receipt"')
 const torn=await readFile(path)
 await withOwner(root,receiptQualification,async owner=>{
  const obs=await owner.resolveOwner(sid),h=(await owner.openReceiptWriter(obs,expected(sid,binding))).handle
  try{
   const [cold]=await h.receiptProjections();assert.equal(cold.entries[0].kind,'dispatch-intent');assert.equal(cold.decision.status,'unresolved-no-replay')
   await assert.rejects(h.beginAttempt('dispatch-intent'),code('PAIR_RECEIPT_RECOVERY_REQUIRED'))
   await assert.rejects(h.flush(),code('PAIR_RECEIPT_RECOVERY_REQUIRED'))
   await assert.rejects(h.appendReceipt({},cold.scope.revision,{kind:'terminal-committed',finalContent:'false'},'fixture-false'),code('PAIR_RECEIPT_RECOVERY_REQUIRED'))
  }finally{await h.close()}
 })
 assert.ok(torn.subarray(0,durable.length).equals(durable));assert.deepEqual(await readFile(path),torn)
})


test('receipt physical complete rows are required, canonical, bounded and non-native; bad attempt/sequence/terminal/capability fail closed',async()=>{
 const {root}=await fixture(),sid=id(),binding=b(),header=buildSessionHeader(sid),path=locator(root,sid)
 const {receiptQualification}=await import('./receipt-qualification-fixture.mjs')
 await withOwner(root,receiptQualification,async owner=>{
  await assert.rejects(owner.createReceiptV5(buildSessionHeader(id()),{...binding,engineId:'pi'}),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))
  const h=(await owner.createReceiptV5(header,binding)).handle
  try{const first=await h.beginAttempt('dispatch-intent');await h.appendReceipt(first.permit,first.scope.revision,{kind:'terminal-committed',finalContent:'done'},'fixture-terminal')}finally{await h.close()}
 })
 const bytes=await readFile(path),one=bytes.subarray(0,bytes.indexOf(10)+1)
 const rows=bytes.subarray(one.length).toString().trimEnd().split('\n').map(JSON.parse)
 assert.throws(()=>decodeV5Body(bytes,sid),code('PAIR_RECEIPT_QUALIFICATION_REQUIRED'))
 assert.throws(()=>encodeV5Header(header,binding,3),code('PAIR_RECEIPT_SCHEMA_UNSUPPORTED'))
 const withRows=rows=>Buffer.concat([one,Buffer.from(rows.map(x=>JSON.stringify(x)).join('\n')+'\n')])
 for(const bad of [[{...rows[0],ordinal:2}], [{...rows[0],type:'plugin:experimental'}], [{...rows[0],schema:2}], [{...rows[0],attemptId:2}],
  [rows[0],{...rows[1],attemptId:randomUUID()}], [rows[0],{...rows[1],entry:{...rows[1].entry,seq:3}}], [rows[0],{...rows[1],terminalEventId:'not-synthetic'}],
  [rows[0],{...rows[1],entry:{...rows[1].entry,finalContent:''}}], [...rows,{...rows[0],ordinal:3,attemptId:'11111111-1111-4111-8111-111111111111'},{...rows[1],ordinal:4,attemptId:'11111111-1111-4111-8111-111111111111'}], [rows[0],{...rows[1],unknown:true}], [rows[0],{type:'turn/start',seq:0,time:1,data:{turn:1}}]])
  assert.throws(()=>decodeV5Body(withRows(bad),sid,{receiptQualification}),code('PAIR_RECEIPT_EVIDENCE_INVALID'))
 const dupe=JSON.stringify(rows[0]).replace('"ordinal":1','"ordinal":1,"ordinal":1')
 assert.throws(()=>decodeV5Body(Buffer.concat([one,Buffer.from(dupe+'\n')]),sid,{receiptQualification}),code('PAIR_SESSION_BODY_NONCANONICAL'))
 assert.deepEqual(await readFile(path),bytes)
 // Actual cold metadata mount must refuse a complete corrupt receipt; not
 // silently classify as a torn suffix, an empty native session, or recovery.
 await appendFile(path,JSON.stringify({...rows[1],ordinal:3})+'\n')
 const corrupt=await readFile(path)
 await assert.rejects(withOwner(root,receiptQualification,async()=>assert.fail('corrupt mount must refuse')),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))
 assert.deepEqual(await readFile(path),corrupt)
})

test('receipt-specific native lease contention, cancellation and queued post-fsync uncertainty never acknowledge or replay',async()=>{
 const {root}=await fixture(),sid=id(),binding=b(),header=buildSessionHeader(sid),path=locator(root,sid)
 const {receiptQualification}=await import('./receipt-qualification-fixture.mjs')
 await withOwner(root,receiptQualification,async owner=>{
  const h=(await owner.createReceiptV5(header,binding)).handle
  try{
   const canceled=new AbortController();canceled.abort()
   const empty=await readFile(path)
   await assert.rejects(h.beginAttempt('dispatch-intent',{signal:canceled.signal}),code('PAIR_SESSION_CANCELLED'))
   assert.deepEqual(await readFile(path),empty)
   const first=await h.beginAttempt('dispatch-intent')
   const child=fork(fileURLToPath(new URL('./receipt-owner-child.mjs',import.meta.url)),['contender',basename(root),sid,JSON.stringify(binding)],{stdio:['ignore','pipe','pipe','ipc'],execArgv:['--experimental-transform-types']})
   child.stdout.resume();child.stderr.resume();const exited=once(child,'exit');let timeout
   try{
    const m=await Promise.race([once(child,'message').then(x=>x[0]),exited.then(()=>{throw Error('lease contender exited')}),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('lease deadline')),15000)})]);assert.equal(m.code,'PAIR_SESSION_ALREADY_OWNED')
   }finally{clearTimeout(timeout);if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await exited}
   const f=await open(path,'r'),inode=(await f.stat({bigint:true})).ino,proto=Object.getPrototypeOf(f),original=proto.write;await f.close()
   let entered,release,timer
   const reached=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve)
   proto.write=async function(buffer,offset,length,position){
    if((await this.stat({bigint:true})).ino===inode&&buffer instanceof Uint8Array){await original.call(this,buffer,offset,length,position);await this.sync();entered();await gate;throw Error('synthetic uncertain receipt acknowledgement')}
    return original.call(this,buffer,offset,length,position)
   }
   try{
    const failed=assert.rejects(h.appendReceipt(first.permit,first.scope.revision,{kind:'tool-intent',callId:'fixture-call'}),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('write fixture deadline')),15000)})])
    const barrier=assert.rejects(h.flush(),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    const projected=assert.rejects(h.receiptProjections(),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    const queued=assert.rejects(h.appendReceipt(first.permit,first.scope.revision,{kind:'tool-intent',callId:'fixture-call'}),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    release();await Promise.all([failed,barrier,projected,queued])
   }finally{clearTimeout(timer);release();proto.write=original}
   assert.equal(first.entries.length,1)
   await assert.rejects(h.flush(),code('PAIR_SESSION_APPEND_UNCERTAIN'))
  }finally{await h.close()}
  const obs=await owner.resolveOwner(sid),h2=(await owner.openReceiptWriter(obs,expected(sid,binding))).handle
  try{const [p]=await h2.receiptProjections();assert.equal(p.entries.length,2);assert.equal(p.entries[1].callId,'fixture-call');assert.equal(p.decision.status,'unresolved-no-replay');await assert.rejects(h2.beginAttempt('dispatch-intent'),code('PAIR_RECEIPT_ACTIVE_ATTEMPT'));await assert.rejects(h2.appendReceipt({},p.scope.revision,{kind:'tool-full-receipt',callId:'fixture-call',content:'false',detailedContent:'false'}),code('PAIR_RECEIPT_PERMIT_INVALID'))}finally{await h2.close()}
 })
})


test('cold receipt rows cannot be transplanted to a different physical owner',async()=>{
 const {root}=await fixture(),sid=id(),binding=b(),header=buildSessionHeader(sid),path=locator(root,sid)
 const {receiptQualification}=await import('./receipt-qualification-fixture.mjs')
 await withOwner(root,receiptQualification,async owner=>{
  const h=(await owner.createReceiptV5(header,binding)).handle
  try{const p=await h.beginAttempt('dispatch-intent');await h.appendReceipt(p.permit,p.scope.revision,{kind:'terminal-committed',finalContent:'fixture answer'},'fixture-terminal')}finally{await h.close()}
 })
 const bytes=await readFile(path),rows=bytes.subarray(bytes.indexOf(10)+1),foreign=id()
 const foreignHeader=encodeV5Header(buildSessionHeader(foreign),b(),1)
 assert.throws(()=>decodeV5Body(Buffer.concat([foreignHeader,rows]),foreign,{receiptQualification}),code('PAIR_RECEIPT_EVIDENCE_INVALID'))
})

test('cold receipt rows cannot be rebound to a replacement physical inode',async()=>{
 const {root}=await fixture(),sid=id(),binding=b(),header=buildSessionHeader(sid),path=locator(root,sid)
 const {receiptQualification}=await import('./receipt-qualification-fixture.mjs')
 await withOwner(root,receiptQualification,async owner=>{
  const h=(await owner.createReceiptV5(header,binding)).handle
  try{const p=await h.beginAttempt('dispatch-intent');await h.appendReceipt(p.permit,p.scope.revision,{kind:'terminal-committed',finalContent:'fixture answer'},'fixture-terminal')}finally{await h.close()}
 })
 const bytes=await readFile(path)
 // Same bytes, different physical file identity in the same directory.
 // Synthetic profile only. No import/restore/migration is in this scope.
 const replacement=path+'.fixture-replacement';await writeFile(replacement,bytes,{flag:'wx'});await rename(replacement,path)
 await assert.rejects(withOwner(root,receiptQualification,async()=>assert.fail('changed physical generation must refuse')),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))
 assert.deepEqual(await readFile(path),bytes)
})
