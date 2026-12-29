// Second-phase canonical PAIR native source composition, after the pinned
// V4 presentation delta. Never targets a packaged app or installation.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import {composeDshAzureSetupOperations} from '../../src/dsh-native-models-editor.mjs'
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,'../..')
const [flag,input,mode,...extra]=process.argv.slice(2)
if(flag!=='--source'||!input||!['--check','--apply'].includes(mode)||extra.length)throw Error('Usage: node apply.mjs --source <V4 composed SDK source worktree> --check|--apply')
const root=fs.realpathSync(input),dir=path.join(root,'packages/client/ui-settings-models/src/client')
for(const d of [root,path.dirname(root),path.dirname(path.dirname(root))])for(const name of ['carrier.json','runtime.manifest.json','runtime-manifest.json'])if(fs.existsSync(path.join(d,name)))throw Error('Not a development source worktree')
if(!fs.existsSync(path.join(root,'pnpm-workspace.yaml'))||!fs.existsSync(path.join(root,'.git'))||!fs.existsSync(path.join(root,'apps/cli/src/args.ts')))throw Error('Expected composed V4 SDK source')
if(fs.realpathSync(dir)!==dir)throw Error('Unsafe source directory')
const hash=b=>createHash('sha256').update(b).digest('hex'),lock=JSON.parse(fs.readFileSync(path.join(here,'source-lock.json'),'utf8'))
if(hash(fs.readFileSync(path.join(repo,'integrations/primary-settings/source-lock.json')))!==lock.v4SourceLockSha256)throw Error('V4 source lock mismatch')
const patch=fs.readFileSync(path.join(here,'azure-shared-native.patch'))
if(hash(patch)!==lock.patchSha256)throw Error('Patch integrity mismatch')
const entries=Object.entries(lock.files).map(([name,info])=>{
 if(!/^[\w.-]+$/.test(name))throw Error('Unsafe source name')
 const file=path.join(dir,name),exists=fs.existsSync(file)
 if(exists&&(!fs.lstatSync(file).isFile()||fs.realpathSync(file)!==file))throw Error('Unsafe source file '+name)
 const old=exists?fs.readFileSync(file):undefined,actual=old?hash(old):null
 const copyPath=info.copyFrom?fs.realpathSync(path.resolve(repo,info.copyFrom)):undefined
 if(copyPath&&!copyPath.startsWith(repo+path.sep))throw Error('Unsafe copy path '+name)
 const bytes=copyPath?fs.readFileSync(copyPath):undefined
 if(bytes&&hash(bytes)!==info.outputSha256)throw Error('Input UI source drift '+name)
 return {name,file,old,actual,bytes,...info}
})
if(entries.every(e=>e.actual===e.outputSha256)){console.log('Already applied; output hashes verified.');process.exit(0)}
for(const e of entries){
 // Declarations may be missing in SDK layouts using generated types.
 if(e.actual!==(e.inputSha256??null)&&!(e.allowAbsent===true&&e.actual===null))throw Error('Pinned V4 baseline mismatch '+e.name+'; nothing changed')
}
const op=entries.find(e=>e.name==='operations.ts')
if(!op?.old||hash(composeDshAzureSetupOperations(op.old.toString()))!==op.outputSha256)throw Error('Operation composer mismatch')
const git=args=>{const result=spawnSync('git',['-c','core.autocrlf=false','-c','core.eol=lf','apply','--no-index','--whitespace=error',...args,'-'],{cwd:root,input:patch,encoding:'utf8'});if(result.status!==0)throw Error('Source delta rejected: '+result.stderr.slice(0,400))}
git(['--check'])
if(mode==='--check'){console.log('V4 source, patch and copies verified; no files changed.');process.exit(0)}
try{
 git([])
 for(const e of entries.filter(x=>x.bytes)){
   const temp=path.join(dir,'.azure-setup-'+randomUUID())
   try{fs.writeFileSync(temp,e.bytes,{flag:'wx'});fs.renameSync(temp,e.file)}finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
 }
 for(const e of entries)if(hash(fs.readFileSync(e.file))!==e.outputSha256)throw Error('Post-apply mismatch '+e.name)
}catch(error){for(const e of entries){if(e.old)fs.writeFileSync(e.file,e.old);else if(fs.existsSync(e.file))fs.unlinkSync(e.file)}throw error}
console.log('Native Azure shared-flow source applied and verified; rebuild normal Host candidate.')
