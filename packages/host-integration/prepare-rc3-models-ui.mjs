// Canonical RC3 source-only helper. This is deliberately not a switch to RC3
// in the RC2 product launcher: the new host package, native resolver and
// release provenance must be integrated and qualified together first.
import {readFileSync, lstatSync, realpathSync, existsSync} from 'node:fs'
import {join, dirname, resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const here=fileURLToPath(new URL('./',import.meta.url))
const provider=resolve(here,'../../plugins/llm-provider')
const settings=join(provider,'integrations/primary-settings')
const shared=join(provider,'integrations/azure-shared-flow')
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
export const rc3ModelUIHashes=Object.freeze({...mid,...Object.fromEntries(Object.entries(azure.files).map(([n,v])=>[n,v.outputSha256]))})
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
export function prepareRc3ModelsUI({upstream,check=false}){
 const {root,dir}=sourceLocation(upstream)
 const actual=physicalDigests(dir)
 if(equal(actual,rc3ModelUIHashes))return {phase:'final',files:rc3ModelUIHashes,changed:false}
 if(!equal(actual,stock)&&!equal(actual,mid))throw Error('Unknown or mixed Models UI input; no changes')
 if(equal(actual,stock)){
  patch(settings,root,'--check')
  if(check)return {phase:'rc2',files:stock,changed:false,next:'V4 then shared Azure; use a dedicated disposable source workspace'}
  patch(settings,root,'--apply')
  if(!equal(physicalDigests(dir),mid))throw Error('V4 post-apply source mismatch')
 }
 patch(shared,root,'--check')
 if(check)return {phase:'v4',files:mid,changed:false,next:'shared Azure'}
 patch(shared,root,'--apply')
 if(!equal(physicalDigests(dir),rc3ModelUIHashes))throw Error('Final Models UI roster mismatch')
 return {phase:'final',files:rc3ModelUIHashes,changed:true}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [verb,upstream,...rest]=process.argv.slice(2)
 if(!upstream||rest.length||!['--check','--apply'].includes(verb))throw Error('Usage: node prepare-rc3-models-ui.mjs --check|--apply DSH_COMPOSED_SOURCE_WORKSPACE')
 console.log(JSON.stringify(prepareRc3ModelsUI({upstream,check:verb==='--check'}),null,2))
}
