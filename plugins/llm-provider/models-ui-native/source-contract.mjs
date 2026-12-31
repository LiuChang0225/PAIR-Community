// The maintained native UI owns presentation only. Canonical Provider owns the
// wire and account state. This source candidate is not a launcher admission.
import assert from 'node:assert/strict'
import {canonicalModelsPairPins} from '../../../apps/pair-web/canonical-product-cohort.mjs'
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync,existsSync} from 'node:fs'
import {join,dirname,relative,isAbsolute,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {canonicalLock} from '../../../packages/host-integration/provider/canonical-runtime.mjs'
export const packageRoot=dirname(fileURLToPath(import.meta.url))
export const repoRoot=resolve(packageRoot,'../../..')
export const modelsUiName='@pair/llm-provider-models-ui'
export const backendName='@pair/llm-provider-canonical'
export const sha=b=>createHash('sha256').update(b).digest('hex')
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const json=b=>JSON.parse(b.toString())
const inside=(a,b)=>{const r=relative(a,b);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('../')&&!r.startsWith('..\\')}
const validPath=p=>typeof p==='string'&&/^[\w.-]+(?:\/[\w.-]+)*$/.test(p)&&!p.split('/').some(x=>x==='.'||x==='..')
function physical(root,rel){
 assert(validPath(rel),'unsafe Models source member')
 const path=join(root,rel)
 assert(inside(root,path)&&realpathSync(path)===path,'nonphysical Models source')
 assert(lstatSync(path).isFile()&&!lstatSync(path).isSymbolicLink(),'nonphysical Models source')
 return readFileSync(path)
}
function list(root,prefix){
 const dir=join(root,prefix),files=[]
 for(const name of readdirSync(dir).sort()){
  const key=prefix+'/'+name,full=join(root,key),st=lstatSync(full)
  assert(!st.isSymbolicLink()&&realpathSync(full)===full,'nonphysical source member')
  if(st.isDirectory())files.push(...list(root,key))
  else{assert(st.isFile(),'unexpected source object');files.push(key)}
 }
 return files
}
export function readNativeModelsSources(){
 const lock=json(physical(packageRoot,'SOURCE-ROSTER.json'))
 const manifest=json(physical(packageRoot,'package.json'))
 const origin=json(physical(repoRoot,'vendor/dsh-origin.json'))
 assert.equal(lock.schema,1);assert.equal(lock.upstream.commit,origin.commit);assert.equal(lock.upstream.tree,origin.tree)
 assert.equal(manifest.name,modelsUiName);assert.equal(manifest.version,'0.4.0-alpha.20')
 assert.equal(lock.pair.approvedUiVersion,manifest.version);assert.equal(lock.canonical.version,canonicalLock.canonicalVersion)
 assert.equal(lock.canonical.name,backendName);assert.equal(lock.canonical.archiveSha256,canonicalLock.archive.sha256)
 assert.deepEqual(lock.canonical.wireSha256,{providerAccount:canonicalLock.output['provider-account-wire.mjs'],azureSetup:canonicalLock.output['azure-setup-wire.mjs']})
 assert.deepEqual(manifest.dsh,{client:{inject:['@deepseek-ai/dsh-client-ui-settings','@deepseek-ai/dsh-client-locale','@deepseek-ai/dsh-api-remotes'],platform:'web'},bundle:{patch:'./cordis.patch.yml'}})
 assert.equal(manifest.private,true)
 assert.equal(manifest.engines.dsh,lock.upstream.version)
 assert.equal(manifest.engines.node,lock.build.node)
 const source={},local=[],expectedShared={
  'src/client/provider-account-wire.mjs':'src/native-dsh-auth/provider-account-wire.mjs',
  'src/client/azure-setup-wire.mjs':'src/native-dsh-auth/azure-setup-wire.mjs',
  'src/client/provider-account-wire.d.mts':'integrations/azure-shared-flow/provider-account-wire.d.mts',
  'src/client/AzureSetupControl.tsx':'src/native-dsh-auth/AzureSetupControl.tsx'
 }
 for(const [rel,row] of Object.entries(lock.files)){
  assert(validPath(rel)&&(rel.startsWith('src/')||rel.startsWith('locale/'))&&object(row)&&pin(row.sha256),'invalid source roster')
  const shared=expectedShared[rel]
  if(shared){assert.equal(row.ownerSource,shared);assert.equal(row.ownership,'materialized-existing-authority')}
  else{assert(!Object.hasOwn(row,'ownerSource'));local.push(rel)}
  const bytes=shared?physical(dirname(packageRoot),shared):physical(packageRoot,rel)
  assert.equal(sha(bytes),row.sha256,'Models source drift '+rel)
  if(row.upstreamSha256!==null){
   assert.equal(sha(physical(repoRoot,'vendor/dsh/packages/client/ui-settings-models/'+rel)),row.upstreamSha256,'upstream source drift '+rel)
   assert.equal(row.ownership,row.sha256===row.upstreamSha256?'upstream-unchanged':'PAIR-maintained-derived')
  }else{assert(!existsSync(join(repoRoot,'vendor/dsh/packages/client/ui-settings-models',rel)),'known upstream origin omitted');if(!shared)assert.equal(row.ownership,'PAIR-added')}
  source[rel]=bytes
 }
 assert.equal(Object.keys(source).filter(rel=>rel.startsWith('src/')).length,46)
 assert.equal(Object.keys(source).filter(rel=>rel.startsWith('locale/')).length,8)
 assert(Object.keys(expectedShared).every(k=>Object.hasOwn(source,k)))
 assert.deepEqual([...list(packageRoot,'src'),...list(packageRoot,'locale')].sort(),local.sort())
 assert.equal(sha(source['src/client/provider-account-wire.mjs']),lock.canonical.wireSha256.providerAccount)
 assert.equal(sha(source['src/client/azure-setup-wire.mjs']),lock.canonical.wireSha256.azureSetup)
 for(const rel of ['UPSTREAM-LICENSE.txt','UPSTREAM-THIRD-PARTY-NOTICES.md','THIRD-PARTY-NOTICES.txt','cordis.patch.yml','SOURCE-ROSTER.json','package.json'])source[rel]=physical(packageRoot,rel)
 assert.equal(sha(source['UPSTREAM-LICENSE.txt']),sha(physical(repoRoot,'vendor/dsh/LICENSE')))
 assert.equal(sha(source['UPSTREAM-THIRD-PARTY-NOTICES.md']),sha(physical(repoRoot,'vendor/dsh/THIRD_PARTY_NOTICES.md')))
 assert.match(source['cordis.patch.yml'].toString(),/^# [^\r\n]+\n\[\]\n$/)
 return {lock,manifest,source}
}

// Pure exact source handoff: preserve the whole native row, stable id and
// all neighboring stock registrations. Never edit a live profile or source.
export function renderNativeModelsOwner({webAppRows,webAppManifest,phase='pristine'}){
 const {lock}=readNativeModelsSources()
 assert(['pristine','composed'].includes(phase))
 const identityRoot='packages/host-integration/product-preset-identity'
 const target='packages/bundle/web-app/cordis.patch.yml'
 const pairLock=json(physical(repoRoot,identityRoot+'/source-lock.json')).files[target]
 assert.equal(pairLock.source,'src/'+target)
 assert.equal(pairLock.upstreamBefore,lock.build.webAppRowsSha256)
 assert.equal(sha(physical(repoRoot,identityRoot+'/'+pairLock.source)),pairLock.sha256)
 assert.equal(sha(webAppRows),phase==='composed'?pairLock.sha256:lock.build.webAppRowsSha256)
 assert.equal(sha(webAppManifest),lock.build.webAppManifestSha256)
 const text=webAppRows.toString()
 const before="    - id: ui-settings-models\n      name: '@deepseek-ai/dsh-client-ui-settings-models'"
 const after="    - id: ui-settings-models\n      name: '"+modelsUiName+"'"
 assert.equal(text.split(before).length,2,'expected exactly one previous owner row')
 const m=json(webAppManifest)
 assert.equal(m.dependencies[lock.upstream.package],'workspace:*')
 delete m.dependencies[lock.upstream.package]
 for(const field of ['dependencies','optionalDependencies','devDependencies','peerDependencies'])
  assert(!Object.hasOwn(m[field]??{},modelsUiName),'UI installation fallback forbidden')
 return {webAppRows:Buffer.from(text.replace(before,after)),webAppManifest:m,oldOwner:lock.upstream.package,newOwner:modelsUiName,stableId:'ui-settings-models'}
}

// Candidate-only exact pair gate. NOT a substitute for the sealed outer
// catalog, actual owner/physical closure checks, stopped native lifecycle,
// ACL/product verification, or Windows launch authorization.
export function checkModelsCohort({backend,ui,release,owners}){
 const {lock,manifest}=readNativeModelsSources()
 assert.equal(release?.version,manifest.version,'incompatible release cohort')
 assert.equal(release.backendSha256,canonicalModelsPairPins[backendName],'canonical backend pin differs')
 assert(pin(release.uiSha256)&&Number.isSafeInteger(release.uiMemberCount)&&release.uiMemberCount>0&&pin(release.uiRosterSha256),'exact UI release pin required')
 for(const [x,name,digest] of [[backend,backendName,release.backendSha256],[ui,modelsUiName,release.uiSha256]]){
  assert.equal(x?.name,name,'missing cohort package')
  assert.equal(x.version,release.version,'incompatible cohort version')
  assert.equal(x.archiveSha256,digest,'cohort archive mismatch')
 }
 assert.equal(ui.memberCount,release.uiMemberCount)
 assert.equal(ui.memberRosterSha256,release.uiRosterSha256)
 assert.deepEqual(release.wireSha256,lock.canonical.wireSha256,'cohort wire mismatch')
 // Consumer must supply actual verified owner facts; strings alone do not
 // qualify runtime. This exact shape is only a candidate policy test.
 for(const n of [backendName,modelsUiName]){
  const x=owners?.[n]
  assert(x&&x.scope==='profile'&&x.enabled===true&&x.bundle===true&&x.version===manifest.version,'required native profile owner missing or disabled')
 }
 assert.equal(owners?.uiSettingsModels,modelsUiName,'unexpected native Models row owner')
 return Object.freeze({version:manifest.version,scope:'candidate-cohort-contract-only'})
}
