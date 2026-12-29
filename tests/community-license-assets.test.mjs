// Source-only checks: never reach a cloud provider, package registry, or live user installation.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
const root=new URL('../',import.meta.url)
const file=rel=>readFile(new URL(rel,root))
const text=async rel=>(await file(rel)).toString('utf8')
const json=async rel=>JSON.parse(await text(rel))
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

test('original package grants are separate from third-party grants, and explicit bundle rosters include them',async()=>{
 const license=await text('LICENSE')
 assert.match(license,/Copyright \(c\) 2026 PAIR contributors/)
 assert.match(license,/Permission is hereby granted/)
 const sources=['plugins/kb-lite','plugins/document-processing','plugins/llm-provider','plugins/llm-provider/cordis-bundle',
  'plugins/skill-center','plugins/meeting-notes','plugins/brand','plugins/workflow-history','packages/pair-kb-standard']
 for(const src of sources){
  assert.equal(await text(src+'/LICENSE'),license)
  const manifest=await json(src+'/package.json')
  assert.equal(manifest.license,'MIT',src)
  if(['plugins/kb-lite','plugins/document-processing','plugins/llm-provider','plugins/llm-provider/cordis-bundle'].includes(src))
   assert(manifest.files.includes('LICENSE'),src)
 }
 assert.match(await text('vendor/dsh/LICENSE'),/DeepSeek/i)
 assert.match(await text('plugins/kb-lite/vendor/knowledge-compiler/LICENSE'),/Apache License/)
 assert.match(await text('plugins/meeting-notes/notices/PAIR-LICENSE'),/DeepSeek/i)
 assert.match(await text('plugins/brand/assets/models/SOURCES.md'),/LobeHub/i)
})
test('connector routes use reviewed, local illustrations; editor mockup ships no embedded vendor marks',async()=>{
 const base='plugins/brand/assets/connectors/',roster=await json(base+'sources.json')
 assert.equal(roster.assets.length,25)
 assert.equal(new Set(roster.assets.map(x=>x.file)).size,25)
 for(const row of roster.assets){
  assert.match(row.file,/^[a-z0-9-]+\.(svg|ico|png)$/);assert.equal(row.license,'MIT')
  assert.equal(row.owner,'PAIR contributors');assert.equal(row.markType,'community schematic')
  assert.equal(digest(await file(base+row.file)),row.sha256)
 }
 assert.doesNotMatch(await text('plugins/llm-provider/examples/frontend-reference/index.html'),/data:image\//i)
})
test('the standalone installer embeds only exact checked-in neutral PAIR icons',async()=>{
 const html=await text('distribution/windows/pair-install-ui.html')
 const actual=[...html.matchAll(/data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=]+)/g)].map(x=>digest(Buffer.from(x[1],'base64')))
 const expected=await Promise.all(['app-512.png','tab-light.png'].map(async x=>digest(await file('plugins/brand/assets/'+x))))
 assert.deepEqual(actual.sort(),expected.sort())
})
