import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {canonicalNativeSourcePlan,applyCanonicalNativeProductSources} from './compose.mjs'
test('normal canonical source plan locks exact original paths and refuses partial unknown inputs',async()=>{
 const plan=await canonicalNativeSourcePlan();assert.equal(plan.length,228)
 const upstream=await realpath(await mkdtemp(join(tmpdir(),'pair-source-plan-')))
 try{
  for(const row of plan){const p=join(upstream,row.target);await mkdir(dirname(p),{recursive:true});await writeFile(p,row.input,{flag:'wx'})}
  assert.deepEqual(await applyCanonicalNativeProductSources({upstream}),{sourceFiles:228,applied:false,scope:'canonical-native-source-not-activation'})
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
