// Canonical RC3 source-only helper. This is deliberately not a switch to RC3
// in the RC2 product launcher: the new host package, native resolver and
// release provenance must be integrated and qualified together first.
import {readFileSync, lstatSync, realpathSync, existsSync,writeFileSync} from 'node:fs'
import {join, dirname, resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const here=fileURLToPath(new URL('./',import.meta.url))
const provider=resolve(here,'../../plugins/llm-provider')
const settings=join(provider,'integrations/primary-settings')
const shared=join(provider,'integrations/azure-shared-flow')
const auth=join(provider,'integrations/azure-auth-170')
const hash=b=>createHash('sha256').update(b).digest('hex')
const readJSON=p=>JSON.parse(readFileSync(p,'utf8'))
const base=readJSON(join(here,'models-ui/outputs.json'))
const v4=readJSON(join(settings,'source-lock.json'))
const azure=readJSON(join(shared,'source-lock.json'))
const stock={...base}
for(const [n,v] of Object.entries(v4.files)){
 if(Object.hasOwn(stock,n)&&stock[n]!==v.inputSha256) throw Error('RC2/V4 locked input mismatch '+n)
 stock[n]=v.inputSha256
}
const mid={...stock,...Object.fromEntries(Object.entries(v4.files).map(([n,v])=>[n,v.outputSha256]))}
for(const [n,v] of Object.entries(azure.files)){
 if(Object.hasOwn(mid,n)&&mid[n]!==v.inputSha256)throw Error('V4/Azure locked input mismatch '+n)
 if(!Object.hasOwn(mid,n)) {stock[n]=null;mid[n]=null}
}
const sharedFinal={...mid,...Object.fromEntries(Object.entries(azure.files).map(([n,v])=>[n,v.outputSha256]))}
const authLock=readJSON(join(auth,'source-lock.json'))
for(const [name,value] of Object.entries(authLock.files)){
 if(sharedFinal[name]!==value.inputSha256)throw Error('Azure auth UI locked input mismatch '+name)
}
export const rc3ModelUIHashes=Object.freeze({...sharedFinal,...Object.fromEntries(Object.entries(authLock.files).map(([name,value])=>[name,value.outputSha256]))})
function sourceLocation(upstream){
 const root=realpathSync(resolve(upstream))
 for(const location of [root,dirname(root),dirname(dirname(root))]){
  for(const file of ['carrier.json','runtime.manifest.json','runtime-manifest.json','pair-runtime-prototype.json']) if(existsSync(join(location,file)))throw Error('Installed or sealed runtime is not a source workspace')
 }
 if(!existsSync(join(root,'pnpm-workspace.yaml'))||!existsSync(join(root,'.git'))||!existsSync(join(root,'apps/cli/src/args.ts'))) throw Error('Expected exact DSH source workspace')
 const dir=join(root,'packages/client/ui-settings-models/src/client')
 if(realpathSync(dir)!==dir) throw Error('Unsafe Models source path')
 return {root,dir}
}
const physicalDigests=dir=>Object.fromEntries(Object.keys(rc3ModelUIHashes).map(name=>{
 if(!/^[\w.-]+$/.test(name))throw Error('Unsafe source lock member')
 const p=join(dir,name)
 let meta;try{meta=lstatSync(p)}catch(e){if(e.code==='ENOENT')return [name,null];throw e}
 if(!meta.isFile()||meta.isSymbolicLink()||realpathSync(p)!==p)throw Error('Unsafe source member '+name)
 return [name,hash(readFileSync(p))]
}))
const equal=(a,b)=>Object.keys(rc3ModelUIHashes).every(k=>a[k]===b[k])
const patch=(entry,root,mode)=>execFileSync(process.execPath,[join(entry,'apply.mjs'),'--source',root,mode],{encoding:'utf8',maxBuffer:1024*1024})
function prepareAuthUI({root,dir,check}){
 const files=Object.entries(authLock.files).map(([name,value])=>{
  const path=join(dir,name),old=readFileSync(path)
  if(hash(old)!==value.inputSha256)throw Error('Unexpected Azure auth UI input '+name)
  const copy=value.copyFrom?readFileSync(join(provider,value.copyFrom)):undefined
  if(copy&&hash(copy)!==value.outputSha256)throw Error('Pinned Provider wire mismatch')
  return {name,value,path,old,copy}
 })
 const bytes=readFileSync(join(auth,'canonical-ui.patch'))
 if(hash(bytes)!==authLock.patchSha256)throw Error('Azure auth UI patch mismatch')
 const apply=args=>execFileSync('git',['-c','core.autocrlf=false','-c','core.eol=lf','apply','--no-index','--whitespace=error',...args,'-'],{cwd:root,input:bytes,encoding:'utf8',maxBuffer:1024*1024})
 apply(['--check'])
 if(check)return
 try{
  apply([])
  for(const file of files)if(file.copy)writeFileSync(file.path,file.copy)
  for(const file of files)if(hash(readFileSync(file.path))!==file.value.outputSha256)throw Error('Azure auth UI output mismatch '+file.name)
 }catch(error){for(const file of files)writeFileSync(file.path,file.old);throw error}
}
export function prepareRc3ModelsUI({upstream,check=false}){
 const {root,dir}=sourceLocation(upstream)
 const actual=physicalDigests(dir)
 if(equal(actual,rc3ModelUIHashes))return {phase:'final',files:rc3ModelUIHashes,changed:false}
 if(!equal(actual,stock)&&!equal(actual,mid)&&!equal(actual,sharedFinal))throw Error('Unknown or mixed Models UI input; no changes')
 if(equal(actual,stock)){
  patch(settings,root,'--check')
  if(check)return {phase:'rc2',files:stock,changed:false,next:'V4 then shared Azure then canonical auth; use a dedicated disposable source workspace'}
  patch(settings,root,'--apply')
  if(!equal(physicalDigests(dir),mid))throw Error('V4 post-apply source mismatch')
 }
 if(equal(physicalDigests(dir),mid)){
  patch(shared,root,'--check')
  if(check)return {phase:'v4',files:mid,changed:false,next:'shared Azure then canonical auth'}
  patch(shared,root,'--apply')
 }
 if(!equal(physicalDigests(dir),sharedFinal))throw Error('Shared Azure Models UI roster mismatch')
 prepareAuthUI({root,dir,check})
 if(check)return {phase:'shared-azure',files:sharedFinal,changed:false,next:'canonical auth'}
 if(!equal(physicalDigests(dir),rc3ModelUIHashes))throw Error('Final Models UI roster mismatch')
 return {phase:'final',files:rc3ModelUIHashes,changed:true}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [verb,upstream,...rest]=process.argv.slice(2)
 if(!upstream||rest.length||!['--check','--apply'].includes(verb))throw Error('Usage: node prepare-rc3-models-ui.mjs --check|--apply DSH_COMPOSED_SOURCE_WORKSPACE')
 console.log(JSON.stringify(prepareRc3ModelsUI({upstream,check:verb==='--check'}),null,2))
}
