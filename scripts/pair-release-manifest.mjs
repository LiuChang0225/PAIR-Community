#!/usr/bin/env node
// Community source attestation. There is deliberately no legacy RC1/RC2
// source identity, private published-ref lookup, publisher, or release claim.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {rc3DeliveryIdentity} from '../qualification/windows-rc3/delivery-identity.mjs'
export const communitySourceTag='community-source-0.4.0-rc.3'
export function localSourceIdentity(tag,{candidate=false}={}){
 assert.equal(tag,communitySourceTag,'Only the current Community source identity is supported')
 assert(candidate===false,'Legacy private candidate generation is retired')
 return rc3DeliveryIdentity()
}
export function verifySourceIdentity(expected,observed){
 assert.equal(expected?.releaseTag,communitySourceTag,'Only the current Community source identity is supported')
 assert.equal(expected?.scope,'public-community-fresh-candidate');assert.equal(expected?.releaseQualified,false)
 assert.equal(expected?.sourcePackage,'pair-community-source');assert.equal(expected?.sourceVersion,'0.4.0-community.1')
 assert.deepEqual(observed,expected,'Source identity mismatch; do not publish')
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [cmd,value,extra]=process.argv.slice(2)
 try {
  assert(value&&!extra&&['source','verify'].includes(cmd),'Use source <Community tag> or verify <source-identity.json>')
  if(cmd==='source') console.log(JSON.stringify(localSourceIdentity(value),null,2))
  else {const receipt=JSON.parse(readFileSync(value));verifySourceIdentity(localSourceIdentity(receipt.releaseTag),receipt);console.log('Community source identity verified. This is not a release or installation receipt.')}
 }catch {console.error('Community identity was not verified. Use the exact clean source checkout and the Community tag.');process.exitCode=1}
}
