import test from 'node:test'
import assert from 'node:assert/strict'
import {detectLegacyStandardProfileOverrides,prepareStandardProfileBoot} from '../apps/pair-web/standard-profile-boot.mjs'
test('legacy explicit row names and old KB/document row IDs require review; ordinary native model settings can stay',()=>{
 assert.deepEqual(detectLegacyStandardProfileOverrides("- id: llm-pi-ai\n  config:\n    providers: {}"),[])
 assert.deepEqual(detectLegacyStandardProfileOverrides("- id: llm-pi-ai\n  name: '@pair/llm-provider/native-dsh'"),['canonical-provider-name'])
 assert.deepEqual(detectLegacyStandardProfileOverrides('- id: pair-document-processing\n  config: {}'),['legacy-document-or-kb-row'])
 assert.deepEqual(detectLegacyStandardProfileOverrides('- id: pair-meeting-notes\n  config: {}'),[])
 assert.throws(()=>detectLegacyStandardProfileOverrides(' '.repeat(1024*1024+1)),/METADATA_UNQUALIFIED/)
})
test('a public standalone source invocation cannot authorize RC3 native profile boot',async()=>{
 await assert.rejects(prepareStandardProfileBoot({runtimeRoot:'invalid',profileRoot:'invalid',manifest:{platformScope:'win32-x64-rc3-standard-profile-candidate'},manifestSha256:'a'.repeat(64),documentRuntimeManifestSha256:'b'.repeat(64),signal:new AbortController().signal}),{code:'PAIR_RC3_CHECKPOINT_PATH'})
})
