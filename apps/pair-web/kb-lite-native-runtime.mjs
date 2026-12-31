// Builder-only local Mac qualification composition. Never edit an installed or
// published PAIR runtime. Existing signed Node and complete sealed host graph
// are retained except for the explicitly rebuilt native components recorded below.
// The portable Python donor has separately verified local provenance and is
// ad-hoc signed; this helper does not attest enterprise approval or release it.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,mkdir,readFile,realpath,readdir,writeFile,copyFile,chmod} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {join,dirname,resolve,relative,isAbsolute} from 'node:path'
import {parseArgs} from 'node:util'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {stageKcLiteNativePlugin,qualifyKcLitePython,KC_REVISION} from './kb-lite-native.mjs'
import {stageSharedDocumentRuntime,stageDocumentProcessingPlugin,DOCUMENT_RUNTIME_ROOT,DOCUMENT_RUNTIME_MANIFEST,DOCUMENT_RUNTIME_KIND} from './document-processing-runtime.mjs'
import {stageMarkdownDocumentHost} from './markdown-document-runtime.mjs'
import {buildSkillCenterHost} from '../../plugins/skill-center/scripts/build-host.mjs'

const hash=b=>createHash('sha256').update(b).digest('hex')
const BASE='625d4289cacb05ddcb64e6b41ebd30c80aeccd01'
const safe=p=>typeof p==='string'&&p&&!isAbsolute(p)&&!p.includes('\\')&&p.split('/').every(q=>q&&q!=='.'&&q!=='..')
const under=(root,path)=>{const r=relative(root,path);return !r||!isAbsolute(r)&&r!=='..'&&!r.startsWith('../')}
const hermetic=env=>{const out={...env};for(const name of Object.keys(out))if(/^(NODE_PATH|NODE_OPTIONS|PYTHONPATH|PYTHONHOME|PAIR_KB_LITE_|PAIR_DOCUMENT_RUNTIME_|PAIR_DOCUMENT_PYTHON)/i.test(name))delete out[name];return out}
function command(executable,args,{timeout=180000}={}){
 const r=spawnSync(executable,args,{encoding:'utf8',timeout,maxBuffer:8*1024*1024,env:hermetic(process.env)})
 if(r.status!==0)throw Error('Native composition verification failed: '+r.stderr?.slice(-2000)+' '+String(r.error??''))
 return r.stdout
}
async function physicalDirectory(path){assert(isAbsolute(path));const real=await realpath(path);assert.equal(real,resolve(path));const st=await lstat(real);assert(st.isDirectory()&&!st.isSymbolicLink());return real}
async function physicalFile(root,path){assert(safe(path));let full=root,parts=path.split('/')
 for(let i=0;i<parts.length;i++){full=join(full,parts[i]);const s=await lstat(full);assert(!s.isSymbolicLink()&&(i===parts.length-1?s.isFile():s.isDirectory()),'Nonphysical selected runtime path: '+path)}
 return full
}
async function regularRows(root){
 const out=[]
 async function walk(at,parts=[]){for(const e of await readdir(at,{withFileTypes:true})){const p=[...parts,e.name];assert(!e.isSymbolicLink(),'Unexpected portable Python alias: '+p.join('/'));if(e.isDirectory())await walk(join(at,e.name),p);else {assert(e.isFile());out.push(p.join('/'))}}}
 await walk(root);return out.sort()
}
// Only the changed Skill Center host and exact tracked source members are
// refreshed. The proven client bundle, locale/content and module graph stay
// byte-identical unless explicitly present in the same source archive.
async function stageUpdatedSkillCenterHost({src,sourceRevision,buildUpstream,output,parent,baseManifest}){
 const source=join(src,'plugins/skill-center'),prefix='upstream/.pair-plugins/skill-center',build=join(parent,'skill-center-host-build')
 const built=await buildSkillCenterHost({source,sourceRevision,upstream:buildUpstream,out:build})
 assert.equal(built.sourceRevision,sourceRevision)
 const changed=[],included=rel=>rel.startsWith('src/')||rel.startsWith('content/')||rel.startsWith('locale/')
 async function recordFile(path){
  const st=await lstat(path),b=await readFile(path);assert(st.isFile()&&!st.isSymbolicLink())
  return {bytes:b.length,sha256:hash(b),mode:st.mode&0o777}
 }
 const packageManifest=JSON.parse(await readFile(join(output,prefix,'package.json'),'utf8')),sourceManifest=JSON.parse(await readFile(join(source,'package.json'),'utf8'))
 assert.equal(packageManifest.name,sourceManifest.name);assert.equal(packageManifest.version,sourceManifest.version)
 for(const field of ['dependencies','peerDependencies','devDependencies'])assert.deepEqual(packageManifest[field]??{},sourceManifest[field]??{})
 for(const [rel,row] of Object.entries(built.referenceClient)){
  const original=baseManifest.files[prefix+'/'+rel];assert.deepEqual(row,{bytes:original.size,sha256:original.sha256,mode:original.mode},'Skill Center reference client differs from sealed base')
  assert.deepEqual(await recordFile(await physicalFile(output,prefix+'/'+rel)),row,'Skill Center client bundle drift')
 }
 for(const name of Object.keys(baseManifest.files))if(name.startsWith(prefix+'/')&&included(name.slice(prefix.length+1)))assert(Object.hasOwn(built.sourceFiles,name.slice(prefix.length+1)),'Unexpected removal of shipped Skill Center source')
 for(const [rel,row] of Object.entries(built.sourceFiles).filter(([n])=>included(n))){
  const from=await physicalFile(source,rel),to=join(output,prefix,rel),prior=baseManifest.files[prefix+'/'+rel]
  assert.deepEqual(await recordFile(from),row,'Skill Center source receipt mismatch')
  if(prior&&prior.sha256===row.sha256&&prior.size===row.bytes&&prior.mode===row.mode)continue
  await mkdir(dirname(to),{recursive:true});await copyFile(from,to);await chmod(to,row.mode)
  assert.deepEqual(await recordFile(to),row)
  changed.push(prefix+'/'+rel)
 }
 const host=join(output,prefix,'lib/index.js');await copyFile(join(build,'lib/index.js'),host);await chmod(host,built.host.mode)
 assert.deepEqual(await recordFile(host),built.host)
 changed.push(prefix+'/lib/index.js')
 const receipt='release-info/skill-center-shared-document-host.json'
 await copyFile(join(build,'build-receipt.json'),join(output,receipt));await chmod(join(output,receipt),0o600)
 changed.push(receipt)
 return {receipt,changed,hostSha256:built.host.sha256,referenceClient:built.referenceClient}
}
export async function composeKcLiteRuntime({baseRuntime,source,sourceRevision,portableRoot,portableManifest,portableManifestSha256,skillCenterBuildUpstream,out}){
 assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64')
 assert(/^[a-f0-9]{40}$/.test(sourceRevision)&&/^[a-f0-9]{64}$/.test(portableManifestSha256))
 const base=await physicalDirectory(baseRuntime),src=await physicalDirectory(source),portable=await physicalDirectory(portableRoot),buildUpstream=await physicalDirectory(skillCenterBuildUpstream)
 const output=resolve(out),parent=await physicalDirectory(dirname(output))
 // A package-scoped output can accidentally resolve the source checkout's
 // own name even if the runtime installation roster omitted the plugin.
 // Build and qualify as a standalone distribution, never inside npm scope.
 for(let ancestor=parent;;ancestor=dirname(ancestor)){
   await lstat(join(ancestor,'package.json')).then(()=>{throw Error('Choose a standalone runtime output outside any npm package ancestor')},e=>{if(e.code!=='ENOENT')throw e})
   if(dirname(ancestor)===ancestor)break
 }
 assert(!under(base,output)&&!under(output,base)&&!under(src,output)&&!under(output,src)&&!under(portable,output)&&!under(output,portable)&&!under(buildUpstream,output)&&!under(output,buildUpstream))
 await lstat(output).then(()=>{throw Error('Refusing to replace an existing runtime')},e=>{if(e.code!=='ENOENT')throw e})
 const baseManifestPath=join(base,'pair-runtime-prototype.json'),baseBytes=await readFile(baseManifestPath),m=JSON.parse(baseBytes)
 assert(m.pair===BASE&&m.platform==='darwin'&&m.arch==='arm64'&&m.node==='24.22.3'&&!m.nativeComponents?.kbLite&&!m.nativeComponents?.documentProcessing)
 const baseNode=join(base,'bin/node')
 command(baseNode,[join(base,'pair-runtime-prototype.mjs'),'verify','--runtime',base])
 // APFS copy-on-write, preserve the signed base and its complete graph.
 command('/bin/cp',['-cRp',base,output])
 assert.equal(await realpath(output),output)
 const upstream=join(output,'upstream')
 await mkdir(join(output,'native'),{recursive:true,mode:0o755})
 const shared=await stageSharedDocumentRuntime({portableRoot:portable,portableManifest,portableManifestSha256,out:join(output,DOCUMENT_RUNTIME_ROOT)})
 const common=await stageDocumentProcessingPlugin({source:src,upstream})
 const stage=await stageKcLiteNativePlugin({root:src,upstream,expose:true})
 const skillCenterHost=await stageUpdatedSkillCenterHost({src,sourceRevision,buildUpstream,output,parent,baseManifest:m})
 const markdownHost=await stageMarkdownDocumentHost({src,sourceRevision,buildUpstream,output,parent,baseManifest:m})
 const cliManifestRel='upstream/apps/cli/package.json',cliManifestPath=await physicalFile(output,cliManifestRel)
 const cliManifest=JSON.parse(await readFile(cliManifestPath,'utf8')),liteManifest=JSON.parse(await readFile(join(stage.root,'package.json'),'utf8'))
 assert.equal(cliManifest.name,'@pair/agent-runtime')
 assert.equal(cliManifest.dependencies?.[liteManifest.name],liteManifest.version)
 assert.equal(cliManifest.dependencies?.[common.name],common.version)
 await chmod(cliManifestPath,m.files[cliManifestRel].mode)
 const cliRequire=createRequire(cliManifestPath)
 assert.equal(await realpath(cliRequire.resolve(liteManifest.name)),join(stage.root,'host','pair-native-plugin.mjs'))
 assert.equal(await realpath(cliRequire.resolve(common.name)),join(common.root,common.entry))
 const {createRuntimeResolution}=await import(pathToFileURL(cliRequire.resolve('@deepseek-ai/dsh-app-boot')).href)
 const resolution=await createRuntimeResolution({installAnchor:cliManifestPath,home:join(parent,'empty-resolution-proof')})
 async function installed(name,version,root,path){
  const rows=resolution.entries.filter(x=>x.name===name)
  assert.equal(rows.length,1,'Exactly one installed native component required '+name)
  assert.equal(rows[0].scope,'installation');assert.equal(rows[0].version,version)
  assert.equal(await realpath(rows[0].packageDir),root);assert.equal(await realpath(rows[0].declarer),cliManifestPath)
  return {dependency:name,version,scope:'installation',entryCount:1,declaredIn:cliManifestRel,packagePath:path}
 }
 const liteLoader=await installed(liteManifest.name,liteManifest.version,stage.root,'upstream/.pair-plugins/kb-lite')
 const commonLoader=await installed(common.name,common.version,common.root,'upstream/.pair-plugins/document-processing')
 const {resolvePrimaryRuntime}=await import(pathToFileURL(cliRequire.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')).href)
 const primary=await resolvePrimaryRuntime(shared.root)
 assert.equal(primary.python,join(shared.root,'dependencies/python/bin/python3'))
 assert.equal(await realpath(primary.python),shared.pythonPath)
 assert.equal(primary.pythonPackages,join(shared.root,'dependencies/python/lib/python3.13/site-packages'))
 assert.deepEqual(primary.pythonDistributions,shared.descriptor.dependencies)
 const python=await qualifyKcLitePython({pythonPath:shared.pythonPath,stagedRoot:stage.root})
 assert.equal(python.version,'3.13.2')
 assert.equal(python.dependencyCount,Object.keys(shared.descriptor.dependencies).length)
 const launcherRel='pair-runtime-prototype.mjs',overlayRel='integration/paired-native-web-030/source-dev/40-kb-lite.patch.yml',documentOverlayRel='integration/paired-native-web-030/source-dev/35-document-processing.patch.yml'
 await copyFile(join(src,'scripts/pair-runtime-prototype.mjs'),join(output,launcherRel));await chmod(join(output,launcherRel),m.files[launcherRel].mode)
 await copyFile(join(src,'apps/pair-web/profiles/40-kb-lite.patch.yml'),join(output,overlayRel));await chmod(join(output,overlayRel),0o644)
 await copyFile(join(src,'apps/pair-web/profiles/35-document-processing.patch.yml'),join(output,documentOverlayRel));await chmod(join(output,documentOverlayRel),0o644)
 const sourceProvenance=JSON.parse(await readFile(join(shared.root,'PROVENANCE.json'),'utf8'))
 assert.equal(sourceProvenance.kcRevision,KC_REVISION);assert.equal(sourceProvenance.pythonBase?.version,'3.13.2');assert.equal(sourceProvenance.pythonBase?.adHocSigned,true)
 const receiptRel='release-info/kb-lite-component.json'
 const receipt={schema:1,kind:'PAIR-native-KC-Lite-Mac-local-qualification',sourceRevision,basePair:BASE,baseManifestSha256:hash(baseBytes),
   upstreamRevision:KC_REVISION,portableManifestSha256,sourceFiles:stage.files,sourceBytes:stage.bytes,pythonFiles:shared.donorFiles,pythonBytes:shared.donorBytes,sharedRuntimeMembers:shared.descriptor.memberCount,sharedRuntimeLogicalBytes:shared.descriptor.logicalBytes,sharedRuntimeManifestSha256:shared.manifestSha256,sharedRuntimeRosterSha256:shared.descriptor.rosterSha256,
   pythonVersion:python.version,dependencies:shared.descriptor.dependencies,loaderReceipt:liteLoader,documentProcessing:{sourceFiles:common.files,sourceBytes:common.bytes,loaderReceipt:commonLoader,canonicalInterpreter:DOCUMENT_RUNTIME_ROOT+'/'+shared.descriptor.python.relativeExecutable},skillCenterHost,markdownHost,licenseProvenance:sourceProvenance.licenseQualification,adHocDonor:true,enterpriseApproval:false,releaseQualified:false}
 await writeFile(join(output,receiptRel),JSON.stringify(receipt,null,2)+'\n',{mode:0o644,flag:'wx'})
 // The former SBOM is the exact base inventory, extended with explicit KC,
 // CPython and parser-package identities; preserve the base receipt separately
 // as evidence, not as a claim that this new combined product has shipped.
 const sbomRel='release-info/runtime-sbom.json',sbom=JSON.parse(await readFile(join(output,sbomRel),'utf8'))
 const [ui,...duplicateUi]=sbom.components.filter(c=>c['bom-ref']==='upstream/'+markdownHost.packagePath+'/package.json')
 assert(ui&&duplicateUi.length===0,'Existing native UI component must be unique in SBOM')
 ui.properties=[...(ui.properties??[]),{name:'pair:markdownDocumentAdapter:sourceRevision',value:sourceRevision},{name:'pair:markdownDocumentAdapter:sourceLockSha256',value:markdownHost.sourceLockSha256},{name:'pair:markdownDocumentAdapter:historicalPatchSha256',value:markdownHost.historicalPatchSha256}]
 sbom.components.push({type:'library',name:'PAIR KB Lite',version:JSON.parse(await readFile(join(stage.root,'package.json'),'utf8')).version,'bom-ref':'upstream/.pair-plugins/kb-lite/source',properties:[{name:'pair:sourceRevision',value:sourceRevision}]})
 sbom.components.push({type:'library',name:'Google Knowledge Compiler',version:'1.4.7','bom-ref':'upstream/.pair-plugins/kb-lite/kc',licenses:[{license:{name:'Apache-2.0; see complete upstream LICENSE'}}],properties:[{name:'pair:kcRevision',value:KC_REVISION}]})
 sbom.components.push({type:'library',name:common.name,version:common.version,'bom-ref':'upstream/.pair-plugins/document-processing/source',properties:[{name:'pair:sourceRevision',value:sourceRevision}]})
 sbom.components.push({type:'application',name:'CPython',version:'3.13.2','bom-ref':DOCUMENT_RUNTIME_ROOT+'/dependencies/python',licenses:[{license:{name:'Python Software Foundation License; see retained LICENSE.txt'}}],properties:[{name:'pair:donor',value:'previous Standard sealed local donor; ad-hoc signed; not enterprise-qualified'}]})
 for(const dep of sourceProvenance.dependencies??[])sbom.components.push({type:'library',name:dep.name,version:dep.version,purl:'pkg:pypi/'+encodeURIComponent(dep.name.toLowerCase())+'@'+dep.version,'bom-ref':DOCUMENT_RUNTIME_ROOT+'/dependencies/python/'+dep.name,properties:[{name:'pair:license.notice.paths',value:JSON.stringify(dep.licenses.map(x=>DOCUMENT_RUNTIME_ROOT+'/'+(x.startsWith('python/')?'dependencies/'+x:x)))}]})
 await writeFile(join(output,sbomRel),JSON.stringify(sbom,null,2)+'\n')
 const files={...m.files},links={...m.links}
 const add=async p=>{const full=await physicalFile(output,p),st=await lstat(full),b=await readFile(full);files[p]={size:b.length,sha256:hash(b),mode:st.mode&0o777}}
 for(const p of [launcherRel,overlayRel,documentOverlayRel,receiptRel,sbomRel,cliManifestRel,DOCUMENT_RUNTIME_MANIFEST,...skillCenterHost.changed,...markdownHost.changed])await add(p)
 for(const p of await regularRows(stage.root))await add('upstream/.pair-plugins/kb-lite/'+p)
 for(const p of await regularRows(common.root))await add('upstream/.pair-plugins/document-processing/'+p)
 for(const [p,row] of shared.files){const name=DOCUMENT_RUNTIME_ROOT+'/'+p;await add(name);assert.deepEqual(files[name],row,'Shared sealed inventory drift '+p)}
 for(const [p,target] of Object.entries(shared.links)){const name=DOCUMENT_RUNTIME_ROOT+'/'+p,physical=join(output,name);assert((await lstat(physical)).isSymbolicLink()&&await realpath(physical)===join(output,DOCUMENT_RUNTIME_ROOT,target));links[name]=DOCUMENT_RUNTIME_ROOT+'/'+target}
 for(const [component,root] of [[liteManifest.name,stage.root],[common.name,common.root]])for(const prefix of ['upstream/node_modules/','upstream/apps/cli/node_modules/']){const p=prefix+component,l=await lstat(join(output,p));assert(l.isSymbolicLink()&&await realpath(join(output,p))===root);links[p]='upstream/.pair-plugins/'+component.split('/').at(-1)}
 const manifest={...m,pair:sourceRevision,files:Object.fromEntries(Object.entries(files).sort(([a],[b])=>a.localeCompare(b))),links:Object.fromEntries(Object.entries(links).sort(([a],[b])=>a.localeCompare(b))),
   packages:[...m.packages,{name:common.name,version:common.version,path:'.pair-plugins/document-processing',license:null},{name:'@pair/kb-lite',version:liteManifest.version,path:'.pair-plugins/kb-lite',license:null}],
   nativeComponents:{documentProcessing:{kind:DOCUMENT_RUNTIME_KIND,manifest:DOCUMENT_RUNTIME_MANIFEST,manifestSha256:shared.manifestSha256,pythonVersion:shared.descriptor.python.version,portableManifestSha256,adHocDonor:true,releaseQualified:false},kbLite:{kind:'PAIR-native-KC-Lite-Mac-local-qualification',revision:KC_REVISION,pythonVersion:python.version,receipt:receiptRel,basePair:BASE,baseManifestSha256:hash(baseBytes),portableManifestSha256,documentRuntimeManifestSha256:shared.manifestSha256,adHocDonor:true,releaseQualified:false}}}
 manifest.logicalBytes=Object.values(manifest.files).reduce((n,row)=>n+row.size,0)
 await writeFile(join(output,'pair-runtime-prototype.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600})
 command(join(output,'bin/node'),[join(output,launcherRel),'verify','--runtime',output])
 assert.equal(hash(await readFile(baseManifestPath)),hash(baseBytes),'Original base manifest changed')
 return {...receipt,componentLogicalBytes:manifest.logicalBytes-m.logicalBytes,baseLogicalBytes:m.logicalBytes,combinedLogicalBytes:manifest.logicalBytes,combinedFiles:Object.keys(files).length,combinedLinks:Object.keys(links).length,manifestSha256:hash(await readFile(join(output,'pair-runtime-prototype.json')))}
}
if(import.meta.main){
 const {values:v}=parseArgs({args:process.argv.slice(2),options:{'base-runtime':{type:'string'},source:{type:'string'},'source-revision':{type:'string'},'portable-root':{type:'string'},'portable-manifest':{type:'string'},'portable-manifest-sha256':{type:'string'},'skill-center-build-upstream':{type:'string'},out:{type:'string'}}})
 const receipt=await composeKcLiteRuntime({baseRuntime:v['base-runtime'],source:v.source,sourceRevision:v['source-revision'],portableRoot:v['portable-root'],portableManifest:v['portable-manifest'],portableManifestSha256:v['portable-manifest-sha256'],skillCenterBuildUpstream:v['skill-center-build-upstream'],out:v.out})
 console.log(JSON.stringify(receipt,null,2))
}
