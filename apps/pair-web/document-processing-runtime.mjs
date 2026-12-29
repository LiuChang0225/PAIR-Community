// Package a single verified document-processing runtime for native PAIR
// consumers. Builder-only; do not discover a system interpreter, install
// dependencies, modify the donor, or mutate user data.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,mkdir,readFile,realpath,readdir,writeFile,copyFile,chmod,rename,symlink,readlink} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {join,dirname,resolve,relative,isAbsolute,sep} from 'node:path'
import {createRequire} from 'node:module'

export const DOCUMENT_RUNTIME_KIND='PAIR-native-document-processing-Mac-local-qualification'
export const DOCUMENT_RUNTIME_ROOT='native/document-processing'
export const DOCUMENT_RUNTIME_MANIFEST=DOCUMENT_RUNTIME_ROOT+'/runtime-manifest.json'
export const DOCUMENT_PROCESSING_NAME='@pair/document-processing'
export const DOCUMENT_PROCESSING_VERSION='0.1.0'
const DONOR_MANIFEST_SHA='3a43d3218b1f87638293cb91011bfc081e2fe592732f5a4198e58ae0635f58ae'
const PYTHON_VERSION='3.13.2'
const CANONICAL_EXE='dependencies/python/bin/python3.13'
const SOURCE_EXE='python/bin/python'
const PYTHON_PREFIX='dependencies/python/'
const ALIASES=Object.freeze({'dependencies/python/bin/python':'python3.13','dependencies/python/bin/python3':'python3.13'})
const MAPPING=Object.freeze({pythonPrefix:PYTHON_PREFIX,sourceExecutable:SOURCE_EXE,targetExecutable:CANONICAL_EXE})
const EXPECTED_DEPENDENCIES=Object.freeze({Pillow:'13.0.0',PyYAML:'6.0.3',XlsxWriter:'3.3.7','et-xmlfile':'2.0.0',lxml:'6.2.1',openpyxl:'3.1.5',pypdf:'6.21.4','python-docx':'1.2.0','python-pptx':'1.0.2',typing_extensions:'4.16.0'})
const sha=b=>createHash('sha256').update(b).digest('hex')
const safe=p=>typeof p==='string'&&!!p&&!isAbsolute(p)&&!p.includes('\\')&&p.split('/').every(x=>x&&x!=='.'&&x!=='..')
const within=(root,p)=>{const r=relative(root,p);return r===''||!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
const member=p=>safe(p)&&(p.startsWith(PYTHON_PREFIX)||p.startsWith('licenses/')||p==='PROVENANCE.json'||p==='runtime.json')
const sortPath=([a],[b])=>a<b?-1:a>b?1:0
const mode=s=>s.mode&0o777
function assertNew(path){
 return lstat(path).then(()=>{throw Error('Refusing to replace an existing native component: '+path)},e=>{if(e.code!=='ENOENT')throw e})
}
async function physicalDirectory(path){
 assert(isAbsolute(path))
 const real=await realpath(path),st=await lstat(real)
 assert.equal(real,resolve(path),'Native component directory must be physical')
 assert(st.isDirectory()&&!st.isSymbolicLink())
 return real
}
async function physicalFile(root,p){
 assert(safe(p),'Unsafe native component path')
 let full=root;const parts=p.split('/')
 for(let i=0;i<parts.length;i++){
  full=join(full,parts[i]);const st=await lstat(full)
  assert(!st.isSymbolicLink()&&(i===parts.length-1?st.isFile():st.isDirectory()),'Nonphysical native component file: '+p)
 }
 return full
}
async function listMembers(root,{aliases={}}={}){
 const files=[],links=[]
 async function walk(dir,parts=[]){
  for(const e of await readdir(dir,{withFileTypes:true})){
   const next=[...parts,e.name],p=next.join('/'),full=join(dir,e.name)
   if(e.isSymbolicLink()){
    assert(Object.hasOwn(aliases,p)&&await readlink(full)===aliases[p],'Unexpected shared runtime alias: '+p);links.push(p)
   }else if(e.isDirectory())await walk(full,next)
   else{assert(e.isFile(),'Unexpected native component filesystem member: '+p);files.push(p)}
  }
 }
 await walk(root)
 assert.deepEqual(links.sort(),Object.keys(aliases).sort(),'Missing native component aliases')
 return files.sort()
}
// Deliberately identical canonical tuple order is checked by sealed Mac
// launcher from its complete, already verified outer inventory.
export function documentRuntimeRoster(files){
 const tuples=[]
 for(const [p,row] of [...files].sort(sortPath)){
  assert(member(p)&&!Object.hasOwn(ALIASES,p),'Unsafe or duplicate-alias document runtime member: '+p)
  assert(row&&Number.isSafeInteger(row.mode)&&row.mode>=0&&row.mode<=0o777&&Number.isSafeInteger(row.size)&&row.size>=0&&/^[a-f0-9]{64}$/.test(row.sha256),'Invalid document runtime member metadata')
  tuples.push([p,row.mode,row.size,row.sha256])
 }
 assert.equal(new Set(tuples.map(x=>x[0])).size,tuples.length,'Duplicate document runtime member')
 const logicalBytes=tuples.reduce((n,r)=>n+r[2],0);assert(Number.isSafeInteger(logicalBytes))
 return {memberCount:tuples.length,logicalBytes,rosterSha256:sha(Buffer.from(JSON.stringify(tuples),'utf8'))}
}
function preserveCopy(from,to){
 const result=spawnSync('/usr/bin/ditto',['--rsrc','--extattr','--acl','--qtn',from,to],{encoding:'utf8',timeout:180000,maxBuffer:1024*1024})
 assert.equal(result.status,0,'Shared native runtime copy failed: '+(result.stderr??'').slice(-1000))
}
function mappedPath(p){
 if(p===SOURCE_EXE)return CANONICAL_EXE
 if(p.startsWith('python/'))return PYTHON_PREFIX+p.slice('python/'.length)
 assert(p.startsWith('licenses/')||p==='PROVENANCE.json')
 return p
}
function record(row){return {size:row.bytes,sha256:row.sha256,mode:row.mode}}
async function assertExactFile(root,p,row,{checkPosixMode=true}={}){
 const path=await physicalFile(root,p),st=await lstat(path),b=await readFile(path)
 if(checkPosixMode)assert.equal(mode(st),row.mode,'Native runtime mode drift '+p)
 assert.equal(b.length,row.size,'Native runtime size drift '+p)
 assert.equal(sha(b),row.sha256,'Native runtime hash drift '+p)
 return b
}
async function qualifySharedInterpreter(pythonPath,root,dependencies){
 const checker='import json,sys,importlib.metadata as m; req=json.loads(sys.argv[1]); print(json.dumps({"version":list(sys.version_info[:3]),"prefix":sys.prefix,"dependencies":{name:m.version(name) for name in req}}))'
 const run=spawnSync(pythonPath,['-I','-B','-c',checker,JSON.stringify(Object.keys(dependencies))],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024,env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'}})
 assert.equal(run.status,0,'Qualified portable Python or required shared dependencies unavailable')
 const result=JSON.parse(run.stdout)
 assert.equal(result.version.join('.'),PYTHON_VERSION)
 assert.equal(result.prefix,join(root,'dependencies/python'),'Shared Python resolved to a different installation')
 assert.deepEqual(result.dependencies,dependencies,'Shared dependency version drift')
}
export async function stageSharedDocumentRuntime({portableRoot,portableManifest,portableManifestSha256,out}){
 assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64')
 assert.equal(portableManifestSha256,DONOR_MANIFEST_SHA,'Use the exact approved local document runtime donor')
 const portable=await physicalDirectory(portableRoot),target=resolve(out)
 await physicalDirectory(dirname(target));assert(!within(portable,target)&&!within(target,portable))
 await assertNew(target)
 const manifestPath=resolve(portableManifest),manifestStat=await lstat(manifestPath)
 assert(manifestStat.isFile()&&!manifestStat.isSymbolicLink()&&await realpath(manifestPath)===manifestPath,'Portable donor manifest must be physical')
 const closureBytes=await readFile(manifestPath);assert.equal(sha(closureBytes),portableManifestSha256)
 const closure=JSON.parse(closureBytes),wanted=Object.entries(closure.files).filter(([p])=>p.startsWith('python/')||p.startsWith('licenses/')||p==='PROVENANCE.json').map(([p,row])=>[p,record(row)])
 const sourceRows=new Map(wanted)
 assert.equal(sourceRows.size,2076,'Approved complete document runtime donor required')
 assert(sourceRows.has(SOURCE_EXE)&&sourceRows.has('python/lib/python3.13/LICENSE.txt')&&sourceRows.has('PROVENANCE.json'))
 for(const [p,row] of sourceRows)await assertExactFile(portable,p,row)
 for(const dir of ['python','licenses']){
  assert.deepEqual((await listMembers(join(portable,dir))).map(p=>dir+'/'+p),[...sourceRows.keys()].filter(p=>p.startsWith(dir+'/')).sort(),'Unexpected portable runtime member')
 }
 const provenance=JSON.parse(await readFile(join(portable,'PROVENANCE.json'),'utf8'))
 assert.equal(provenance.pythonBase.version,PYTHON_VERSION);assert.equal(provenance.pythonBase.arch,'darwin-arm64');assert.equal(provenance.pythonBase.adHocSigned,true)
 const dependencies=Object.fromEntries(provenance.dependencies.map(x=>[x.name,x.version]).sort(sortPath))
 assert.deepEqual(dependencies,EXPECTED_DEPENDENCIES);assert.equal(provenance.dependencies.length,Object.keys(dependencies).length)
 await mkdir(target,{mode:0o755});await mkdir(join(target,'dependencies'),{mode:0o755})
 preserveCopy(join(portable,'python'),join(target,'dependencies/python'))
 for(const rel of ['licenses','PROVENANCE.json'])preserveCopy(join(portable,rel),join(target,rel))
 // Canonical stock RC4 resolver expects a direct sibling versioned file.
 // Rename the one copied physical executable; do not duplicate or relink
 // its source bytes/signature/security metadata.
 await rename(join(target,PYTHON_PREFIX+'bin/python'),join(target,CANONICAL_EXE))
 const files=new Map()
 for(const [p,row] of sourceRows){
  const mapped=mappedPath(p);assert(!files.has(mapped),'Duplicate mapped native runtime member')
  await assertExactFile(target,mapped,row);files.set(mapped,row)
 }
 const donor=documentRuntimeRoster(files)
 for(const [p,dest] of Object.entries(ALIASES))await symlink(dest,join(target,p))
 assert.deepEqual(await listMembers(target,{aliases:ALIASES}),[...files.keys()].sort(),'Mapped physical runtime roster mismatch')
 const stock={desktopVersion:'PAIR-0.3.0-shared-document-runtime-local-qualification',platform:'darwin',arch:'arm64',python:PYTHON_VERSION,pythonPackages:dependencies,payloadDigest:donor.rosterSha256}
 const runtimeBytes=Buffer.from(JSON.stringify(stock,null,2)+'\n')
 await writeFile(join(target,'runtime.json'),runtimeBytes,{flag:'wx',mode:0o644});await chmod(join(target,'runtime.json'),0o644)
 const runtimeRecord={size:runtimeBytes.length,sha256:sha(runtimeBytes),mode:0o644};files.set('runtime.json',runtimeRecord)
 const exe=files.get(CANONICAL_EXE),descriptor={schema:1,kind:DOCUMENT_RUNTIME_KIND,
  python:{relativeExecutable:CANONICAL_EXE,version:PYTHON_VERSION,sha256:exe.sha256,bytes:exe.size,mode:exe.mode},
  portableManifestSha256,dependencies,runtimeJsonSha256:runtimeRecord.sha256,aliases:ALIASES,donorPathMapping:MAPPING,
  ...documentRuntimeRoster(files),adHocDonor:true,releaseQualified:false}
 const descriptorBytes=Buffer.from(JSON.stringify(descriptor,null,2)+'\n')
 await writeFile(join(target,'runtime-manifest.json'),descriptorBytes,{flag:'wx',mode:0o644});await chmod(join(target,'runtime-manifest.json'),0o644)
 assert.deepEqual(await listMembers(target,{aliases:ALIASES}),[...files.keys(),'runtime-manifest.json'].sort())
 const pythonPath=join(target,CANONICAL_EXE)
 await qualifySharedInterpreter(pythonPath,target,dependencies)
 // Parent composition seals every returned physical row and the descriptor;
 // raw alias targets are relative siblings as required by the stock resolver.
 const links=Object.fromEntries(Object.entries(ALIASES).map(([p,dest])=>[p,join(dirname(p),dest)]))
 return {root:target,pythonPath,manifestRel:DOCUMENT_RUNTIME_MANIFEST,manifestSha256:sha(descriptorBytes),descriptor,files,links,
  donorFiles:donor.memberCount,donorBytes:donor.logicalBytes}
}
const windowsPluginStage=process.platform==='win32'&&process.arch==='x64'
function requirePluginStagePlatform(){
 assert(windowsPluginStage||(process.platform==='darwin'&&process.arch==='arm64'),'Unsupported document-processing plugin staging platform')
}
function linkSharedPackage(stage,link){
 return mkdir(dirname(link),{recursive:true}).then(()=>assertNew(link)).then(()=>windowsPluginStage?symlink(stage,link,'junction'):symlink(relative(dirname(link),stage),link,'dir'))
}
async function commonSourceRoster(source){
 const src=await physicalDirectory(join(await physicalDirectory(source),'plugins/document-processing'))
 const raw=await readFile(await physicalFile(src,'package.json')),pkg=JSON.parse(raw)
 assert.equal(pkg.name,DOCUMENT_PROCESSING_NAME);assert.equal(pkg.version,DOCUMENT_PROCESSING_VERSION)
 assert.equal(pkg.private,true);assert.equal(pkg.type,'module')
 assert(Array.isArray(pkg.files)&&pkg.files.every(safe)&&new Set(pkg.files).size===pkg.files.length&&!pkg.files.includes('package.json'),'Expected explicit common native source files')
 const exported=pkg.exports?.['.'];assert(typeof exported==='string'&&exported.startsWith('./host/')&&/\.(?:mjs|js)$/.test(exported)&&pkg.files.includes(exported.slice(2)),'Missing declared common host entry')
 const roster=[]
 for(const p of ['package.json',...pkg.files]){
  const path=await physicalFile(src,p),st=await lstat(path),b=await readFile(path)
  roster.push({p,path,sha256:sha(b),size:b.length,mode:st.mode&0o111?0o755:0o644})
 }
 return {src,pkg,exported,roster}
}
export async function verifyDocumentProcessingPlugin({source,upstream}){
 requirePluginStagePlatform()
 const {src,pkg,exported,roster}=await commonSourceRoster(source)
 const host=await physicalDirectory(upstream),stage=await physicalDirectory(join(host,'.pair-plugins/document-processing'))
 assert(!within(src,stage)&&!within(stage,src))
 assert.deepEqual(await listMembers(stage),roster.map(x=>x.p).sort(),'Common native stage roster differs from declared source')
 for(const row of roster)await assertExactFile(stage,row.p,row,{checkPosixMode:!windowsPluginStage})
 const cliPath=await physicalFile(host,'apps/cli/package.json'),cli=JSON.parse(await readFile(cliPath,'utf8'))
 assert.equal(cli.name,'@pair/agent-runtime');assert.equal(cli.dependencies?.[pkg.name],pkg.version,'Missing exact common native CLI dependency')
 for(const base of [join(host,'node_modules'),join(host,'apps/cli/node_modules')]){
  const link=join(base,pkg.name);assert((await lstat(link)).isSymbolicLink()&&await realpath(link)===stage,'Common native alias drift')
 }
 assert.equal(await realpath(createRequire(cliPath).resolve(pkg.name)),join(stage,exported.slice(2)))
 return {root:stage,name:pkg.name,version:pkg.version,entry:exported.slice(2),files:roster.length,bytes:roster.reduce((n,x)=>n+x.size,0)}
}
export async function stageDocumentProcessingPlugin({source,upstream}){
 requirePluginStagePlatform()
 const {src,pkg,roster}=await commonSourceRoster(source)
 const host=await physicalDirectory(upstream),stage=join(host,'.pair-plugins/document-processing')
 assert(!within(src,stage)&&!within(stage,src))
 await mkdir(stage)
 for(const s of roster){
  const dest=join(stage,s.p);await mkdir(dirname(dest),{recursive:true});await copyFile(s.path,dest);if(!windowsPluginStage)await chmod(dest,s.mode)
  await assertExactFile(stage,s.p,s,{checkPosixMode:!windowsPluginStage})
 }
 assert.deepEqual(await listMembers(stage),roster.map(x=>x.p).sort(),'Common native stage roster differs from declared source')
 for(const base of [join(host,'node_modules'),join(host,'apps/cli/node_modules')])await linkSharedPackage(stage,join(base,DOCUMENT_PROCESSING_NAME))
 const cliPath=await physicalFile(host,'apps/cli/package.json'),cli=JSON.parse(await readFile(cliPath,'utf8'))
 assert.equal(cli.name,'@pair/agent-runtime');assert(cli.dependencies?.[DOCUMENT_PROCESSING_NAME]===undefined||cli.dependencies[DOCUMENT_PROCESSING_NAME]===pkg.version,'Common native CLI dependency conflict')
 cli.dependencies={...cli.dependencies,[DOCUMENT_PROCESSING_NAME]:pkg.version};await writeFile(cliPath,JSON.stringify(cli,null,2)+'\n')
 return verifyDocumentProcessingPlugin({source,upstream})
}
