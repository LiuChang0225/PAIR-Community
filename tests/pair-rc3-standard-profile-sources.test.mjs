import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {renderRc3StandardProfileSources} from '../apps/pair-web/rc3-standard-profile-sources.mjs'
const read=name=>readFileSync(new URL('../apps/pair-web/profiles/'+name,import.meta.url))
test('reviewable candidate source composition changes only canonical row and retires installation ownership',()=>{
 const next=renderRc3StandardProfileSources()
 assert.equal(next.kind,'source-only-plan-not-runtime-ready')
 assert.equal(next.basePatch.replace('@pair/llm-provider-canonical/native-dsh','@pair/llm-provider/native-dsh'),read('base/cordis.patch.yml').toString())
 const base=JSON.parse(read('base/package.json')),product=JSON.parse(read('product-package.json'))
 delete base.dependencies['@pair/llm-provider']
 assert.deepEqual(next.baseSource,base)
 for(const n of ['@pair/llm-provider','@pair/skill-center','@pair/meeting-notes'])delete product.dependencies[n]
 product.version='0.4.0-rc.3'
 product.dependencies['@pair/brand']='0.2.1-alpha.7'
 assert.deepEqual(next.productSource,product)
 assert.deepEqual(next.retainedInstallationBuilds,['brand','workflow-history'])
 assert.equal(next.runtimeLayers['product.patch.yml'],read('product.patch.yml').toString())
 assert.equal(next.runtimeLayers['30-settings.patch.yml'],read('30-settings.patch.yml').toString())
 assert.match(next.runtimeLayers['35-office-shared-environment.patch.yml'],/id: skill-office\n  config:\n    pythonEnvironment: workspace-dependencies/)
 assert.doesNotMatch(next.runtimeLayers['35-office-shared-environment.patch.yml'],/id: pair-document-processing/)
 assert.equal(next.retiredLayers.length,4)
})
test('unknown base input rejected rather than overriding user configuration or unexpected host source',()=>{
 const names=['base/cordis.patch.yml','base/package.json','product-package.json','10-engineering.patch.yml','20-meeting.patch.yml','35-document-processing.patch.yml','40-kb-lite.patch.yml','product.patch.yml','30-settings.patch.yml']
 const inputs=Object.fromEntries(names.map(name=>[name,read(name)]))
 inputs['base/cordis.patch.yml']=Buffer.concat([inputs['base/cordis.patch.yml'],Buffer.from('\n# altered\n')])
 assert.throws(()=>renderRc3StandardProfileSources(inputs),/unknown base input/)
})

import {rc3BrandAssetSource} from '../apps/pair-web/build-plugins.mjs'
test('RC3 host brand retires only exact 25 connector assets, preserving product/model mark routes',()=>{
 const source=readFileSync(new URL('../plugins/brand/src/assets.ts',import.meta.url),'utf8')
 const roster=readFileSync(new URL('../plugins/brand/assets/connectors/sources.json',import.meta.url),'utf8')
 const next=rc3BrandAssetSource(source,roster)
 assert.doesNotMatch(next,/  'connectors\//)
 assert.match(next,/  'models\/openai.svg'/)
 assert.match(next,/  'signature-light.svg'/)
 assert.throws(()=>rc3BrandAssetSource(source+'\n// changed',roster),/source drift/)
})
