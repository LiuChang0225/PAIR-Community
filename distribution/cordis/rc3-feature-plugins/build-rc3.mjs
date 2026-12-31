// RC3 source-stage only. Nothing here loads a user profile, modifies an installed
// host, reuses a prior runtime archive, or changes the older candidate builders.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { upstreamLock, verifyUpstreamInputs } from '../../../apps/pair-web/upstream.mjs'
import { stageClosure } from '../skill-center/closure.mjs'
import { canonicalProductVersions } from '../../../apps/pair-web/canonical-product-cohort.mjs'
import {verifyCanonicalNativeClientPreset} from '../../../packages/host-integration/canonical-native-sources/compose.mjs'

const root=realpathSync(fileURLToPath(new URL('../../../',import.meta.url)))
const host=upstreamLock.packageVersion
export const expectedVersion=host+'-pair.4'
const presetDigest='9f2e41956a302d21caa81fe11bff590f0ab9a69ca18c60c36c061114367fa481'
const sourceTrees={
 'plugins/meeting-notes':'3ecc08cd69b040127f16a1eefe47c9cd2308a4fd',
 'plugins/skill-center':'a6f0bcef15dd8144f2fe53fbcaf094c8f8409870',
 'plugins/brand/assets/connectors':'0d0a24e11f1a6930a16cc84a027ac1fcd76dcb30',
 'plugins/licenses':'3575df08697f182a8f5a8b131099efb867884e2c',
 'plugins/dependencies':'356c39f01d218a809a6fb772687d32491e389ea1',
 'distribution/cordis/meeting-notes':'8582ea325999f68dbb59b50b33451c4182507e09',
 'distribution/cordis/skill-center':'5a8b78a04216d306f603caacb1dc2d1cb45033fe',
 'apps/pair-web/profiles/20-meeting.patch.yml':'6548b041b5ef900e7206f8dc3b518158ff657fa7',
}
// Current reviewed Meeting native Windows owner (c4eb99cc), retaining the
// original Darwin/ordinary owner. Never reconstruct historical .pair.4
// from these bytes; the new canonical native build derives its archive.

const canonicalMeetingSourceTree='2e0b74256e5882eedc4798a079902fad74e02eb0'
const canonicalMeetingWorker=Object.freeze({path:'assets/windows-meeting-update.py',sha256:'59163d99b0b10ec5c21bab27fb31f6ec8b4e73544c8cd9008fefde730a245b8d'})
const hasCanonicalMeetingWorker=(key,version)=>key==='meeting-notes'&&version===canonicalProductVersions['@pair/meeting-notes']
const canonicalSkillSourceTree='453cda11e254dbd59519b4ff2ffd518e4f8cbbe0'
export function featureSourceSelection(marker){
  if(marker?.product!=='PAIR-Web-canonical/native-source-only')return {trees:sourceTrees,versions:{'meeting-notes':expectedVersion,'skill-center':expectedVersion}}
  assert.equal(marker.canonicalHost?.kind,'canonical-product-source-not-packaged')
  assert.equal(marker.canonicalHost.productionActivation,false)
  assert.equal(marker.canonicalHost.defaultEngine,'pi')
  if(marker.platform==='win32'){assert.equal(marker.canonicalHost.windowsSourceOnly,true);assert.equal(marker.canonicalHost.nativeSourceIntegrationComplete,false)}
  else assert.equal(marker.platform,'darwin')
  return {trees:{...sourceTrees,'plugins/meeting-notes':canonicalMeetingSourceTree,'plugins/skill-center':canonicalSkillSourceTree},versions:{'meeting-notes':canonicalProductVersions['@pair/meeting-notes'],'skill-center':canonicalProductVersions['@pair/skill-center']}}
}
const layouts={
 'meeting-notes':{key:'meetingNotes',subtrees:['src','locale','assets','notices'],icon:'meeting.svg',main:'./lib/index.js',
   roots:{ws:'8.21.3',zod:'4.6.6'},inline:{name:'idb-keyval',version:'6.3.0',license:'Apache-2.0',source:'LICENCE',notice:'notices/idb-keyval-6.3.0-LICENCE',sha256:'20c27d6339619eeb3113cb865d4e98a3f559e52964fc75caea9cb5fa72674565'},hostNames:['credentials','atomic-write','llm','session'],compiledVersion:host+'-pair.1'},
 'skill-center':{key:'skillCenter',subtrees:['src','locale','content'],icon:'catalog.svg',main:'./index.mjs',
   roots:{zod:'4.6.6',execa:'10.0.1','@modelcontextprotocol/server-filesystem':'2026.8.31'},inline:{name:'clsx',version:'2.1.1',license:'MIT',source:'license',notice:'notices/clsx-2.1.1-LICENSE',sha256:'9a9edad7baae52622bddf3c15b2ef8a33d2c89f2d25408ad13e8a7481c6b0c97'},hostNames:['scope','subprocess','util-values','atomic-write','skill-filesystem','mcp-client'],compiledVersion:'0.2.2-rc.1'},
}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const shaFile=file=>sha(readFileSync(file))
const json=file=>JSON.parse(readFileSync(file,'utf8'))
const writeJson=(file,obj)=>writeFileSync(file,JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
const shaPattern=/^[a-f0-9]{64}$/
const readGit=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:64*1024*1024}).trim()
const slash=path=>path.split(sep).join('/')
function isInside(base,p){const r=relative(base,p);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
function physicalDir(input){assert(isAbsolute(input),'Absolute component build path required');const p=resolve(input);assert(lstatSync(p).isDirectory()&&!lstatSync(p).isSymbolicLink());assert.equal(realpathSync(p),p,'Physical source build directory required');return p}
function physicalFile(p){assert(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink(),'Not a regular file: '+basename(p));assert.equal(realpathSync(p),p,'Not a physical file: '+basename(p));return p}
function roster(dir,{source=false}={}) {
  const ret=[]
  function walk(d){for(const e of readdirSync(d,{withFileTypes:true})){
    const p=join(d,e.name)
    assert(!e.isSymbolicLink()&&(e.isDirectory()||e.isFile()),'Nonregular package member: '+e.name)
    assert(!['.git','.env','credentials.json','.npmrc'].includes(e.name)&&(!source||e.name!=='node_modules'),'Unexpected package member: '+e.name)
    if(e.isDirectory())walk(p);else{physicalFile(p);ret.push(slash(relative(dir,p)))}
  }}
  walk(dir);return ret.sort()
}
function copy(root,out,rel){const dest=join(out,rel);mkdirSync(dirname(dest),{recursive:true});copyFileSync(physicalFile(join(root,rel)),dest)}
function copyAs(src,out,rel){const dest=join(out,rel);mkdirSync(dirname(dest),{recursive:true});copyFileSync(physicalFile(src),dest)}
function copyTree(src,out,rel){const at=join(src,rel);for(const file of roster(at,{source:true}))copy(src,out,rel+'/'+file)}
function verifyGitInputs(commit,trees){
  assert.equal(readGit('rev-parse','HEAD'),commit,'Source HEAD changed since staging')
  for(const [path,object] of Object.entries(trees)){
    assert.equal(readGit('rev-parse',commit+':'+path),object,'Reviewed component source/recipe identity drift: '+path)
    // Compare actual physical bytes to Git blobs (including untracked additions).
    const file=join(root,path)
    if(lstatSync(file).isDirectory()){
      const members=readGit('ls-tree','-r','--name-only',commit,'--',path).split('\n').map(x=>x.slice(path.length+1)).sort()
      assert.deepEqual(roster(file,{source:true}),members,'Source roster differs from committed reviewed tree: '+path)
      for(const rel of members)checkGitBlob(commit,path+'/'+rel)
    }else checkGitBlob(commit,path)
  }
}
function checkGitBlob(commit,path){const want=readGit('rev-parse',commit+':'+path);const got=readGit('hash-object','--no-filters','--',physicalFile(join(root,path)));assert.equal(got,want,'Uncommitted source bytes: '+path)}
export function validateStageMarker(state,commit){
 assert.equal(state?.status,'staged-components','Require freshly staged RC3 components (not an old ready build)')
 assert.match(commit,/^[a-f0-9]{40}$/);assert.equal(state.commit,commit,'Source commit mismatch')
 assert.equal(state.dshCommit,upstreamLock.commit);assert.equal(state.node,upstreamLock.node)
 assert.equal(state.platform,process.platform);assert.equal(state.arch,process.arch)
 for(const spec of Object.values(layouts))for(const key of ['indexSha256','clientSha256'])assert.match(state.featureNativeBuild?.[spec.key]?.[key]??'',shaPattern,'Missing compiled stage output evidence')
}
export function verifyCompiledHashes(marker,key,outputSHA){
 const staged=marker.featureNativeBuild[layouts[key].key]
 assert.equal(outputSHA['lib/index.js'],staged.indexSha256,'Compiled host digest mismatch')
 assert.equal(outputSHA['lib/client.js'],staged.clientSha256,'Compiled client digest mismatch')
}
function npmCli(){const b=dirname(process.execPath), candidates=[join(b,'node_modules','npm','bin','npm-cli.js'),join(b,'..','lib','node_modules','npm','bin','npm-cli.js'),process.env.npm_execpath];const npm=candidates.find(p=>p&&basename(p)==='npm-cli.js'&&existsSync(p));assert(npm,'Use pinned Node including its npm CLI');return npm}
function verifySourceBuild({upstream,built,marker,key,store}){
 const spec=layouts[key],source=join(root,'plugins',key),original=json(physicalFile(join(source,'package.json'))),compiled=json(physicalFile(join(built,'package.json')))
 assert.equal(compiled.name,original.name);assert.equal(compiled.version,spec.compiledVersion);assert.deepEqual(compiled.dsh,original.dsh)
 for(const dir of spec.subtrees){const a=roster(join(source,dir),{source:true});assert.deepEqual(roster(join(built,dir),{source:true}),a,'Compiled source roster drift: '+key+'/'+dir);for(const p of a)assert.equal(shaFile(join(built,dir,p)),shaFile(join(source,dir,p)),'Compiled source byte drift: '+key+'/'+dir+'/'+p)}
 const outputSHA=Object.fromEntries(['lib/index.js','lib/client.js'].map(rel=>[rel,shaFile(physicalFile(join(built,rel)))]))
 verifyCompiledHashes(marker,key,outputSHA)
 const client=readFileSync(join(built,'lib/client.js'),'utf8');assert(client.includes('window.__ModuleLoader__.load(')&&client.includes(original.name),'Native client ABI changed')
 const peers={'@deepseek-ai/cordis':'4.3.0','@deepseek-ai/schemastery':'3.21.0',...Object.fromEntries(spec.hostNames.map(n=>['@deepseek-ai/dsh-'+n,host]))}
 for(const [name,version] of Object.entries({...peers,...spec.roots})){
   const physical=realpathSync(join(built,'node_modules',name));assert(isInside(upstream,physical),'Unexpected external dependency: '+name)
   if(name in spec.roots)assert(isInside(store,physical),'Private dependency outside locked store: '+name)
   const pkg=json(physicalFile(join(physical,'package.json')));assert.equal(pkg.name,name);assert.equal(pkg.version,version,'Dependency ABI drift: '+name)
 }
 const inline=spec.inline,inlineRoot=realpathSync(join(built,'node_modules',inline.name))
 const inlineBase=key==='meeting-notes'?join(dirname(built),'build-deps','node_modules'):store
 assert(isInside(inlineBase,inlineRoot),'Bundled browser dependency outside its pinned workspace: '+inline.name)
 const inlinePkg=json(physicalFile(join(inlineRoot,'package.json')));assert.equal(inlinePkg.name,inline.name);assert.equal(inlinePkg.version,inline.version);assert.equal(inlinePkg.license,inline.license)
 const inlineLicense=physicalFile(join(inlineRoot,inline.source));assert.equal(shaFile(inlineLicense),inline.sha256,'Bundled browser license drift: '+inline.name)
 return {source,original,compiled,outputSHA,peers,inlineLicense}
}
export function manifestFor(key,original,peers,version){const spec=layouts[key],files=['lib/index.js','lib/client.js',spec.icon,'cordis.patch.yml','locale/*.json','notices','README.md','LICENSE'];if(key==='meeting-notes'){
  files.push('assets/capture-worklet.js')
  if(hasCanonicalMeetingWorker(key,version))files.push(canonicalMeetingWorker.path)
 }else files.push('index.mjs','artwork','content');
 return {name:original.name,version,private:true,type:'module',description:original.description,license:original.license,repository:original.repository,icon:'./'+spec.icon,main:spec.main,
   exports:{'.':spec.main,'./client':'./lib/client.js','./package.json':'./package.json','./cordis.patch.yml':'./cordis.patch.yml','./locale/*.json':'./locale/*.json'},
   engines:{dsh:host},dsh:{...original.dsh,bundle:{patch:'./cordis.patch.yml'}},files,peerDependencies:peers,peerDependenciesMeta:Object.fromEntries(Object.keys(peers).map(k=>[k,{optional:true}])),dependencies:spec.roots,bundledDependencies:Object.keys(spec.roots)}
}
function stagePayload({key,out,built,store,source,original,peers,inlineLicense,version}){
  const spec=layouts[key],recipe=join(root,'distribution','cordis',key),pkg=manifestFor(key,original,peers,version)
  mkdirSync(out);writeJson(join(out,'package.json'),pkg)
  mkdirSync(join(out,'lib'))
  for(const rel of ['lib/index.js','lib/client.js']){
    // Match the reviewed historical package's distribution treatment.
    if(key==='meeting-notes'&&rel==='lib/index.js')copy(built,out,rel)
    else writeFileSync(join(out,rel),readFileSync(physicalFile(join(built,rel)),'utf8').replace(/^\/\/# sourceMappingURL=[\w.-]+\.map\s*$/m,''))
  }
  copy(recipe,out,spec.icon);copy(recipe,out,'README.md');copyTree(source,out,'locale')
  if(key==='meeting-notes'){
    copyTree(source,out,'assets');copyTree(source,out,'notices');copyAs(join(source,'notices/PAIR-LICENSE'),out,'LICENSE')
    if(hasCanonicalMeetingWorker(key,version)){
      // The stage's existing exact source tree and actual compiled marker
      // already bind the host. Ensure the generated manifest carries the
      // worker whose bytes the mounted owner explicitly expects.
      assert(pkg.files.includes(canonicalMeetingWorker.path))
      assert.equal(shaFile(physicalFile(join(out,canonicalMeetingWorker.path))),canonicalMeetingWorker.sha256)
      assert(readFileSync(physicalFile(join(out,'lib/index.js')),'utf8').includes(canonicalMeetingWorker.sha256),'Canonical Meeting host worker pin missing')
    }
    copyAs(join(root,'apps/pair-web/profiles/20-meeting.patch.yml'),out,'cordis.patch.yml')
  }else{
    copy(recipe,out,'index.mjs');copy(recipe,out,'cordis.patch.yml');copyTree(source,out,'content')
    copyAs(join(root,'plugins/licenses/upstream-pair.MIT'),out,'LICENSE');copyAs(join(root,'plugins/licenses/mattpocock-skills.MIT'),out,'notices/mattpocock-skills.MIT')
    copy(recipe,out,'notices/server-filesystem-LICENSE');assert.equal(shaFile(join(out,'notices/server-filesystem-LICENSE')),'0382b0057770ca05e9c350a50aa3b1c1fea84da0bc81d723bf00b9aa841be58a')
    const art=join(root,'plugins/brand/assets/connectors'),rosterFile=json(join(art,'sources.json'));assert.equal(rosterFile.assets.length,25)
    assert.deepEqual(roster(art,{source:true}),['sources.json',...rosterFile.assets.map(e=>e.file)].sort())
    for(const e of rosterFile.assets)assert.equal(shaFile(join(art,e.file)),e.sha256)
    for(const f of roster(art,{source:true}))copyAs(join(art,f),out,'artwork/'+f)
  }
  // Browser-inlined code is not a node_modules package in the tarball. Retain
  // its exact original license independently of the Node dependency closure.
  if(key==='meeting-notes')assert.equal(shaFile(join(out,spec.inline.notice)),shaFile(inlineLicense),'Recorded idb-keyval notice differs from compiler dependency')
  else copyAs(inlineLicense,out,spec.inline.notice)
  const inlineDependencies=[{name:spec.inline.name,version:spec.inline.version,license:spec.inline.license,notice:spec.inline.notice,sha256:spec.inline.sha256}]
  writeJson(join(out,'notices/inline-dependencies.json'),inlineDependencies)
  const graph=stageClosure(built,store,out,spec.roots)
  if(key==='skill-center')assert.equal(sha(JSON.stringify(graph,null,2)+'\n'),'001b0184789389624d28892c0f6a7b3b0f6252f7c09e200fc18744793037062f','Locked private dependency graph differs from reviewed 119-package closure')
  else assert.deepEqual(graph,[{name:'ws',version:'8.21.3',license:'MIT'},{name:'zod',version:'4.6.6',license:'MIT'}])
  // Inventory the physical output including each nested dependency license.
  // npm's filesystem-server tar lacks LICENSE; the exact supplemental notice above is mandatory.
  const members=roster(out),modules=members.filter(f=>f.startsWith('node_modules/')&&f.endsWith('/package.json'))
  const evidence=[]
  for(const f of modules){const at=join(out,f),p=json(at),rel=slash(dirname(f));if(!graph.some(e=>e.name===p.name&&e.version===p.version&&e.license===p.license))continue
    assert(!p.name.startsWith('@deepseek-ai/')&&!['react','react-dom'].includes(p.name),'Duplicated host runtime')
    let notices=members.filter(x=>x.startsWith(rel+'/')&&!x.slice(rel.length+1).includes('/')&&/^(?:license|licence|copying|notice)(?:[._-].*)?$/i.test(basename(x)))
    if(!notices.length&&p.name==='@modelcontextprotocol/server-filesystem')notices=['notices/server-filesystem-LICENSE']
    assert(notices.length,'Missing dependency license '+p.name+'@'+p.version)
    evidence.push({name:p.name,version:p.version,license:p.license,manifest:f,notices:notices.map(file=>({file,sha256:shaFile(join(out,file))}))})
  }
  for(const entry of graph)assert(evidence.some(e=>e.name===entry.name&&e.version===entry.version&&e.license===entry.license),'Private dependency missing notice evidence: '+entry.name)
  writeJson(join(out,'notices/dependencies.json'),graph)
  writeJson(join(out,'notices/dependency-notices.json'),evidence)
  return {pkg,graph,evidence,inlineDependencies}
}
/** The feature packer consumes the exact existing canonical workspace
 * receipt when its genuine source-stage marker selects the current cohort.
 * Historical five-package inputs remain on the original immutable lock. */
export async function verifyFeatureWorkspaceLock({upstream,marker}){
 const canonicalSourceOnly=marker?.product==='PAIR-Web-canonical/native-source-only'
 // Require the original validated source-stage shape before using the derivative.
 featureSourceSelection(marker)
 const verified=await verifyUpstreamInputs(upstream,{canonicalSourceOnly})
 if(canonicalSourceOnly){
  assert.equal(verified.originalSha256,upstreamLock.pnpmLockSha256)
  assert.deepEqual(verified,marker.canonicalWorkspaceLock,'canonical feature source build marker lock differs')
 }
 return verified
}
export async function packFeaturePlugins({upstream,nativeBuild,outDir}){
  assert.equal(process.versions.node,upstreamLock.node,'Pinned Node toolchain required')
  upstream=physicalDir(upstream);nativeBuild=physicalDir(nativeBuild)
  const work=dirname(upstream)
  assert.equal(upstream,join(work,'upstream'));assert.equal(nativeBuild,join(work,'feature-native-build'))
  const out=resolve(outDir);assert(isAbsolute(outDir)&&dirname(out)===work&&basename(out)==='feature-cordis');assert(!existsSync(out),'Refusing to overwrite prior artifacts')
  assert(!isInside(root,work)&&!isInside(work,root),'Use a distinct source build workspace')
  const markerFile=physicalFile(join(work,'pair-source-build.json')),markerBytes=readFileSync(markerFile),marker=JSON.parse(markerBytes),markerSha256=sha(markerBytes),commit=readGit('rev-parse','HEAD')
  validateStageMarker(marker,commit);const selection=featureSourceSelection(marker);verifyGitInputs(commit,selection.trees)
  const origin=json(physicalFile(join(upstream,'.pair-upstream-origin.json')))
  assert.equal(origin.source,'vendored-git-tree');assert.equal(origin.commit,upstreamLock.commit);assert.equal(origin.tree,upstreamLock.tree);assert.equal(origin.lock,upstreamLock.pnpmLockSha256)
  const verifiedLock=await verifyFeatureWorkspaceLock({upstream,marker})
  if(verifiedLock)assert.equal((await verifyCanonicalNativeClientPreset({upstream})).originalSha256,presetDigest)
  else assert.equal(shaFile(physicalFile(join(upstream,'packages/client/tsdown.client.ts'))),presetDigest)
  const store=physicalDir(join(upstream,'node_modules','.pnpm'))
  const builds=Object.fromEntries(Object.keys(layouts).map(key=>{const built=physicalDir(join(nativeBuild,key));return [key,{built,...verifySourceBuild({upstream,built,marker,key,store})}]}))
  // All source/compiler pins validated before creating the new staging directory.
  mkdirSync(out);const stage=join(out,'staging');mkdirSync(stage)
  const packages=[]
  for(const [key,b] of Object.entries(builds)){
    const dir=join(stage,key),{pkg,graph,evidence,inlineDependencies}=stagePayload({key,out:dir,store,...b,version:selection.versions[key]})
    const [packed]=JSON.parse(execFileSync(process.execPath,[npmCli(),'pack','--offline','--ignore-scripts','--json','--pack-destination',out],{cwd:dir,encoding:'utf8',maxBuffer:32*1024*1024,env:{...process.env,NPM_CONFIG_UPDATE_NOTIFIER:'false'}}))
    assert.equal(packed.filename,'pair-'+key+'-'+selection.versions[key]+'.tgz');assert.equal(packed.name,pkg.name);assert.equal(packed.version,pkg.version)
    for(const name of Object.keys(layouts[key].roots))assert(packed.bundled?.includes(name),'Packed offline root missing '+name)
    const paths=new Set(packed.files.map(f=>f.path))
    const required=roster(dir).filter(p=>!p.startsWith('node_modules/'))
    for(const p of required)assert(paths.has(p),'Packed feature payload missing '+p)
    for(const entry of evidence){assert(paths.has(entry.manifest),'Packed dependency missing '+entry.manifest);for(const n of entry.notices)assert(paths.has(n.file),'Packed notice missing '+n.file)}
    const artifact=physicalFile(join(out,packed.filename));assert.equal(statSync(artifact).size,packed.size)
    packages.push({name:pkg.name,version:pkg.version,file:packed.filename,bytes:packed.size,sha256:shaFile(artifact),integrity:packed.integrity,sourceTree:selection.trees['plugins/'+key],compiledOutputSHA256:b.outputSHA,privateDependencies:graph.length,dependencyNotices:evidence.length,inlineDependencies})
  }
  assert.equal(readGit('rev-parse','HEAD'),commit,'Source HEAD changed during packing');assert.equal(shaFile(markerFile),markerSha256,'Source stage marker changed during packing')
  const receipt={schema:1,sourceCommit:commit,hostABI:host,dshCommit:upstreamLock.commit,dshTree:upstreamLock.tree,lockSha256:upstreamLock.pnpmLockSha256,...(verifiedLock?{canonicalWorkspaceLockSha256:verifiedLock.canonicalSha256}:{}),platform:process.platform,arch:process.arch,node:process.versions.node,scope:'native-source-build-and-offline-package-only',sourceMarkerSha256:shaFile(markerFile),packages}
  writeJson(join(out,'feature-plugin-receipt.json'),receipt);return receipt
}
function args(argv){const options={};for(let i=0;i<argv.length;i+=2){const flag=argv[i],value=argv[i+1],key={'--upstream':'upstream','--native-build':'nativeBuild','--out-dir':'outDir'}[flag];assert(key&&value&&!options[key],'Use --upstream, --native-build, --out-dir exactly once');options[key]=value}assert(Object.keys(options).length===3,'All three paths required');return options}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)console.log(JSON.stringify(await packFeaturePlugins(args(process.argv.slice(2))),null,2))
