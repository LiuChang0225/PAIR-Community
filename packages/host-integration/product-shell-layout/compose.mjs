/** Maintained DSH-derived MIT native product shell layout source. Never modify vendor. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,realpath,readFile,writeFile} from 'node:fs/promises'
import {dirname,join,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {upstreamLock} from '../../../apps/pair-web/upstream.mjs'

const ownRoot=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const sourcePath='packages/host-integration/product-shell-layout'
const targets=[
 'packages/client/ui-layout/src/client/AppFrame.tsx',
 'packages/client/ui-layout/src/client/columns.ts',
 'packages/client/ui-layout/src/client/index.ts',
 'packages/client/ui-layout/src/client/stores.ts',
]
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const inside=(parent,child)=>{const r=relative(parent,child);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
const digest=/^[a-f0-9]{64}$/
async function physicalDirectory(path){
 const real=await realpath(path),s=await lstat(path)
 assert(s.isDirectory()&&!s.isSymbolicLink()&&samePath(real,path),'Shell layout root is not physical')
 return real
}
async function physicalFile(path){
 const s=await lstat(path)
 assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&samePath(await realpath(path),path),'Shell layout source is not physical')
 return readFile(path)
}

/** Validate the maintained cohort and remaining mixed patch as separate physical source authorities. */
export async function readProductShellLayoutSources(sourceRoot=ownRoot){
 const root=await physicalDirectory(sourceRoot),directory=join(root,sourcePath)
 await physicalDirectory(directory)
 assert.equal(sha(await physicalFile(join(directory,'UPSTREAM-LICENSE.txt'))),sha(await physicalFile(join(root,'vendor/dsh/LICENSE'))),'Shell layout MIT source notice mismatch')
 const lockBytes=await physicalFile(join(directory,'source-lock.json')),lock=JSON.parse(lockBytes)
 assert.equal(lock.schema,1);assert.equal(lock.upstreamCommit,upstreamLock.commit);assert.equal(lock.upstreamTree,upstreamLock.tree)
 assert(digest.test(lock.historicalPatchSha256)&&digest.test(lock.historicalLockSha256),'Invalid historic adapter identity')
 const preset=JSON.parse(await physicalFile(join(root,'packages/host-integration/product-preset-identity/source-lock.json')))
 const status=JSON.parse(await physicalFile(join(root,'packages/host-integration/product-chat-status/source-lock.json')))
 const sidebar=JSON.parse(await physicalFile(join(root,'packages/host-integration/product-sidebar-brand/source-lock.json')))
 assert.equal(lock.historicalPatchSha256,sidebar.previousRemainingPatchSha256)
 assert.equal(lock.historicalLockSha256,sidebar.previousRemainingLockSha256)
 assert.equal(lock.remainingPatchSha256,sidebar.remainingPatchSha256)
 assert.equal(lock.remainingLockSha256,sidebar.remainingLockSha256)
 assert(targets.every(target=>!Object.hasOwn(sidebar.files,target)),'Shell layout overlaps direct sidebar brand')
 assert.equal(lock.remainingPatchSha256,status.remainingPatchSha256)
 assert.equal(lock.remainingLockSha256,status.remainingLockSha256)
 assert(targets.every(target=>!Object.hasOwn(status.files,target)),'Shell layout overlaps direct chat status')
 assert.equal(lock.remainingPatchSha256,preset.remainingPatchSha256)
 assert.equal(lock.remainingLockSha256,preset.remainingLockSha256)
 assert(targets.every(target=>!Object.hasOwn(preset.files,target)),'Shell layout overlaps direct preset identity')
 const residual='patches/dsh/native-ui-and-presets'
 assert.equal(sha(await physicalFile(join(root,residual+'.patch'))),lock.remainingPatchSha256,'Remaining native patch differs from identity source lock')
 const residualBytes=await physicalFile(join(root,residual+'.lock.json'))
 assert.equal(sha(residualBytes),lock.remainingLockSha256,'Remaining native lock differs from identity source lock')
 const residualLock=JSON.parse(residualBytes)
 assert.equal(Object.keys(residualLock).length,20)
 assert(targets.every(target=>!Object.hasOwn(residualLock,target)),'Shell layout overlaps remaining native patch')
 assert.deepEqual(Object.keys(lock.files),targets)
 const rows=[]
 for(const target of targets){
  const row=lock.files[target],source='src/'+target
  assert.equal(row.source,source)
  assert(digest.test(row.upstreamBefore)&&digest.test(row.sha256)&&row.upstreamBefore!==row.sha256,'Invalid Shell layout source lock')
  assert.equal(sha(await physicalFile(join(root,'vendor/dsh',target))),row.upstreamBefore,'Immutable DSH shell layout baseline mismatch')
  const body=await physicalFile(join(directory,source))
  assert.equal(sha(body),row.sha256,'PAIR Shell layout source pin mismatch')
  rows.push({target,body,before:row.upstreamBefore,expected:row.sha256})
 }
 return {root,lock,lockBytes,rows}
}

export async function applyProductShellLayoutSources(upstream,{sourceRoot=ownRoot}={}){
 const stage=await physicalDirectory(upstream),source=await readProductShellLayoutSources(sourceRoot)
 assert(!inside(stage,source.root)&&!inside(join(source.root,'vendor'),stage)&&!inside(join(source.root,sourcePath),stage)&&
        !inside(stage,ownRoot)&&!inside(join(ownRoot,'vendor'),stage)&&!inside(join(ownRoot,sourcePath),stage),
   'Shell layout requires a separate physical build tree')
 const plans=[]
 for(const row of source.rows){
  const dest=join(stage,row.target)
  await physicalDirectory(dirname(dest))
  const observed=sha(await physicalFile(dest))
  plans.push({...row,dest,observed})
 }
 // The native shell title seat and rightbar preference files are a
 // single cohort. Drift or partial application is rejected before mutation.
 const pristine=plans.every(row=>row.observed===row.before)
 assert(pristine||plans.every(row=>row.observed===row.expected),'Shell layout source differs from locked input')
 if(pristine)for(const row of plans)await writeFile(row.dest,row.body)
 for(const row of plans)assert.equal(sha(await physicalFile(row.dest)),row.expected,'Shell layout source failed to land')
 return {changed:pristine,files:plans.length}
}
