import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {revisionStore} from './immutable-update-revisions.mjs'
import {makeNoticeFeed} from './canonical-update-notice-topology-probe.mjs'
import {observeUpdateChannel,planReleaseUpdate} from '../../distribution/enterprise-update/release-contract.mjs'
import {createWindowsUpdateRevisionProbe} from '../../distribution/enterprise-update/windows-update-publication.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex'),raw=x=>Buffer.from(JSON.stringify(x)),admission=sha('external fixture')
function fixture(){
 const entries=new Map(),io={list:()=>[...entries.keys()],read:n=>Buffer.from(entries.get(n)),create(n,b){assert(!entries.has(n));entries.set(n,Buffer.from(b))}}
 const store=revisionStore(io,admission,{freshAdmission:true})
 store.admitFresh();return {entries,io,store}
}
test('strict external origin, never reinitialize missing admitted store',()=>{
 const {entries,io,store}=fixture()
 assert.throws(()=>store.admitFresh(),{code:'PAIR_UPDATE_REVISION_ORIGIN'})
 assert.throws(()=>revisionStore(io,sha('other')).inspect(),{code:'PAIR_UPDATE_REVISION_ORIGIN'})
 entries.clear()
 assert.throws(()=>store.inspect(),{code:'PAIR_UPDATE_REVISION_ORIGIN'})
 assert.throws(()=>store.admitFresh(),{code:'PAIR_UPDATE_REVISION_ORIGIN'})
 assert.throws(()=>revisionStore(io,admission).admitFresh(),{code:'PAIR_UPDATE_REVISION_ORIGIN'})
})
test('real signed sequence 1→2 before absent release, idempotent, stale reject, signed jump 5; component rollback never lowers highwater',()=>{
 const {entries,io,store}=fixture(),nowMs=1800000000000,feed=makeNoticeFeed(nowMs,{signedPrior:true})
 const prior=observeUpdateChannel({...feed,channelEnvelope:feed.priorChannel,nowMs}).proposedHighWater
 assert.deepEqual(prior,feed.highWater)
 const a=store.append('high-water',raw(prior),null),i=store.append('intent',raw({state:'ready',sequence:1}),null),initial=new Map(entries)
 const next=observeUpdateChannel({...feed,nowMs,highWater:prior}).proposedHighWater
 const b=store.append('high-water',raw(next),a.digest);assert.equal(b.generation,2)
 assert.throws(()=>planReleaseUpdate({...feed,releaseEnvelope:undefined,nowMs,highWater:next}),{code:'PAIR_UPDATE_INCOMPLETE'})
 const cold=revisionStore(io,admission);assert.deepEqual(cold.inspect()['high-water'],b)
 assert.throws(()=>observeUpdateChannel({...feed,channelEnvelope:feed.priorChannel,highWater:next,nowMs}),{code:'PAIR_UPDATE_ROLLBACK'})
 const count=entries.size;assert.deepEqual(store.append('high-water',raw(next),b.digest),b);assert.equal(entries.size,count)
 assert.throws(()=>store.append('high-water',raw(prior),a.digest),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
 assert.throws(()=>store.append('high-water',raw(prior),b.digest),{code:'PAIR_UPDATE_ROLLBACK'})
 assert.equal(entries.size,count)
 const jump=observeUpdateChannel({...feed,channelEnvelope:feed.jumpChannel,highWater:next,nowMs}).proposedHighWater
 const c=store.append('high-water',raw(jump),b.digest);assert.equal(c.generation,3);assert.equal(jump.sequence,5)
 store.append('intent',raw({state:'rollback-verified',sequence:1}),i.digest)
 assert.deepEqual(cold.inspect()['high-water'],c)
 for(const [n,b] of initial)assert(entries.get(n).equals(b))
})
test('gap, invalid latest, foreign/residue, incomplete pair all fail closed; old bytes untouched',()=>{
 const {entries,io,store}=fixture(),a=store.append('intent',raw({state:'ready'}),null)
 const initial=new Map(entries)
 assert.throws(()=>store.append('intent',raw({state:'installing'}),a.digest,{interrupt:true}),{code:'PAIR_UPDATE_REVISION_PENDING'})
 assert.throws(()=>revisionStore(io,admission).inspect(),{code:'PAIR_UPDATE_REVISION_PENDING'})
 assert.throws(()=>store.append('intent',raw({state:'other'}),a.digest),{code:'PAIR_UPDATE_REVISION_PENDING'})
 for(const [n,b] of initial)assert(entries.get(n).equals(b))
 const clean=fixture(),x=clean.store.append('intent',raw({state:'ready'}),null)
 clean.store.append('intent',raw({state:'installing'}),x.digest)
 const correct=clean.entries.get('intent-0002-commit.json')
 clean.entries.set('intent-0002-commit.json',raw({bad:true}))
 assert.throws(()=>clean.store.inspect(),{code:'PAIR_UPDATE_REVISION_INVALID'})
 clean.entries.set('intent-0002-commit.json',correct)
 clean.entries.delete('intent-0001-commit.json');clean.entries.delete('intent-0001-pending.json')
 assert.throws(()=>clean.store.inspect(),{code:'PAIR_UPDATE_REVISION_INVENTORY'})
 const foreign=fixture();foreign.entries.set('.pair-revision-partial',raw({}))
 assert.throws(()=>foreign.store.inspect(),{code:'PAIR_UPDATE_REVISION_INVENTORY'})
})
test('native probe only exact generated metadata/no replace, delete or ACL override; non-Windows refuses before owner',()=>{
 const source=readFileSync(new URL('../../distribution/enterprise-update/windows-update-publication.mjs',import.meta.url),'utf8')
 const r4=source.slice(source.indexOf('// R4 qualification only:'))
 assert.match(r4,/k\.move\(extended\(stage\),extended\(destination\),8\)/)
 assert.match(r4,/security===original.security/)
 assert.match(r4,/final.security===security/)
 assert.match(r4,/same\(fresh.identity,final.identity\)/)
 assert.doesNotMatch(r4,/k\.replace\(|k\.setInfo\(|SetSecurityInfo|SetNamedSecurityInfo|productWriters\.set/)
 if(process.platform!=='win32')assert.throws(()=>createWindowsUpdateRevisionProbe({control:true,assertOwnerHeld(){assert.fail()}}),{code:'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED'})
})
