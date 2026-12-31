import {join} from 'node:path'
import {buildSessionHeader} from '@deepseek-ai/dsh-session'
import {acquireMetadataLease} from './index.mjs'
import {ownerContext} from './owner-fixture.mjs'
import {openV5BodyStore} from '@pair/session-authority/body'
import {receiptQualification} from './receipt-qualification-fixture.mjs'
const [mode,name,sid,raw]=process.argv.slice(2),scratch=process.env.PAIR_B21E_FIXTURE_ROOT
if(!scratch||!/^receipt-[A-Za-z0-9]+$/.test(name))throw Error('fixture path invalid')
const root=join(scratch,name)
if(mode==='contender'){
 const store=await openV5BodyStore({profileRoot:root,legacyPersistenceId:JSON.stringify(['jsonl',join(root,'sessions')]),backend:'jsonl',compression:'none',receiptQualification})
 try{const h=await store.openWrite(await store.inspect(sid),JSON.parse(raw),{receiptOnly:true});await h.close();process.send({code:'unexpected-success'})}catch(e){process.send({code:e.code})}
 setInterval(()=>{},1000)
}else if(mode==='crash'){
 const lease=await acquireMetadataLease(root),ctx=await ownerContext(root,lease,{receiptQualification,workspace:false})
const h=(await ctx.sessionPersistence.createReceiptV5(buildSessionHeader(sid),JSON.parse(raw))).handle
const p=await h.beginAttempt('dispatch-intent');process.send({scope:p.scope,decision:p.decision});setInterval(()=>{},1000)

}else throw Error('fixture mode invalid')
