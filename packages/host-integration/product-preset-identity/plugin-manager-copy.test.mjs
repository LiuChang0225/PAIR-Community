import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,realpath,rm} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {applyProductPresetIdentitySources,readProductPresetIdentitySources} from './compose.mjs'

const root=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const client='packages/client/ui-plugin-manager/src/client/'
const locale=client+'locales.ts'
const supported=['en','zh','ja','es','fr','de','ru','pt']
// Only lifecycle text naming the running host application changes, not the
// compatibility version, package provenance, commands or official plug-in UI.
const keys=['restartNotice','restartReasonPackageMoved','restartReasonHostModule','restartReasonModuleComparison','installGuideSafety','installDoneRestart','updateLostDetail']
const beforeBrand=key=>key==='installGuideSafety'?'DeepSeek Harness':'DSH'
const moduleAt=path=>import(pathToFileURL(path).href)

test('native source composition brands the running app in plugin restart, interruption and safety copy only',async t=>{
  const {rows}=await readProductPresetIdentitySources()
  const stage=await realpath(await mkdtemp(join(tmpdir(),'pair-plugin-manager-locale-')))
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
    for(const key of Object.keys(before)){
      const changed=keys.includes(key)
      if(changed)assert.equal(before[key].split(beforeBrand(key)).length,2,lang+' '+key+' source phrase')
      assert.equal(after[key],changed?before[key].replace(beforeBrand(key),'PAIR'):before[key],lang+' '+key)
    }
  }
  assert.equal(rows.length,10)
  assert(rows.some(row=>row.target===locale))
  assert.equal(current.INSTALL_GIT_EXAMPLE,stock.INSTALL_GIT_EXAMPLE)
  assert.equal(current.INSTALL_PATH_EXAMPLE,stock.INSTALL_PATH_EXAMPLE)
  const [owner,page,presentation,versions]=await Promise.all(['index.ts','PluginManagerPage.tsx','presentation.ts','versions.tsx'].map(file=>readFile(join(root,'vendor/dsh',client,file),'utf8')))
  assert.match(owner,/ctx\.locale\.register\(NS, \{ zh, en, ja, es, fr, de, ru, pt \}\)/)
  assert.match(page,/t\('installGuideSafety'\)/)
  assert.match(page,/restartText\('installDoneRestart', install\.restartReason, t\)/)
  assert.match(presentation,/'package-moved': 'restartReasonPackageMoved'/)
  assert.match(presentation,/'host-module': 'restartReasonHostModule'/)
  assert.match(presentation,/'module-comparison': 'restartReasonModuleComparison'/)
  assert.match(presentation,/restartText\('restartNotice', notice\.reason, t\)/)
  assert.match(versions,/t\('updateLostDetail', \{ reason: String\(update\.lost\) \}\)/)
})
