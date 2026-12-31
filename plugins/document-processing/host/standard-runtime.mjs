// macOS compatibility adapter for two exact locally qualified distributions.
// A thin venv creates one symlink to the host's own executable. Only the two
// Python dependencies newer than stock are supplied. No pip, downloads,
// interpreter copy, PATH/PYTHONPATH mutation, external services or user files.
import * as fs from 'node:fs/promises'
import {constants as C} from 'node:fs'
import {createHash} from 'node:crypto'
import {join,dirname,resolve,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createSharedDocumentRuntime} from './runtime-resolver.mjs'
const run=promisify(execFile), sha=x=>createHash('sha256').update(x).digest('hex')
export const WHEELS_PIN='f91431bc6b9a5ab7646efb047c4e1d7cabaa9595e2aa30c2f94834a17fefcf4c'
const STOCK={json:'806630da4f10214cf50521481f3fefdf0f1c65faa64a1e4dfdb52e58aa84a787',python:'edb598b078729eff948f2edbece38a36a1d3b110dbe5524901944f13ea8a371f',version:'3.12.14',basename:'python3.12'}
const PAIR_MANIFEST='3d5de38c26beee6d20199cac83f02fb54c77fe0ddda094a9c85e4eae31d51b48'
const STOCK_REQUIREMENT='=anchor apple generic and identifier "com.deepseek.dsh" and certificate leaf[subject.OU] = "NAN929V4UM"'
const fail=()=>{throw Error('DOCUMENT_TOOLBOX_RUNTIME_UNAVAILABLE')}
const safeEnv=Object.freeze({PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'})
const compareStable=(a,b)=>['dev','ino','size','ctimeNs','mtimeNs','mode'].every(k=>a[k]===b[k])
const inDir=(root,p)=>{const q=relative(root,p);return q!==''&&!isAbsolute(q)&&q!=='..'&&!q.startsWith('..'+sep)}
async function checkedFile(path,limit,{expected}={}){
 const a=await fs.lstat(path,{bigint:true})
 if(!a.isFile()||a.isSymbolicLink()||a.size>BigInt(limit)||await fs.realpath(path)!==path)fail()
 const fd=await fs.open(path,C.O_RDONLY|(C.O_NOFOLLOW||0))
 try{if(!compareStable(a,await fd.stat({bigint:true})))fail()
  const b=await fd.readFile();if(b.length!==Number(a.size)||!compareStable(a,await fd.stat({bigint:true}))||!compareStable(a,await fs.lstat(path,{bigint:true})))fail()
  if(expected&&sha(b)!==expected)fail();return b
 }finally{await fd.close()}
}
async function physical(path,{privateDir=false}={}){
 if(!isAbsolute(path)||resolve(path)!==path||await fs.realpath(path)!==path)fail()
 const st=await fs.lstat(path);if(!st.isDirectory()||st.isSymbolicLink()||
    (privateDir&&(st.uid!==process.getuid()||(st.mode&0o077)!==0)))fail()
 return path
}
export async function standardPrivateRoot(profile){
 const home=await physical(profile.home),root=join(home,'pair-shared-document-toolbox')
 try{await fs.mkdir(root,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
 return physical(root,{privateDir:true})
}
async function verifyMembers(root){
 const lock=JSON.parse(await checkedFile(join(root,'manifest.json'),128*1024,{expected:WHEELS_PIN}))
 if(lock.schema!==1||lock.platform!=='darwin-arm64'||Object.keys(lock.files).length!==88)fail()
 const seen=new Set()
 async function walk(dir){
  for(const d of await fs.readdir(dir,{withFileTypes:true})){
   const path=join(dir,d.name),rel=relative(root,path)
   if(rel==='manifest.json')continue
   if(d.isSymbolicLink()||!inDir(root,path))fail()
   if(d.isDirectory()){await physical(path);await walk(path);continue}
   const record=lock.files[rel]
   if(!d.isFile()||!record||record.size>2**20||seen.has(rel))fail()
   seen.add(rel);const b=await checkedFile(path,record.size,{expected:record.sha256});if(b.length!==record.size)fail()
  }
 }
 await walk(root);if(seen.size!==Object.keys(lock.files).length)fail()
}
function hostLayout(profile,resourcesPath){
 const anchor=profile?.installAnchor
 if(typeof anchor!=='string'||!isAbsolute(anchor)||resolve(anchor)!==anchor)fail()
 if(typeof resourcesPath==='string'&&anchor.startsWith(join(resourcesPath,'app.asar')+sep)&&resourcesPath.endsWith('/Contents/Resources')){
  return {kind:'stock',root:join(resourcesPath,'runtime/primary-runtime'),app:dirname(dirname(resourcesPath))}
 }
 const suff='/upstream/apps/cli/package.json'
 if(anchor.endsWith(suff))return {kind:'pair',product:anchor.slice(0,-suff.length)}
 fail()
}
export async function createStandardToolboxRuntime({profile,privateRoot,resolvePrimaryRuntime}={}){
 if(process.platform!=='darwin'||process.arch!=='arm64'||typeof resolvePrimaryRuntime!=='function')fail()
 const wheels=await physical(fileURLToPath(new URL('../vendor/standard-runtime',import.meta.url)))
 const place=hostLayout(profile,process.resourcesPath)
 await verifyMembers(wheels)
 let approved,resolveBase,hostPin
 if(place.kind==='stock'){
  await physical(place.root)
  // Only Apple's successfully verified developer-ID application can donate
  // this exact Desktop interpreter; a PATH executable is never considered.
  await run('/usr/bin/codesign',['--verify','--strict','-R'+STOCK_REQUIREMENT,place.app],{env:safeEnv,timeout:45000,maxBuffer:8192})
  const path=join(place.root,'dependencies/python/bin',STOCK.basename)
  hostPin=STOCK.json
  resolveBase=async()=>{
   const bytes=await checkedFile(join(place.root,'runtime.json'),65536,{expected:STOCK.json}),manifest=JSON.parse(bytes)
   const native=await resolvePrimaryRuntime(place.root)
   if(manifest.python!==STOCK.version||await fs.realpath(native.python)!==path)fail()
   await checkedFile(path,20*1024*1024,{expected:STOCK.python})
   return {pythonPath:path,pythonVersion:STOCK.version,base:dirname(dirname(path)),distributions:native.pythonDistributions}
  }
 }else{
  const product=await physical(place.product),nativeRuntime=createSharedDocumentRuntime({runtimeRoot:product,manifestSha256:PAIR_MANIFEST,resolvePrimaryRuntime})
  hostPin=PAIR_MANIFEST
  resolveBase=async()=>{const r=await nativeRuntime.resolveVerified()
   if(r.pythonVersion!=='3.13.2')fail()
   return {pythonPath:r.pythonPath,pythonVersion:r.pythonVersion,base:dirname(dirname(r.pythonPath)),distributions:r.workspaceDependencies.pythonDistributions}
  }
 }
 approved=await resolveBase();const pyMinor=approved.pythonVersion.split('.').slice(0,2).join('.')
 const root=await fs.mkdtemp(join(await physical(privateRoot,{privateDir:true}),'thin-env-'));await fs.chmod(root,0o700)
 const lib=join(root,'lib'),pyLib=join(lib,'python'+pyMinor),site=join(pyLib,'site-packages')
 const bin=join(root,'bin'),python=join(bin,'python'),cfg=join(root,'pyvenv.cfg'),pth=join(site,'pair-document-toolbox.pth')
 const cfgBytes=Buffer.from('home = '+dirname(approved.pythonPath)+'\ninclude-system-site-packages = true\nversion = '+approved.pythonVersion+'\n')
 const paths=[join(wheels,'pypdf'),...(place.kind==='stock'?[join(wheels,'pyyaml-cp312')]:[])]
 if(paths.some(x=>/[\r\n]/.test(x)))fail()
 // The sole executable .pth line is a fixed interpreter setting, never sourced
 // from configuration. It prevents ordinary Agent scripts without -B from
 // creating unsealed .pyc files in the installed wheels. Pin every byte.
 const pthBytes=Buffer.from('import sys; sys.dont_write_bytecode=True\n'+paths.join('\n')+'\n'),dists=Object.freeze({...approved.distributions,pypdf:'7.2.0',PyYAML:'6.0.3'})
 const receipt=sha('pair-shared-toolbox-v2:'+WHEELS_PIN+':'+hostPin)
 let live=true,closing,retired=false
 const rootIdentity=await fs.lstat(root,{bigint:true})
 const originalRoot=async()=>{
  if(await physical(root,{privateDir:true})!==root||dirname(root)!==privateRoot)fail()
  const actual=await fs.lstat(root,{bigint:true})
  if(actual.dev!==rootIdentity.dev||actual.ino!==rootIdentity.ino||actual.birthtimeNs!==rootIdentity.birthtimeNs)fail()
 }
 function dispose({retain=false}={}){
  if(closing)return closing
  live=false
  closing=(async()=>{
   await originalRoot()
   // Native update cannot atomically delete this exact inode by pathname.
   // Keep only the static, verified thin environment inert. Ordinary
   // historical stop cleanup remains outside the update receipt path.
   if(retain){await verifyEnv(true);await originalRoot();retired=true;return}
   await fs.rm(root,{recursive:true,force:true})
  })()
  return closing
 }
 async function confirmRetired(){
  if(!retired||live||!closing)fail()
  await closing;await originalRoot();await verifyEnv(true);await originalRoot()
  return true
 }
 async function checkDir(p,expected){const names=(await fs.readdir(await physical(p,{privateDir:true}))).sort()
   if(names.join('|')!==expected.sort().join('|'))fail()}
 async function verifyEnv(retirement=false){if(!live&&!retirement)fail()
   await checkDir(root,['bin','lib','pyvenv.cfg']);await checkDir(bin,['python']);await checkDir(lib,['python'+pyMinor]);await checkDir(pyLib,['site-packages']);await checkDir(site,['pair-document-toolbox.pth'])
   if(!(await fs.lstat(python)).isSymbolicLink()||await fs.readlink(python)!==approved.pythonPath||await fs.realpath(python)!==approved.pythonPath)fail()
   if(!(await checkedFile(cfg,4096)).equals(cfgBytes)||!(await checkedFile(pth,8192)).equals(pthBytes))fail()
 }
 try{
  for(const d of [bin,lib,pyLib,site])await fs.mkdir(d,{mode:0o700})
  await fs.writeFile(cfg,cfgBytes,{flag:'wx',mode:0o600});await fs.writeFile(pth,pthBytes,{flag:'wx',mode:0o600});await fs.symlink(approved.pythonPath,python)
  await verifyEnv();await verifyMembers(wheels)
  // Startup is discovery, not extraction: importing every PDF implementation on
  // cold APFS can exceed 20s. Check the exact interpreter, module origins,
  // versions and verified files; normal reads still execute the real libraries.
  const check='import json,sys,importlib.metadata as m,importlib.util as u;print(json.dumps([sys.prefix,sys.base_prefix,sys.version.split()[0],u.find_spec("yaml").origin,u.find_spec("pypdf").origin,{n:m.version(n) for n in ("PyYAML","pypdf","python-docx","python-pptx","openpyxl")},sys.dont_write_bytecode]))'
  const {stdout}=await run(python,['-I','-B','-c',check],{env:safeEnv,timeout:60000,maxBuffer:8192,cwd:root})
  const [vroot,vbase,version,yaml,pdf,actual,noBytecode]=JSON.parse(stdout)
  if(await fs.realpath(vroot)!==root||await fs.realpath(vbase)!==approved.base||version!==approved.pythonVersion||
   !inDir(paths[0],await fs.realpath(pdf))||!inDir(place.kind==='stock'?paths[1]:approved.base,await fs.realpath(yaml))||
   Object.keys(actual).some(k=>actual[k]!==dists[k])||noBytecode!==true)fail()
  const workspaceDependencies=Object.freeze({python,pythonPackages:site,pythonDistributions:dists})
  const value=Object.freeze({root,pythonPath:python,pythonVersion:version,manifestSha256:receipt,workspaceDependencies})
  const resolveVerified=async()=>{await verifyEnv();if((await resolveBase()).pythonPath!==approved.pythonPath)fail();await verifyMembers(wheels);await verifyEnv();return value}
  return Object.freeze({resolveVerified,resolve:async()=>(await resolveVerified()).workspaceDependencies,dispose,confirmRetired})
 }catch(err){await dispose();throw err}
}
