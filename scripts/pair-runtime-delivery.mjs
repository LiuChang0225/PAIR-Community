#!/usr/bin/env node
/** Add path-free source and licensing evidence to the fresh native manifest.
 * macOS also contains the exact original signed Node and ordinary Start.command.
 * This is a builder-only stage, not product acceptance or a release publisher. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,lstatSync,statSync,existsSync,realpathSync,mkdirSync,chmodSync,readdirSync} from 'node:fs'
import {dirname,join,resolve,relative,isAbsolute,sep} from 'node:path'
import {execFileSync,spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {localSourceIdentity,verifySourceIdentity} from './pair-release-manifest.mjs'
import {bundledNode,validateNodeProof} from '../distribution/windows/pair-carrier.mjs'
import {verifyWindowsDocumentComponent} from '../apps/pair-web/windows-document-runtime.mjs'
import {windowsDocumentMetadata,WIN_KIND,WIN_W0_LOCK} from '../plugins/document-processing/host/windows-runtime-contract.mjs'
import {verifyWindowsDocumentOuterManifest} from './pair-runtime-prototype.mjs'
import {WINDOWS_ASSEMBLY_SCOPE,WINDOWS_PRODUCT_SCOPE} from '../apps/pair-web/windows-product-assembly.mjs'
const root=fileURLToPath(new URL('../',import.meta.url)),hash=b=>createHash('sha256').update(b).digest('hex')
const sha=/^[a-f0-9]{64}$/u,commit=/^[a-f0-9]{40}$/u
const encode=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
const platform=process.platform+'-'+process.arch
const physical=p=>lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink()&&realpathSync(p)===p
const receiptKeys=['build/pair-source-build.json','prepare.log','source-smoke/smoke.json','build/upstream/.pair-upstream-origin.json']
export function makeDeliveryEvidence(m,id,r,receiptDigest){
 assert(commit.test(m.pair)&&m.pair===id.pairCommit&&m.dsh===id.upstream.commit&&m.provider===id.provider.revision&&m.provenance.dshTree===id.upstream.tree,'Source identity mismatch')
 assert(sha.test(receiptDigest)&&m.provenance.baselineReceiptSha256===receiptDigest,'Native build receipt mismatch')
 assert(r.pair===m.pair&&r.provider===m.provider&&r.platform===m.platform+'-'+m.arch&&r.normalPrepare===true&&r.buildGates===10&&r.upstreamBuildGates===10,'Native source build gates missing')
 const receiptHashes=Object.fromEntries(receiptKeys.filter(k=>Object.hasOwn(r.receiptHashes,k)).map(k=>{assert(sha.test(r.receiptHashes[k]));return [k,r.receiptHashes[k]]}))
 assert(sha.test(receiptHashes['build/pair-source-build.json']))
 if(m.provenance.markerSha256)assert.equal(receiptHashes['build/pair-source-build.json'],m.provenance.markerSha256)
 const components=[],seen=new Set
 for(const pkg of m.packages){
   const path='upstream/'+pkg.path+'/package.json'
   assert(!seen.has(path)&&m.files[path]&&sha.test(m.files[path].sha256),'Missing physical package identity')
   seen.add(path)
   const prefix=path.slice(0,-'package.json'.length)
   const notices=Object.keys(m.files).filter(p=>p.startsWith(prefix)&&!p.slice(prefix.length).includes('/node_modules/')&&/\/(?:licen[cs]e|notice|copying|third[-_ ]party)[^/]*$/iu.test(p))
   const license=typeof pkg.license==='string'?pkg.license:undefined
   const [group,name]=pkg.name.startsWith('@')?pkg.name.split('/').slice(0,2):[undefined,pkg.name]
   components.push({type:'library','bom-ref':path,...(group?{group}:{}),name,version:pkg.version,
      ...(license?{licenses:[{license:{name:license}}]}:{}),hashes:[{alg:'SHA-256',content:m.files[path].sha256}],
      properties:[{name:'pair:manifest.path',value:path},{name:'pair:license.notice.paths',value:JSON.stringify(notices)}]})
 }
 return {buildReceipt:{schema:1,kind:'PAIR-native-build-receipt-summary',sourceReceiptSha256:receiptDigest,pair:m.pair,dsh:m.dsh,provider:m.provider,platform:m.platform+'-'+m.arch,node:m.node,normalPrepare:true,buildGates:10,upstreamBuildGates:10,receiptHashes,
  scope:'Source preparation and actual native build evidence; final artifact and feature acceptance are separate.'},
 sbom:{bomFormat:'CycloneDX',specVersion:'1.6',version:1,metadata:{component:{type:'application',name:'PAIR Web Pi runtime',version:id.packageVersion},
  properties:[{name:'pair:source.commit',value:m.pair},{name:'pair:upstream.commit',value:m.dsh},{name:'pair:provider.commit',value:m.provider},{name:'pair:source-tree',value:m.provenance.dshTree},{name:'pair:scope',value:'Actual package manifests and declared license metadata; independent distribution-license review remains required.'}]},components}}
}
function inside(parent,p){const r=relative(parent,p);return r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
function add(stage,m,name,bytes,mode=0o644){
 const dest=join(stage,name)
 assert(inside(stage,dest)&&!existsSync(dest)&&!Object.hasOwn(m.files,name)&&!Object.hasOwn(m.links,name),'Delivery metadata would overwrite inventory')
 mkdirSync(dirname(dest),{recursive:true})
 assert.equal(realpathSync(dirname(dest)),dirname(dest))
 writeFileSync(dest,bytes,{flag:'wx',mode})
 if(process.platform==='darwin')chmodSync(dest,mode)
 m.files[name]={size:bytes.length,sha256:hash(bytes),mode:statSync(dest).mode&0o777}
}
function macNode(stage,m,nodeDir){
 assert(nodeDir&&platform==='darwin-arm64','Physical official ARM64 Node distribution required')
 const lock=JSON.parse(readFileSync(join(root,'distribution/macos/node.lock.json'),'utf8'))
 const dir=realpathSync(nodeDir),node=join(dir,'bin','node'),license=join(dir,'LICENSE')
 assert(physical(node)&&physical(license),'Official Node and license must be physical')
 const bin=readFileSync(node),text=readFileSync(license)
 assert(bin.length===lock.nodeBytes&&hash(bin)===lock.nodeSha256&&text.length===lock.licenseBytes&&hash(text)===lock.licenseSha256,'Official macOS distribution pin mismatch')
 execFileSync('/usr/bin/codesign',['--verify','--strict','--verbose=1',node],{stdio:'pipe'})
 const d=spawnSync('/usr/bin/codesign',['-dv','--verbose=4',node],{encoding:'utf8'})
 assert.equal(d.status,0)
 assert(d.stderr.split('\n').includes('Authority='+lock.developerId)&&d.stderr.split('\n').includes('TeamIdentifier='+lock.teamIdentifier),'Unexpected original Node signature')
 const actual=JSON.parse(execFileSync(node,['-p','JSON.stringify({version:process.versions.node,platform:process.platform,arch:process.arch})'],{encoding:'utf8',env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}}))
 assert.deepEqual(actual,{version:lock.version,platform:lock.platform,arch:lock.arch})
 add(stage,m,'bin/node',bin,0o755);add(stage,m,'NODE-LICENSE.txt',text)
 add(stage,m,'NODE-PROVENANCE.json',encode({...lock,nativeCodeSignature:'valid',archiveSource:'Original official distribution URL; exact local binary/license bytes and original Developer ID validated.'}))
 add(stage,m,'Start.command',readFileSync(join(root,'distribution/macos/Start.command')),0o755)
 add(stage,m,'README.txt',readFileSync(join(root,'distribution/macos/README.txt')))
}
// Core-only qualification package, not a one-click carrier or a release.
// The reviewed original Windows Node binary/LICENSE and native Authenticode
// proof come from the official archive independently checked by native CI.
export function windowsNode(stage,m,nodeDir,nodeProof){
 assert(nodeDir&&nodeProof&&platform==='win32-x64','Physical original Windows x64 Node and native proof required')
 const dir=realpathSync(nodeDir),exe=join(dir,'node.exe'),license=join(dir,'LICENSE')
 assert(physical(exe)&&physical(license),'Original official Node and license must be physical')
 const proof=JSON.parse(readFileSync(nodeProof,'utf8'));validateNodeProof(proof)
 const bin=readFileSync(exe),text=readFileSync(license)
 assert(bin.length===bundledNode.nodeBytes&&hash(bin)===bundledNode.nodeSha256&&text.length===bundledNode.licenseBytes&&hash(text)===bundledNode.licenseSha256,'Official Windows Node bytes mismatch')
 const actual=JSON.parse(execFileSync(exe,['-p','JSON.stringify({version:process.versions.node,platform:process.platform,arch:process.arch})'],{encoding:'utf8',windowsHide:true,env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}}))
 assert.deepEqual(actual,{version:bundledNode.version,platform:bundledNode.platform,arch:bundledNode.arch})
 add(stage,m,'bin/node.exe',bin)
 add(stage,m,'NODE-LICENSE.txt',text)
 add(stage,m,'NODE-PROVENANCE.json',encode(proof))
}
// Builder-only, explicit passive component registration for a new isolated
// candidate. The platform gates and product start overlays are untouched.
// No activation, no publisher/signature claim for the relocated component,
// no carrier output. The exact component input and all original notices are
// checked before sealing its entire physical inventory into the outer manifest.
export async function addWindowsDocumentCandidate(stage,m,component,sbom){
 assert(m.platform==='win32'&&m.arch==='x64'&&!m.nativeComponents&&!m.platformScope&&!m.leanOptimization,'Fresh Windows core stage required')
 assert(!m.packages.some(p=>['@pair/kb-lite','@pair/document-processing'].includes(p.name)),'Unexpected unqualified Windows Lite component')
 const componentRoot=realpathSync(component)
 assert.equal(componentRoot,resolve(component),'Use the explicit physical component root')
 assert(stage===realpathSync(stage)&&stage!==componentRoot&&!inside(stage,componentRoot)&&!inside(componentRoot,stage),'Separate physical source and stage required')
 const actual=await verifyWindowsDocumentComponent(componentRoot)
 const expected=windowsDocumentMetadata()
 assert.deepEqual(actual,{descriptor:expected.descriptor,manifestSha256:expected.manifestSha256,physicalFiles:929})
 const d=expected.descriptor,docRoot='native/document-processing'
 assert(!existsSync(join(stage,docRoot)),'Existing document runtime cannot be overwritten')
 const copyTree=(dir)=>{
   assert(lstatSync(dir).isDirectory()&&!lstatSync(dir).isSymbolicLink()&&realpathSync(dir)===dir)
   for(const name of readdirSync(dir)){
     const from=join(dir,name),s=lstatSync(from)
     if(s.isDirectory())copyTree(from)
     else{
       assert(physical(from)&&s.nlink===1,'Document source is not a physical member')
       add(stage,m,docRoot+'/'+relative(componentRoot,from).split(sep).join('/'),readFileSync(from))
     }
   }
 }
 copyTree(componentRoot)
 await verifyWindowsDocumentComponent(join(stage,docRoot))
 m.nativeComponents={documentProcessing:{kind:WIN_KIND,manifest:docRoot+'/runtime-manifest.json',manifestSha256:actual.manifestSha256,
    pythonVersion:d.python.version,payloadRosterSha256:d.payload.rosterSha256,sourceQualificationCommit:d.source.qualificationCommit,
    sourceLockSha256:d.source.lockSha256,activation:'none',releaseQualified:false}}
 m.platformScope='win32-x64-core-plus-document-private-qualification';m.releaseQualified=false
 assert(verifyWindowsDocumentOuterManifest(m))
 await appendWindowsDocumentSbom(stage,m,sbom)
 return {kind:WIN_KIND,physicalFiles:actual.physicalFiles,manifestSha256:actual.manifestSha256,activation:'none',releaseQualified:false}
}
// Common exact Windows interpreter and wheel licensing evidence for both
// passive and assembly-only inventories. The native product remains off.
export async function appendWindowsDocumentSbom(stage,m,sbom){
 const expected=windowsDocumentMetadata()
 const actual=await verifyWindowsDocumentComponent(join(stage,'native/document-processing'))
 assert.deepEqual(actual,{descriptor:expected.descriptor,manifestSha256:expected.manifestSha256,physicalFiles:929})
 assert(verifyWindowsDocumentOuterManifest(m))
 const rawLock=readFileSync(join(root,'qualification/windows-document-runtime/inputs.lock.json'))
 assert.equal(hash(rawLock),WIN_W0_LOCK,'Wrong Windows document dependency source lock')
 const lock=JSON.parse(rawLock),d=expected.descriptor,docRoot='native/document-processing'
 assert.equal(lock.wheels.length,10);assert.equal(lock.pythonVersion,d.python.version)
 assert.deepEqual(Object.fromEntries(lock.wheels.map(w=>[w.name,w.version])),d.dependencies)
 const pyRoot=docRoot+'/dependencies/python',exe=docRoot+'/'+d.python.relativeExecutable
 const pyLicense=pyRoot+'/'+lock.interpreter.licenseMember
 const pySbom=pyRoot+'/licenses/CPython-SBOM.json'
 assert(m.files[pyLicense]&&m.files[pySbom]&&m.files[exe].sha256===d.python.sha256)
 const props=(licenses)=>({name:'pair:license.notice.paths',value:JSON.stringify(licenses)})
 sbom.components.push({type:'application',name:'CPython',version:d.python.version,'bom-ref':exe,
   hashes:[{alg:'SHA-256',content:d.python.sha256}],licenses:[{license:{name:'Python Software Foundation License'}}],
   properties:[props([pyLicense]),{name:'pair:source.sbom',value:pySbom},{name:'pair:source.lock.sha256',value:WIN_W0_LOCK},
   {name:'pair:source.archive.sha256',value:lock.interpreter.sha256},
   {name:'pair:scope',value:m.platformScope===WINDOWS_ASSEMBLY_SCOPE?'Full internal assembly only; native signature evidence recorded, product qualification separate':m.platformScope===WINDOWS_PRODUCT_SCOPE?'Full native product candidate graph; actual sealed product and release qualification separate':'Passive internal candidate; exact W0 signed executable bytes, relocated native validation and product qualification separate'}]})
 for(const w of lock.wheels){
   const meta=pyRoot+'/Lib/site-packages/'+w.meta
   const notices=w.licenseMembers.map(x=>pyRoot+'/Lib/site-packages/'+x)
   const extra=lock.extraLicenseSources.find(x=>x.name===w.name)
   if(extra)for(const [name,sha] of Object.entries(extra.members)){
     const path=pyRoot+'/licenses/'+w.name+'/'+name.split('/').at(-1)
     assert.equal(m.files[path]?.sha256,sha,'Missing exact source license '+path);notices.push(path)
   }
   assert(m.files[meta]?.sha256===w.metadataSha256&&notices.length&&notices.every(p=>m.files[p]),'Missing Windows parser metadata/license '+w.name)
   sbom.components.push({type:'library',name:w.name,version:w.version,purl:'pkg:pypi/'+encodeURIComponent(w.name)+'@'+w.version,'bom-ref':meta,
      hashes:[{alg:'SHA-256',content:m.files[meta].sha256}],
      properties:[props(notices),{name:'pair:source.wheel.sha256',value:w.sha256},{name:'pair:source.lock.sha256',value:WIN_W0_LOCK}]})
 }
}
export async function appendWindowsAssemblySbom(stage,m,id,sbom){
 assert([WINDOWS_ASSEMBLY_SCOPE,WINDOWS_PRODUCT_SCOPE].includes(m.platformScope));assert.equal(m.releaseQualified,false)
 await appendWindowsDocumentSbom(stage,m,sbom)
 const k=m.nativeComponents.kbLite,doc=m.nativeComponents.documentProcessing
 assert.equal(k.sourceProvenance.upstreamCommit,id.documentRuntime.knowledgeCompiler.revision)
 assert.equal(doc.manifestSha256,id.documentRuntime.windowsInternalCandidate.manifestSha256)
 const kcPath='upstream/.pair-plugins/kb-lite/vendor/knowledge-compiler/LICENSE'
 assert(m.files[kcPath]&&m.files[k.receipt],'Missing original KC license and assembly evidence')
 sbom.components.push({type:'library',name:'Google Knowledge Compiler',version:id.documentRuntime.knowledgeCompiler.version,'bom-ref':'upstream/.pair-plugins/kb-lite/vendor/knowledge-compiler',licenses:[{license:{id:'Apache-2.0'}}],properties:[{name:'pair:source.revision',value:k.sourceProvenance.upstreamCommit},{name:'pair:source.tree',value:k.sourceProvenance.upstreamTree},{name:'pair:license.notice.paths',value:JSON.stringify([kcPath])},{name:'pair:scope',value:m.platformScope}]})
}
async function main(){
 const {values}=parseArgs({options:{runtime:{type:'string'},identity:{type:'string'},'build-receipt':{type:'string'},'node-dir':{type:'string'},'node-proof':{type:'string'},'windows-document-component':{type:'string'}}})
 assert(['win32-x64','darwin-arm64'].includes(platform)&&process.versions.node==='24.22.3','Use approved native builder')
 assert(values.runtime&&values.identity&&values['build-receipt'])
 const id=JSON.parse(readFileSync(values.identity,'utf8'));verifySourceIdentity(localSourceIdentity(id.releaseTag,{candidate:id.scope==='private-native-candidate'}),id)
 const requested=resolve(values.runtime),stage=realpathSync(requested)
 assert.equal(requested,stage,'Use an isolated physical stage')
 const path=join(stage,'pair-runtime-prototype.json'),runner=join(stage,'pair-runtime-prototype.mjs')
 assert(physical(path)&&physical(runner))
 const m=JSON.parse(readFileSync(path,'utf8'))
 assert(m.kind==='PAIR-Web-Pi-runtime-prototype'&&m.schema===1&&m.platform+'-'+m.arch===platform&&!m.derivative&&!m.leanOptimization,'Fresh unoptimized runtime required')
 const verify=()=>execFileSync(process.execPath,[runner,'verify','--runtime',stage],{stdio:'inherit'})
 verify()
 const receiptRaw=readFileSync(values['build-receipt']),e=makeDeliveryEvidence(m,id,JSON.parse(receiptRaw),hash(receiptRaw))
 assert.equal(id.scope,'private-native-candidate','Current stage is candidate-only; formal release requires separate qualification')
 assert.equal(m.provenance.scope,id.scope)
 // Tie each SBOM identity to the actual verified inventory and package bytes.
 for(const pkg of m.packages){
   const name='upstream/'+pkg.path+'/package.json',p=join(stage,name)
   assert(physical(p)&&hash(readFileSync(p))===m.files[name].sha256)
   const observed=JSON.parse(readFileSync(p,'utf8'))
   assert.equal(observed.name,pkg.name);assert.equal(observed.version,pkg.version)
 }
 // The Pi core is compiled into the Factory bundle; it is a distinct embedded
 // SBOM component, not a fourth physical Pi runtime package or a hidden donor.
 const factoryFile='upstream/.pair-factory/index.mjs',factoryReceipt='upstream/.pair-factory/factory-build.verified.json'
 const factory=JSON.parse(readFileSync(join(stage,factoryReceipt),'utf8'))
 assert.equal(factory.piAgentCore,id.engine.piAgentCoreVersion);assert.equal(factory.piAgentCoreSource,id.engine.piAgentCoreSource)
 assert.equal(factory.factorySha256,id.engine.factorySha256[process.platform]);assert.equal(m.files[factoryFile].sha256,factory.factorySha256)
 e.sbom.components.push({type:'library',group:'@earendil-works',name:'pi-agent-core',version:factory.piAgentCore,'bom-ref':factoryFile+'#embedded-pi-agent-core',licenses:[{license:{id:'MIT'}}],properties:[{name:'pair:source.revision',value:factory.piAgentCoreSource},{name:'pair:embedded.bundle.sha256',value:factory.factorySha256},{name:'pair:license.notice.paths',value:JSON.stringify(['integration/paired-native-web-030/licenses/PI-AGENT-CORE-MIT.txt'])}]})
 if(process.platform==='darwin'){
   assert(!values['windows-document-component'],'Windows component cannot alter Mac qualification')
   const d=m.nativeComponents?.documentProcessing,k=m.nativeComponents?.kbLite
   assert(d&&k&&d.releaseQualified===false&&k.releaseQualified===false,'Full Mac candidate contains local-only qualified shared Python and KC')
   const docRoot='native/document-processing',meta=JSON.parse(readFileSync(join(stage,d.manifest),'utf8'))
   const source=JSON.parse(readFileSync(join(stage,docRoot,'PROVENANCE.json'),'utf8'))
   assert.equal(k.revision,id.documentRuntime.knowledgeCompiler.revision);assert.equal(d.pythonVersion,id.documentRuntime.python)
   assert.equal(source.pythonBase.version,d.pythonVersion);assert.equal(source.pythonBase.adHocSigned,true)
   const kcPath='upstream/.pair-plugins/kb-lite/vendor/knowledge-compiler/LICENSE'
   assert(m.files[kcPath])
   e.sbom.components.push({type:'library',name:'Google Knowledge Compiler',version:id.documentRuntime.knowledgeCompiler.version,'bom-ref':'upstream/.pair-plugins/kb-lite/vendor/knowledge-compiler',licenses:[{license:{id:'Apache-2.0'}}],properties:[{name:'pair:source.revision',value:k.revision},{name:'pair:license.notice.paths',value:JSON.stringify([kcPath])}]})
   const pythonPath=docRoot+'/'+meta.python.relativeExecutable
   assert.equal(m.files[pythonPath].sha256,meta.python.sha256)
   e.sbom.components.push({type:'application',name:'CPython',version:d.pythonVersion,'bom-ref':pythonPath,hashes:[{alg:'SHA-256',content:meta.python.sha256}],licenses:[{license:{name:'Python Software Foundation License'}}],properties:[{name:'pair:scope',value:'prior sealed interpreter and parser payload, ad-hoc signed, not release/enterprise qualified'},{name:'pair:license.notice.paths',value:JSON.stringify([docRoot+'/dependencies/python/lib/python3.13/LICENSE.txt'])}]})
   assert.equal(source.dependencies.length,10)
   for(const dep of source.dependencies){
     assert.equal(meta.dependencies[dep.name],dep.version)
     const licenses=dep.licenses.map(x=>docRoot+'/'+(x.startsWith('python/')?'dependencies/'+x:x))
     assert(licenses.length&&licenses.every(p=>Object.hasOwn(m.files,p)),'Missing parser license '+dep.name)
     e.sbom.components.push({type:'library',name:dep.name,version:dep.version,purl:'pkg:pypi/'+encodeURIComponent(dep.name.toLowerCase())+'@'+dep.version,'bom-ref':docRoot+'/dependencies/python/'+dep.name,properties:[{name:'pair:license.notice.paths',value:JSON.stringify(licenses)}]})
   }
 }else if([WINDOWS_ASSEMBLY_SCOPE,WINDOWS_PRODUCT_SCOPE].includes(m.platformScope)){
   assert(!values['windows-document-component'],'Full source assembly already owns one shared runtime')
   assert.equal(JSON.parse(receiptRaw).scope,m.platformScope)
   assert.equal(m.releaseQualified,false)
   await appendWindowsAssemblySbom(stage,m,id,e.sbom)
   e.buildReceipt.nativeBuildScope=m.platformScope
 }else {
   assert(!m.nativeComponents,'Windows candidate is core-only. Separate Lite platform qualification is mandatory.')
   assert(!m.packages.some(p=>['@pair/kb-lite','@pair/document-processing'].includes(p.name)),'Unexpected unqualified Windows Lite component')
   if(values['windows-document-component']){
     await addWindowsDocumentCandidate(stage,m,values['windows-document-component'],e.sbom)
     const doc=m.nativeComponents.documentProcessing,source=id.documentRuntime.windowsInternalCandidate
     assert.deepEqual(source,{kind:doc.kind,python:doc.pythonVersion,manifestSha256:doc.manifestSha256,
       payloadRosterSha256:doc.payloadRosterSha256,qualificationCommit:doc.sourceQualificationCommit,lockSha256:doc.sourceLockSha256,
       activation:doc.activation,releaseQualified:doc.releaseQualified},'Windows document source identity mismatch')
   }
   else{m.platformScope='win32-x64-core-only-private-qualification';m.releaseQualified=false}
 }
 add(stage,m,'release-info/source-identity.json',encode(id))
 add(stage,m,'release-info/build-receipt.json',encode(e.buildReceipt))
 if(process.platform==='darwin'){
   macNode(stage,m,values['node-dir'])
   e.sbom.components.push({type:'application',name:'Node.js',version:m.node,'bom-ref':'bin/node',hashes:[{alg:'SHA-256',content:m.files['bin/node'].sha256}],properties:[{name:'pair:license.notice.paths',value:JSON.stringify(['NODE-LICENSE.txt'])},{name:'pair:source.provenance',value:'NODE-PROVENANCE.json'}]})
 }else{
   windowsNode(stage,m,values['node-dir'],values['node-proof'])
   e.sbom.components.push({type:'application',name:'Node.js',version:m.node,'bom-ref':'bin/node.exe',hashes:[{alg:'SHA-256',content:m.files['bin/node.exe'].sha256}],properties:[{name:'pair:license.notice.paths',value:JSON.stringify(['NODE-LICENSE.txt'])},{name:'pair:source.provenance',value:'NODE-PROVENANCE.json'},{name:'pair:scope',value:m.platformScope+'; no installer release'}]})
 }
 add(stage,m,'release-info/runtime-sbom.json',encode(e.sbom))
 m.logicalBytes=Object.values(m.files).reduce((sum,v)=>sum+v.size,0)
 writeFileSync(path,encode(m));verify()
 console.log(JSON.stringify({pair:m.pair,platform,files:Object.keys(m.files).length,logicalBytes:m.logicalBytes,manifestSha256:hash(readFileSync(path)),sourceAndLicenseEvidence:true,bundledMacNode:process.platform==='darwin'}))
}
if(import.meta.main)await main()
