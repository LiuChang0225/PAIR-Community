import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createNativeMessageSelection} from '../host/native-message-selection.mjs'
const sha=text=>createHash('sha256').update(text,'utf8').digest('hex')
function owner(t,session,{scan=text=>text.includes('SYNTH_SECRET_FLAG')}={}){
 const ctrl=new AbortController(),agent={id:session.id,session},peer={},scope={principal:'synthetic',project:'project',task:'session',session:session.id,grantGeneration:'grant',signal:ctrl.signal}
 const native={authority:scope,actor:peer,kind:'ui',vaultId:'vault',snapshotId:'snap',selectionEpoch:1,signal:ctrl.signal},listeners=new Map()
 const ctx={sessions:{get:id=>id===session.id?session:undefined},agents:{get:id=>id===session.id?agent:undefined},on(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);return()=>listeners.get(name).delete(fn)}}
 const selection=createNativeMessageSelection(ctx,{resolveUiScope:x=>x===peer?scope:null,resolveAgentScope:x=>x===agent?scope:null,scan})
 t.after(()=>selection.close())
 return {selection,native,agent,ctrl}
}
function log(){
 const events=[],append=(type,data,surfaceOp)=>{const seq=events.length;events.push({type,data,seq,...(surfaceOp?{surfaceOp}:{})});return seq}
 const user=(text,kind='user')=>append('user/message',{id:'u-'+events.length,role:'user',source:{kind},content:[{type:'text',text},{type:'image',data:'HIDDEN-IMAGE'}]},'append')
 const answer=(turn,text,{interrupted=false,tool=false}={})=>append('assistant/message',{turn,step:1,interrupted,message:{id:'a-'+events.length,role:'assistant',source:{kind:'model'},content:[{type:'text',text},{type:'reasoning',text:'HIDDEN-REASONING'},...(tool?[{type:'tool-call',name:'hidden-tool'}]:[])]}},'append')
 const turn=(n,text,reply,reason='completed',opts={})=>{append('turn/start',{turn:n});const u=user(text);append('step/start',{turn:n,step:1});const a=answer(n,reply,opts);append('step/end',{turn:n,step:1});append('turn/end',{turn:n,reason:{kind:reason}});return {u,a}}
 return {events,append,user,answer,turn}
}
function sessionOf(l,ownStart=0){
 const calls=[]
 const session={id:'session',inheritedEventCount:ownStart,get seq(){return l.events.length},isOwnSeq:n=>n>=ownStart&&n<l.events.length,readEvents:async(a,b)=>{assert.ok(Number.isSafeInteger(a)&&Number.isSafeInteger(b));assert.ok(a>=ownStart&&b-a<=512);calls.push([a,b]);return l.events.slice(a,b)}}
 return {session,calls}
}
const range=(row,start=0,end=row.blocks[0].text.length)=>({seq:row.seq,messageId:row.messageId,blockIndex:0,start,end})
test('explicit current history only: own canonical user + proven historical completed assistant, unsafe/hidden/incomplete excluded, exact reviewed multi-range consent',async t=>{
 const l=log();l.turn(0,'INHERITED-USER','INHERITED-ASSISTANT');const inherited=l.events.length
 const a=l.turn(1,'Synthetic A','Synthetic B')
 l.user('HIDDEN-INJECTED','runtime-context');l.append('system/message',{content:[{type:'text',text:'HIDDEN-SYSTEM'}]},'append')
 l.turn(2,'Masked SYNTH_SECRET_FLAG','password: synthetic-fake')
 l.turn(3,'User interrupted','HIDDEN-INTERRUPTED','aborted',{interrupted:true})
 l.turn(4,'User tool','HIDDEN-TOOL-CALL','completed',{tool:true})
 l.append('tool/result',{turn:4,step:1,message:{content:[{type:'text',text:'HIDDEN-TOOL-RESULT'}]}},'append')
 const {session,calls}=sessionOf(l,inherited),{selection,native,agent}=owner(t,session)
 assert.deepEqual(calls,[])
 await assert.rejects(selection.openHistory(native),{code:'DISTILL_HISTORY_UNAVAILABLE'});assert.deepEqual(calls,[])
 const page=await selection.openHistory({...native,confirmed:true})
 assert.deepEqual(calls,[[inherited,l.events.length]])
 assert.deepEqual(page.messages.map(row=>row.blocks[0].text),['Synthetic A','Synthetic B','User interrupted','User tool'])
 assert.ok(!JSON.stringify(page).includes('HIDDEN'));assert.ok(!JSON.stringify(page).includes('INHERITED'));assert.ok(!JSON.stringify(page).includes('SYNTH_SECRET_FLAG'))
 assert.ok(page.window.omittedUnsafe>=2);assert.equal(page.nextCursor,undefined)
 const first=page.messages.find(x=>x.seq===a.u),last=page.messages.find(x=>x.seq===a.a)
 const choice=await selection.selectHistory({...native,offerId:page.offerId,selections:[range(last,10,11),range(first,10,11)]})
 const expected='【用户 · 消息 #'+first.seq+'】\nA\n\n【助手 · 消息 #'+last.seq+'】\nB'
 assert.equal(choice.selectedText,expected);assert.equal(choice.provenance.excerptSha256,sha(expected))
 assert.deepEqual(choice.provenance.turnRefs,['user-seq-'+first.seq+'-block-0-range-10-11','assistant-seq-'+last.seq+'-block-0-range-10-11'])
 const selected={...native,selectionReceiptId:choice.selectionReceiptId,excerptSha256:choice.provenance.excerptSha256}
 await assert.rejects(selection.resolve({...selected,phase:'revalidate',kind:'agent',actor:agent}),{code:'DISTILL_CONSENT_REQUIRED'})
 const admitted=await selection.resolve({...selected,phase:'prepare',selectedText:'browser text ignored'});assert.equal(admitted.selectedText,expected)
 await assert.rejects(selection.resolve({...selected,phase:'prepare'}),{code:'DISTILL_CONSENT_ALREADY_USED'})
 assert.equal((await selection.resolve({...selected,phase:'revalidate',kind:'agent',actor:agent})).selectedText,expected)
 assert.ok(calls.every(([from,to])=>from>=inherited&&to-from<=512))
})
test('opaque older page click does not include appended messages, combine old/new exact ranges; no stale cursor, no arbitrary session',async t=>{
 const l=log();const old=l.turn(1,'Older user','Older answer')
 for(let i=0;i<600;i++)l.append('synthetic/metadata',{})
 const recent=l.turn(2,'Recent user','Recent answer'),head=l.events.length
 const {session,calls}=sessionOf(l),{selection,native}=owner(t,session)
 const p=await selection.openHistory({...native,confirmed:true});assert.ok(p.nextCursor);assert.equal(p.messages.length,2)
 l.turn(3,'Post-click user','Post-click answer')
 await assert.rejects(selection.pageHistory({...native,offerId:p.offerId,cursor:'fake'}),{code:'DISTILL_SELECTION_REQUIRED'})
 let older=await selection.pageHistory({...native,offerId:p.offerId,cursor:p.nextCursor})
 while(!older.messages.some(x=>x.seq===old.a)&&older.nextCursor)older=await selection.pageHistory({...native,offerId:p.offerId,cursor:older.nextCursor})
 assert.ok(older.messages.some(x=>x.seq===old.a))
 await assert.rejects(selection.pageHistory({...native,offerId:p.offerId,cursor:p.nextCursor}),{code:'DISTILL_SELECTION_REQUIRED'})
 const picked=await selection.selectHistory({...native,offerId:p.offerId,selections:[range(p.messages[1]),range(older.messages.find(x=>x.seq===old.a))]})
 assert.match(picked.selectedText,/Older answer[\s\S]*Recent answer/);assert.ok(!picked.selectedText.includes('Post-click'))
 assert.ok(calls.every(([,to])=>to<=head))
})
test('history selected range cannot be fabricated, overlap, exceed fixed consent size, or be reused after revoke/cancel; single message path remains',async t=>{
 const l=log(),a=l.turn(1,'Synthetic exact text','Synthetic result')
 const {session}=sessionOf(l),{selection,native,ctrl}=owner(t,session)
 const page=await selection.openHistory({...native,confirmed:true}),row=page.messages[0]
 await assert.rejects(selection.selectHistory({...native,offerId:page.offerId,selections:[{...range(row),messageId:'fake'}]}),{code:'DISTILL_SELECTION_REQUIRED'})
 await assert.rejects(selection.selectHistory({...native,offerId:page.offerId,selections:[range(row,0,6),range(row,2,8)]}),{code:'DISTILL_SELECTION_REQUIRED'})
 const fresh=await selection.openHistory({...native,confirmed:true})
 await assert.rejects(selection.selectHistory({...native,offerId:page.offerId,selections:[range(row)]}),{code:'DISTILL_SELECTION_REQUIRED'})
 assert.deepEqual(selection.cancel({...native,offerId:fresh.offerId}),{cancelled:true})
 await assert.rejects(selection.selectHistory({...native,offerId:fresh.offerId,selections:[range(row)]}),{code:'DISTILL_SELECTION_REQUIRED'})
 const exact=await selection.open({...native,messageId:'u-'+a.u,seq:a.u})
 const small=await selection.select({...native,offerId:exact.offerId,blockIndex:0,start:0,end:9});assert.equal(small.selectedText,'Synthetic')
 const p=await selection.openHistory({...native,confirmed:true}),choice=await selection.selectHistory({...native,offerId:p.offerId,selections:[range(p.messages[1])]})
 await assert.rejects(selection.resolve({...native,phase:'prepare',selectionReceiptId:small.selectionReceiptId,excerptSha256:small.provenance.excerptSha256}),{code:'DISTILL_CONSENT_REQUIRED'})
 ctrl.abort()
 await assert.rejects(selection.resolve({...native,phase:'prepare',selectionReceiptId:choice.selectionReceiptId,excerptSha256:choice.provenance.excerptSha256}),{code:'DISTILL_SELECTION_REQUIRED'})
})
test('ordinary page boundary moves to full turn start, overlong turn omitted with explicit count, safe larger excerpts cannot silently truncate',async t=>{
 const l=log();const before=l.turn(1,'Before boundary','Before answer')
 l.append('turn/start',{turn:2});l.user('Long turn opening');l.append('step/start',{turn:2,step:1})
 for(let i=0;i<530;i++)l.append('synthetic/metadata',{turn:2})
 l.answer(2,'OLD LONG TURN answer');l.append('step/end',{turn:2,step:1});l.append('turn/end',{turn:2,reason:{kind:'completed'}})
 const end=l.turn(3,'Last user','Last answer'),{session,calls}=sessionOf(l),{selection,native}=owner(t,session)
 let page=await selection.openHistory({...native,confirmed:true});const rows=[...page.messages]
 let omissions=page.window.omittedIncomplete
 while(page.nextCursor){page=await selection.pageHistory({...native,offerId:page.offerId,cursor:page.nextCursor});rows.push(...page.messages);omissions+=page.window.omittedIncomplete}
 assert.ok(rows.some(r=>r.seq===before.a));assert.ok(rows.some(r=>r.seq===end.a));assert.ok(omissions>=1);assert.ok(!JSON.stringify(rows).includes('OLD LONG TURN answer'));assert.ok(calls.every(([a,b])=>b-a<=512))
 const huge=log()
 huge.turn(1,'x'.repeat(140000),'y'.repeat(140000))
 const source=sessionOf(huge),o=owner(t,source.session)
 const first=await o.selection.openHistory({...o.native,confirmed:true})
 assert.equal(first.messages.length,1);assert.ok(first.nextCursor)
 const second=await o.selection.pageHistory({...o.native,offerId:first.offerId,cursor:first.nextCursor});assert.equal(second.messages.length,1)
 await assert.rejects(o.selection.selectHistory({...o.native,offerId:first.offerId,selections:[range(first.messages[0]),range(second.messages[0])]}),{code:'DISTILL_SELECTION_TOO_LARGE'})
})

test('history confirmation rechecks immutable selected message and completed turn, cancellation invalidates in-flight older page',async t=>{
 const l=log(),old=l.turn(1,'Old input','Old answer')
 for(let i=0;i<530;i++)l.append('synthetic/metadata',{})
 l.turn(2,'Recent input','Recent answer')
 const {session}=sessionOf(l),{selection,native}=owner(t,session)
 const page=await selection.openHistory({...native,confirmed:true})
 const originalRead=session.readEvents
 let release,entered
 const wait=new Promise(r=>{release=r}),reading=new Promise(r=>{entered=r})
 session.readEvents=async(a,b)=>{entered();await wait;return originalRead(a,b)}
 const pending=selection.pageHistory({...native,offerId:page.offerId,cursor:page.nextCursor});await reading
 assert.deepEqual(selection.cancel({...native,offerId:page.offerId}),{cancelled:true});release()
 await assert.rejects(pending,{code:'DISTILL_SELECTION_REQUIRED'})
 session.readEvents=originalRead
 const fresh=await selection.openHistory({...native,confirmed:true}),a=fresh.messages.find(r=>r.role==='assistant')
 const selected=await selection.selectHistory({...native,offerId:fresh.offerId,selections:[range(a)]})
 // A synthetic changed journal (real RC4 events are immutable). Prove that
 // consent revalidation never returns a final answer after the completion proof changes.
 l.events[a.seq+2]={...l.events[a.seq+2],data:{...l.events[a.seq+2].data,reason:{kind:'aborted'}}}
 await assert.rejects(selection.resolve({...native,phase:'prepare',selectionReceiptId:selected.selectionReceiptId,excerptSha256:selected.provenance.excerptSha256}),{code:'DISTILL_MESSAGE_UNAVAILABLE'})
})

const nativePrefix=process.env.PAIR_LITE_NATIVE_PREFIX,upstream=process.env.PAIR_KC_NATIVE_UPSTREAM
test('actual RC4 Session.fromData, ReadonlySessionData readEvents and completed historical assistant without live observer', {skip:!nativePrefix||!upstream},async t=>{
 const req=createRequire(join(nativePrefix,'package.json')),{Context}=await import(pathToFileURL(req.resolve('@deepseek-ai/cordis')))
 const load=(pkg,folder)=>import(pathToFileURL(createRequire(join(upstream,'packages',folder,'package.json')).resolve('@deepseek-ai/'+pkg)))
 const {SessionDataService,ArraySessionData}=await load('dsh-session-data','core/session-data')
 const {Session}=await load('dsh-session-store','core/session-store'),{buildSessionHeader,checkSessionLog}=await load('dsh-session','core/session'),{createUserMessage,createMessage}=await load('dsh-llm','llm/llm')
 const host=new Context();t.after(()=>host.fiber.dispose());await host.plugin(SessionDataService).await()
 const header=buildSessionHeader('synthetic-native-session'),data=new ArraySessionData(checkSessionLog(header.id,header,undefined,undefined,'snapshot'),host.get('sessionData'))
 const session=Session.fromData(data,{mode:'create'})
 session.append('turn/start',{turn:1})
 const user=session.append('user/message',createUserMessage({content:[{type:'text',text:'Synthetic own historical question.'}],source:{kind:'user'}}),{surfaceOp:'append'})
 session.append('step/start',{turn:1,step:1})
 const final=session.append('assistant/message',{turn:1,step:1,stream:[],message:createMessage({role:'assistant',source:{kind:'model',provider:'fixture',model:'fixture'},content:[{type:'reasoning',text:'SYNTHETIC HIDDEN REASONING'},{type:'text',text:'Synthetic own historical answer.'}]})},{surfaceOp:'append'})
 session.append('step/end',{turn:1,step:1});session.append('turn/end',{turn:1,reason:{kind:'completed'}})
 // The selection owner is created AFTER this finished native turn, so it
 // receives no live completion callbacks. ReadonlySessionData is real.
 const calls=[],read=session.readEvents.bind(session)
 session.readEvents=async(from,to)=>{calls.push([from,to]);return read(from,to)}
 const {selection,native}=owner(t,session)
 assert.deepEqual(calls,[])
 const page=await selection.openHistory({...native,confirmed:true})
 assert.deepEqual(calls,[[0,session.seq]])
 assert.deepEqual(page.messages.map(row=>[row.seq,row.role,row.blocks[0].text]),[[user.seq,'user','Synthetic own historical question.'],[final.seq,'assistant','Synthetic own historical answer.']])
 assert.ok(!JSON.stringify(page).includes('HIDDEN'))
 const row=page.messages[1],selected=await selection.selectHistory({...native,offerId:page.offerId,selections:[{...range(page.messages[0]),end:9},{seq:row.seq,messageId:row.messageId,blockIndex:row.blocks[0].blockIndex,start:0,end:9}]})
 assert.equal(selected.provenance.excerptSha256,sha(selected.selectedText))
 await selection.resolve({...native,phase:'prepare',selectionReceiptId:selected.selectionReceiptId,excerptSha256:selected.provenance.excerptSha256})
 assert.ok(calls.every(([from,to])=>Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&to-from<=512))
})

test('all selected ranges are rescanned together, snapshot mismatch cannot reuse an offer, and row limit is explicit',async t=>{
 const l=log();l.user('api');l.user('key: synthetic credential example')
 const {session}=sessionOf(l),{selection,native}=owner(t,session)
 const page=await selection.openHistory({...native,confirmed:true});assert.equal(page.messages.length,2)
 // Individually harmless strings form a credential marker in combination.
 await assert.rejects(selection.selectHistory({...native,snapshotId:'different',offerId:page.offerId,selections:[range(page.messages[0])]}),{code:'DISTILL_SELECTION_REQUIRED'})
 await assert.rejects(selection.selectHistory({...native,offerId:page.offerId,selections:page.messages.map(r=>range(r))}),{code:'DISTILL_MESSAGE_UNAVAILABLE'})
 const long=log();for(let i=0;i<513;i++)long.user('Message '+i)
 const next=owner(t,sessionOf(long).session)
 const full=await next.selection.openHistory({...next.native,confirmed:true})
 assert.equal(full.messages.length,512);assert.equal(full.window.selectionLimit,true);assert.equal(full.nextCursor,undefined)
 assert.equal(full.messages[0].seq,1) // older excluded only by explicit shown limit
})
