/** Maintained DSH-derived MIT native document renderer source. Never modify vendor. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,realpath,readFile,writeFile} from 'node:fs/promises'
import {dirname,join,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {upstreamLock} from '../../../apps/pair-web/upstream.mjs'

const ownRoot=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const sourcePath='packages/host-integration/pdf-byte-preview'
const targetPrefix='packages/client/ui-sidebar-documentpreview/'
const files=['src/client/index.ts','src/client/pdf/pdf.tsx','src/client/pdf/LazyPdfBody.tsx']
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const inside=(parent,child)=>{const r=relative(parent,child);return !r||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
const digest=/^[a-f0-9]{64}$/
async function physicalDirectory(path){
 const real=await realpath(path),s=await lstat(path)
 assert(s.isDirectory()&&!s.isSymbolicLink()&&samePath(real,path),'PDF byte preview root is not physical')
 return real
}
async function physicalFile(path){
 const s=await lstat(path)
 assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&samePath(await realpath(path),path),'PDF byte preview source is not physical')
 return readFile(path)
}

/** Validate the complete tracked source archive; Mac sealed assembly supplies its explicit source root. */
export async function readPdfBytePreviewSources(sourceRoot=ownRoot){
 const root=await physicalDirectory(sourceRoot),directory=join(root,sourcePath)
 await physicalDirectory(directory)
 assert.equal(sha(await physicalFile(join(directory,'UPSTREAM-LICENSE.txt'))),sha(await physicalFile(join(root,'vendor/dsh/LICENSE'))),'PDF byte preview MIT source notice mismatch')
 const lockBytes=await physicalFile(join(directory,'source-lock.json')),lock=JSON.parse(lockBytes)
 assert.equal(lock.schema,1);assert.equal(lock.upstreamCommit,upstreamLock.commit);assert.equal(lock.upstreamTree,upstreamLock.tree)
 const targets=files.map(name=>targetPrefix+name)
 assert.deepEqual(Object.keys(lock.files),targets)
 const rows=[]
 for(const [i,target] of targets.entries()){
  const row=lock.files[target],source=files[i]
  assert.equal(row.source,source)
  assert(digest.test(row.upstreamBefore)&&digest.test(row.sha256)&&row.upstreamBefore!==row.sha256,'Invalid PDF byte preview source lock')
  assert.equal(sha(await physicalFile(join(root,'vendor/dsh',target))),row.upstreamBefore,'Immutable DSH document baseline mismatch')
  const body=await physicalFile(join(directory,source))
  assert.equal(sha(body),row.sha256,'PAIR PDF byte preview source pin mismatch')
  rows.push({target,body,before:row.upstreamBefore,expected:row.sha256})
 }
 return {root,lock,lockBytes,rows}
}

export async function applyPdfBytePreviewSources(upstream,{sourceRoot=ownRoot}={}){
 const stage=await physicalDirectory(upstream),source=await readPdfBytePreviewSources(sourceRoot)
 assert(!inside(stage,source.root)&&!inside(join(source.root,'vendor'),stage)&&!inside(join(source.root,sourcePath),stage)&&
        !inside(stage,ownRoot)&&!inside(join(ownRoot,'vendor'),stage)&&!inside(join(ownRoot,sourcePath),stage),
   'PDF byte preview requires a separate physical build tree')
 const plans=[]
 for(const row of source.rows){
  const dest=join(stage,row.target)
  await physicalDirectory(dirname(dest))
  const observed=sha(await physicalFile(dest))
  plans.push({...row,dest,observed})
 }
 // The original renderer, shared surface and public capability alias are a
 // single cohort. Drift or partial application is rejected before mutation.
 const pristine=plans.every(row=>row.observed===row.before)
 assert(pristine||plans.every(row=>row.observed===row.expected),'PDF byte preview source differs from locked input')
 if(pristine)for(const row of plans)await writeFile(row.dest,row.body)
 for(const row of plans)assert.equal(sha(await physicalFile(row.dest)),row.expected,'PDF byte preview source failed to land')
 return {changed:pristine,files:plans.length}
}
