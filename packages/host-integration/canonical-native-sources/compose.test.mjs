import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath,readdir} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {canonicalNativeSourcePlan,applyCanonicalNativeProductSources,renderCanonicalWorkspaceLock} from './compose.mjs'
test('normal canonical source plan locks exact original paths and refuses partial unknown inputs',async()=>{
 const plan=await canonicalNativeSourcePlan();assert.equal(plan.length,245)
 const upstream=await realpath(await mkdtemp(join(tmpdir(),'pair-source-plan-')))
 try{
  for(const row of plan){const p=join(upstream,row.target);await mkdir(dirname(p),{recursive:true});await writeFile(p,row.input,{flag:'wx'})}
  assert.deepEqual(await applyCanonicalNativeProductSources({upstream}),{sourceFiles:245,applied:false,scope:'canonical-native-source-not-activation'})
  const bad=join(upstream,plan.at(-1).target);await writeFile(bad,'unknown')
  await assert.rejects(applyCanonicalNativeProductSources({upstream}),/ordinary native source input differs/)
  assert.equal(await readFile(bad,'utf8'),'unknown')
  for(const row of plan.slice(0,-1))assert.deepEqual(await readFile(join(upstream,row.target)),row.input)
 }finally{await rm(upstream,{recursive:true,force:true})}
})

test('only the eight existing action-card preference descriptions carry PAIR product wording',async()=>{
 const target='packages/client/ui-action-cards/src/client/locales.ts'
 const row=(await canonicalNativeSourcePlan()).find(x=>x.target===target);assert(row)
 const original=execFileSync('git',['-C',fileURLToPath(new URL('../../../',import.meta.url)),'show','HEAD:vendor/dsh/'+target])
 assert.equal(createHash('sha256').update(original).digest('hex'),row.before)
 assert.equal((original.toString().match(/DSH/g)??[]).length,8)
 assert.equal(row.input.toString(),original.toString().replaceAll('DSH','PAIR'))
 assert.equal((row.input.toString().match(/'settings.description':[^\n]*PAIR/g)??[]).length,8)
})

test('canonical frozen workspace lock changes only the four exact local owner importer links',async()=>{
 const original=await readFile(new URL('../../../vendor/dsh/pnpm-lock.yaml',import.meta.url)),rendered=renderCanonicalWorkspaceLock(original)
 const sha=b=>createHash('sha256').update(b).digest('hex')
 assert.equal(sha(original),'88b40220178458517c960c51cecaa731983d906430e1f2ea82c61036cf7425e0')
 assert.equal(sha(rendered),'5729188962276e4fb9e7945116aac2629674a27bfe2536827f54035ab6b5054c')
 let text=rendered.toString()
 for(const [name,path,count] of [['@pair/agent-factory','../../../.pair-factory',1],['@pair/session-authority','../../../.pair-host-core/session-authority',3]]){
  const block="      '"+name+"':\n        specifier: link:"+path+"\n        version: link:"+path+"\n"
  assert.equal(text.split(block).length,count+1);text=text.replaceAll(block,'')
 }
 assert.equal(text,original.toString())
 assert.throws(()=>renderCanonicalWorkspaceLock(Buffer.concat([original,Buffer.from('unknown')])),/original reviewed native lock/)
})
test('Store and persistence share the exact original lower append validators without reverse project reference',async()=>{
 const plan=await canonicalNativeSourcePlan(),source=rel=>plan.find(row=>row.target===rel)?.input.toString()
 const original=await readFile(new URL('../../../vendor/dsh/packages/session/session-persistence/src/storage-contract.ts',import.meta.url),'utf8')
 const contract=source('packages/core/session/src/append-contract.ts')
 assert(contract.endsWith(original.slice(original.indexOf('/**\n * Validate and deep-snapshot one append batch'))))
 assert(source('packages/core/session/src/index.ts').includes("export { materializeAppendBatch, assertContiguous } from './append-contract.ts'"))
 assert(source('packages/session/session-persistence/src/storage-contract.ts').includes("export { materializeAppendBatch, assertContiguous } from '@deepseek-ai/dsh-session'"))
 assert(!source('packages/core/session-store/src/index.ts').includes("from '@deepseek-ai/dsh-session-persistence'"))
 assert(!plan.some(row=>row.target==='packages/core/session-store/tsconfig.json'))
 const stock=JSON.parse(await readFile(new URL('../../../vendor/dsh/packages/core/session-store/tsconfig.json',import.meta.url)))
 assert(!stock.references.some(r=>r.path.includes('session-persistence')))
 // Execute the exact relocated source with its exact original JSON primitive,
 // compiled only by Node's native type stripping (not a substitute donor).
 const scratch=await realpath(await mkdtemp(join(tmpdir(),'pair-append-contract-')))
 try{
  const values=join(scratch,'node_modules/@deepseek-ai/dsh-util-values')
  await mkdir(join(values,'lib'),{recursive:true})
  await writeFile(join(scratch,'package.json'),'{"type":"module"}')
  await writeFile(join(values,'package.json'),await readFile(new URL('../../../vendor/dsh/packages/util/values/package.json',import.meta.url)))
  const {stripTypeScriptTypes}=await import('node:module')
  const utilRoot=new URL('../../../vendor/dsh/packages/util/values/src/',import.meta.url)
  for(const name of await readdir(utilRoot)){
   if(!name.endsWith('.ts'))continue
   const util=await readFile(new URL(name,utilRoot),'utf8')
   await writeFile(join(values,'lib',name.slice(0,-3)+'.js'),stripTypeScriptTypes(util).replace(/(['"]\.\/[^'"]+)\.ts(['"])/g,'$1.js$2'))
  }
  await writeFile(join(scratch,'append-contract.ts'),contract)
  const {materializeAppendBatch,assertContiguous}=await import(pathToFileURL(join(scratch,'append-contract.ts')).href)
  const events=[{type:'turn/start',seq:6,time:1,data:{turn:2}},{type:'turn/end',seq:7,time:2,data:{turn:2}}]
  const batch=materializeAppendBatch(events);assert.deepEqual(batch,events);events[0].data.turn=99;assert.equal(batch[0].data.turn,2)
  assert.doesNotThrow(()=>assertContiguous('ok',batch,6));assert.doesNotThrow(()=>assertContiguous('ok',[],6))
  assert.throws(()=>assertContiguous('stale',batch,7),/expected 7 at index 0, got 6/)
  assert.throws(()=>assertContiguous('gap',[batch[0],{...batch[1],seq:8}],6),/expected 7 at index 1, got 8/)
  const cyclic={};cyclic.self=cyclic
  for(const bad of [1n,undefined,Infinity,()=>0,Symbol('s'),new Map(),cyclic])assert.throws(()=>materializeAppendBatch([{...batch[0],data:{bad}}]),/losslessly JSON-serializable/)
 }finally{await rm(scratch,{recursive:true,force:true})}
})

test('every maintained host-only import has explicit original composite project membership',async()=>{
 const plan=await canonicalNativeSourcePlan(),byTarget=new Map(plan.map(row=>[row.target,row]))
 const expected={
  'packages/api/job-controller':['src/observer-update.ts'],
  'packages/api/remote-access':['src/observer-update.ts'],
  'packages/api/terminal-controller':['src/observer-update.ts'],
  'packages/client/file-upload':['src/native-profile-use.ts'],
  'packages/client/hmr':['src/observer-update.ts'],
  'packages/client/ui-connector-account':['src/observer-update.ts','src/native-profile-use.ts'],
  'packages/client/ui-session-status':['src/observer-update.ts'],
  'packages/interaction/action-cards':['src/native-profile-use.ts'],
  'packages/extensions/plugin-recommendations':['src/native-profile-use.ts'],
 }
 for(const [dir,files] of Object.entries(expected)){
  const path=dir+(byTarget.has(dir+'/tsconfig.host.json')?'/tsconfig.host.json':'/tsconfig.json'),original=JSON.parse(await readFile(new URL('../../../vendor/dsh/'+path,import.meta.url))),current=JSON.parse(byTarget.get(path).input)
  assert.deepEqual(current,{...original,files:[...files,...original.files]},'only explicit file membership changes')
  for(const file of files)assert(byTarget.has(dir+'/'+file),'maintained imported file is locked')
 }
})
test('lower publication export has the same physical owner and a complete typed receipt declaration',async()=>{
 const root=new URL('../session-authority/',import.meta.url),manifest=JSON.parse(await readFile(new URL('package.json',root)))
 assert.equal(manifest.exports['./native-publication'].default,manifest.exports['./owner'].default)
 const lower=await readFile(new URL('native-publication.d.mts',root),'utf8'),owner=await readFile(new URL('owner.d.mts',root),'utf8')
 assert(!lower.includes('@deepseek-ai/dsh-session-persistence'))
 assert(lower.includes('expectedPersistence:object'));assert(owner.includes("from './native-publication.mjs'"))
 const receipt=await readFile(new URL('receipt.d.mts',root),'utf8'),reconcile=await readFile(new URL('reconcile-receipts.d.mts',root),'utf8')
 const original=await readFile(new URL('../../agent-factory/copilot-engine/src/reconcile-receipts.d.mts',import.meta.url),'utf8')
 assert(receipt.includes("from './reconcile-receipts.mjs'"));assert.equal(reconcile,original.replace("from '@pair/session-authority'","from './index.mjs'"))
})
