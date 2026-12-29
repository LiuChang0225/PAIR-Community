#!/usr/bin/env node
/** Windows-native CI evidence. No remote access, no model calls, no publishing. */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,realpathSync,lstatSync,statSync} from 'node:fs'
import {dirname,join,resolve,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {verifyReady,dshCommit,factoryDigest} from '../apps/pair-web/composition.mjs'
import {upstreamLock} from '../apps/pair-web/upstream.mjs'
import {verifyVendoredCheckout} from '../apps/pair-web/upstream/vendor-source.mjs'
import {readVerifiedProviderMirror,expectedMirrorFiles} from '../packages/host-integration/provider/read-mirror.mjs'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const base='packages/host-integration/provider/'
const json=p=>JSON.parse(readFileSync(p,'utf8'))
const sha=b=>createHash('sha256').update(b).digest('hex')
const fileSha=p=>sha(readFileSync(p))
const git=(p,args)=>execFileSync('git',['-C',p,...args],{encoding:'utf8',windowsHide:true}).trim()
const write=(path,value)=>writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600})
const hashPattern=/^[a-f0-9]{64}$/u
const commitPattern=/^[a-f0-9]{40}$/u
function platform(){
  assert.equal(process.platform,'win32','Run native Windows CI')
  assert.equal(process.arch,'x64','Run native Windows x64 CI')
  assert.equal(process.versions.node,upstreamLock.node,'Use exact approved Node')
}
async function receipt(build,output){
  platform()
  assert.equal(process.env.PAIR_PROVIDER_INPUT_MODE,'mirror')
  assert(!process.env.PAIR_PROVIDER_SOURCE,'Single repo CI must not use external Provider clone')
  const commit=git(root,['rev-parse','HEAD'])
  assert.equal(commit,process.env.GITHUB_SHA,'Must build exact workflow commit')
  assert.equal(git(root,['status','--porcelain']),'','Source checkout changed')
  const provider=json(join(root,base,'source.lock.json'))
  await readVerifiedProviderMirror({revision:provider.providerRevision,files:Object.keys(expectedMirrorFiles)})
  const markerPath=join(build,'pair-source-build.json'),marker=json(markerPath)
  assert.deepEqual(marker,{product:'PAIR-Web-0.4.0-rc.2/native-source',status:'ready',commit,dshCommit,platform:'win32',arch:'x64',node:upstreamLock.node})
  const upstream=realpathSync(join(build,'upstream'))
  await verifyVendoredCheckout(upstream,upstreamLock)
  const origin=json(join(upstream,'.pair-upstream-origin.json'))
  assert.deepEqual(origin,{source:'vendored-git-tree',commit:dshCommit,tree:upstreamLock.tree,lock:upstreamLock.pnpmLockSha256})
  assert.equal(fileSha(join(upstream,'pnpm-lock.yaml')),upstreamLock.pnpmLockSha256)
  await verifyReady({upstream})
  // verifyReady executes the actual factory hash, native CLI, five plugin
  // resolution checks and both Cordis factory entries; also checks same factory realpath.
  const gates=['factory','native-cli','agent-factory','llm-provider','brand','skill-center','meeting-notes','base-patch','sdk-minimal-patch']
  assert.equal(fileSha(join(upstream,'.pair-factory/index.mjs')),factoryDigest('win32'))
  for(const [name,digest] of Object.entries(provider.output))assert.equal(fileSha(join(upstream,'node_modules/@pair/llm-provider',name)),digest)
  const ui=json(join(root,'packages/host-integration/models-ui/outputs.json'))
  for(const [name,digest] of Object.entries(ui))assert.equal(fileSha(join(upstream,'packages/client/ui-settings-models/src/client',name)),digest)
  write(output,{schema:'pair-windows-native-build-receipt/v1',pair:commit,dsh:dshCommit,provider:provider.providerRevision,
    platform:'win32-x64',node:upstreamLock.node,normalPrepare:true,buildGates:gates.length,gates,
    source:'actual ordinary Windows prepare ready marker and repeated native entry/output checks, not user account or GUI acceptance',
    providerInputMode:'verified-private-mirror',providerMirrorSha256:fileSha(join(root,base,'verified-source-mirror/mirror.json')),
    dshLockSha256:upstreamLock.pnpmLockSha256,receiptHashes:{'build/pair-source-build.json':fileSha(markerPath)}})
}
function safePath(name){
  assert(typeof name==='string'&&name.length&&!/[\\:\x00-\x1f]/u.test(name)&&!isAbsolute(name),'Invalid runtime relative path')
  const parts=name.split('/')
  assert(parts.every(p=>p&&p!=='.'&&p!=='..'&&!/[<>"|?*]/u.test(p)&&!/[ .]$/u.test(p)&&! /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/iu.test(p)),'Windows unsafe runtime path')
  return parts
}
function artifactPath(folder,name){
  const path=join(folder,...safePath(name))
  assert(lstatSync(path).isFile()&&!lstatSync(path).isSymbolicLink()&&realpathSync(path)===path,'Artifact package manifest must be physical')
  return path
}
function sbom(runtime,manifestPath,output,archivePath,receiptPath){
  platform()
  const folder=realpathSync(runtime),m=json(manifestPath),r=json(receiptPath)
  assert.equal(m.kind,'PAIR-Web-Pi-runtime-prototype')
  assert.equal(m.platform,'win32');assert.equal(m.arch,'x64');assert.equal(m.node,upstreamLock.node)
  assert.equal(m.pair,r.pair);assert.equal(m.dsh,r.dsh);assert.equal(m.provider,r.provider)
  assert(commitPattern.test(m.pair)&&commitPattern.test(m.dsh)&&commitPattern.test(m.provider))
  const components=[],seen=new Set()
  for(const pkg of m.packages){
    const path='upstream/'+pkg.path+'/package.json'
    assert(!seen.has(path), 'Duplicate package instance');seen.add(path)
    const entry=m.files[path],digest=fileSha(artifactPath(folder,path))
    assert(entry&&hashPattern.test(entry.sha256)&&entry.sha256===digest,'Package manifest differs from runtime inventory')
    const observed=json(artifactPath(folder,path));assert.equal(observed.name,pkg.name);assert.equal(observed.version,pkg.version)
    const prefix=path.slice(0,-'package.json'.length)
    const notices=Object.keys(m.files).filter(p=>p.startsWith(prefix)&&!p.slice(prefix.length).includes('/node_modules/')&&/\/(?:licen[cs]e|notice|copying|third[-_ ]party)[^/]*$/iu.test(p))
    const [group,name]=pkg.name.startsWith('@')?pkg.name.split('/').slice(0,2):[undefined,pkg.name]
    const license=typeof pkg.license==='string'?pkg.license:undefined
    components.push({type:'library','bom-ref':path,...(group?{group}:{}),name,version:pkg.version,
      ...(license?{licenses:[{license:{name:license}}]}:{}),
      hashes:[{alg:'SHA-256',content:digest}],properties:[{name:'pair:manifest.path',value:path},
      {name:'pair:license.notice.paths',value:JSON.stringify(notices)},{name:'pair:license.review',value:'declared package metadata, independent distribution license review required'}]})
  }
  const archiveBytes=statSync(archivePath).size,archiveSha=fileSha(archivePath)
  write(output,{bomFormat:'CycloneDX',specVersion:'1.6',version:1,
    metadata:{component:{type:'application',name:'PAIR Web Pi runtime',version:'0.3.0',hashes:[{alg:'SHA-256',content:archiveSha}]},
    properties:[{name:'pair:source.commit',value:m.pair},{name:'pair:dsh.commit',value:m.dsh},{name:'pair:provider.commit',value:m.provider},
    {name:'pair:runtime.manifest.sha256',value:fileSha(manifestPath)},{name:'pair:archive.bytes',value:String(archiveBytes)},
    {name:'pair:payload.logical.bytes',value:String(m.logicalBytes)},{name:'pair:sbom.scope',value:'Actual packaged library instances and package manifest digests; embedded bundle/asset notices require separate review'}]},
    components})
  console.log(JSON.stringify({archiveBytes,archiveSha256:archiveSha,logicalBytes:m.logicalBytes,packageInstances:components.length,manifestSha256:fileSha(manifestPath)},null,2))
}
const [command,...args]=process.argv.slice(2)
if(command==='receipt'&&args.length===2)await receipt(...args)
else if(command==='sbom'&&args.length===5)sbom(...args)
else throw Error('pair-win-ci.mjs receipt <build> <output-json> | sbom <runtime> <manifest> <output-json> <archive> <build-receipt>')
