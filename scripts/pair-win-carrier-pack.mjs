#!/usr/bin/env node
/** Assemble release carrier around existing exact Windows runtime; no runtime build. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { sealedCarrier, bundledNode, carrierVersion, distributionFiles, validateNodeProof, carrierDescriptorKind } from '../distribution/windows/pair-carrier.mjs'
import { localSourceIdentity, verifySourceIdentity } from './pair-release-manifest.mjs'
import {rc3DeliveryIdentity,canonicalSealedQualificationIdentity,canonicalProductCandidateIdentity} from '../qualification/windows-rc3/delivery-identity.mjs'
import { makeCarrierPins, renderCarrierSource } from './pair-delivery-pins.mjs'
const source=fileURLToPath(new URL('../distribution/windows/',import.meta.url))
const exact=distributionFiles.filter(name=>!['node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json','payload.zip'].includes(name))
const root=fileURLToPath(new URL('../',import.meta.url))
const carrierSourceRevision=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim()
assert(!execFileSync('git',['-C',root,'status','--porcelain'],{encoding:'utf8'}).trim(),'Commit reviewed carrier source first')
async function hash(p){
 const h=createHash('sha256')
 for await(const b of createReadStream(p))h.update(b)
 return h.digest('hex')
}
const {values}=parseArgs({options:{inner:{type:'string'},out:{type:'string'},'node-dir':{type:'string'},'node-proof':{type:'string'},identity:{type:'string'},'runtime-lock':{type:'string'},python:{type:'string',default:'python'},'qualification-build':{type:'string'},'qualification-receipt':{type:'string'}}})
assert(!sealedCarrier&&process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3','Run the canonical unsealed source packer on native Windows')
assert(values.inner&&values.out&&values['node-dir']&&values['node-proof']&&values.identity&&values['runtime-lock'],'Usage: node scripts/pair-win-carrier-pack.mjs --inner <approved Win ZIP> --identity <source identity> --runtime-lock <reviewed native admission> --node-dir <verified official Node directory> --node-proof <native evidence JSON> --out <new carrier dir>')
const identity=JSON.parse(readFileSync(values.identity,'utf8')),lock=JSON.parse(readFileSync(values['runtime-lock'],'utf8'))
if(['pair-canonical-sealed-qualification/v2','pair-canonical-product-candidate/v2'].includes(identity.schema)){
 assert(values['qualification-build']&&values['qualification-receipt'])
 const {verifyCanonicalSourceBuild}=await import('../qualification/windows-rc3/source-build-receipt.mjs')
 const verified=await verifyCanonicalSourceBuild({source:root,build:values['qualification-build'],receipt:values['qualification-receipt']})
 if(identity.schema==='pair-canonical-product-candidate/v2')assert.deepEqual(identity,canonicalProductCandidateIdentity(verified))
 else assert.deepEqual(identity,canonicalSealedQualificationIdentity(verified))
 assert.equal(verified.pairCommit,identity.pairCommit)
}else if(identity.schema==='pair-rc3-source-candidate/v1')assert.deepEqual(identity,rc3DeliveryIdentity());else verifySourceIdentity(localSourceIdentity(identity.releaseTag,{candidate:identity.scope==='private-native-candidate'}),identity)
assert.equal(identity.pairCommit,carrierSourceRevision)
const nodeDir=realpathSync(values['node-dir']),proofRaw=readFileSync(values['node-proof']),proof=JSON.parse(proofRaw)
validateNodeProof(proof)
for(const [name,bytes,digest] of [['node.exe',bundledNode.nodeBytes,bundledNode.nodeSha256],['LICENSE',bundledNode.licenseBytes,bundledNode.licenseSha256]]){
 const p=join(nodeDir,name)
 assert(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink()&&statSync(p).size===bytes,'Missing exact physical official Node '+name)
 assert.equal(await hash(p),digest,'Official Node checksum mismatch '+name)
}
const requestedInner=resolve(values.inner),inner=realpathSync(requestedInner),out=resolve(values.out)
assert.equal(requestedInner,inner,'Payload path must be physical')
assert(lstatSync(inner).isFile()&&!lstatSync(inner).isSymbolicLink(),'Original physical runtime payload required')
const archive={bytes:statSync(inner).size,sha256:await hash(inner)}
assert.deepEqual(archive,lock.archive,'Original approved runtime payload differs')
const raw=execFileSync(values.python,[join(root,'scripts/pair-runtime-win-archive.py'),'inspect',inner,'--sha256',archive.sha256],{windowsHide:true,maxBuffer:64*1024*1024})
const manifestSha256=createHash('sha256').update(raw).digest('hex')
const pins=makeCarrierPins(identity,JSON.parse(raw),lock,{archive,manifestSha256})
const {release,runtimeSpace}=pins
const selectedCarrierVersion=release.profileMode==='standard-profile-v2'?'node24.22.3-8-web-canonical-profile':release.profileMode==='standard-profile-v1'?'node24.22.3-7-web-standard-profile':carrierVersion
assert(!existsSync(out)&&realpathSync(dirname(out))===dirname(out),'Output must be a new physical directory')
mkdirSync(out)
for(const name of exact){
 const src=join(source,name),target=join(out,name)
 if(name.endsWith('.bat'))writeFileSync(target,readFileSync(src,'utf8').replace(/\r?\n/g,'\r\n'),{flag:'wx'})
 else if(name==='pair-carrier.mjs')writeFileSync(target,renderCarrierSource(readFileSync(src,'utf8'),pins),{flag:'wx'})
 else if(name==='README.txt')writeFileSync(target,readFileSync(src,'utf8').replace('@PAIR_SOURCE_COMMIT@',release.pair).replace('@PAIR_CARRIER_VERSION@',selectedCarrierVersion),{flag:'wx'})
 else copyFileSync(src,target)
}
copyFileSync(join(nodeDir,'node.exe'),join(out,'node.exe'))
copyFileSync(join(nodeDir,'LICENSE'),join(out,'NODE-LICENSE.txt'))
writeFileSync(join(out,'NODE-PROVENANCE.json'),JSON.stringify(proof,null,2)+'\n',{flag:'wx'})
assert.equal(await hash(join(out,'node.exe')),bundledNode.nodeSha256)
assert.equal(await hash(join(out,'NODE-LICENSE.txt')),bundledNode.licenseSha256)
copyFileSync(inner,join(out,'payload.zip'))
assert.equal(await hash(join(out,'payload.zip')),release.archiveSha256)
const files={}
for(const name of [...exact,'node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json','payload.zip'])files[name]={bytes:statSync(join(out,name)).size,sha256:await hash(join(out,name))}
writeFileSync(join(out,'carrier.json'),JSON.stringify({schema:1,kind:carrierDescriptorKind,carrierVersion:selectedCarrierVersion,carrierSourceRevision,release,files},null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify({carrier:out,release,runtimeSpace,files,totalBytes:Object.values(files).reduce((s,f)=>s+f.bytes,0)},null,2))
