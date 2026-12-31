import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,appendFile,open,writeFile,rename,mkdir} from 'node:fs/promises'
import {join,basename,dirname} from 'node:path'
import {randomUUID} from 'node:crypto'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {generationLogPath,eventLines} from '@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts'
import {acquireMetadataLease} from './index.mjs'
import {encodeV5Header} from '@pair/session-authority'
import {reconcileReceipts} from './c23-reconcile-receipts.mjs'
import {decodeV5Body} from '@pair/session-authority/body'
import {seedLegacy,id} from './native-fixture.mjs'
import {activateMetadata,activateRoot,ownerContext} from './owner-fixture.mjs'
import {mixedQualification,receiptQualification} from './receipt-qualification-fixture.mjs'

const code=code=>({code})
const binding=()=>({engineId:'copilot-sdk',engineContractVersion:1,recoveryId:randomUUID()})
const expect=(sid,b)=>({kind:'v5',id:sid,binding:b})
const start=()=>({type:'turn/start',seq:0,time:2,data:{turn:1}})
const end=()=>({type:'turn/end',seq:1,time:3,data:{turn:1,reason:{kind:'completed'}}})
async function fixture(){
 const root=await mkdtemp(join(process.env.PAIR_B21E_FIXTURE_ROOT,'mixed-')),seed=await seedLegacy(root),lease=await acquireMetadataLease(root)
 try{await activateMetadata(root,lease);await activateRoot(lease)}finally{await lease.release()}
 const sid=id(),b=binding(),path=generationLogPath(join(root,'sessions-v5'),undefined,sid,5,'none')
 return {root,seed,sid,b,path,header:buildSessionHeader(sid)}
}
async function withOwner(root,qualifier,fn){
 const lease=await acquireMetadataLease(root);let ctx
 try{ctx=await ownerContext(root,lease,{receiptQualification:qualifier,workspace:false});return await fn(ctx.sessionPersistence)}
 finally{try{await ctx?.fiber.dispose()}finally{await lease.release()}}
}
const rows=bytes=>bytes.toString().trimEnd().split('\n').map(JSON.parse)
async function create(owner,f){return (await owner.createReceiptV5(f.header,f.b)).handle}
async function reopen(owner,f){return (await owner.openReceiptWriter(await owner.resolveOwner(f.sid),expect(f.sid,f.b))).handle}

test('mixed native events and receipts have one physical ordinal, independent native seq, one serialized permit and exact cold read',async()=>{
 const f=await fixture()
 let generation,last,expectedEvents
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await create(owner,f)
  try{
   assert.equal(h.mixedQualification,true)
   const p=await h.beginAttempt('dispatch-intent');generation=p.scope.generation
   await assert.rejects(h.append([start()]),code('PAIR_RECEIPT_NATIVE_APPEND_UNSUPPORTED'))
   await assert.rejects(h.appendNative({},p.scope.revision,[start()]),code('PAIR_RECEIPT_PERMIT_INVALID'))
   const foreign=(await owner.createReceiptV5(buildSessionHeader(id()),binding())).handle
   try{
    const other=await foreign.beginAttempt('dispatch-intent')
    await assert.rejects(h.appendNative(other.permit,p.scope.revision,[start()]),code('PAIR_RECEIPT_PERMIT_INVALID'))
    await assert.rejects(foreign.appendNative(p.permit,other.scope.revision,[start()]),code('PAIR_RECEIPT_PERMIT_INVALID'))
    await foreign.appendReceipt(other.permit,other.scope.revision,{kind:'terminal-committed',finalContent:'foreign'},'fixture-foreign')
   }finally{await foreign.close()}
   const event=start()
   const first=h.appendNative(p.permit,p.scope.revision,[event]);event.data.turn=99
   const stale=assert.rejects(h.appendReceipt(p.permit,p.scope.revision,{kind:'tool-intent',callId:'fixture-one'}),code('PAIR_RECEIPT_REVISION_CHANGED'))
   const q=await first;await stale
   assert.notEqual(q.scope.revision,p.scope.revision)
   assert.equal(q.scope.generation,generation)
   assert.deepEqual(q.entries,p.entries)
   await assert.rejects(h.appendNative(p.permit,p.scope.revision,[end()]),code('PAIR_RECEIPT_REVISION_CHANGED'))
   const before=await readFile(f.path)
   await assert.rejects(h.appendNative(p.permit,q.scope.revision,[start()]))
   await assert.rejects(h.appendNative(p.permit,q.scope.revision,[{...end(),data:{...end().data,invalid:1n}}]))
   await assert.rejects(h.appendNative(p.permit,q.scope.revision,[{type:'pair/required-receipt',ignorable:true,seq:1,time:3,data:{}}]))
   assert.deepEqual(await readFile(f.path),before)
   const canceled=new AbortController();canceled.abort()
   await assert.rejects(h.appendNative(p.permit,q.scope.revision,[end()],{signal:canceled.signal}),code('PAIR_SESSION_CANCELLED'))
   assert.deepEqual(await readFile(f.path),before)
   let current=await h.appendReceipt(p.permit,q.scope.revision,{kind:'tool-intent',callId:'fixture-one'})
   for(const entry of [
    {kind:'tool-full-receipt',callId:'fixture-one',content:'result',detailedContent:'detail'},
    {kind:'tool-authorized',callId:'fixture-one'},{kind:'tool-result-dispatched',callId:'fixture-one'},
   ]) current=await h.appendReceipt(p.permit,current.scope.revision,entry)
   const second=await h.appendNative(p.permit,current.scope.revision,[end()])
   last=await h.appendReceipt(p.permit,second.scope.revision,{kind:'terminal-committed',finalContent:'answer'},'fixture-terminal')
   assert.equal(last.decision.status,'complete')
   await assert.rejects(h.appendNative(p.permit,last.scope.revision,[{...start(),seq:2,data:{turn:2}}]),code('PAIR_RECEIPT_PERMIT_INVALID'))
   expectedEvents=[start(),end()]
   const view=await h.nativeProjection()
   assert.equal(view.revision,last.scope.revision)
   assert.deepEqual(view.receipts,[last])
   assert.deepEqual(view.events,expectedEvents)
   assert.deepEqual(view.order.map(x=>x.ordinal),[1,2,3,4,5,6,7,8])
   assert.deepEqual(view.order.filter(x=>x.kind==='native').map(x=>[x.ordinal,x.seq]),[[2,0],[7,1]])
   assert.deepEqual(view.order.filter(x=>x.kind==='receipt').map(x=>x.seq),[1,2,3,4,5,6])
   await owner.flush()
  }finally{await h.close()}
  await assert.rejects(owner.open(f.sid,'read'),code('PAIR_RECEIPT_TYPED_WRITER_REQUIRED'))
  assert.equal((await owner.stat(f.sid)).eventCount,2)
 })
 const bytes=await readFile(f.path),physical=rows(bytes).slice(1)
 assert.deepEqual(physical.map(x=>x.ordinal),[1,2,3,4,5,6,7,8])
 assert.deepEqual(physical.filter(x=>x.type==='pair/required-native-event').map(x=>x.event),eventLines(expectedEvents).split('\n').map(JSON.parse))
 assert.ok(physical.every(x=>x.generation===generation))
 assert.throws(()=>decodeV5Body(bytes,f.sid,{receiptQualification}),code('PAIR_RECEIPT_EVIDENCE_INVALID'))
 await assert.rejects(withOwner(f.root,receiptQualification,async()=>assert.fail('old qualification cannot mount mixed stream')),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await reopen(owner,f)
  try{assert.deepEqual(await h.receiptProjections(),[last]);assert.deepEqual((await h.nativeProjection()).events,expectedEvents)
   await assert.rejects(h.appendNative({},last.scope.revision,[start()]),code('PAIR_RECEIPT_PERMIT_INVALID'))
  }finally{await h.close()}
 })
 assert.deepEqual(await readFile(f.path),bytes)
})

test('mixed reader is compatible with pure C25a receipts but refuses misplaced/misbound/corrupt native rows and preserves source bytes',async()=>{
 const f=await fixture()
 await withOwner(f.root,receiptQualification,async owner=>{
  const h=await create(owner,f)
  try{const p=await h.beginAttempt('dispatch-intent');await h.appendReceipt(p.permit,p.scope.revision,{kind:'terminal-committed',finalContent:'first'},'fixture-first')}
  finally{await h.close()}
 })
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await reopen(owner,f)
  try{
   assert.deepEqual((await h.nativeProjection()).events,[])
   const p=await h.beginAttempt('dispatch-intent')
   const q=await h.appendNative(p.permit,p.scope.revision,[start(),end()])
   await h.appendReceipt(p.permit,q.scope.revision,{kind:'terminal-committed',finalContent:'second'},'fixture-second')
  }finally{await h.close()}
 })
 const bytes=await readFile(f.path),[header,a,b,c,n1,n2,d]=rows(bytes)
 const encoded=records=>Buffer.from([header,...records].map(JSON.stringify).join('\n')+'\n')
 function refuse(records){assert.throws(()=>decodeV5Body(encoded(records),f.sid,{receiptQualification:mixedQualification}))}
 for(const corrupt of [
   [a,b,c,{...n1,ordinal:2},n2,d],
   [a,b,c,{...n1,headerSha256:'0'.repeat(64)},n2,d],
   [a,b,c,{...n1,generation:'0'.repeat(64)},n2,d],
   [a,b,c,{...n1,attemptId:a.attemptId},n2,d],
   [a,b,c,{...n1,extra:true},n2,d],
   [a,b,{...n1,ordinal:3},{...c,ordinal:4},n2,d],
   [a,b,c,n1,{...d,ordinal:5},{...n2,ordinal:6}],
   [a,b,c,{...n1,event:{...n1.event,seq:2}},n2,d],
   [a,b,c,{...n1,event:{type:'pair/required-receipt',ignorable:true,seq:0,time:2,data:{}}},n2,d],
 ]) refuse(corrupt)
 assert.deepEqual(await readFile(f.path),bytes)
 const corrupt=encoded([a,b,c,{...n1,ordinal:2},n2,d])
 await writeFile(f.path,corrupt)
 await assert.rejects(withOwner(f.root,mixedQualification,async()=>assert.fail('complete mixed corruption must refuse')),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))
 assert.deepEqual(await readFile(f.path),corrupt)
 const replacement=f.path+'.fixture-replacement';await writeFile(replacement,bytes,{flag:'wx'});await rename(replacement,f.path)
 await assert.rejects(withOwner(f.root,mixedQualification,async()=>assert.fail('mixed generation must bind physical inode')),code('PAIR_METADATA_INVENTORY_UNQUALIFIED'))
 assert.deepEqual(await readFile(f.path),bytes)
})

test('native post-fsync uncertainty poisons queued receipt, native read and flush; cold unresolved not replayable',async()=>{
 const f=await fixture()
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await create(owner,f)
  try{
   const p=await h.beginAttempt('dispatch-intent')
   const fd=await open(f.path,'r'),inode=(await fd.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fd),original=proto.write;await fd.close()
   let entered,release,timer
   const reached=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve)
   proto.write=async function(buffer,offset,length,position){
    if((await this.stat({bigint:true})).ino===inode&&buffer instanceof Uint8Array){await original.call(this,buffer,offset,length,position);await this.sync();entered();await gate;throw Error('synthetic uncertain native acknowledgement')}
    return original.call(this,buffer,offset,length,position)
   }
   try{
    const failed=assert.rejects(h.appendNative(p.permit,p.scope.revision,[start()]),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('mixed fixture deadline')),15000)})])
    const receipt=assert.rejects(h.appendReceipt(p.permit,p.scope.revision,{kind:'tool-intent',callId:'fixture-call'}),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    const read=assert.rejects(h.nativeProjection(),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    const flush=assert.rejects(h.flush(),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    release();await Promise.all([failed,receipt,read,flush])
   }finally{clearTimeout(timer);release();proto.write=original}
  }finally{await h.close()}
 })
 const bytes=await readFile(f.path)
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await reopen(owner,f)
  try{
   const [p]=await h.receiptProjections()
   assert.equal(p.decision.status,'unresolved-no-replay')
   assert.deepEqual((await h.nativeProjection()).events,[start()])
   await assert.rejects(h.beginAttempt('dispatch-intent'),code('PAIR_RECEIPT_ACTIVE_ATTEMPT'))
   await assert.rejects(h.appendNative({},p.scope.revision,[end()]),code('PAIR_RECEIPT_PERMIT_INVALID'))
  }finally{await h.close()}
 })
 assert.deepEqual(await readFile(f.path),bytes)
 await appendFile(f.path,'{"type":"pair/required-native-event"')
 const torn=await readFile(f.path)
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await reopen(owner,f)
  try{
   const [p]=await h.receiptProjections()
   assert.deepEqual((await h.nativeProjection()).events,[start()])
   await assert.rejects(h.appendNative({},p.scope.revision,[end()]),code('PAIR_RECEIPT_RECOVERY_REQUIRED'))
   await assert.rejects(h.flush(),code('PAIR_RECEIPT_RECOVERY_REQUIRED'))
  }finally{await h.close()}
 })
 assert.deepEqual(await readFile(f.path),torn)
})

test('receipt post-fsync uncertainty in mixed writer blocks native append and both projections; exact durable receipt survives',async()=>{
 const f=await fixture()
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await create(owner,f)
  try{
   const p=await h.beginAttempt('dispatch-intent')
   const q=await h.appendNative(p.permit,p.scope.revision,[start()])
   const fd=await open(f.path,'r'),inode=(await fd.stat({bigint:true})).ino,proto=Object.getPrototypeOf(fd),original=proto.write;await fd.close()
   let entered,release,timer
   const reached=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve)
   proto.write=async function(buffer,offset,length,position){
    if((await this.stat({bigint:true})).ino===inode&&buffer instanceof Uint8Array){await original.call(this,buffer,offset,length,position);await this.sync();entered();await gate;throw Error('synthetic uncertain receipt acknowledgement')}
    return original.call(this,buffer,offset,length,position)
   }
   try{
    const failed=assert.rejects(h.appendReceipt(p.permit,q.scope.revision,{kind:'tool-intent',callId:'fixture-call'}),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('mixed fixture deadline')),15000)})])
    const native=assert.rejects(h.appendNative(p.permit,q.scope.revision,[end()]),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    const read=assert.rejects(h.nativeProjection(),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    const project=assert.rejects(h.receiptProjections(),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    const flush=assert.rejects(h.flush(),code('PAIR_SESSION_APPEND_UNCERTAIN'))
    release();await Promise.all([failed,native,read,project,flush])
   }finally{clearTimeout(timer);release();proto.write=original}
  }finally{await h.close()}
 })
 const bytes=await readFile(f.path)
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await reopen(owner,f)
  try{
   const [p]=await h.receiptProjections()
   assert.equal(p.decision.status,'unresolved-no-replay')
   assert.equal(p.entries[1].kind,'tool-intent')
   assert.deepEqual((await h.nativeProjection()).events,[start()])
   assert.deepEqual((await h.nativeProjection()).order.map(x=>x.kind),['receipt','native','receipt'])
   await assert.rejects(h.appendNative({},p.scope.revision,[end()]),code('PAIR_RECEIPT_PERMIT_INVALID'))
   await assert.rejects(h.beginAttempt('dispatch-intent'),code('PAIR_RECEIPT_ACTIVE_ATTEMPT'))
  }finally{await h.close()}
 })
 assert.deepEqual(await readFile(f.path),bytes)
})

test('actual mixed writer SIGKILL after native turn/end cannot derive receipt terminal or resume; competing native lease refuses',async()=>{
 const f=await fixture()
 const child=fork(fileURLToPath(new URL('./mixed-owner-child.mjs',import.meta.url)),['crash',basename(f.root),f.sid,JSON.stringify(f.b)],{stdio:['ignore','pipe','pipe','ipc'],execArgv:['--experimental-transform-types']})
 let stderr='';child.stderr.on('data',c=>{stderr=(stderr+c).slice(-4000)});child.stdout.resume()
 const exit=once(child,'exit');let timer
 try{
  const message=await Promise.race([once(child,'message').then(x=>x[0]),exit.then(()=>{throw Error('mixed child exited '+stderr)}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('mixed child timeout')),15000)})])
  assert.equal(message.decision.status,'unresolved-no-replay')
  assert.equal(message.eventCount,2)
  await assert.rejects(acquireMetadataLease(f.root),code('PAIR_METADATA_LEASE_BUSY'))
  const cont=fork(fileURLToPath(new URL('./mixed-owner-child.mjs',import.meta.url)),['contender',basename(f.root),f.sid,JSON.stringify(f.b)],{stdio:['ignore','pipe','pipe','ipc'],execArgv:['--experimental-transform-types']})
  cont.stdout.resume();cont.stderr.resume()
  const exited=once(cont,'exit');let t
  try{
   const msg=await Promise.race([once(cont,'message').then(x=>x[0]),exited.then(()=>{throw Error('contender exited')}),new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('contender timeout')),15000)})])
   assert.equal(msg.code,'PAIR_SESSION_ALREADY_OWNED')
  }finally{clearTimeout(t);if(cont.exitCode===null&&cont.signalCode===null)cont.kill('SIGKILL');await exited}
 }finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await exit}
 const bytes=await readFile(f.path)
 await withOwner(f.root,mixedQualification,async owner=>{
  const h=await reopen(owner,f)
  try{
   const [p]=await h.receiptProjections()
   assert.equal(p.decision.status,'unresolved-no-replay')
   assert.deepEqual((await h.nativeProjection()).events,[start(),end()])
   assert.deepEqual((await h.nativeProjection()).order.map(x=>x.kind),['receipt','native','native'])
   await assert.rejects(h.beginAttempt('dispatch-intent'),code('PAIR_RECEIPT_ACTIVE_ATTEMPT'))
   await assert.rejects(h.appendReceipt({},p.scope.revision,{kind:'terminal-committed',finalContent:'invented'},'fixture-false'),code('PAIR_RECEIPT_PERMIT_INVALID'))
   await assert.rejects(h.appendNative({},p.scope.revision,[{...start(),seq:2,data:{turn:2}}]),code('PAIR_RECEIPT_PERMIT_INVALID'))
  }finally{await h.close()}
 })
 assert.deepEqual(await readFile(f.path),bytes)
})


test('native owner observes an exact v2 header-only test reservation cold, denies every writer and never repairs',async()=>{
 const f=await fixture(),qualifier=Object.freeze({schema:2,qualification:'C214-synthetic-mixed-control',reconcileReceipts})
 const b={...f.b,engineContractVersion:2,routeRef:{provider:'opencode-go',model:'preview-text-alias',wireApi:'openai-completions',revision:'a'.repeat(64)}}
 const bytes=encodeV5Header(f.header,b,2)
 // Test-only seed, not a v2 authoring API. Actual native owner has no v2 writer.
 await mkdir(dirname(f.path),{recursive:true});await writeFile(f.path,bytes,{flag:'wx'})
 for(let boot=0;boot<2;boot++)await withOwner(f.root,qualifier,async owner=>{
   const observed=await owner.resolveOwner(f.sid)
   assert.deepEqual(observed.owner,expect(f.sid,b));assert.equal(observed.hostReceiptSchema,2)
   const view=await owner.readBoundNativeProjection(f.sid)
   assert.deepEqual(view.engineBinding,b);assert.deepEqual(view.events,[]);assert.deepEqual(view.receipts,[])
   assert.equal(view.initialPermission,undefined)
   await assert.rejects(owner.open(f.sid,'read'),code('PAIR_RECEIPT_TYPED_WRITER_REQUIRED'))
   await assert.rejects(owner.open(f.sid,'write'),code('PAIR_RECEIPT_TYPED_WRITER_REQUIRED'))
   await assert.rejects(owner.openOwnedWriter(observed,expect(f.sid,b)),code('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED'))
   await assert.rejects(owner.openNativePublication(observed,expect(f.sid,b)),code('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED'))
   await assert.rejects(owner.openNativePublication(observed,expect(f.sid,{...b,routeRef:{...b.routeRef,revision:'b'.repeat(64)}})),code('PAIR_SESSION_OWNER_MISMATCH'))
   const next=id()
   await assert.rejects(owner.createNativePublication(buildSessionHeader(next),b),code('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED'))
   assert.equal(await owner.stat(next),undefined)
   assert.deepEqual(await readFile(f.path),bytes)
 })
 assert.throws(()=>decodeV5Body(Buffer.concat([bytes,Buffer.from('partial')]),f.sid,{receiptQualification:qualifier}),code('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED'))
 assert.throws(()=>decodeV5Body(Buffer.concat([bytes,Buffer.from('{}\n')]),f.sid,{receiptQualification:qualifier}),code('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED'))
 assert.deepEqual(await readFile(f.path),bytes)
})
