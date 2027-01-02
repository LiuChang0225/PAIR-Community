/** Maintained DSH-derived MIT native product preset identity source. Never modify vendor. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,realpath,readFile,writeFile} from 'node:fs/promises'
import {dirname,join,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {upstreamLock} from '../../../apps/pair-web/upstream.mjs'

const ownRoot=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const sourcePath='packages/host-integration/product-preset-identity'
const targets=[
 'packages/bundle/web-app/cordis.patch.yml',
 'packages/bundle/web-app/presets/cordis.patch.yml',
 'packages/bundle/web-app/presets/ptc.patch.yml',
 'packages/bundle/web-app/presets/standard.patch.yml',
 'packages/client/ui-agent-preset/src/client/locales.ts',
 'packages/client/ui-agent-preset/src/client/guide-locales.ts',
 'packages/client/ui-entry-customization/src/client/locales.ts',
 'packages/client/ui-plugin-manager/src/client/locales.ts',
 'packages/client/ui-sidebar-documentpreview/src/client/office/locales.ts',
 'packages/context/harness-dev-context/src/index.ts',
]
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const inside=(parent,child)=>{const r=relative(parent,child);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
const digest=/^[a-f0-9]{64}$/
async function physicalDirectory(path){
 const real=await realpath(path),s=await lstat(path)
 assert(s.isDirectory()&&!s.isSymbolicLink()&&samePath(real,path),'Preset identity root is not physical')
 return real
}
async function physicalFile(path){
 const s=await lstat(path)
 assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&samePath(await realpath(path),path),'Preset identity source is not physical')
 return readFile(path)
}

/** Validate the maintained cohort and remaining mixed patch as separate physical source authorities. */
export async function readProductPresetIdentitySources(sourceRoot=ownRoot){
 const root=await physicalDirectory(sourceRoot),directory=join(root,sourcePath)
 await physicalDirectory(directory)
 assert.equal(sha(await physicalFile(join(directory,'UPSTREAM-LICENSE.txt'))),sha(await physicalFile(join(root,'vendor/dsh/LICENSE'))),'Preset identity MIT source notice mismatch')
 const lockBytes=await physicalFile(join(directory,'source-lock.json')),lock=JSON.parse(lockBytes)
 assert.equal(lock.schema,1);assert.equal(lock.upstreamCommit,upstreamLock.commit);assert.equal(lock.upstreamTree,upstreamLock.tree)
 assert([lock.historicalPatchSha256,lock.historicalLockSha256,lock.previousRemainingPatchSha256,lock.previousRemainingLockSha256].every(value=>digest.test(value)),'Invalid historic adapter identity')
 const residual='patches/dsh/native-ui-and-presets'
 assert.equal(sha(await physicalFile(join(root,residual+'.patch'))),lock.remainingPatchSha256,'Remaining native patch differs from identity source lock')
 const residualBytes=await physicalFile(join(root,residual+'.lock.json'))
 assert.equal(sha(residualBytes),lock.remainingLockSha256,'Remaining native lock differs from identity source lock')
 const residualLock=JSON.parse(residualBytes)
 assert.equal(Object.keys(residualLock).length,20)
 assert(targets.every(target=>!Object.hasOwn(residualLock,target)),'Preset identity overlaps remaining native patch')
 assert.deepEqual(Object.keys(lock.files),targets)
 const rows=[]
 for(const target of targets){
  const row=lock.files[target],source='src/'+target
  assert.equal(row.source,source)
  assert(digest.test(row.upstreamBefore)&&digest.test(row.sha256)&&row.upstreamBefore!==row.sha256,'Invalid Preset identity source lock')
  assert.equal(sha(await physicalFile(join(root,'vendor/dsh',target))),row.upstreamBefore,'Immutable DSH preset identity baseline mismatch')
  const body=await physicalFile(join(directory,source))
  assert.equal(sha(body),row.sha256,'PAIR Preset identity source pin mismatch')
  rows.push({target,body,before:row.upstreamBefore,expected:row.sha256})
 }
 return {root,lock,lockBytes,rows}
}

export async function applyProductPresetIdentitySources(upstream,{sourceRoot=ownRoot}={}){
 const stage=await physicalDirectory(upstream),source=await readProductPresetIdentitySources(sourceRoot)
 assert(!inside(stage,source.root)&&!inside(join(source.root,'vendor'),stage)&&!inside(join(source.root,sourcePath),stage)&&
        !inside(stage,ownRoot)&&!inside(join(ownRoot,'vendor'),stage)&&!inside(join(ownRoot,sourcePath),stage),
   'Preset identity requires a separate physical build tree')
 const plans=[]
 for(const row of source.rows){
  const dest=join(stage,row.target)
  await physicalDirectory(dirname(dest))
  const observed=sha(await physicalFile(dest))
  plans.push({...row,dest,observed})
 }
 // The native profiles, localized preset copy and prompt context are a
 // single cohort. Drift or partial application is rejected before mutation.
 const pristine=plans.every(row=>row.observed===row.before)
 assert(pristine||plans.every(row=>row.observed===row.expected),'Preset identity source differs from locked input')
 if(pristine)for(const row of plans)await writeFile(row.dest,row.body)
 for(const row of plans)assert.equal(sha(await physicalFile(row.dest)),row.expected,'Preset identity source failed to land')
 return {changed:pristine,files:plans.length}
}
