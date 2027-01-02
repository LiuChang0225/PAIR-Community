import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,realpath,rm} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {applyProductPresetIdentitySources,readProductPresetIdentitySources} from './compose.mjs'

const root=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const client='packages/client/ui-sidebar-documentpreview/src/client/'
const locale=client+'office/locales.ts'
const supported=['en','zh','ja','es','fr','de','ru','pt']
const moduleAt=path=>import(pathToFileURL(path).href)

test('Office preview unavailable guidance names the running app and leaves all other copy unchanged',async t=>{
  const {rows}=await readProductPresetIdentitySources()
  const stage=await realpath(await mkdtemp(join(tmpdir(),'pair-office-preview-locale-')))
  t.after(()=>rm(stage,{recursive:true,force:true}))
  for(const target of new Set([...rows.map(row=>row.target),locale])){
    const out=join(stage,target);await mkdir(dirname(out),{recursive:true})
    await writeFile(out,await readFile(join(root,'vendor/dsh',target)))
  }
  await applyProductPresetIdentitySources(stage)
  const [stock,current]=await Promise.all([moduleAt(join(root,'vendor/dsh',locale)),moduleAt(join(stage,locale))])
  for(const lang of supported){
    const before=stock[lang],after=current[lang]
    assert.deepEqual(Object.keys(after),Object.keys(before),lang)
    assert.equal(before.unavailable.split('DeepSeek Harness').length,2,lang+' source phrase')
    for(const key of Object.keys(before)){
      assert.equal(after[key],key==='unavailable'?before[key].replace('DeepSeek Harness','PAIR'):before[key],lang+' '+key)
    }
  }
  assert(rows.some(row=>row.target===locale))
  const [owner,sidebar]=await Promise.all(['office/index.ts','index.ts'].map(file=>readFile(join(root,'vendor/dsh',client,file),'utf8')))
  assert.match(owner,/ctx\.locale\.register\('sidebarOffice', \{ zh, en, ja, es, fr, de, ru, pt \}\)/)
  assert.match(owner,/const t = ctx\.locale\.bind\('sidebarOffice'\)/)
  assert.match(owner,/return Promise\.reject\(new Error\(t\('unavailable'\)\)\)/)
  assert.match(owner,/gateway\/service-unavailable'\)\) \{\s+throw new Error\(t\('unavailable'\), \{ cause: result\.error \}\)/)
  assert.match(sidebar,/registerOffice\(ctx, config\.office\.get\(\) \?\? OFFICE_DEFAULTS\)/)
})
