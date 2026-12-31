/** Maintained DSH-derived MIT native product sidebar brand source. Never modify vendor. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,realpath,readFile,writeFile} from 'node:fs/promises'
import {dirname,join,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {upstreamLock} from '../../../apps/pair-web/upstream.mjs'

const ownRoot=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const sourcePath='packages/host-integration/product-sidebar-brand'
const targets=[
 'packages/client/ui-sidebar/src/client/SidebarRoot.tsx',
 'packages/client/ui-sidebar/src/client/contract/slots.ts',
 'packages/client/ui-sidebar/src/client/index.ts',
]
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const inside=(parent,child)=>{const r=relative(parent,child);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
const digest=/^[a-f0-9]{64}$/
async function physicalDirectory(path){
 const real=await realpath(path),s=await lstat(path)
 assert(s.isDirectory()&&!s.isSymbolicLink()&&samePath(real,path),'Sidebar brand root is not physical')
 return real
}
async function physicalFile(path){
 const s=await lstat(path)
 assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&samePath(await realpath(path),path),'Sidebar brand source is not physical')
 return readFile(path)
}

/** Validate the maintained cohort and remaining mixed patch as separate physical source authorities. */
export async function readProductSidebarBrandSources(sourceRoot=ownRoot){
 const root=await physicalDirectory(sourceRoot),directory=join(root,sourcePath)
 await physicalDirectory(directory)
 assert.equal(sha(await physicalFile(join(directory,'UPSTREAM-LICENSE.txt'))),sha(await physicalFile(join(root,'vendor/dsh/LICENSE'))),'Sidebar brand MIT source notice mismatch')
 const lockBytes=await physicalFile(join(directory,'source-lock.json')),lock=JSON.parse(lockBytes)
 assert.equal(lock.schema,1);assert.equal(lock.upstreamCommit,upstreamLock.commit);assert.equal(lock.upstreamTree,upstreamLock.tree)
 assert([lock.historicalPatchSha256,lock.historicalLockSha256,lock.previousRemainingPatchSha256,lock.previousRemainingLockSha256].every(value=>digest.test(value)),'Invalid historic adapter identity')
 const preset=JSON.parse(await physicalFile(join(root,'packages/host-integration/product-preset-identity/source-lock.json')))
 const status=JSON.parse(await physicalFile(join(root,'packages/host-integration/product-chat-status/source-lock.json')))
 assert.equal(lock.historicalPatchSha256,status.previousRemainingPatchSha256)
 assert.equal(lock.historicalLockSha256,status.previousRemainingLockSha256)
 assert.equal(lock.remainingPatchSha256,status.remainingPatchSha256)
 assert.equal(lock.remainingLockSha256,status.remainingLockSha256)
 assert(targets.every(target=>!Object.hasOwn(status.files,target)),'Sidebar brand overlaps direct chat status')
 assert.equal(lock.remainingPatchSha256,preset.remainingPatchSha256)
 assert.equal(lock.remainingLockSha256,preset.remainingLockSha256)
 assert(targets.every(target=>!Object.hasOwn(preset.files,target)),'Sidebar brand overlaps direct preset identity')
 const residual='patches/dsh/native-ui-and-presets'
 assert.equal(sha(await physicalFile(join(root,residual+'.patch'))),lock.remainingPatchSha256,'Remaining native patch differs from identity source lock')
 const residualBytes=await physicalFile(join(root,residual+'.lock.json'))
 assert.equal(sha(residualBytes),lock.remainingLockSha256,'Remaining native lock differs from identity source lock')
 const residualLock=JSON.parse(residualBytes)
 assert.equal(Object.keys(residualLock).length,20)
 assert(targets.every(target=>!Object.hasOwn(residualLock,target)),'Sidebar brand overlaps remaining native patch')
 assert.deepEqual(Object.keys(lock.files),targets)
 const rows=[]
 for(const target of targets){
  const row=lock.files[target],source='src/'+target
  assert.equal(row.source,source)
  assert(digest.test(row.upstreamBefore)&&digest.test(row.sha256)&&row.upstreamBefore!==row.sha256,'Invalid Sidebar brand source lock')
  assert.equal(sha(await physicalFile(join(root,'vendor/dsh',target))),row.upstreamBefore,'Immutable DSH sidebar brand baseline mismatch')
  const body=await physicalFile(join(directory,source))
  assert.equal(sha(body),row.sha256,'PAIR Sidebar brand source pin mismatch')
  rows.push({target,body,before:row.upstreamBefore,expected:row.sha256})
 }
 return {root,lock,lockBytes,rows}
}

export async function applyProductSidebarBrandSources(upstream,{sourceRoot=ownRoot}={}){
 const stage=await physicalDirectory(upstream),source=await readProductSidebarBrandSources(sourceRoot)
 assert(!inside(stage,source.root)&&!inside(join(source.root,'vendor'),stage)&&!inside(join(source.root,sourcePath),stage)&&
        !inside(stage,ownRoot)&&!inside(join(ownRoot,'vendor'),stage)&&!inside(join(ownRoot,sourcePath),stage),
   'Sidebar brand requires a separate physical build tree')
 const plans=[]
 for(const row of source.rows){
  const dest=join(stage,row.target)
  await physicalDirectory(dirname(dest))
  const observed=sha(await physicalFile(dest))
  plans.push({...row,dest,observed})
 }
 // The native sidebar seat render, slot type and runtime registration are a
 // single cohort. Drift or partial application is rejected before mutation.
 const pristine=plans.every(row=>row.observed===row.before)
 assert(pristine||plans.every(row=>row.observed===row.expected),'Sidebar brand source differs from locked input')
 if(pristine)for(const row of plans)await writeFile(row.dest,row.body)
 for(const row of plans)assert.equal(sha(await physicalFile(row.dest)),row.expected,'Sidebar brand source failed to land')
 return {changed:pristine,files:plans.length}
}
