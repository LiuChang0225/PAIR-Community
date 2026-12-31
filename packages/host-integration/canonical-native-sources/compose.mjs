/** Direct maintained native product source inputs. The existing upstream
 * build owns compilation; no alternate package resolver or product runtime. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,writeFile,lstat,realpath} from 'node:fs/promises'
import {join,dirname,isAbsolute,relative,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const sha=b=>createHash('sha256').update(b).digest('hex')
const ownPath=p=>typeof p==='string'&&p.length&&!isAbsolute(p)&&!p.includes('\\')&&!p.split('/').some(x=>!x||x==='.'||x==='..')
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const bytes=async p=>{
 try{
  const stat=await lstat(p)
  assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1,'ordinary native source file required')
  assert.equal(await realpath(p),p,'physical native source path required')
  return await readFile(p)
 }catch(e){if(e.code==='ENOENT')return null;throw e}
}
export async function canonicalNativeSourcePlan(){
 const lock=JSON.parse(await readFile(join(root,'packages/host-integration/canonical-native-sources/source-lock.json'),'utf8'))
 assert.equal(lock.schema,1);assert.equal(lock.upstreamRevision,'a27af8b2726eccfcbdbffc1c79b5100248bb81bc')
 const seen=new Set(),plan=[]
 for(const row of lock.files){
  assert(ownPath(row.target)&&(/^(?:packages\/[^/]+\/[^/]+|apps\/cli|vendor\/(?:cordis|loader))\/src\//.test(row.target)||['tsconfig.base.json','packages/core/session-store/tsconfig.json','packages/workspace/workspace/package.json','packages/core/session-store/package.json','packages/api/session-controller/package.json','packages/api/session-controller/tsconfig.host.json','packages/api/session-controller/tsconfig.client.json','packages/client/modules/tsconfig.host.json','packages/api/workspace-files/tsconfig.host.json'].includes(row.target)))
  assert(ownPath(row.source)&&row.source.startsWith('packages/host-integration/'))
  assert(!seen.has(row.target));seen.add(row.target)
  assert(row.before===null||digest(row.before));assert(digest(row.after))
  const input=await bytes(join(root,row.source));assert(input);assert.equal(sha(input),row.after,'maintained source input changed: '+row.source)
  plan.push({...row,input})
 }
 return Object.freeze(plan)
}
export async function applyCanonicalNativeProductSources({upstream}){
 assert(isAbsolute(upstream));assert.equal(await realpath(upstream),upstream)
 const within=relative(root,upstream);assert(within!==''&&(within.startsWith('..'+sep)||isAbsolute(within)),'fresh separate native upstream required')
 const plan=await canonicalNativeSourcePlan()
 let before=0,after=0
 // Verify the complete source set before writing any file; known already
 // composed whole-set is idempotent, mixed/aliased inputs are never patched.
 for(const row of plan){
  const target=join(upstream,row.target),parent=dirname(target)
  assert.equal(await realpath(parent),parent,'ordinary native source parent required')
  const value=await bytes(target),observed=value===null?null:sha(value)
  if(observed===row.after)after++
  else {assert.equal(observed,row.before,'ordinary native source input differs: '+row.target);before++}
 }
 assert(before===0||after===0,'mixed native product source generation')
 if(before)for(const row of plan)await writeFile(join(upstream,row.target),row.input,{flag:row.before===null?'wx':'w'})
 for(const row of plan)assert.equal(sha(await bytes(join(upstream,row.target))),row.after,'native source materialization differs')
 return Object.freeze({sourceFiles:plan.length,applied:before!==0,scope:'canonical-native-source-not-activation'})
}
