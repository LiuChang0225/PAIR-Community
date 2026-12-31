/** PAIR-maintained DSH-derived workspace picker source; target is the verified DSH build tree, never vendor. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, realpath, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { upstreamLock } from '../../../apps/pair-web/upstream.mjs'

const sourceDirectory=await realpath(fileURLToPath(new URL('.',import.meta.url)))
const root=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const targetDirectory='packages/client/ui-workspace'
const files=["src/client/WorkspacePicker.tsx", "src/client/WorkspacePicker.module.css", "src/client/index.ts", "src/client/locales.ts", "src/client/rows/WorkspaceBrowser.tsx", "src/client/contract/slots.ts", "tests/workspace-picker.client.spec.tsx", "tests/workspace-picker-factory.client.spec.tsx"]
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const inside=(parent,child)=>{const r=relative(parent,child);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
async function physicalFile(path){
 const stat=await lstat(path)
 assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&samePath(await realpath(path),path),'Workspace picker source is not physical')
 return readFile(path)
}

export async function applyWorkspacePickerSources(upstream){
 const stage=await realpath(upstream)
 assert(samePath(stage,upstream)&&!inside(stage,root)&&!inside(join(root,'vendor'),stage)&&!inside(sourceDirectory,stage),'Workspace picker requires a separate physical build tree')
 const lock=JSON.parse(await physicalFile(join(sourceDirectory,'source-lock.json')))
 assert.equal(lock.schema,1);assert.equal(lock.upstreamCommit,upstreamLock.commit);assert.equal(lock.upstreamTree,upstreamLock.tree)
 const targets=files.map(name=>targetDirectory+'/'+name)
 assert.deepEqual(Object.keys(lock.files),targets)
 const plans=[]
 for(const [i,target] of targets.entries()){
  const row=lock.files[target],name=files[i]
  assert.equal(row.source,name);assert.match(row.upstreamBefore,/^[a-f0-9]{64}$/);assert.match(row.sha256,/^[a-f0-9]{64}$/)
  assert.equal(sha(await physicalFile(join(root,'vendor/dsh',target))),row.upstreamBefore,'Immutable DSH picker baseline mismatch')
  const body=await physicalFile(join(sourceDirectory,name))
  assert.equal(sha(body),row.sha256,'PAIR workspace picker source pin mismatch')
  const dest=join(stage,target)
  assert(samePath(await realpath(dirname(dest)),dirname(dest)),'Workspace picker target parent must be physical')
  let observed=null
  try{observed=sha(await physicalFile(dest))}catch(error){if(error.code!=='ENOENT')throw error}
  plans.push({dest,body,expected:row.sha256,before:row.upstreamBefore,observed})
 }
 // All eight source and regression files form one reviewed cohort. Unknown or mixed inputs are refused before writing.
 const pristine=plans.every(row=>row.observed===row.before)
 assert(pristine||plans.every(row=>row.observed===row.expected),'Workspace picker source differs from locked input')
 if(pristine)for(const row of plans)await writeFile(row.dest,row.body)
 for(const row of plans)assert.equal(sha(await physicalFile(row.dest)),row.expected,'Workspace picker source failed to land')
 return {changed:pristine,files:plans.length}
}
