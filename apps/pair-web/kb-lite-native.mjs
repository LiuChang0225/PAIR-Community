/** Source staging for the optional PAIR-native knowledge plugin.
 * The original KC distribution is not an npm dependency. Preserve the
 * verified upstream source roster literally, including dot files, and never
 * copy a developer tree / Python cache into a prepared runtime. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,mkdir,readFile,realpath,readdir,writeFile,copyFile,chmod,symlink} from 'node:fs/promises'
import {join,dirname,resolve,relative,isAbsolute,sep,posix} from 'node:path'
import {createRequire} from 'node:module'
import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {WIN_DISTS} from '../../plugins/document-processing/host/windows-runtime-contract.mjs'
import {createSharedDocumentRuntime} from '../../plugins/document-processing/host/runtime-resolver.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const safeRel=p=>typeof p==='string'&&!!p&&!isAbsolute(p)&&!p.includes('\\')&&p.split('/').every(q=>q&&q!=='.'&&q!=='..')
export const KC_REVISION='d79386923d6ada7de9c1deb3a5ae93e5a688bd59'
export const KC_ARCHIVE_SHA='3bcd3d73bf7699832712ed042dec5b02035cd849d2043ad401e8bdb88aeb5d0d'
export const KB_LITE_NAME='@pair/kb-lite'
const winStage=process.platform==='win32'&&process.arch==='x64'
const kcLockSha='ea3dcc0314a4ac96717b54008452b72d5dd78b394b9fa6656f5aa82cb006875a'
const kcTree='97027392376cfc639fc09b6a0ef3d6e7b0e77d05'
const kcWindowsProvenance=Object.freeze({kind:'git-tree-and-physical-bytes/v1',upstreamCommit:KC_REVISION,upstreamTree:kcTree,sourceLockSha256:kcLockSha,rosterSha256:'80478ba7fe165d85a38f4a08d463049f1bd3e9da5e673f13a38c82b369cf5910',fileCount:165})
function reviewedGitModes(root){
 // A Windows NTFS checkout cannot attest Unix execute bits. Verify the
 // canonical declared modes against the committed Git tree at build time
 // instead. This builder-only path is never run by an installed host.
 const tree=spawnSync('git',['-C',root,'rev-parse','HEAD:plugins/kb-lite/vendor/knowledge-compiler'],{encoding:'utf8',timeout:10000,windowsHide:true,shell:false});assert(tree.status===0&&tree.stdout.trim()===kcTree,'Wrong immutable KC Git tree')
 const r=spawnSync('git',['-C',root,'ls-tree','-r','-z','HEAD','--','vendor/knowledge-compiler'],{encoding:'utf8',timeout:10000,maxBuffer:256*1024,windowsHide:true,shell:false})
 assert.equal(r.status,0,'Committed PAIR source required for Windows KC mode provenance')
 const entries=r.stdout.split('\0').filter(Boolean).map(line=>{
   const m=/^(100644|100755) blob [0-9a-f]{40,64}\t(vendor\/knowledge-compiler\/.+)$/.exec(line);assert(m,'Nonregular KC Git tree entry');return [m[2],m[1]]
 })
 const modes=new Map(entries);assert.equal(modes.size,165);return modes
}
const packageJson=async root=>JSON.parse(await readFile(join(root,'package.json'),'utf8'))
async function regularAt(root,rel){
  assert(safeRel(rel),'Unsafe native module path')
  let target=root
  const parts=rel.split('/')
  for(let i=0;i<parts.length;i++){
    target=join(target,parts[i]);const st=await lstat(target)
    assert(!st.isSymbolicLink()&&(i===parts.length-1?st.isFile():st.isDirectory()),'Native module source is not a physical regular file: '+rel)
  }
  return target
}
async function sourceRoster(root){
  const manifest=await packageJson(root)
  assert.equal(manifest.name,KB_LITE_NAME);assert.equal(manifest.private,true)
  assert.equal(manifest.exports['.'],'./host/pair-native-plugin.mjs')
  const lockPath=await regularAt(root,'runtime/kc-original-source-lock.json')
  const lockBytes=await readFile(lockPath);assert.equal(sha(lockBytes),kcLockSha,'Locked KC 1.4.7 source metadata bytes differ')
  const lock=JSON.parse(lockBytes),gitModes=winStage?reviewedGitModes(root):undefined
  assert.equal(lock.version,'1.4.7');assert.equal(lock.commit,KC_REVISION);assert.equal(lock.archiveSha256,KC_ARCHIVE_SHA)
  assert.equal(Object.keys(lock.files).length,165,'KC complete original source roster required')
  if(winStage){const rows=Object.keys(lock.files).sort().map(k=>[k,lock.files[k].bytes,lock.files[k].sha256,lock.files[k].mode]);assert.equal(sha(JSON.stringify(rows)),kcWindowsProvenance.rosterSha256)}
  const files=new Map()
  const add=async(rel,record)=>{
    const path=await regularAt(root,rel),b=await readFile(path),stat=await lstat(path)
    const mode=gitModes&&record?gitModes.get(rel):((stat.mode&0o111)?'100755':'100644')
    const info={sha256:sha(b),bytes:b.length,mode}
    if(record){assert(record.type==='file'&&record.sha256===info.sha256&&record.bytes===info.bytes&&record.mode===info.mode,'KC source pin mismatch: '+rel)}
    files.set(rel,{path,...info})
  }
  for(const rel of [...new Set(['package.json',...manifest.files])]){
    assert(safeRel(rel),'Unsafe native manifest entry')
    // Original source is pinned by its own roster, never a directory glob.
    if(rel==='vendor/knowledge-compiler'||rel.startsWith('vendor/knowledge-compiler/'))continue
    await add(rel)
  }
  for(const [rel,item] of Object.entries(lock.files))await add('vendor/knowledge-compiler/'+rel,item)
  return {manifest,files}
}
async function listFiles(root){
 const out=[]
 async function walk(path,parts=[]){for(const e of await readdir(path,{withFileTypes:true})){if(e.isSymbolicLink())throw Error('unexpected link in Lite component');const sub=[...parts,e.name];if(e.isDirectory())await walk(join(path,e.name),sub);else if(e.isFile())out.push(sub.join('/'));else throw Error('unexpected node in Lite component')}}
 await walk(root);return out.sort()
}
export async function verifyKcLiteNativeStage({sourceRoot,stagedRoot}){
  const source=await realpath(sourceRoot);assert.equal(source,resolve(sourceRoot),'Native Lite source must be physical')
  const stage=await realpath(stagedRoot);assert.equal(stage,resolve(stagedRoot),'Native Lite stage must be physical')
  const {files}=await sourceRoster(source)
  assert.deepEqual(await listFiles(stage),[...files.keys()].sort(),'unexpected or missing native package files')
  let bytes=0
  for(const [rel,s] of files){const b=await readFile(await regularAt(stage,rel));const mode=(await lstat(join(stage,rel))).mode&0o111?'100755':'100644';assert.equal(sha(b),s.sha256,'Native source differs: '+rel);if(!winStage)assert.equal(mode,s.mode,'Native source executable mode differs: '+rel);bytes+=b.length}
  return Object.freeze({component:KB_LITE_NAME,revision:KC_REVISION,files:files.size,bytes,...(winStage?{sourceProvenance:kcWindowsProvenance}:{}),upstreamRoot:join(stage,'vendor/knowledge-compiler'),root:stage})
}
async function linkPackage(from,link){
 await mkdir(dirname(link),{recursive:true})
 if(existsSync(link)){assert.equal(await realpath(link),await realpath(from),'Refusing to replace another native plugin');return}
 await symlink(process.platform==='win32'?from:relative(dirname(link),from),link,process.platform==='win32'?'junction':'dir')
}
export async function stageKcLiteNativePlugin({root,upstream,outDir,expose=true}){
 // Build/stage, not product activation. Native storage and host launch gates remain independent.
 assert(process.platform==='darwin'||winStage,'Unsupported native PAIR KB Lite staging platform')
 const source=join(resolve(root),'plugins','kb-lite'),stage=resolve(outDir??join(upstream,'.pair-plugins','kb-lite'))
 const {files}=await sourceRoster(source)
 // Never erase/rewrite a previously prepared package.
 await mkdir(stage)
 for(const [rel,s] of files){
   const dst=join(stage,rel);await mkdir(dirname(dst),{recursive:true})
   await copyFile(s.path,dst);if(process.platform!=='win32')await chmod(dst,s.mode==='100755'?0o755:0o644)
 }
 const receipt=await verifyKcLiteNativeStage({sourceRoot:source,stagedRoot:stage})
 if(expose){
    for(const base of [join(upstream,'node_modules'),join(upstream,'apps','cli','node_modules')])
      await linkPackage(stage,join(base,KB_LITE_NAME))
    const cliManifestPath=await regularAt(upstream,'apps/cli/package.json'),cliManifest=JSON.parse(await readFile(cliManifestPath,'utf8')),liteManifest=await packageJson(stage)
    assert.equal(cliManifest.name,'@pair/agent-runtime')
    assert.equal(liteManifest.name,KB_LITE_NAME)
    // Installed-scope discovery traverses CLI package dependencies. Aliases
    // alone are insufficient. Both optional source preparation and sealed
    // release composition use this same exact version declaration.
    const prior=cliManifest.dependencies?.[KB_LITE_NAME]
    assert(prior===undefined||prior===liteManifest.version,'Native CLI dependency version conflict')
    if(prior===undefined){cliManifest.dependencies={...cliManifest.dependencies,[KB_LITE_NAME]:liteManifest.version};await writeFile(cliManifestPath,JSON.stringify(cliManifest,null,2)+'\n')}
    const req=createRequire(cliManifestPath)
    assert.equal(await realpath(req.resolve(KB_LITE_NAME)),join(stage,'host','pair-native-plugin.mjs'))
 }
 return receipt
}

/** An explicitly supplied existing interpreter, never a PATH lookup or install.
 * Build metadata stores only this local path, not credentials. */
export async function qualifyKcLitePython({pythonPath,stagedRoot,runtimeRoot,manifestSha256,resolvePrimaryRuntime}){
 if(winStage){
  // The caller must supply the verified PAIR runtime, never system Python.
  const verified=await createSharedDocumentRuntime({runtimeRoot,manifestSha256,resolvePrimaryRuntime}).resolveVerified()
  assert.equal(verified.pythonPath,pythonPath);assert.deepEqual(verified.workspaceDependencies.pythonDistributions,WIN_DISTS)
  const checker='import json,sys,importlib.metadata as m;req=json.loads(sys.argv[1]);print(json.dumps({"version":list(sys.version_info[:3]),"exe":sys.executable,"dependencies":{n:m.version(n) for n in req}}))'
  const run=spawnSync(pythonPath,['-I','-B','-X','utf8','-c',checker,JSON.stringify(Object.keys(WIN_DISTS))],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024,windowsHide:true,shell:false,env:{SystemRoot:process.env.SystemRoot}})
  assert.equal(run.status,0,'Verified Windows KC shared document runtime is unavailable')
  const result=JSON.parse(run.stdout);assert.equal(await realpath(result.exe),pythonPath);assert.equal(result.version.join('.'),verified.pythonVersion);assert.deepEqual(result.dependencies,WIN_DISTS)
  return {path:pythonPath,version:verified.pythonVersion,dependencyCount:Object.keys(WIN_DISTS).length}
 }
 assert.equal(process.platform,'darwin','PAIR KB Lite is not qualified on this platform')
 assert(typeof pythonPath==='string'&&isAbsolute(pythonPath),'Choose an approved absolute Python executable for KC Lite')
 const path=await realpath(pythonPath),st=await lstat(path)
 assert(st.isFile()&&!st.isSymbolicLink(),'Python executable unavailable')
 const req=(await readFile(join(stagedRoot,'runtime/requirements-mac-qualified.txt'),'utf8')).split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'))
 assert(req.every(x=>/^[A-Za-z0-9_-]+==[A-Za-z0-9.]+$/.test(x)),'Invalid qualified Python dependency roster')
 const checker='import json,sys,importlib.metadata as m; req=json.loads(sys.argv[1]); print(json.dumps({"version":list(sys.version_info[:3]),"dependencies":{v.split("==")[0]:m.version(v.split("==")[0]) for v in req}}))'
 const run=spawnSync(pythonPath,['-I','-B','-c',checker,JSON.stringify(req)],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024,env:{PATH:dirname(pythonPath)+':/usr/bin:/bin',LANG:'C.UTF-8',PYTHONDONTWRITEBYTECODE:'1'}})
 assert.equal(run.status,0,'Approved local Python or KC parser dependencies unavailable; no system changes attempted')
 const result=JSON.parse(run.stdout)
 assert(result.version[0]===3&&result.version[1]>=10,'KC requires Python 3.10 or newer')
 for(const row of req){const [name,v]=row.split('==');assert.equal(result.dependencies[name],v,'Local KC dependency does not match qualified closure: '+name)}
 return {path:resolve(pythonPath),version:result.version.join('.'),dependencyCount:req.length}
}
