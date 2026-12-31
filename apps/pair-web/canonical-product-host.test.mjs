import assert from 'node:assert/strict'
import {test} from 'node:test'
import {canonicalProductHostPlan,bindCanonicalNativeSourceRows} from './canonical-product-host.mjs'
test('actual ordinary base and SDK source rows retain exact IDs/config and one Factory',async()=>{
 const p=await canonicalProductHostPlan()
 const diff=(a,b)=>{const x=a.split('\n'),y=b.split('\n');assert.equal(x.length,y.length);return x.flatMap((s,i)=>s===y[i]?[]:[[s,y[i]]])}
 assert.deepEqual(diff(p.priorBasePatch,p.basePatch),[
  ["      name: '@deepseek-ai/dsh-session-persistence-jsonl'","      name: '@pair/session-metadata/product-persistence'"],
  ["      name: '@deepseek-ai/dsh-storage-domain'","      name: '@pair/session-metadata/product-domain'"],
 ])
 assert.deepEqual(diff(p.priorSdkPatch,p.sdkPatch),[
  ["      name: '@deepseek-ai/dsh-session-persistence-jsonl'","      name: '@pair/session-metadata/product-persistence'"],
 ])
 for(const rows of [p.basePatch,p.sdkPatch]){
  assert.equal(rows.split("name: '@pair/agent-factory'").length,2)
  assert(!rows.includes('pairTextFixturePolicy'));assert(!rows.includes('pair-copilot-kernel-runtime'))
 }
 assert(p.sdkPatch.includes('compression: none'))
 for(const m of [p.baseSource,p.sdkSource,p.productSource]){
  assert.equal(m.dependencies['@pair/session-metadata'],'0.1.0')
  assert.equal(m.dependencies['@pair/session-authority'],'0.1.0')
  assert(!Object.hasOwn(m.dependencies,'@pair/copilot-kernel-runtime'))
 }
 assert.equal(p.productionActivation,false);assert.equal(p.optionalRuntimeDefault,false);assert.equal(Object.keys(p.nativeSeatRoster.base).length+Object.keys(p.nativeSeatRoster.web).length,21)
})

test('isolated source seats bind existing row names exactly, never insert duplicate IDs',async()=>{
 const plan=await canonicalProductHostPlan(),replacement='file:///fixture/native-factory/index.mjs'
 const rendered=bindCanonicalNativeSourceRows(plan.basePatch,{'agent-loop':{expected:'@pair/agent-factory',path:replacement}})
 assert.equal(rendered.split('    - id: agent-loop').length,2)
 assert(rendered.includes("    - id: agent-loop\n      name: '"+replacement+"'"))
 assert.equal(rendered.replace(replacement,'@pair/agent-factory'),plan.basePatch)
 assert.throws(()=>bindCanonicalNativeSourceRows(plan.basePatch,{'agent-loop':{expected:'other',path:replacement}}))
 assert.throws(()=>bindCanonicalNativeSourceRows(plan.basePatch,{'agent-loop':{expected:'@pair/agent-factory',path:'/not-a-file-url'}}))
})

test('current canonical prior profile stamp binds actual metadata bytes and physical generations; optional aliases refuse',async(t)=>{
 const {canonicalPriorProfileStamp}=await import('./canonical-source-profile.mjs')
 const {mkdtempSync,mkdirSync,writeFileSync,renameSync,symlinkSync,rmSync,realpathSync}=await import('node:fs')
 const {tmpdir}=await import('node:os'),{join}=await import('node:path')
 const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-native-profile-stamp-')));t.after(()=>rmSync(root,{recursive:true,force:true}))
 const profileDir=join(root,'profile'),home=join(root,'home');mkdirSync(profileDir);mkdirSync(home)
 for(const [name,bytes] of [['package.json','{}'],['pnpm-lock.yaml','lockfileVersion: 9'],['cordis.yml','[]']])writeFileSync(join(profileDir,name),bytes,{flag:'wx'})
 const stamp=()=>canonicalPriorProfileStamp({profileDir,home}),prior=stamp()
 assert.match(prior,/^[a-f0-9]{64}$/);assert.equal(stamp(),prior)
 const path=join(profileDir,'package.json');renameSync(path,path+'.prior');writeFileSync(path,'{}',{flag:'wx'})
 assert.notEqual(stamp(),prior,'same bytes published by another physical file cannot reuse old profile binding')
 const next=stamp();writeFileSync(join(home,'cordis.patch.yml'),'[]',{flag:'wx'});assert.notEqual(stamp(),next)
 rmSync(join(home,'cordis.patch.yml'));symlinkSync(join(root,'absent'),join(home,'cordis.patch.yml'))
 assert.throws(stamp,/physical canonical source binding required/)
 rmSync(join(home,'cordis.patch.yml'));rmSync(join(profileDir,'pnpm-lock.yaml'))
 assert.throws(stamp,{code:'ENOENT'})
})

test('current source qualification admits only original native welcome acknowledgement without new owner options',async()=>{
 const {assertCanonicalQualificationProfilePatches:check}=await import('./canonical-source-profile.mjs')
 const {WELCOME_NOTICE_SETTINGS_NAMESPACE:id,WELCOME_NOTICE_ACK_FIELD:field,WELCOME_NOTICE_VERSION:version}=await import('../../plugins/llm-provider/models-ui-native/src/onboarding-copy.ts')
 const row={id,name:'@deepseek-ai/dsh-client-ui-settings-general',config:{[field]:version}}
 check([]);check([row])
 for(const patch of [
  [{...row,disabled:false}],[{...row,inject:[]}],[{...row,name:'@pair/other'}],
  [{...row,config:{...row.config,foo:true}}],[{...row,config:{[field]:'other'}}],
  [{insert:[row]}],[row,row],[{...row,id:'other'}],
 ])assert.throws(()=>check(patch),/unqualified user profile patch/)
})
