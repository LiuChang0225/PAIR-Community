/** Exact-source UI patch qualification, not a rendered/browser acceptance test.
 * Every declared before and after hash is exercised on the imported vendor
 * bytes via actual Git-format patch application in a disposable directory.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
const source=await realpath(fileURLToPath(new URL('../../',import.meta.url)))
const patches=join(source,'patches/dsh')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const json=async path=>JSON.parse(await readFile(path,'utf8'))
const groups=['native-ui-and-presets','settings-trim','voice/voice','plugin-link-removal','workspace-manual-adoption-feedback','markdown-document-adapter','inspector-css-path']
const stripRoot=m=>m.replace(/^\//u,'')
test('RC1 actual pristine UI and chained privacy/voice/link layers match every pinned hash',async t=>{
  const scratch=await mkdtemp(join(await realpath(process.env.PAIR_UI_PATCH_TEST_SCRATCH??tmpdir()),'pair-rc1-ui-'))
  t.after(()=>rm(scratch,{recursive:true,force:true}))
  const locks=new Map()
  for(const name of groups) locks.set(name,await json(join(patches,name+'.lock.json')))
  const initial=new Map()
  for(const entries of locks.values())for(const [name,[before]] of Object.entries(entries))if(!initial.has(name))initial.set(name,before)
  for(const [name,before] of initial){
    assert.equal(stripRoot(name),name);assert(!name.split('/').includes('..'))
    if(before===null) continue
    const data=await readFile(join(source,'vendor/dsh',name));assert.equal(sha(data),before,'official RC1 before '+name)
    const path=join(scratch,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,data)
  }
  const observed=async name=>{try{return sha(await readFile(join(scratch,name)))}catch(e){if(e.code==='ENOENT')return null;throw e}}
  for(const [name,entries] of locks){
    for(const [file,[before]] of Object.entries(entries))assert.equal(await observed(file),before,name+' pre-layer '+file)
    const args=['-c','core.autocrlf=false','-c','core.eol=lf','apply','--no-index','--whitespace=nowarn']
    for(const check of [['--check'],[]]){
      const r=spawnSync('git',[...args,...check,join(patches,name+'.patch')],{cwd:scratch,encoding:'utf8',env:{...process.env,GIT_CEILING_DIRECTORIES:dirname(scratch)}})
      assert.equal(r.status,0,r.stderr)
    }
    for(const [file,[,after]] of Object.entries(entries))assert.equal(await observed(file),after,name+' post-layer '+file)
  }
  // Read-only concrete contract checks complement (not replace) the native tests.
  const body=path=>readFile(join(scratch,path),'utf8')
  const runningLocale='packages/client/ui-chat/src/client/locale.ts'
  const vendorLocale=await readFile(join(source,'vendor/dsh',runningLocale),'utf8')
  const originalCopy="  'chat.deepDiving': '深度求索中',\n  'chat.deepDivingFor': '深度求索中，用时 {duration} ···',"
  const pairCopy="  'chat.deepDiving': 'PAIR 工作中',\n  'chat.deepDivingFor': 'PAIR 工作中，用时 {duration} ···',"
  assert.equal(vendorLocale.split(originalCopy).length,2)
  assert.equal(await body(runningLocale),vendorLocale.replace(originalCopy,pairCopy),
    'PAIR running copy changes only two Chinese display translations; preserve every other locale and source field')
  for(const testName of ['running-status.client.spec.tsx','chat-view.client.spec.tsx']){
    const file='packages/client/ui-chat/tests/'+testName
    const pristine=await readFile(join(source,'vendor/dsh',file),'utf8')
    assert.equal(await body(file),pristine.replaceAll('深度求索中','PAIR 工作中'),
      'Composed upstream expectations change only the visible copy, not runtime assertions')
  }
  const hub=await body('packages/client/ui-conversation/src/client/input/hub.ts')
  const facade=await body('packages/client/ui-conversation/src/client/input/facade.ts')
  const bar=await body('packages/client/ui-conversation/src/client/skeleton/InputBar.tsx')
  const model=await body('packages/client/ui-model-selection/src/client/ModelSelect.tsx')
  assert.match(hub,/directoryFor\(session\.sessionId\)\.canPrompt\(\)/)
  assert.match(facade,/this\.core\.sendingAttempt === attempt && this\.trackedReceipt\?\.submission === attempt\.submission/)
  assert.match(facade,/this\.trackedReceipt\?\.finish\(accepted \? 'accepted' : 'unconfirmed'\)/)
  assert.match(bar,/const primaryContinues = primaryRetries \|\| primaryResumesQueue/)
  assert.match(bar,/holdPrompt \|\| \(!primaryContinues && empty\)/)
  assert.match(bar,/void resumeQueue\(\)\.catch/)
  assert.match(model,/pairModelGlyph\(currentChoice\?\.model\.id, undefined\)/)
  assert.match(model,/useProjection\('agentTeam'/)
  assert.match(model,/renderSlot\('conversation\.input\.model\.teamIcon'/)
  for(const name of ['standard','cordis','ptc']){
    const preset=await body('packages/bundle/web-app/presets/'+name+'.patch.yml')
    assert.match(preset,/name: '@deepseek-ai\/dsh-progress-updates'/)
    assert.match(preset,/agentsHome: !!js dshHomePath\('pair-shared-agents'\)/)
  }
  const web=await body('packages/bundle/web-app/cordis.patch.yml')
  assert.match(web,/- id: session-search-sqlite\s+config:\s+warmup: false/)
  assert.match(web,/- id: desktop-product-telemetry\s+name: [^\n]+\s+disabled: true/)
  assert.match(web,/- id: product-analytics\s+name: [^\n]+\s+disabled: true\s+config:\s+enabled: false/)
  const brand=await readFile(join(source,'plugins/brand/src/client/index.ts'),'utf8')
  assert.match(brand,/ctx\.slots\.entriesOfSlot\('main'\)/)
  const kb=await readFile(join(source,'plugins/kb-lite/client/index.js'),'utf8')
  assert.match(kb,/ctx\.get\('modelDirectories'\)\?\.directoryFor\(id\)\?\.canPrompt\(\)===true/)
  assert.match(kb,/await input\.submitPlainWithReceipt\(staged\)/)
})
