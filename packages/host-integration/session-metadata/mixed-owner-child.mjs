import {join} from 'node:path'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {acquireMetadataLease} from './index.mjs'
import {ownerContext} from './owner-fixture.mjs'
import {openV5BodyStore} from '@pair/session-authority/body'
import {mixedQualification} from './receipt-qualification-fixture.mjs'
const [mode,name,sid,raw]=process.argv.slice(2),scratch=process.env.PAIR_B21E_FIXTURE_ROOT
if(!scratch||!/^mixed-[A-Za-z0-9]+$/.test(name))throw Error('fixture path invalid')
const root=join(scratch,name)
if(mode==='contender'){
 const store=await openV5BodyStore({profileRoot:root,legacyPersistenceId:JSON.stringify(['jsonl',join(root,'sessions')]),backend:'jsonl',compression:'none',receiptQualification:mixedQualification})
 try{const h=await store.openWrite(await store.inspect(sid),JSON.parse(raw),{receiptOnly:true});await h.close();process.send({code:'unexpected-success'})}catch(e){process.send({code:e.code})}
}else if(mode==='crash'){
 const lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease,{receiptQualification:mixedQualification,workspace:false})
 const h=(await ctx.sessionPersistence.createReceiptV5(buildSessionHeader(sid),JSON.parse(raw))).handle
 const p=await h.beginAttempt('dispatch-intent')
 const q=await h.appendNative(p.permit,p.scope.revision,[
  {type:'turn/start',seq:0,time:2,data:{turn:1}},
  {type:'turn/end',seq:1,time:3,data:{turn:1,reason:{kind:'completed'}}},
 ])
 process.send({decision:q.decision,eventCount:(await h.nativeProjection()).events.length})
}else throw Error('fixture mode invalid')
setInterval(()=>{},1000)
