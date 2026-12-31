// Reviewable *source outputs* for the next host composition. The RC2 launcher
// deliberately does not call this until all RC3 admission/build gates exist.
// Do not apply to installed or live user profile files.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { retiredFeatureOwnership, withoutRetiredFeatureDependencies } from './standard-profile-seeds.mjs'
const dir=fileURLToPath(new URL('./profiles/',import.meta.url))
const pins=Object.freeze({
 'base/cordis.patch.yml':'e868d1265da58c75183f93bfd43f796002e6444538f678617535aedad384d6e6',
 'base/package.json':'75f9aefbf66bad9e4291b8719f99f42c11bbf0e2653f2673f47f3907df61284d',
 'product-package.json':'51e1bb0d47cdf854447ba7b462ac9ece61ae93174d70d67faca892a20e821fd3',
 '10-engineering.patch.yml':'7cc439488c42082ce509df09dfcec16d38c3c665981399caf0ea0ec4907485e3',
 '20-meeting.patch.yml':'f039d9149d3062f1a5ed4c838639dd02ff4be1d750a9e5273293d8b2970209c0',
 '35-document-processing.patch.yml':'e557af6e38e9a406ae28b62291f022f426a25a3ed605701ff7030d4ae8f3c289',
 '40-kb-lite.patch.yml':'be684b48d3abfea00349de18b1b86c06bdd9170bca0228c95c9b4b78a82bf6d0',
 'product.patch.yml':'ccce3caac7bfea0534cea7dd1327af2b6a0e774f4cfc989a970a07cec137c10d',
 '30-settings.patch.yml':'63f60be94c9cf339e9f16f7537797c508e48aa51d0b6eb35cf8d471ba7ddc11f'
})
const hash=x=>createHash('sha256').update(x).digest('hex')
const assert=(ok,msg)=>{if(!ok)throw Error('RC3 profile source: '+msg)}
const readSource=()=>Object.fromEntries(Object.keys(pins).map(name=>[name,readFileSync(join(dir,name))]))
export function renderRc3StandardProfileSources(inputs=readSource()){
 for(const [name,sha] of Object.entries(pins))assert(inputs[name]&&hash(inputs[name])===sha,'unknown base input '+name)
 const old=inputs['base/cordis.patch.yml'].toString()
 const row="    - id: llm-pi-ai\n      name: '@pair/llm-provider/native-dsh'"
 assert(old.split(row).length===2,'expected exactly one old canonical row')
 const basePatch=old.replace(row,"    - id: llm-pi-ai\n      name: '@pair/llm-provider-canonical/native-dsh'")
 assert(!basePatch.includes("@pair/llm-provider/native-dsh"),'old canonical row remains')
 const base=JSON.parse(inputs['base/package.json'])
 assert(base.dependencies['@pair/llm-provider']==='0.3.0-rc.6','old native package identity drift')
 delete base.dependencies['@pair/llm-provider']
 // No direct base dependency or installation fallback — the official native
 // resolver must select the profile package, as actual qualification proved.
 assert(!base.dependencies['@pair/llm-provider-canonical'],'unexpected canonical dependency binding')
 const product=withoutRetiredFeatureDependencies(JSON.parse(inputs['product-package.json']))
 delete product.dependencies['@pair/llm-provider']
 product.version='0.4.0-rc.3'
 product.dependencies['@pair/brand']='0.2.1-alpha.5'
 for(const name of [...retiredFeatureOwnership.installationDependencies,'@pair/llm-provider','@pair/llm-provider-canonical','@pair/document-processing','@pair/kb-lite'])
  assert(!Object.hasOwn(product.dependencies,name),'superseded installation owner '+name)
 const shared=inputs['35-document-processing.patch.yml'].toString().split('\n- insert:\n')
 assert(shared.length===2&&shared[0].includes('pythonEnvironment: workspace-dependencies')&&shared[1].startsWith('    - id: pair-document-processing'),'unexpected Office contract')
 const officeOnly=shared[0]+'\n'
 return Object.freeze({
  kind:'source-only-plan-not-runtime-ready',
  baseSource:base,basePatch,productSource:product,
  runtimeLayers:Object.freeze({
    'product.patch.yml':inputs['product.patch.yml'].toString(),
    '30-settings.patch.yml':inputs['30-settings.patch.yml'].toString(),
    '35-office-shared-environment.patch.yml':officeOnly,
  }),
  retiredLayers:retiredFeatureOwnership.fixedLayers,
  excludedInstallationPackages:Object.freeze(['@pair/llm-provider','@pair/llm-provider-canonical','@pair/skill-center','@pair/meeting-notes','@pair/document-processing','@pair/kb-lite']),
  retainedInstallationBuilds:Object.freeze(['brand','workflow-history']),
 })
}
