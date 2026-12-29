// Current PAIR source distribution contracts; no service launch or cloud calls.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile, stat, realpath} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {join, relative, isAbsolute, sep} from 'node:path'
import {nativeLayers} from './composition.mjs'
const root=fileURLToPath(new URL('../../', import.meta.url))
const here=fileURLToPath(new URL('./',import.meta.url))
const plugins=join(root,'plugins')
const json=async p=>JSON.parse(await readFile(p,'utf8'))
const sha=async p=>createHash('sha256').update(await readFile(p)).digest('hex')

test('current source entry is the only root npm application; no old dual host',async()=>{
  const manifest=await json(join(root,'package.json'))
  assert.equal(manifest.scripts.start,'node scripts/pair-web.mjs start')
  assert.equal(manifest.scripts['prepare:web'],'node scripts/pair-web.mjs prepare')
  assert.equal(manifest.scripts.doctor,'node scripts/pair-web.mjs doctor')
  assert(!manifest.dependencies)
  for (const item of ['legacy','native-document','native-drawio','native-justskill','native-workers','reviewed-lifecycle','reviewed-native-account','pi-fixture','src/host/main.ts','original.html']) {
    assert.equal(existsSync(join(root,item)),false,'historical root path: '+item)
  }
  assert(existsSync(join(root,'docs/architecture-history.md')))
  const builder=await readFile(join(here,'build-plugins.mjs'),'utf8')
  assert.doesNotMatch(builder,/legacy\/current-product|['"]legacy['"],\s*['"]frontend['"]/)
  for (const key of ['brand','skill-center','meeting-notes']) {
    const component=join(plugins,key)
    const entry=await json(join(component,'package.json'))
    assert.equal(entry.name,'@pair/'+key)
    assert.equal(entry.private,true)
    assert(!entry.publishConfig)
    assert.equal(entry.repository.url,'git+https://github.com/LiuChang0225/PAIR-Community.git')
    assert.equal(entry.repository.directory,relative(root,component).split(sep).join('/'))
    assert((await stat(join(component,'src/index.ts'))).isFile())
  }
  assert((await stat(join(plugins,'skill-center/src/http.ts'))).isFile())
  assert(!existsSync(join(plugins,'skill-center/http.ts')))
})

test('canonical artwork contains every host asset, accepted favicon and reviewed connector hashes',async()=>{
  const brand=join(plugins,'brand')
  const code=await readFile(join(brand,'src/assets.ts'),'utf8')
  const names=[...code.matchAll(/^  '([^']+)': '([^']+)',?$/gm)].map(m=>m[1])
  assert(names.length>=40)
  for (const name of names) assert((await stat(join(brand,'assets',name))).isFile(),name)
  assert.equal(await sha(join(brand,'assets/favicon-32.png')),'d39dd0be98be603c3374a40cd6280e0f089a7df2ebfbcc9ad3ee30ab979da287')
  assert.equal(await sha(join(brand,'assets/favicon-512.png')),'314c3e4ac2444269e45af1dc08ae4baf1442e8dd0e3e6a81cbbdb340e67716b8')
  assert(!existsSync(join(brand,'assets/favicon.svg')))
  const connectors=join(brand,'assets/connectors')
  const {assets}=await json(join(connectors,'sources.json'))
  assert.equal(assets.length,25)
  for(const {file,sha256} of assets) assert.equal(await sha(join(connectors,file)),sha256,file)
})

test('canonical engineering catalog has all 32 local authorized content paths',async()=>{
  const catalog=await realpath(join(plugins,'skill-center/content'))
  const {items}=await json(join(catalog,'catalog.json'))
  assert.equal(items.length,32)
  for (const {id,install} of items) {
    const target=await realpath(join(catalog,install.path))
    const rel=relative(catalog,target)
    assert(rel&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep),id)
  }
})

test('dormant Standard owner references are present but not mounted',async()=>{
  const composition=await readFile(join(here,'composition.mjs'),'utf8')
  assert.doesNotMatch(composition.match(/export const nativeLayers[^\n]*/)?.[0]??'',/knowledge|standard/i)
  assert((await stat(join(root,'packages/pair-kb-standard/cordis.mjs'))).isFile())
  assert((await stat(join(root,'pair-overlays/30-knowledge.patch.yml'))).isFile())
  const owner=join(root,'integration/paired-native-web-030/composition/mac/standard-owner-dependencies.lock.json')
  assert.equal(await sha(owner),'f0cc466d1f5e02e4eeb78905b910562a3fa76e66442383f33d19bf8b8fd90e99')
  assert((await stat(join(root,'src/host/standard-091-production-native-profile.ts'))).isFile())
})

// The active namespace is changed only at module/package boundaries. Previous
// carrier inputs are immutable; runtime IDs, config and user data paths remain.
test('native source layers mount one current PAIR package per stable feature id and preserve old carrier inputs',async()=>{
  const read=p=>readFile(p,'utf8')
  assert.equal(nativeLayers.length,4)
  const entries=await Promise.all(nativeLayers.map(x=>read(join(root,x))))
  for(const [i,key] of ['brand','skill-center','meeting-notes'].entries()) {
    assert.equal(entries.join('\n').match(new RegExp("name: '@pair/"+key+"'",'g'))?.length,1,key)
    assert(entries[i].includes('id: pair-'+key))
    assert(!entries.join('\n').includes("name: '@deepseek-ai/dsh-pair-"+key+"'"))
  }
  const oldPaths=['composition/pair-overlays/10-engineering.patch.yml','composition/pair-overlays/20-meeting.patch.yml']
  const verify=['c46e5ef498851d71c6cb6a6b063e031a33bc81e07d8760753fab79478de18625','1081601541c197833a6218f904b15c28a1be998205e47c48f70f3af5aab0fb01']
  for(const [i,path] of oldPaths.entries()) {
    const full=join(root,'integration/paired-native-web-030',path)
    assert.equal(await sha(full),verify[i])
    assert.equal(entries[i+1],(await read(full)).replaceAll('@deepseek-ai/dsh-pair-','@pair/'))
  }
  const cli=await json(join(here,'profiles/product-package.json'))
  assert.equal(cli.name,'@pair/agent-runtime')
  assert.equal(cli.private,true)
  assert(!cli.publishConfig)
  assert.equal(cli.repository.url,'git+https://github.com/LiuChang0225/PAIR-Community.git')
  // RC1 user-approved retirement of the executable Workflow keeps a separate
  // native read-only history renderer; its exact package must be installed once.
  assert.equal(entries.join('\n').match(/name: '@pair\/workflow-history'/g)?.length,1)
  assert(entries[0].includes('id: pair-workflow-history'))
  assert.deepEqual(Object.keys(cli.dependencies).sort(),['@pair/brand','@pair/llm-provider','@pair/meeting-notes','@pair/skill-center','@pair/workflow-history'])
})
