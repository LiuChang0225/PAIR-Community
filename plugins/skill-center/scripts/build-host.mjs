// Isolated host-only build for changed PAIR Skill Center source. Borrows the
// exact existing approved DSH tsdown preset/dependency closure; no npm install,
// network, mutation of reference upstream, native client rebuild, or release.
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { join, dirname, relative, resolve, isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
const PIN={node:'24.22.3',lock:'88b40220178458517c960c51cecaa731983d906430e1f2ea82c61036cf7425e0',preset:'9f2e41956a302d21caa81fe11bff590f0ab9a69ca18c60c36c061114367fa481'}
const EXTERNAL={'@modelcontextprotocol/server-filesystem':'2026.8.31',react:'19.3.1',clsx:'2.1.1',zod:'4.6.6',execa:'10.0.1'}
const sha=b=>createHash('sha256').update(b).digest('hex')
const json=async p=>JSON.parse(await fs.readFile(p,'utf8'))
const inside=(a,b)=>{const d=relative(a,b);return !d||!isAbsolute(d)&&d!=='..'&&!d.startsWith('../')}
async function dir(path){assert(typeof path==='string'&&isAbsolute(path));const p=await fs.realpath(path);assert.equal(p,resolve(path));assert((await fs.lstat(p)).isDirectory());return p}
async function rows(root){
 const out={}
 async function walk(at,parts=[]){
  for(const e of (await fs.readdir(at,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   if(['.git','node_modules','lib','__pycache__'].includes(e.name))throw Error('Generated/non-source entry in exact Skill Center archive: '+e.name)
   const p=[...parts,e.name],f=join(at,e.name),st=await fs.lstat(f)
   assert(!st.isSymbolicLink(),'Unexpected source alias: '+p.join('/'))
   if(st.isDirectory())await walk(f,p)
   else{assert(st.isFile(),'Unexpected source entry');const b=await fs.readFile(f);out[p.join('/')]={bytes:b.length,sha256:sha(b),mode:st.mode&0o777}}
  }
 }
 await walk(root);return out
}
async function record(path){const st=await fs.lstat(path);assert(st.isFile()&&!st.isSymbolicLink());const b=await fs.readFile(path);return {bytes:b.length,sha256:sha(b),mode:st.mode&0o777}}
export async function buildSkillCenterHost({source,sourceRevision,upstream,out}){
 assert.equal(process.versions.node,PIN.node,'Use exact approved packaged Node')
 assert(/^[a-f0-9]{40}$/.test(sourceRevision),'Exact Git revision required for caller archive')
 const src=await dir(source),up=await dir(upstream),output=resolve(out),parent=await dir(dirname(output))
 assert(!inside(src,output)&&!inside(output,src)&&!inside(up,output)&&!inside(output,up),'Use an independent clean output')
 for(let p=parent;;p=dirname(p)){
  await fs.lstat(join(p,'package.json')).then(()=>{throw Error('Build output must be outside source/npm package scope')},e=>{if(e.code!=='ENOENT')throw e})
  if(dirname(p)===p)break
 }
 await fs.lstat(output).then(()=>{throw Error('Refusing to overwrite previous host build')},e=>{if(e.code!=='ENOENT')throw e})
 const rootPackage=await json(join(up,'package.json')),lock=await fs.readFile(join(up,'pnpm-lock.yaml')),preset=join(up,'packages/client/tsdown.client.ts')
 assert.equal(rootPackage.name,'@deepseek-ai/dsh-root');assert.equal(rootPackage.version,'0.4.0-rc.1')
 assert.equal(sha(lock),PIN.lock);assert.equal(sha(await fs.readFile(preset)),PIN.preset)
 const runner=join(up,'node_modules/tsdown/dist/run.mjs'),ref=join(up,'.pair-plugins','skill-center')
 assert((await fs.stat(runner)).isFile())
 const manifest=await json(join(src,'package.json')),reference=await json(join(ref,'package.json'))
 assert.equal(manifest.name,'@pair/skill-center');assert.equal(reference.name,manifest.name);assert.equal(reference.version,manifest.version)
 // Use the exact dependency declarations of the approved existing component;
 // additions need separately qualified locked dependencies, never on-demand installation.
 for(const key of ['dependencies','peerDependencies','devDependencies'])assert.deepEqual(reference[key]??{},manifest[key]??{})
 const sourceFiles=await rows(src)
 const scratch=await fs.mkdtemp(join(parent,'.pair-skill-center-host-')),work=join(scratch,'source'),home=join(scratch,'home'),temp=join(scratch,'tmp')
 try{
  await fs.cp(src,work,{recursive:true,errorOnExist:true,force:false});await fs.mkdir(home,{mode:0o700});await fs.mkdir(temp,{mode:0o700})
  assert.deepEqual(await rows(work),sourceFiles,'Source archive copy changed')
  const deps={},declared=new Set([...Object.keys(manifest.dependencies??{}),...Object.keys(manifest.peerDependencies??{}),...Object.keys(manifest.devDependencies??{}),...Object.keys(EXTERNAL)])
  for(const name of [...declared].sort()){
    let p
    try{p=await fs.realpath(join(ref,'node_modules',name))}catch(e){
      if(e.code==='ENOENT'&&manifest.devDependencies?.[name]&&!manifest.dependencies?.[name]&&!manifest.peerDependencies?.[name]&&!EXTERNAL[name])continue
      throw e
    }
    assert(inside(up,p),'Reference dependency escapes approved workspace: '+name)
    const m=await json(join(p,'package.json'))
    assert.equal(m.name,name);assert(typeof m.version==='string')
    if(EXTERNAL[name])assert.equal(m.version,EXTERNAL[name],'Locked external version differs: '+name)
    const link=join(work,'node_modules',name);await fs.mkdir(dirname(link),{recursive:true})
    await fs.symlink(p,link,'dir');deps[name]={version:m.version,manifestSha256:sha(await fs.readFile(join(p,'package.json'))),path:relative(up,p)}
  }
  const config=join(scratch,'tsdown.host.mts')
  await fs.writeFile(config,
    'import { clientBundle } from '+JSON.stringify(pathToFileURL(preset).href)+';\n'+
    'import { resolve } from "node:path";\n'+
    'const x = '+JSON.stringify(work)+'; const u = '+JSON.stringify(up)+';\n'+
    'export default () => { const [h]=clientBundle(x,["src/index.ts"])({env:{}}); return [{...h,cwd:x,entry:[resolve(x,"src/index.ts")],target:"node24.22.3",tsconfig:resolve(u,"tsconfig.base.json")}]; };\n',{mode:0o600})
  const r=spawnSync(process.execPath,[runner,'--config',config],{cwd:work,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024,
    env:{PATH:dirname(process.execPath)+':/usr/bin:/bin',HOME:home,TMPDIR:temp,LANG:'en_US.UTF-8',CI:'true',NPM_CONFIG_OFFLINE:'true',
      PAIR_OVERLAY_BUILD_DIR:work,PAIR_OVERLAY_BUILD_UPSTREAM:up,NPM_CONFIG_UPDATE_NOTIFIER:'false'}})
  if(r.status!==0)throw Error('Approved Skill Center host build failed: '+r.stdout?.slice(-1500)+' '+r.stderr?.slice(-1500)+' '+String(r.error??''))
  const host=join(work,'lib','index.js'),hostRecord=await record(host)
  assert.deepEqual(await fs.readdir(join(work,'lib')),['index.js'],'Host-only build emitted unexpected files')
  const bundle=await fs.readFile(host,'utf8')
  assert(bundle.includes('pairDocumentRuntime')&&bundle.includes('load_workspace_dependencies')&&bundle.includes('PAIR 共享文档运行时'),'Missing shared runtime host behavior')
  assert(!bundle.includes(work)||!bundle.includes('import "'+work),'Build cannot import private staging paths')
  // Only the derived host entry + receipt are output. Caller retains original
  // exact source archive and client; nothing from the dependency links is copied.
  const receipt={schema:1,kind:'PAIR-skill-center-host-only',sourceRevision,sourceFiles,host:hostRecord,
    upstream:{node:PIN.node,pnpmLockSha256:PIN.lock,clientPresetSha256:PIN.preset,dependencies:deps},
    referenceClient:{'lib/client.js':await record(join(ref,'lib/client.js')),'lib/client.js.map':await record(join(ref,'lib/client.js.map'))}}
  await fs.mkdir(output,{mode:0o700});await fs.mkdir(join(output,'lib'),{mode:0o700})
  await fs.copyFile(host,join(output,'lib/index.js'),fs.constants.COPYFILE_EXCL)
  assert.deepEqual(await record(join(output,'lib/index.js')),hostRecord)
  await fs.writeFile(join(output,'build-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600})
  return receipt
 }finally{await fs.rm(scratch,{recursive:true,force:true})}
}
if(import.meta.main){
 const {values:v}=parseArgs({options:{source:{type:'string'},'source-revision':{type:'string'},upstream:{type:'string'},out:{type:'string'}}})
 console.log(JSON.stringify(await buildSkillCenterHost({source:v.source,sourceRevision:v['source-revision'],upstream:v.upstream,out:v.out}),null,2))
}
