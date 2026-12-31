import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {detectLegacyStandardProfileOverrides,prepareStandardProfileBoot,standardSeedManagerEnvironment} from '../apps/pair-web/standard-profile-boot.mjs'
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

test('native offline seed and generated shim reference preserve extension semantics but pin .cmd spelling',()=>{
 const user=Object.freeze({PathExt:'.COM;.EXE;.BAT;.CMD;.VBS;.JS;.CmD;.CMDEXE;',API_TOKEN:'private-parent-token'})
 const manager=Object.freeze({PATH:'native-pinned-path'})
 const env=standardSeedManagerEnvironment(manager,user)
 assert.deepEqual(env,{PATH:'native-pinned-path',PathExt:'.COM;.EXE;.BAT;.cmd;.VBS;.JS;.cmd;.CMDEXE;',npm_config_offline:'true',npm_config_ignore_scripts:'true'})
 assert.equal(user.PathExt,'.COM;.EXE;.BAT;.CMD;.VBS;.JS;.CmD;.CMDEXE;');assert.equal(manager.PATHEXT,undefined)
 // Preserve effective case-insensitive key identity, including an explicit
 // override, and never introduce a token absent in the user's extension list.
 assert.equal(standardSeedManagerEnvironment({PATHEXT:'.EXE;.cMd'},{PathExt:'.COM;.CMD'}).PATHEXT,'.EXE;.cmd')
 assert.equal(standardSeedManagerEnvironment({PathExt:'.BAT;.CMD'},{PathExt:'.COM;.CMD'}).PathExt,'.BAT;.cmd')
 const duplicate=standardSeedManagerEnvironment({PathExt:'.BAT;.CMD'},{PATHEXT:'.COM;.CMD'})
 assert.equal(duplicate.PATHEXT,'.COM;.cmd');assert.equal(duplicate.PathExt,'.BAT;.CMD') // first lexical key still wins on Windows
 assert.equal(standardSeedManagerEnvironment({}, {PATHEXT:'.COM;.EXE'}).PATHEXT,'.COM;.EXE')
 assert.equal(standardSeedManagerEnvironment({}, {PATHEXT:''}).PATHEXT,'')
 assert(!Object.hasOwn(standardSeedManagerEnvironment({},{}),'PATHEXT')) // original pnpm fallback
})

test('ordinary active and isolated reference native add share one exact producer environment',()=>{
 const source=readFileSync(new URL('../apps/pair-web/standard-profile-boot.mjs',import.meta.url),'utf8')
 assert.equal(source.match(/const seedManagerEnvironment=standardSeedManagerEnvironment\(packageManager.env\)/g)?.length,1)
 const reference=source.slice(source.indexOf('const runNativeReferenceAdd='),source.indexOf('const verifyManagedWindowsShims='))
 const active=source.slice(source.indexOf('runNativeAdd:async(paths)=>'),source.indexOf('inspectSelected:async(name)=>'))
 assert(reference.includes('env:{...seedManagerEnvironment,DSH_HOME:home}'))
 assert(active.includes('env:{...seedManagerEnvironment,DSH_HOME:profileRoot}'))
 assert(!reference.includes('...packageManager.env'));assert(!active.includes('...packageManager.env'))
 for(const route of [active,reference])assert(route.includes("'--offline','--ignore-scripts'"))
})
