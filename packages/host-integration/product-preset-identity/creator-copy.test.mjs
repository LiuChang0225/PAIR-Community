import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,writeFile,realpath,rm} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {applyProductPresetIdentitySources,readProductPresetIdentitySources} from './compose.mjs'

const root=await realpath(fileURLToPath(new URL('../../../',import.meta.url)))
const guide='packages/client/ui-agent-preset/src/client/guide-locales.ts'
const entry='packages/client/ui-entry-customization/src/client/locales.ts'
const regions=['sidebar','conversation','rightbar']
const supported=['en','zh','ja','es','fr','de','ru','pt']
// Exact phrase-only edits in the existing translations. The reversible
// comparison checks the entire underlying task, all commands, docs and other
// text remain unchanged. Compatibility is native Cordis/DSH, not a new API.
const pairs={
 en:[['DSH plugin','PAIR plugin (using the existing Cordis/DSH interfaces)'],['DSH conversation view plugin','PAIR conversation view plugin (using the existing Cordis/DSH interfaces)']],
 zh:[['DSH 插件','PAIR 插件（基于现有 Cordis/DSH 接口）'],['DSH 会话视图插件','PAIR 会话视图插件（基于现有 Cordis/DSH 接口）']],
 ja:[['DSH プラグイン','PAIR プラグイン（既存の Cordis/DSH インターフェースを使用）'],['DSH 会話ビュープラグイン','PAIR 会話ビュープラグイン（既存の Cordis/DSH インターフェースを使用）']],
 es:[['complemento DSH','complemento para PAIR (con las interfaces existentes de Cordis/DSH)'],['complemento de vista de conversación DSH','complemento de vista de conversación para PAIR (con las interfaces existentes de Cordis/DSH)']],
 fr:[['plugin DSH','plugin pour PAIR (avec les interfaces existantes de Cordis/DSH)'],["plugin d'affichage de conversation DSH","plugin d'affichage de conversation pour PAIR (avec les interfaces existantes de Cordis/DSH)"]],
 de:[['DSH-Plugin','PAIR-Plugin (mit den vorhandenen Cordis/DSH-Schnittstellen)'],['DSH-Plugin','PAIR-Plugin (mit den vorhandenen Cordis/DSH-Schnittstellen)']],
 ru:[['плагин DSH','плагин для PAIR (с существующими интерфейсами Cordis/DSH)'],['плагин DSH','плагин для PAIR (с существующими интерфейсами Cordis/DSH)']],
 pt:[['plug-in DSH','plug-in para PAIR (com as interfaces existentes do Cordis/DSH)'],['plug-in de visualização de conversa DSH','plug-in de visualização de conversa para PAIR (com as interfaces existentes do Cordis/DSH)']],
}
const exact=(value,[before,after])=>{
  assert.equal(value.split(before).length,2,'one explicit product phrase')
  return value.replace(before,after)
}
const moduleAt=path=>import(pathToFileURL(path).href)

test('actual maintained preset composition brands Creator and draft prompts as PAIR while retaining exact upstream compatibility and task',async t=>{
  const {rows}=await readProductPresetIdentitySources()
  const stage=await realpath(await mkdtemp(join(tmpdir(),'pair-creator-locale-')))
  t.after(()=>rm(stage,{recursive:true,force:true}))
  // Use the actual immutable stock bytes and original composition, including
  // the old six-target baseline. No artificial dictionary or UI replacement.
  for(const target of new Set([...rows.map(row=>row.target),guide,entry])){
    const out=join(stage,target);await mkdir(dirname(out),{recursive:true})
    await writeFile(out,await readFile(join(root,'vendor/dsh',target)))
  }
  await applyProductPresetIdentitySources(stage)
  const [stockGuide,currentGuide,stockEntry,currentEntry]=await Promise.all([
    moduleAt(join(root,'vendor/dsh',guide)),moduleAt(join(stage,guide)),
    moduleAt(join(root,'vendor/dsh',entry)),moduleAt(join(stage,entry)),
  ])
  for(const lang of supported){
    const guideKey='guide'+lang[0].toUpperCase()+lang.slice(1)
    const before=stockGuide[guideKey],after=currentGuide[guideKey]
    assert.deepEqual(Object.keys(after),Object.keys(before),lang)
    // Only these two Creator fields change; the actual Standard dsh-doc
    // guidance and all other preset copy stay byte-for-byte semantically equal.
    assert.equal((before.guideCordisExplanation.match(/\bDSH\b/g)??[]).length,2,lang)
    assert.equal(after.guideCordisExplanation,before.guideCordisExplanation.replaceAll(/\bDSH\b/g,'PAIR'),lang+' Creator explanation')
    assert.match(after.guideCordisExplanation,/dsh-doc/,lang+' existing upstream lookup')
    assert.equal(after.guideCordisUsage,exact(before.guideCordisUsage,pairs[lang][0]),lang+' Creator actual example')
    for(const key of Object.keys(before).filter(x=>!['guideCordisExplanation','guideCordisUsage'].includes(x)))
      assert.equal(after[key],before[key],lang+' unchanged '+key)
    const oldEntry=stockEntry[lang],newEntry=currentEntry[lang]
    assert.deepEqual(Object.keys(newEntry),Object.keys(oldEntry),lang)
    for(const region of regions){
      const key='createPrompt.'+region
      assert.equal(newEntry[key],exact(oldEntry[key],pairs[lang][region==='conversation'?1:0]),lang+' '+key)
      assert.match(newEntry[key],/PAIR/);assert.match(newEntry[key],/Cordis\/DSH/)
    }
    for(const key of Object.keys(oldEntry).filter(x=>!x.startsWith('createPrompt.')))
      assert.equal(newEntry[key],oldEntry[key],lang+' unchanged '+key)
  }
  assert.equal(rows.length,10)
  assert(rows.some(row=>row.target===guide)&&rows.some(row=>row.target===entry))
  // The existing mechanism still uses the same Creator preset and append
  // semantics; these are copy changes, not actions executed by this test.
  const entryConsumer=await readFile(join(root,'vendor/dsh/packages/client/ui-entry-customization/src/client/index.ts'),'utf8')
  assert.match(entryConsumer,/agentPreset: 'cordis', prompt: t\(`createPrompt\.\$\{region\}`\), whenDraftExists: 'append'/)
  const guideConsumer=await readFile(join(root,'vendor/dsh/packages/client/ui-agent-preset/src/client/PresetGuideDialog.tsx'),'utf8')
  assert.match(guideConsumer,/\['cordis', \{ name: 'presetCordisName', intro: 'guideCordisIntro', explanation: 'guideCordisExplanation', usage: 'guideCordisUsage' \}\]/)
})
