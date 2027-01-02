import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {canonicalProductHostPlan} from '../apps/pair-web/canonical-product-host.mjs'
import {canonicalProductVersions,canonicalModelsPairPins,canonicalPortableSeedPins,renderCanonicalProductCohort,canonicalStandardProfileInventory,verifyCanonicalWindowsSourceProfile} from '../apps/pair-web/canonical-product-cohort.mjs'
import {standardSeedOrder,modelsSeedOrder} from '../apps/pair-web/standard-profile-seeds.mjs'
import {canonicalFactoryVariantSelection} from '../packages/agent-factory/build-canonical-factory.mjs'
import {canonicalWindowsSourceProduct} from '../qualification/windows-rc3/pack-standard-cohort.mjs'
import {rc3SourceProduct} from '../apps/pair-web/rc3-source-composition.mjs'
import {canonicalLock} from '../packages/host-integration/provider/canonical-runtime.mjs'
test('existing explicit source path is distinct from historical Windows ready state', async()=>{
 assert.notEqual(canonicalWindowsSourceProduct,rc3SourceProduct)
 const plan=await canonicalProductHostPlan()
 assert.equal(plan.productionActivation,false)
 assert.equal(plan.optionalRuntimeDefault,false)
 assert.equal(Object.values(plan.nativeSeatRoster).reduce((n,r)=>n+Object.keys(r).length,0),21)
 assert.equal(plan.nativeSeatRoster.base['agent-loop'],'@pair/agent-factory')
 assert.equal(plan.nativeSeatRoster.base['session-title'],'@deepseek-ai/dsh-session-title')
 assert.equal(plan.baseSource.dependencies['@pair/agent-factory'],'0.1.0-alpha.2')
 assert.equal(plan.productSource.dependencies['@pair/brand'],'0.2.1-alpha.7')
 assert(!Object.hasOwn(plan.productSource.dependencies,'@pair/copilot-kernel-runtime'))
 const launcher=await readFile(new URL('../scripts/pair-runtime-prototype.mjs',import.meta.url),'utf8')
 assert(launcher.includes("assert.equal(marker.status,canonical?'canonical-source-components-only':'ready')"))
 assert(launcher.includes('verifyCanonicalSourceBuild'))
})
test('same reviewed current Factory source can be selected explicitly without admitting native Windows runtime',()=>{
 const options={platform:'win32',arch:'x64',product:true,nativeStop:true}
 assert.throws(()=>canonicalFactoryVariantSelection(options),/PLATFORM_UNQUALIFIED/)
 assert.deepEqual(canonicalFactoryVariantSelection({...options,windowsSourceOnly:true}),{currentPredecessor:true,nativeStop:true,windowsSourceOnly:true})
 for(const override of [{platform:'darwin'},{arch:'arm64'},{product:false},{nativeStop:false}])assert.throws(()=>canonicalFactoryVariantSelection({...options,windowsSourceOnly:true,...override}),/SOURCE_ONLY_REQUIRED/)
 assert.deepEqual(canonicalFactoryVariantSelection({platform:'darwin',arch:'arm64',product:true,nativeStop:true}),{currentPredecessor:true,nativeStop:true,windowsSourceOnly:false})
})
test('canonical portable paired models are not interchangeable with historical five, foreign platform or stale archive',()=>{
 assert.deepEqual(Object.keys(canonicalProductVersions),modelsSeedOrder)
 assert.deepEqual(modelsSeedOrder.slice(0,5),standardSeedOrder)
 assert.equal(canonicalProductVersions[modelsSeedOrder[0]],canonicalProductVersions[modelsSeedOrder.at(-1)])
 assert.equal(canonicalProductVersions['@pair/kb-lite'],'0.1.0-rc.10')
 assert.equal(canonicalProductVersions['@pair/document-processing'],'0.1.6')
 assert.equal(canonicalProductVersions['@pair/meeting-notes'],'0.4.0-rc.1-pair.12')
 assert.equal(canonicalPortableSeedPins['@pair/document-processing'],'6642c83ce5fce0b353397398d67992facea8dda5b170e2c3ed69b8b6a011c6dd')
 assert.equal(canonicalPortableSeedPins['@pair/kb-lite'],'3811ea3b5078c2dee96aabe8e9bfa2f265e712ba0c1886c453c221e72d974cc9')
 assert.equal(Object.keys(canonicalModelsPairPins).length,2)
 const empty=new Map(modelsSeedOrder.map(n=>[n,Buffer.from('wrong')]))
 assert.throws(()=>renderCanonicalProductCohort({archives:empty,platform:'not-native'}),/different native platform/)
 if(['darwin-arm64','win32-x64'].includes(process.platform+'-'+process.arch)){
  assert.throws(()=>renderCanonicalProductCohort({archives:new Map([...empty].slice(0,5))}),/Exact six/)
  assert.throws(()=>renderCanonicalProductCohort({archives:empty}),/archive identity differs/)
 }
})
test('current Windows hosted qualification is exact same-repository PR head or manual, public/read-only, with native source and NTFS runners',async()=>{
 const caller=await readFile(new URL('../.github/workflows/pair-win-canonical-ntfs-qualification.yml',import.meta.url),'utf8')
 const shared=await readFile(new URL('../.github/workflows/pair-win-canonical-native-job.yml',import.meta.url),'utf8')
 const workflow=shared.split('      - name: Verify pinned official age and prepare canonical ciphertext after actual successful G')[0]
 const trigger=caller.match(/^on:\n([\s\S]+?)^permissions:\n/m)?.[1]
 assert.match(caller,/uses: \.\/\.github\/workflows\/pair-win-canonical-native-job\.yml/)
 assert.match(caller,/custody_mode: none/)
 const ordinary=caller.split('  canonical-native-custody:\n')[0]
 assert.match(ordinary,/permissions:\n      contents: read[\s\S]*custody_mode: none/)
 assert.doesNotMatch(ordinary,/contents:\s*write|github\.token|secrets:|upload-artifact/i)
 assert.doesNotMatch(caller,/github\.token|secrets:|upload-artifact/i)
 assert.match(shared,/^on:\n  workflow_call:/m)
 assert.doesNotMatch(shared,/^permissions:|^    permissions:|secrets: inherit/m)
 assert(trigger)
 assert.deepEqual(trigger.match(/^  [a-z_]+:/gm),['  pull_request:','  workflow_dispatch:'])
 assert.match(trigger,/pull_request:\n    branches: \[main\]\n    types: \[opened, synchronize, reopened\]/)
 assert.doesNotMatch(workflow,/pull_request_target:|secrets\./)
 assert.match(workflow,/github\.event\.pull_request\.head\.repo\.full_name == github\.repository/)
 assert.match(caller,/expected_commit: \$\{\{ github\.event_name == 'pull_request' && github\.event\.pull_request\.head\.sha \|\| inputs\.expected_commit \}\}/)
 assert.match(workflow,/EXPECTED_COMMIT: \$\{\{ inputs\.expected_commit \}\}/)
 assert.match(workflow,/PAIR_SOURCE_SHA: \$\{\{ inputs\.expected_commit \}\}/)
 assert.match(workflow,/ref: \$\{\{ env\.EXPECTED_COMMIT \}\}/)
 assert.match(workflow,/PR_HEAD_REPOSITORY -cne \$env:GITHUB_REPOSITORY/)
 assert.match(workflow,/PR_BASE_REF -cne 'main'/)
 assert.match(workflow,/git merge-base --is-ancestor \$env:PR_BASE_SHA HEAD/)
 assert.match(trigger,/expected_commit:[\s\S]*required: true/)
 assert.match(caller,/^permissions:\n  contents: read\n\njobs:\n  canonical-native-source:/m)
 assert.deepEqual(workflow.match(/^    runs-on: .+$/gm),['    runs-on: windows-2025'])
 assert.deepEqual(workflow.match(/^    timeout-minutes: .+$/gm),['    timeout-minutes: 90'])
 assert.equal((workflow.match(/^      - uses: /gm)||[]).length,3)
 assert.match(workflow,/checkout@[0-9a-f]{40} # v4\n        if: \$\{\{ inputs\.custody_mode == 'none' /)
 assert.match(workflow,/Anonymous exact public source checkout for custody[\s\S]*git -c credential\.helper= -c http\.extraHeader= fetch --no-tags origin \$env:EXPECTED_COMMIT/)
 assert.match(workflow,/python-version: '3\.12\.10'\n          token: ''/)
 assert.match(workflow,/actions\/checkout@11d5960a326750d5838078e36cf38b85af677262/)
 assert.doesNotMatch(workflow,/uses: actions\/setup-node@/)
 assert.match(workflow,/https:\/\/nodejs\.org\/dist\/v24\.22\.3\/node-v24\.22\.3-win-x64\.zip/)
 assert.match(workflow,/e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f/)
 assert.match(workflow,/Length -ne 37762649/)
 assert.match(workflow,/Expand-Archive -LiteralPath \$download -DestinationPath \$extract/)
 assert.match(workflow,/\$env:GITHUB_PATH/)
 assert.match(workflow,/npm_execpath=\$npmCli/)
 assert.match(workflow,/npm_node_execpath=\$exe/)
 assert.match(workflow,/npm_config_prefix=\$dir/)
 assert.match(workflow,/PAIR_OFFICIAL_NODE_EXE=\$exe/)
 assert.match(workflow,/Get-Command node -CommandType Application -All/)
 assert.match(workflow,/Get-Command npm\.cmd -CommandType Application -All/)
 assert.match(workflow,/\$nodeCommands\[0\]\.Path/)
 assert.match(workflow,/\$npmCommands\[0\]\.Path/)
 assert.match(workflow,/function Test-ExactPhysicalPath/)
 assert.match(workflow,/\[IO\.Path\]::GetFullPath/)
 assert.match(workflow,/Resolve-Path -LiteralPath/)
 assert.match(workflow,/\[StringComparison\]::OrdinalIgnoreCase/)
 assert.match(workflow,/actual=\[\$actualPath\] expected=\[\$expectedPath\] same=\$same/)
 assert.match(workflow,/Official Node bytes=\$nodeBytes sha256=\$nodeSha Authenticode=/)
 assert.match(workflow,/Official Node\/npm physical path check failed:/)
 assert.match(workflow,/\$nodeExec = & \$expectedExe -p 'process\.execPath'/)
 assert.match(workflow,/npmPackage\.version -cne '11\.19\.1'/)
 assert.match(workflow,/\$nativeNpmVersion = & \$expectedExe \$expectedNpmCli --version/)
 assert.doesNotMatch(workflow,/npm-prefix\.js|\$cmdNpmVersion/)
 assert.equal((workflow.match(/^ +& \$env:PAIR_OFFICIAL_NODE_EXE /gm)||[]).length,12)
 assert.match(workflow,/Custody-only focused source and wrapper preflight[\s\S]*if: \$\{\{ inputs\.custody_mode == 'encrypted-custody-only' && inputs\.product_candidate == true \}\}[\s\S]*community-encrypted-custody\.test\.mjs[\s\S]*community-custody-archive\.test\.py/)
 assert.match(workflow,/if \(\$env:PAIR_G_PRODUCT_CANDIDATE -ceq '1'\) \{\n +& \$env:PAIR_OFFICIAL_NODE_EXE qualification\/windows-rc3\/community-canonical-product-candidate\.mjs \$root \$env:PAIR_OFFICIAL_NODE \$proofPath\n +\} else \{\n +& \$env:PAIR_OFFICIAL_NODE_EXE qualification\/windows-rc3\/canonical-sealed-start\.mjs \$root \$env:PAIR_OFFICIAL_NODE \$proofPath\n +\}/)
 assert.equal((workflow.match(/^          \$env:PATH = \$env:PAIR_OFFICIAL_NODE \+ \[IO\.Path\]::PathSeparator \+ \$env:PATH/gm)||[]).length,5)
 assert.doesNotMatch(workflow,/^          node (?:apps|scripts|packages|--input-type)/m)
 assert.match(workflow,/actions\/setup-python@a26af69be951a213d495a4c3e4e4022e16d87065/)
 assert.doesNotMatch(workflow,/contents:\s*write|actions\/upload-artifact|actions\/cache|continue-on-error:|gh release|git push|--execution-policy|Unblock-File/i)
 assert.match(workflow,/GITHUB_REPOSITORY -cne 'LiuChang0225\/PAIR-Community'[\s\S]+REPOSITORY_PRIVATE -cne 'false'/)
 assert.match(workflow,/EXPECTED_COMMIT -cne \$env:GITHUB_SHA/)
 assert.match(workflow,/persist-credentials: false/)
 assert.match(workflow,/python-version: '3\.12\.10'/)
 assert.match(workflow,/BuildNumber -lt 26100/)
 assert.match(workflow,/Get-Volume -DriveLetter C/)
 assert.match(workflow,/FileSystem -cne 'NTFS'/)
 assert.match(workflow,/\$root = 'C:\\PAIR-QA'/)
 assert.match(workflow,/Get-AuthenticodeSignature -LiteralPath \$expectedExe/)
 assert.match(workflow,/stage.py fetch --inputs/)
 const probe='packages/host-integration/session-authority/run-windows-publication-diagnostic.mjs'
 assert(workflow.indexOf(probe)>workflow.indexOf('Exact reviewed source $env:EXPECTED_COMMIT'))
 assert(workflow.indexOf(probe)<workflow.indexOf('stage.py fetch --inputs'))
 assert.match(workflow,/run-windows-publication-diagnostic\.mjs \(Join-Path \$env:PAIR_CI_ROOT 'publication-diagnostic'\) \$env:EXPECTED_COMMIT\n          if \(\$LASTEXITCODE -ne 0\) \{ exit \$LASTEXITCODE \}/)
 assert.match(workflow,/observeWindowsAssemblySignatures\(process.argv\[1\]\)/)
 assert.match(workflow,/scripts\/pair-web-rc3.mjs prepare --canonical-source-only/)
 assert.match(workflow,/packages\/host-integration\/session-authority\/run-windows-native-qualification.mjs/)
 assert.match(workflow,/releaseQualified=\$false;nativeSourceIntegrationComplete=\$false/)
 assert.match(workflow,/qualification\/windows-rc3\/canonical-sealed-start.mjs/)
 assert(workflow.indexOf('canonical-sealed-start.mjs')>workflow.indexOf('run-windows-native-qualification.mjs'))
 const nativeUpdate='qualification/windows-rc3/canonical-windows-update-e2e.mjs'
 assert(workflow.indexOf(nativeUpdate)>workflow.indexOf('canonical-sealed-start.mjs'))
 assert.match(workflow,/^          & \$env:PAIR_OFFICIAL_NODE_EXE qualification\/windows-rc3\/canonical-windows-update-e2e\.mjs \$root\n          if \(\$LASTEXITCODE -ne 0\) \{ exit \$LASTEXITCODE \}/m)
})

// Structural source fixture only: no fabricated native qualification receipt.
function canonicalDescriptor(){
 const hash='1'.repeat(64),packages=modelsSeedOrder.map(name=>{
  const stem=name.slice(6),version=canonicalProductVersions[name]
  return {name,version,archive:'pair-standard-seeds/pair-'+stem+'-'+version+'.tgz',sha256:canonicalPortableSeedPins[name]??hash,bytes:100,platforms:['win32-x64'],memberRoster:'pair-standard-seeds/'+stem+'.members.json',memberRosterSha256:hash,memberCount:1}
 })
 const b=packages[0],u=packages.at(-1)
 return {schema:2,catalog:'pair-standard-seeds/catalog.json',catalogSha256:hash,packages,modelsPair:{version:b.version,backend:b.name,backendSha256:b.sha256,ui:u.name,uiSha256:u.sha256,uiMemberRosterSha256:u.memberRosterSha256,uiMemberCount:u.memberCount,wireSha256:{providerAccount:canonicalLock.output['provider-account-wire.mjs'],azureSetup:canonicalLock.output['azure-setup-wire.mjs']}}}
}
test('schema2 current source inventory requires all six exact rows and paired native wire',()=>{
 assert.equal(canonicalStandardProfileInventory(canonicalDescriptor(),'win32-x64').length,13)
 for(const mutate of [
  d=>d.schema=1,d=>d.packages.pop(),d=>d.packages.reverse(),d=>d.packages[2].version='0.1.0-rc.4',
  d=>d.packages[2].sha256='2'.repeat(64),d=>d.packages[3].platforms=['darwin-arm64'],
  d=>d.packages[3].archive='../other.tgz',d=>d.packages[4].memberRoster=d.packages[3].memberRoster,
  d=>d.modelsPair.uiSha256='2'.repeat(64),d=>d.modelsPair.wireSha256.azureSetup='2'.repeat(64),
  d=>d.installAuthorized=true,d=>d.packages[3].unexpected=true
 ]){const d=canonicalDescriptor();mutate(d);assert.throws(()=>canonicalStandardProfileInventory(d,'win32-x64'))}
 if(process.platform!=='win32')assert.throws(()=>verifyCanonicalWindowsSourceProfile('/tmp',{}))
})

test('public native ownership map is derived from actual current source and owner contracts',async()=>{
 const read=p=>readFile(new URL('../'+p,import.meta.url))
 const sha=b=>createHash('sha256').update(b).digest('hex')
 const map=JSON.parse(await read('docs/pair-web/upstream-to-pair-map.json'))
 assert.equal(map.schema,'pair-community-native-source-map/v1')
 const lockBytes=await read(map.nativeSourceLock.path),lock=JSON.parse(lockBytes)
 assert.equal(sha(lockBytes),map.nativeSourceLock.sha256)
 assert.equal(map.upstream.commit,lock.upstreamRevision)
 assert.deepEqual(map.nativeSourceLock.rows,lock.files.map(row=>({target:row.target,source:row.source,upstreamBeforeSha256:row.before,currentSha256:row.after})))
 for(const row of map.nativeSourceLock.rows)assert.equal(sha(await read(row.source)),row.currentSha256)
 for(const row of map.communityOwnedContracts)assert.equal(sha(await read(row.path)),row.sha256)
})

test('same canonical fixture owns one explicit disposable base and current source identity',async()=>{
 const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8')
 const fixture=await read('qualification/windows-rc3/canonical-sealed-start.mjs')
 assert.match(fixture,/'setup','--base',base,'--runtime-root',installRoot/)
 assert.match(fixture,/'start','--base',base,'--no-open'/)
 assert.match(fixture,/'stop','--base',base/)
 assert.match(fixture,/current\?.pid===child.pid&&current.pair===m.pair/)
 assert.match(fixture,/canonicalSealedQualificationIdentity\(sourceId\)/)
 assert.doesNotMatch(fixture,/rc3DeliveryIdentity|child.kill\(/)
 const pack=await read('scripts/pair-win-carrier-pack.mjs')
 assert.match(pack,/assert.deepEqual\(identity,canonicalSealedQualificationIdentity\(verified\)\)/)
 assert.match(pack,/kind:carrierDescriptorKind/)
 const {carrierDescriptorKind}=await import('../distribution/windows/pair-carrier.mjs')
 assert.equal(carrierDescriptorKind,'PAIR-Windows-one-click-carrier')
 const pins=await read('scripts/pair-delivery-pins.mjs')
 for(const [left,right] of [['markerSha256','sourceBuildSha256'],['baselineReceiptSha256','nativeReceiptSha256'],['factorySha256','factorySha256'],['dshLockSha256','dshLockSha256']])assert(pins.includes('assert.equal(m.provenance.'+left+',identity.'+right+')'))
})
