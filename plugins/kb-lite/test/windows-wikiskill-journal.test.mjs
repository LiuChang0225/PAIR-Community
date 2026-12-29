// Source-only journal state tests. The actual Windows publication helper is
// qualified separately on genuine Node/Windows; never simulate that as PASS.
import test from 'node:test'
import assert from 'node:assert/strict'
import {decodeWindowsWikiSkillJournal,createWindowsWikiSkillJournal} from '../host/windows-wikiskill-journal.mjs'
import {jsonBytes,sha256} from '../core/common.mjs'
import {createWindowsPrivatePublication} from '../host/windows-private-publication.mjs'
const kind='pair-windows-wikiskill-journal-v1',id='wkact_'+'a'.repeat(32),other='wkact_'+'b'.repeat(32)
const name=(n,k)=>'wkj-'+String(n).padStart(12,'0')+'-'+k+'.json'
const hash=x=>sha256(jsonBytes(x))
const validate=j=>{assert.ok([id,other].includes(j?.activationId));assert.ok(['activate','rollback'].includes(j?.choice))}
const action=(sequence,activationId,choice,previous=null)=>({name:name(sequence,'intent'),record:{format:kind,sequence,previousReceiptSha256:previous,intent:{activationId,choice,approvalDigest:'synthetic-'+sequence}}})
function resolved(a,outcome){const n=a.record.sequence;return {name:name(n,'receipt'),record:{format:kind,sequence:n,intentSha256:hash(a.record),outcome,resolvedAt:'2026-12-28T01:00:00Z'}}}
const decode=rows=>decodeWindowsWikiSkillJournal(rows,validate)
const invalid=rows=>assert.throws(()=>decode(rows),{code:'KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID'})
test('immutable intent remains active after interruption and no observed receipt is inferred',()=>{
 const a=action(1,id,'activate')
 assert.deepEqual(decode([]),{active:null,completed:[],nextSequence:1,previousReceiptSha256:null})
 const result=decode([a]);assert.deepEqual(result.active,{sequence:1,intent:a.record.intent,intentSha256:hash(a.record)})
 assert.equal(result.completed.length,0)
})
test('observed change and explicit rollback are independently retained; unchanged rollback leaves prior activation for separately approved retry',()=>{
 const a=action(1,id,'activate'),ar=resolved(a,'changed'),b=action(2,id,'rollback',hash(ar.record)),br=resolved(b,'unchanged')
 const c=action(3,id,'rollback',hash(br.record)),cr=resolved(c,'changed')
 assert.deepEqual(decode([cr,b,a,ar,c,br]).completed.map(x=>[x.intent.choice,x.outcome]),[['activate','changed'],['rollback','unchanged'],['rollback','changed']])
 const state=decode([a,ar,b,br,c]);assert.equal(state.active.sequence,3);assert.equal(state.completed.length,2)
 invalid([a,ar,b,br,c,cr,action(4,id,'rollback',hash(cr.record))])
})
test('unchanged activation cannot be replayed; a different consent/activation may follow',()=>{
 const a=action(1,id,'activate'),ar=resolved(a,'unchanged')
 invalid([a,ar,action(2,id,'activate',hash(ar.record))])
 const b=action(2,other,'activate',hash(ar.record))
 assert.deepEqual(decode([a,ar,b]).active.intent,b.record.intent)
})
test('malformed, missing, duplicate, orphan, wrong receipt or previous digest refuses state projection',()=>{
 const a=action(1,id,'activate'),ar=resolved(a,'changed'),b=action(2,id,'rollback',hash(ar.record))
 invalid([ar]);invalid([a,a]);invalid([b]);invalid([a,b]);invalid([a,{...ar,record:{...ar.record,intentSha256:'wrong'}}])
 invalid([a,ar,{...b,record:{...b.record,previousReceiptSha256:null}}])
 invalid([a,{...ar,record:{...ar.record,resolvedAt:'invalid'}}])
 invalid([a,{...ar,name:'WKJ-000000000001-receipt.json'}])
 invalid([action(1,id,'rollback')])
})
test('production Windows journal cannot open without trusted private storage observation',async()=>{
 await assert.rejects(createWindowsWikiSkillJournal({transactionRoot:'/not-accessed'}),{code:'KC_WIKISKILL_ACTIVATION_UNQUALIFIED'})
 await assert.rejects(createWindowsPrivatePublication({transactionRoot:'/not-accessed'}),{code:'WINDOWS_PRIVATE_PUBLICATION_UNAVAILABLE'})
})
