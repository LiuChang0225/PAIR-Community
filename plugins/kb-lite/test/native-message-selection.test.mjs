import test from 'node:test'
import assert from 'node:assert/strict'
import {createNativeMessageSelection} from '../host/native-message-selection.mjs'
import {loadQualifiedNativeMaskScanner} from '../host/native-mask-scanner.mjs'
function fixture(t){
 const life=new AbortController(),session={id:'s',isOwnSeq:n=>n===8||n===9||n===10},agent={id:'s',session},peer={}
 const scope={principal:'p',project:'pr',task:'s',session:'s',grantGeneration:'g',turnId:'turn-1',signal:life.signal}
 const native={authority:scope,actor:peer,kind:'ui',vaultId:'v',snapshotId:'snap',selectionEpoch:1,signal:life.signal}
 const event={type:'user/message',seq:8,surfaceOp:'append',data:{id:'message-8',role:'user',source:{kind:'user'},content:[{type:'text',text:'Synthetic selected detail.'},{type:'image',data:'not text'}]}}
 const calls=[],listeners=new Map(),assistant={type:'assistant/message',seq:10,surfaceOp:'append',data:{turn:1,message:{id:'message-10',role:'assistant',content:[{type:'text',text:'Synthetic proposed result.'},{type:'reasoning',text:'Not visible.'}]}}}
 session.readEvents=async(a,b)=>{calls.push([a,b]);return a===8?[event]:a===9?[{...event,seq:9,data:{...event.data,id:'message-9',content:[{type:'text',text:'FAKE CREDENTIAL FLAG'}]}}]:a===10?[assistant]:[]}
 const ctx={sessions:{get:()=>session},agents:{get:()=>agent},on(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);return()=>listeners.get(name).delete(fn)}}
 const selection=createNativeMessageSelection(ctx,{resolveUiScope:x=>x===peer?scope:null,resolveAgentScope:x=>x===agent?scope:null,scan:text=>text.includes('CREDENTIAL FLAG')})
 t.after(()=>selection.close())
 return {selection,life,native,calls,agent,peer,scope,assistant,ctx,emit:(name,...args)=>{for(const f of listeners.get(name)??[])f(...args)}}
}
test('explicit exact message and range only; separate model consent is required',async t=>{
 const f=fixture(t),{selection,native}=f
 const offer=await selection.open({...native,messageId:'message-8',seq:8})
 assert.deepEqual(offer.blocks,[{blockIndex:0,text:'Synthetic selected detail.'}]);assert.deepEqual(f.calls,[[8,9]])
 const choice=await selection.select({...native,offerId:offer.offerId,blockIndex:0,start:10,end:18})
 assert.equal(choice.selectedText,'selected');assert.deepEqual(f.calls,[[8,9],[8,9]])
 const input={...native,selectionReceiptId:choice.selectionReceiptId,excerptSha256:choice.provenance.excerptSha256}
 await assert.rejects(selection.resolve({...input,phase:'revalidate'}),{code:'DISTILL_CONSENT_REQUIRED'})
 const admitted=await selection.resolve({...input,phase:'prepare'})
 assert.equal(admitted.selectedText,'selected')
 await assert.rejects(selection.resolve({...input,phase:'prepare'}),{code:'DISTILL_CONSENT_ALREADY_USED'})
 const reading=await selection.resolve({...input,phase:'revalidate',actor:f.agent,kind:'agent'})
 assert.equal(reading.selectedText,'selected')
 assert.ok(f.calls.every(([a,b])=>a===8&&b===9))
})
test('credential-masked or mismatched exact message returns no content; no admission after changed scope',async t=>{
 const f=fixture(t),{selection,native}=f
 await assert.rejects(selection.open({...native,messageId:'message-9',seq:9}),{code:'DISTILL_MESSAGE_UNAVAILABLE'})
 await assert.rejects(selection.open({...native,messageId:'different',seq:8}),{code:'DISTILL_MESSAGE_UNAVAILABLE'})
 const offer=await selection.open({...native,messageId:'message-8',seq:8})
 await assert.rejects(selection.select({...native,snapshotId:'changed',offerId:offer.offerId,blockIndex:0,start:0,end:9}),{code:'DISTILL_SELECTION_REQUIRED'})
 f.life.abort();await assert.rejects(selection.open({...native,messageId:'message-8',seq:8}),{code:'DISTILL_SELECTION_REQUIRED'})
})
test('explicit cancel invalidates unused offer/choice and cannot cancel admitted private candidate',async t=>{
 const f=fixture(t),{selection,native}=f
 const offer=await selection.open({...native,messageId:'message-8',seq:8})
 assert.deepEqual(selection.cancel({...native,offerId:offer.offerId}),{cancelled:true})
 await assert.rejects(selection.select({...native,offerId:offer.offerId,blockIndex:0,start:0,end:9}),{code:'DISTILL_SELECTION_REQUIRED'})
 const next=await selection.open({...native,messageId:'message-8',seq:8}),choice=await selection.select({...native,offerId:next.offerId,blockIndex:0,start:10,end:18})
 assert.deepEqual(selection.cancel({...native,selectionReceiptId:choice.selectionReceiptId}),{cancelled:true})
 await assert.rejects(selection.resolve({...native,selectionReceiptId:choice.selectionReceiptId,excerptSha256:choice.provenance.excerptSha256,phase:'prepare'}),{code:'DISTILL_CONSENT_REQUIRED'})
 const third=await selection.open({...native,messageId:'message-8',seq:8}),confirmed=await selection.select({...native,offerId:third.offerId,blockIndex:0,start:10,end:18})
 await selection.resolve({...native,selectionReceiptId:confirmed.selectionReceiptId,excerptSha256:confirmed.provenance.excerptSha256,phase:'prepare'})
 assert.deepEqual(selection.cancel({...native,selectionReceiptId:confirmed.selectionReceiptId}),{cancelled:false})
 selection.retireLease(f.life.signal)
 await assert.rejects(selection.resolve({...native,selectionReceiptId:confirmed.selectionReceiptId,excerptSha256:confirmed.provenance.excerptSha256,phase:'revalidate'}),{code:'DISTILL_CONSENT_REQUIRED'})
})
test('only an observed completed final assistant event is eligible and reasoning is not returned',async t=>{
 const f=fixture(t),{selection,native,agent,assistant}=f
 await assert.rejects(selection.open({...native,messageId:'message-10',seq:10}),{code:'DISTILL_MESSAGE_UNAVAILABLE'})
 f.emit('session/event',agent.session,{type:'turn/start',seq:1,data:{turn:1}})
 f.emit('session/event',agent.session,assistant)
 await assert.rejects(selection.open({...native,messageId:'message-10',seq:10}),{code:'DISTILL_MESSAGE_UNAVAILABLE'})
 f.emit('session/event',agent.session,{type:'turn/end',seq:11,data:{turn:1,reason:{kind:'completed'}}})
 const visible=await selection.open({...native,messageId:'message-10',seq:10})
 assert.deepEqual(visible.blocks,[{blockIndex:0,text:'Synthetic proposed result.'}]);assert.equal(visible.role,'assistant')
})
test('new collector instance cannot silently restore an old consent receipt',async t=>{
 const f=fixture(t),{selection,native,ctx,peer,scope,agent}=f
 const offer=await selection.open({...native,messageId:'message-8',seq:8}),choice=await selection.select({...native,offerId:offer.offerId,blockIndex:0,start:10,end:18})
 await selection.resolve({...native,selectionReceiptId:choice.selectionReceiptId,excerptSha256:choice.provenance.excerptSha256,phase:'prepare'});selection.close()
 const fresh=createNativeMessageSelection(ctx,{resolveUiScope:x=>x===peer?scope:null,resolveAgentScope:x=>x===agent?scope:null,scan:()=>false})
 t.after(()=>fresh.close())
 await assert.rejects(fresh.resolve({...native,selectionReceiptId:choice.selectionReceiptId,excerptSha256:choice.provenance.excerptSha256,phase:'resume'}),{code:'DISTILL_CONSENT_REQUIRED'})
})
test('actual pinned native pure scanner qualifies synthetic positive and benign input',{skip:!process.env.PAIR_LITE_NATIVE_PREFIX},async()=>{
 const scan=await loadQualifiedNativeMaskScanner(process.env.PAIR_LITE_NATIVE_PREFIX)
 assert.equal(typeof scan,'function');assert.equal(scan('Synthetic engineering note only.'),false);assert.equal(scan('sk-'+'X'.repeat(24)+'0'),true)
})
