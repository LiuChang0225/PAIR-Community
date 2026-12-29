import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {authorized,custodyPlan,receiptFiles} from './community-encrypted-custody.mjs'
import {target} from './community-fresh-receipt.mjs'
const source='a'.repeat(40),hash='b'.repeat(64)
const env={GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:target.repo,GITHUB_REF:target.ref,GITHUB_ACTOR:'LiuChang0225',GITHUB_TRIGGERING_ACTOR:'LiuChang0225',PAIR_CUSTODY_MODE:'encrypted-custody-only',GITHUB_SHA:source,PAIR_SOURCE_SHA:source,PAIR_CUSTODY_SOURCE:source,GITHUB_RUN_ID:'1234',GITHUB_RUN_ATTEMPT:'1'}
const identity=authorized(env)
const members=Object.fromEntries(receiptFiles.map(n=>[n,{bytes:1,sha256:hash}]))
const facts={...identity,publicTransportAuthorized:false,redistributionAuthorized:false,releaseQualified:false,sourceAndTermsReviewOutstanding:true,nonFileArchiveMetadataReviewOutstanding:true,outerSha256:hash,outerBytes:1,auditSha256:hash,manifestSha256:hash}
test('explicit owner/main/repository/dispatch/source gate',()=>{
 for(const k of Object.keys(env)){
  assert.throws(()=>authorized({...env,[k]:'invalid'}),undefined,k)
 }
 assert.deepEqual(identity,{source,run:'1234',attempt:'1'})
})
test('receipt transport binds exact complete local membership, preserves no public clearance',()=>{
 assert.equal(new Set(receiptFiles).size,receiptFiles.length)
 const p=custodyPlan(identity,facts,members,hash)
 assert.equal(p.custodyOnly,true);assert.equal(p.ciphertextTransportAuthorized,true)
 for(const k of ['publicTransportAuthorized','redistributionAuthorized','releaseQualified']){
  assert.equal(p[k],false);assert.throws(()=>custodyPlan(identity,{...facts,[k]:true},members,hash))
 }
 for(const k of ['sourceAndTermsReviewOutstanding','nonFileArchiveMetadataReviewOutstanding'])assert.throws(()=>custodyPlan(identity,{...facts,[k]:false},members,hash))
 for(const k of ['source','run','attempt','outerSha256','auditSha256','manifestSha256','outerBytes'])assert.throws(()=>custodyPlan(identity,{...facts,[k]:'invalid'},members,hash))
 assert.throws(()=>custodyPlan(identity,facts,{...members,unexpected:{bytes:1,sha256:hash}},hash))
 const missing={...members};delete missing[target.name];assert.throws(()=>custodyPlan(identity,facts,missing,hash))
 assert.throws(()=>custodyPlan(identity,facts,members,'invalid'))
})

test('pinned release and one native PQ public recipient',()=>{
 const lock=JSON.parse(readFileSync(new URL('community-custody-age-lock.json',import.meta.url)))
 const recipient=readFileSync(new URL('community-custody-recipient.txt',import.meta.url))
 assert.match(recipient.toString('ascii'),/^age1pq1[a-z0-9]+\n$/)
 assert.equal(createHash('sha256').update(recipient).digest('hex'),lock.recipientSha256)
 assert.equal(lock.version,'v1.4.0')
 for(const [k,name] of [['windows','windows-amd64.zip'],['mac','darwin-arm64.tar.gz']]){
  assert.equal(lock[k].url,lock.release.replace('/tag/','/download/')+'/age-'+lock.version+'-'+name)
  for(const row of [lock[k].archive,lock[k].executable]){assert(row.bytes>0);assert.match(row.sha256,/^[0-9a-f]{64}$/)}
 }
})
