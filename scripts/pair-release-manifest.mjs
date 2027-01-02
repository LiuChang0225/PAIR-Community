#!/usr/bin/env node
/** Exact current public source identity, not an installer or release attestation. */
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {upstreamLock} from '../apps/pair-web/upstream.mjs'
import {verifyOriginObject} from '../apps/pair-web/upstream/vendor-source.mjs'
import {canonicalProductVersions,canonicalPortableSeedPins} from '../apps/pair-web/canonical-product-cohort.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const git=args=>execFileSync('git',['-C',root,...args],{windowsHide:true,maxBuffer:32*1024*1024})
const sha=b=>createHash('sha256').update(b).digest('hex')
const clean=()=>assert.equal(git(['status','--porcelain=v1','--untracked-files=all']).toString().trim(),'','Use an exact committed clean Community source')
export const communitySourceTag='community-source-0.4.0-canonical.3'
export function localSourceIdentity(tag,{candidate=false}={}){
 assert.equal(tag,communitySourceTag,'Only the current Community source identity is supported')
 assert(candidate===false,'Legacy private candidate generation is retired')
 clean()
 const pairCommit=git(['rev-parse','HEAD']).toString().trim(),tree=git(['rev-parse','HEAD^{tree}']).toString().trim()
 const read=p=>git(['show',pairCommit+':'+p])
 const pkg=JSON.parse(read('package.json')), lock=JSON.parse(read('package-lock.json'))
 assert.equal(pkg.name,'pair-community-source');assert.equal(pkg.version,'0.4.0-community.4');assert.equal(pkg.license,'MIT')
 assert.equal(lock.name,pkg.name);assert.equal(lock.version,pkg.version)
 const models=JSON.parse(read('plugins/llm-provider/models-ui-native/package.json'))
 assert.equal(canonicalProductVersions[models.name],models.version,'Current Models source and actual admitted archive identity differ')
 assert.equal(git(['rev-parse',pairCommit+':vendor/dsh']).toString().trim(),upstreamLock.tree)
 verifyOriginObject(JSON.parse(read('vendor/dsh-origin.json')),upstreamLock)
 const nativeSourceLockSha256=sha(read('packages/host-integration/canonical-native-sources/source-lock.json'))
 const factoryInputsSha256=sha(read('packages/agent-factory/factory-inputs.lock.json'))
 const cohortSourceSha256=sha(read('apps/pair-web/canonical-product-cohort.mjs'))
 const nativeOwnershipMapSha256=sha(read('docs/pair-web/upstream-to-pair-map.json'))
 assert.equal(git(['rev-parse','HEAD']).toString().trim(),pairCommit)
 clean()
 return Object.freeze({schema:'pair-community-canonical-source/v1',product:'PAIR Community',releaseTag:tag,scope:'public-community-canonical-source-candidate',
   sourcePackage:pkg.name,sourceVersion:pkg.version,pairCommit,tree,upstream:{commit:upstreamLock.commit,tree:upstreamLock.tree},
   nativeSourceLockSha256,factoryInputsSha256,cohortSourceSha256,nativeOwnershipMapSha256,cohortVersions:canonicalProductVersions,portableArchivePins:canonicalPortableSeedPins,
   installAuthorized:false,productionActivation:false,nativeSourceIntegrationComplete:false,releaseQualified:false})
}
export function verifySourceIdentity(expected,observed){
 assert.equal(expected?.releaseTag,communitySourceTag,'Only the current Community source identity is supported')
 assert.equal(expected?.scope,'public-community-canonical-source-candidate')
 for(const name of ['installAuthorized','productionActivation','nativeSourceIntegrationComplete','releaseQualified'])assert.equal(expected?.[name],false)
 assert.equal(expected?.sourcePackage,'pair-community-source');assert.equal(expected?.sourceVersion,'0.4.0-community.4')
 assert.deepEqual(observed,expected,'Source identity mismatch; do not publish')
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [cmd,value,extra]=process.argv.slice(2)
 try {
  assert(value&&!extra&&['source','verify'].includes(cmd),'Use source <Community tag> or verify <source-identity.json>')
  if(cmd==='source') console.log(JSON.stringify(localSourceIdentity(value),null,2))
  else {const receipt=JSON.parse(readFileSync(value));verifySourceIdentity(localSourceIdentity(receipt.releaseTag),receipt);console.log('Community source identity verified. This is not a release or installation receipt.')}
 }catch {console.error('Community identity was not verified. Use the exact clean source checkout and the current Community tag.');process.exitCode=1}
}
