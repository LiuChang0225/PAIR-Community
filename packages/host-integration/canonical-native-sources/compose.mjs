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
  assert(ownPath(row.target)&&(/^(?:packages\/[^/]+\/[^/]+|apps\/cli|vendor\/(?:cordis|loader))\/src\//.test(row.target)||['tsconfig.base.json','packages/core/session-store/tsconfig.json','packages/workspace/workspace/package.json','packages/core/session-store/package.json','packages/api/session-controller/package.json','packages/api/session-controller/tsconfig.host.json','packages/api/session-controller/tsconfig.client.json','packages/client/modules/tsconfig.host.json','packages/api/workspace-files/tsconfig.host.json','packages/api/remote-access/tsconfig.host.json','packages/client/file-upload/tsconfig.host.json','packages/api/job-controller/tsconfig.host.json','packages/api/terminal-controller/tsconfig.host.json','packages/client/hmr/tsconfig.host.json','packages/client/ui-connector-account/tsconfig.host.json','packages/client/ui-session-status/tsconfig.host.json','packages/interaction/action-cards/tsconfig.json','packages/extensions/plugin-recommendations/tsconfig.json','packages/client/ui-conversation/package.json','packages/client/ui-settings-models/tests/apply.client.spec.ts','packages/client/tsdown.client.ts','packages/guard/repeat-tool-reminder/package.json'].includes(row.target)))
  assert(ownPath(row.source)&&row.source.startsWith('packages/host-integration/'))
  assert(!seen.has(row.target));seen.add(row.target)
  assert(row.before===null||digest(row.before));assert(digest(row.after))
  const input=await bytes(join(root,row.source));assert(input);assert.equal(sha(input),row.after,'maintained source input changed: '+row.source)
  plan.push({...row,input})
 }
 return Object.freeze(plan)
}
/** The canonical compiler extends the reviewed original preset by one
 * opt-in portable namespace hook. Legacy builds retain the original pin. */
export async function verifyCanonicalNativeClientPreset({upstream}){
 const target='packages/client/tsdown.client.ts'
 const row=(await canonicalNativeSourcePlan()).find(row=>row.target===target)
 assert(row&&row.before===sha(await bytes(join(root,'vendor/dsh',target))),'original native client preset differs')
 assert.deepEqual(await bytes(join(upstream,target)),row.input,'canonical native client preset differs')
 return Object.freeze({originalSha256:row.before,canonicalSha256:row.after})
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

// The original upstream lock is never changed in source control. The current
// canonical workspace has exactly four local source-owner importer edges;
// reproduce only those entries, retaining every original registry resolution,
// integrity and supply-chain policy. The ordinary pnpm frozen install remains
// authoritative for the complete materialized graph.
const originalWorkspaceLockSha256='88b40220178458517c960c51cecaa731983d906430e1f2ea82c61036cf7425e0'
const canonicalWorkspaceLockSha256='5729188962276e4fb9e7945116aac2629674a27bfe2536827f54035ab6b5054c'
const canonicalWorkspaceLinks=Object.freeze([
 Object.freeze({importer:'packages/api/session-controller',name:'@pair/agent-factory',path:'../../../.pair-factory',version:'0.1.0-alpha.4'}),
 Object.freeze({importer:'packages/api/session-controller',name:'@pair/session-authority',path:'../../../.pair-host-core/session-authority',version:'0.1.0'}),
 Object.freeze({importer:'packages/client/ui-conversation',name:'@pair/session-authority',path:'../../../.pair-host-core/session-authority',version:'0.1.0'}),
 Object.freeze({importer:'packages/core/session-store',name:'@pair/session-authority',path:'../../../.pair-host-core/session-authority',version:'0.1.0'}),
])
const linkEntry=({name,path})=>`      '${name}':\n        specifier: link:${path}\n        version: link:${path}\n`
export function renderCanonicalWorkspaceLock(original){
 assert(Buffer.isBuffer(original)&&sha(original)===originalWorkspaceLockSha256,'original reviewed native lock required')
 let text=original.toString('utf8')
 for(const [importer,anchor] of [['packages/api/session-controller','      mime-types:\n'],['packages/client/ui-conversation','    devDependencies:\n'],['packages/core/session-store','    devDependencies:\n']]){
  const heading='  '+importer+':\n'
  assert.equal(text.split(heading).length,2)
  const start=text.indexOf(heading),end=text.indexOf('\n  packages/',start+heading.length)
  const block=text.slice(start,end);assert.equal(block.split(anchor).length,2)
  const links=canonicalWorkspaceLinks.filter(row=>row.importer===importer)
  assert(links.every(row=>!block.includes(row.name)))
  text=text.slice(0,start)+block.replace(anchor,links.map(linkEntry).join('')+anchor)+text.slice(end)
 }
 const rendered=Buffer.from(text)
 assert.equal(sha(rendered),canonicalWorkspaceLockSha256,'canonical native lock differs from reviewed exact importer delta')
 return rendered
}
async function canonicalLocalOwners(upstream,linked){
 assert(isAbsolute(upstream));assert.equal(await realpath(upstream),upstream)
 const plan=await canonicalNativeSourcePlan()
 // A prior generated donor still carrying the removed reverse reference
 // cannot masquerade as a fresh canonical graph.
 for(const rel of ['packages/core/session-store/tsconfig.json','packages/core/session/tsconfig.json','packages/session/session-persistence/tsconfig.json'])
  assert.deepEqual(await bytes(join(upstream,rel)),await bytes(join(root,'vendor/dsh',rel)),'original acyclic native project reference changed: '+rel)
 for(const row of canonicalWorkspaceLinks){
  const importer=join(upstream,row.importer),manifestPath=join(importer,'package.json'),source=plan.find(p=>p.target===row.importer+'/package.json')
  assert(source&&sha(await bytes(manifestPath))===source.after,'canonical importer manifest differs')
  const manifest=JSON.parse(await bytes(manifestPath));assert.equal(manifest.dependencies[row.name],'link:'+row.path)
  const target=join(importer,...row.path.split('/'));assert.equal(await realpath(target),target)
  const actual=JSON.parse(await bytes(join(target,'package.json')))
  assert.equal(actual.name,row.name);assert.equal(actual.version,row.version)
  if(row.name==='@pair/session-authority'){
   const owned=join(root,'packages/host-integration/session-authority')
   assert.deepEqual(await bytes(join(target,'package.json')),await bytes(join(owned,'package.json')))
   for(const entry of Object.values(actual.exports))for(const path of Object.values(entry)){const member=await bytes(join(owned,path));assert(member);assert.deepEqual(await bytes(join(target,path)),member,'canonical owner member differs: '+path)}
  }else{
   const owned=join(root,'packages/agent-factory/factory'),expected=JSON.parse(await bytes(join(owned,'package.json')))
   expected.version=row.version;expected.dependencies['@pair/session-authority']='0.1.0';expected.exports['./native-contract']={types:'./native-contract.d.mts'}
   assert.deepEqual(actual,expected)
   assert.deepEqual(await bytes(join(target,'native-contract.d.mts')),await bytes(join(owned,'native-contract.d.mts')))
   for(const name of ['engine.d.mts','host-native-text-turn.d.mts','native-fixture-tool-turn.d.mts'])
    assert.deepEqual(await bytes(join(target,'engine-types',name)),await bytes(join(root,'packages/agent-factory/copilot-engine/src',name)))
  }
  if(linked)assert.equal(await realpath(join(importer,'node_modules',row.name)),target,'frozen native importer link did not resolve to its exact source owner')
 }
}
const lockReceipt=()=>Object.freeze({originalSha256:originalWorkspaceLockSha256,canonicalSha256:canonicalWorkspaceLockSha256,importerLinks:canonicalWorkspaceLinks})
export async function stageCanonicalWorkspaceLock({upstream}){
 await canonicalLocalOwners(upstream,false)
 const path=join(upstream,'pnpm-lock.yaml'),original=await bytes(path),expected=renderCanonicalWorkspaceLock(await bytes(join(root,'vendor/dsh/pnpm-lock.yaml')))
 if(!original.equals(expected)){assert.equal(sha(original),originalWorkspaceLockSha256,'unexpected prior native lock');await writeFile(path,expected)}
 return verifyCanonicalWorkspaceLock({upstream,linked:false})
}
export async function verifyCanonicalWorkspaceLock({upstream,linked=true}){
 const original=await bytes(join(root,'vendor/dsh/pnpm-lock.yaml')),expected=renderCanonicalWorkspaceLock(original)
 assert.deepEqual(await bytes(join(upstream,'pnpm-lock.yaml')),expected,'canonical native lock differs')
 await canonicalLocalOwners(upstream,linked)
 return lockReceipt()
}
