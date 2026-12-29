// Real component bytes in a synthetic manifest-shaped fixture only. Mac host
// cannot perform Windows source preparation, publisher validation, assembly,
// activation, or installation through this test.
import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {join,dirname,relative,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {windowsAssemblyOptions,verifyWindowsAssemblyDocument,assemblyPackageRoster,WINDOWS_ASSEMBLY_SCOPE,WINDOWS_PRODUCT_SCOPE,WINDOWS_ASSEMBLY_SIGNATURE_COMMAND,parseWindowsAssemblySignatureResult} from '../apps/pair-web/windows-product-assembly.mjs'
import {stageDocumentProcessingPlugin} from '../apps/pair-web/document-processing-runtime.mjs'
import {stageKcLiteNativePlugin} from '../apps/pair-web/kb-lite-native.mjs'
import {verifyWindowsDocumentComponent} from '../apps/pair-web/windows-document-runtime.mjs'
import {WIN_SIGNED,windowsDocumentMetadata} from '../plugins/document-processing/host/windows-runtime-contract.mjs'
import {makeWindowsAssemblyMetadata,makeWindowsProductMetadata,verifyWindowsDocumentOuterManifest,assertWindowsAssemblyNotLaunchable,physicalWindows,verifyWindowsLaunch,startupInventory,requireWindowsProductCarrier} from '../scripts/pair-runtime-prototype.mjs'
import {appendWindowsAssemblySbom} from '../scripts/pair-runtime-delivery.mjs'
import {assertWindowsSourceAssemblyNotLaunchable} from '../scripts/pair-web.mjs'
import {makeCarrierPins,admitUnmodifiedManifest} from '../scripts/pair-delivery-pins.mjs'
import {inspectNativeMaskScanner} from '../qualification/windows-wikiskill-intent/inspect-mask-scanner.mjs'
const repo=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const sha=b=>createHash('sha256').update(b).digest('hex')
const source=process.env.PAIR_WIN_FULL_ASSEMBLY_TEST_COMPONENT
const scratch=process.env.PAIR_WIN_FULL_ASSEMBLY_TEST_SCRATCH
const historical=process.env.PAIR_WIN_FULL_ASSEMBLY_TEST_STOCK
const manifestFile='pair-runtime-prototype.json'
test('explicit native assembly option is never a source start or Mac donor',async()=>{
 assert.equal(windowsAssemblyOptions({},'prepare'),undefined)
 assert.throws(()=>windowsAssemblyOptions({'windows-assembly-component-root':'C:/fixture'},'start','win32','x64'))
 assert.throws(()=>windowsAssemblyOptions({'windows-assembly-component-root':'/fixture'},'prepare','darwin','arm64'))
 assert.throws(()=>windowsAssemblyOptions({'windows-assembly-component-root':'C:/fixture','document-runtime-root':'C:/other'},'prepare','win32','x64'))
 if(process.platform!=='win32')await assert.rejects(()=>verifyWindowsAssemblyDocument({componentRoot:'/no-input',source:'/other',work:'/work'}),/Native Windows assembly only/)
 assert.doesNotThrow(()=>assertWindowsSourceAssemblyNotLaunchable({status:'ready'}))
 assert.throws(()=>assertWindowsSourceAssemblyNotLaunchable({windowsAssembly:{scope:WINDOWS_ASSEMBLY_SCOPE}}),/not eligible to start/)
 assert.throws(()=>assertWindowsAssemblyNotLaunchable({platformScope:WINDOWS_ASSEMBLY_SCOPE}),/not qualified/)
 assert.throws(()=>assertWindowsAssemblyNotLaunchable({nativeComponents:{kbLite:{kind:'PAIR-native-KC-Lite-Windows-assembly-only'}}}),/not qualified/)
})
test('Windows assembly signature check uses the known official PowerShell 7 builder API; wrong edition or bad publisher receipts refuse',()=>{
 const command=WINDOWS_ASSEMBLY_SIGNATURE_COMMAND
 for(const item of ['PSEdition -ne "Core"','PSVersion.Major -ne 7',
   String.raw`Microsoft.PowerShell.Security\Get-AuthenticodeSignature -LiteralPath $env:PAIR_ASSEMBLY_SIGNATURE_FILE`,
   String.raw`Microsoft.PowerShell.Utility\ConvertTo-Json -Compress`])assert(command.includes(item),item)
 assert.doesNotMatch(command,/ModuleBase|Import-Module|Set-ExecutionPolicy|ExecutionPolicy\s+Bypass|Unblock-File|PSModulePath\s*=|SkipEditionCheck|Invoke-Expression/i)
 const source=readFileSync(join(repo,'apps/pair-web/windows-product-assembly.mjs'),'utf8')
 assert(source.includes("join(programFiles,'PowerShell','7','pwsh.exe')"))
 assert(!source.includes("join(system,'System32','WindowsPowerShell'"))
 // These are synthetic JSON shapes, never native publisher observations.
 const good={status:'Valid',subject:'CN=Python Software Foundation',thumbprint:'a'.repeat(40),
  edition:'Core',psVersion:'7.5.0'}
 const pin=WIN_SIGNED['python.exe']
 assert.deepEqual(parseWindowsAssemblySignatureResult(JSON.stringify(good),'python.exe',pin),
  {file:'python.exe',sha256:pin.sha256,status:good.status,subject:good.subject,thumbprint:good.thumbprint})
 for(const edit of [{edition:'Desktop'},{psVersion:'5.1.20348.1'},{psVersion:'8.0.0'},
  {status:'NotSigned'},{status:'HashMismatch'},{subject:'CN=Unexpected'},{thumbprint:'bad'},{thumbprint:null}])
   assert.throws(()=>parseWindowsAssemblySignatureResult(JSON.stringify({...good,...edit}),'python.exe',pin))
})

test('actual shared component and two currently staged sources seal one internal manifest; no product, native signature or activation claim',
 {skip:!source||!scratch||!historical?'Provide retained verified W0 data, historical Mac ABI fixture and disposable QA root':false},async t=>{
  assert.equal(process.platform,'darwin','Data-only Mac control')
  const fixture=realpathSync(mkdtempSync(join(realpathSync(scratch),'wfa-')))
  t.after(()=>rmSync(fixture,{recursive:true,force:true}))
  const stage=join(fixture,'r'),host=join(stage,'upstream')
  mkdirSync(join(host,'apps/cli'),{recursive:true});mkdirSync(join(host,'.pair-plugins'))
  writeFileSync(join(host,'apps/cli/package.json'),JSON.stringify({name:'@pair/agent-runtime',version:'0.4.0-rc.2',dependencies:{}}))
  const doc=await stageDocumentProcessingPlugin({source:repo,upstream:host})
  const lite=await stageKcLiteNativePlugin({root:repo,upstream:host})
  assert.equal(doc.name,'@pair/document-processing');assert.equal(lite.component,'@pair/kb-lite')
  // No Host is launched. Remove only the four symlinks our own Mac stage
  // created; the test checks pre-realization typed Windows alias inventory,
  // not NTFS junction behavior.
  const links={},linkTypes={}
  for(const [name,dir] of [['@pair/document-processing','document-processing'],['@pair/kb-lite','kb-lite']])for(const anchor of ['upstream/node_modules/','upstream/apps/cli/node_modules/']){
   links[anchor+name]='upstream/.pair-plugins/'+dir;linkTypes[anchor+name]='junction'
   rmSync(join(stage,anchor+name))
  }
  const docRoot=join(stage,'native/document-processing')
  mkdirSync(dirname(docRoot))
  await verifyWindowsDocumentComponent(source)
  cpSync(source,docRoot,{recursive:true,errorOnExist:true,force:false})
  await verifyWindowsDocumentComponent(docRoot)
  const helper='upstream/packages/util/text-secrets/lib/index.js'
  for(const key of [helper,...['package.json','src/index.ts','src/credential-formats.ts','src/credential-scanner.ts','src/format-tables.ts'].map(p=>'upstream/packages/util/text-secrets/'+p)]){
   mkdirSync(dirname(join(stage,key)),{recursive:true});cpSync(join(historical,key),join(stage,key))
  }
  const scanner=await inspectNativeMaskScanner({nativeModuleRoot:join(host,'apps/cli'),stagedPluginRoot:lite.root})
  assert.equal(scanner.nativeScannerQualified,true);assert.equal(scanner.members.length,6)
  assert(scanner.members.every(r=>r.status==='ok'&&r.actualSha256===r.expectedSha256))
  assert.equal(scanner.benign,false);assert.equal(scanner.positive,true)
  const missing=await inspectNativeMaskScanner({nativeModuleRoot:join(fixture,'missing/apps/cli'),stagedPluginRoot:lite.root})
  assert.equal(missing.nativeScannerQualified,false);assert.equal(missing.loaderCalled,false)
  for(const name of ['35-document-processing.patch.yml','40-kb-lite.patch.yml']){
   const dest=join(stage,'integration/paired-native-web-030/source-dev',name)
   mkdirSync(dirname(dest),{recursive:true});cpSync(join(repo,'apps/pair-web/profiles',name),dest)
  }
  const m={schema:1,kind:'PAIR-Web-Pi-runtime-prototype',node:'24.22.3',platform:'win32',arch:'x64',pair:'a'.repeat(40),
   dsh:'b'.repeat(40),provider:'c'.repeat(40),provenance:{dshTree:'d'.repeat(40)},platformScope:WINDOWS_ASSEMBLY_SCOPE,releaseQualified:false,
   packages:[{name:doc.name,version:doc.version,path:'.pair-plugins/document-processing'},{name:lite.component,version:JSON.parse(readFileSync(join(lite.root,'package.json'))).version,path:'.pair-plugins/kb-lite'},
   {name:'@deepseek-ai/dsh-util-text-secrets',version:'0.4.0-rc.1',path:'packages/util/text-secrets'}],links,linkTypes,files:{}}
  const lock=JSON.parse(readFileSync(join(lite.root,'runtime/kc-original-source-lock.json')))
  const originalRows=Object.keys(lock.files).sort().map(p=>[p,lock.files[p].bytes,lock.files[p].sha256,lock.files[p].mode])
  const sourceProvenance={kind:'git-tree-and-physical-bytes/v1',upstreamCommit:lock.commit,upstreamTree:'97027392376cfc639fc09b6a0ef3d6e7b0e77d05',
   sourceLockSha256:sha(readFileSync(join(lite.root,'runtime/kc-original-source-lock.json'))),rosterSha256:sha(JSON.stringify(originalRows)),fileCount:originalRows.length}
  // Synthetic metadata rows exercise shape only. No native signature was
  // observed here; the actual builder independently observes every PE on
  // native Windows before it creates assembly metadata.
  const signatures=Object.entries(WIN_SIGNED).map(([file,pin])=>({file,sha256:pin.sha256,status:'Valid',subject:'CN=Python Software Foundation',thumbprint:'0'.repeat(40)}))
  const assembled=makeWindowsAssemblyMetadata({pair:m.pair,documentPlugin:{name:doc.name,version:doc.version,...assemblyPackageRoster(doc.root)},
   litePlugin:{name:lite.component,version:m.packages[1].version,...assemblyPackageRoster(lite.root)},sourceProvenance,signatures})
  m.nativeComponents=assembled.nativeComponents
  mkdirSync(dirname(join(stage,assembled.receipt)),{recursive:true});writeFileSync(join(stage,assembled.receipt),assembled.bytes)
  const walk=dir=>{for(const e of readdirSync(dir,{withFileTypes:true})){
   const p=join(dir,e.name);if(e.isDirectory())walk(p);else{assert(e.isFile());const b=readFileSync(p);m.files[relative(stage,p).split(sep).join('/')]={size:b.length,sha256:sha(b),mode:statSync(p).mode&0o777}}
  }}
  walk(stage);m.logicalBytes=Object.values(m.files).reduce((n,r)=>n+r.size,0)
  writeFileSync(join(stage,manifestFile),JSON.stringify(m))
  assert.equal(verifyWindowsDocumentOuterManifest(m),true)
  await physicalWindows(stage,m,false)
  await assert.rejects(()=>verifyWindowsLaunch(stage,m),/internal verification only/)
  const id={pairCommit:m.pair,upstream:{commit:m.dsh,tree:m.provenance.dshTree},provider:{revision:m.provider},
   documentRuntime:{knowledgeCompiler:{revision:lock.commit,version:lock.version},windowsInternalCandidate:{manifestSha256:windowsDocumentMetadata().manifestSha256}}}
  const sbom={components:[]};await appendWindowsAssemblySbom(stage,m,id,sbom)
  assert.equal(sbom.components.length,12)
  assert(sbom.components.some(c=>c.name==='Google Knowledge Compiler'))
  assert.throws(()=>makeCarrierPins(id,m,{},{}),/full source assembly qualification cannot be an installer/)
  for(const mutate of [
   x=>x.releaseQualified=true,
   x=>delete x.nativeComponents.kbLite,
   x=>delete x.files['upstream/.pair-plugins/kb-lite/vendor/knowledge-compiler/LICENSE'],
   x=>delete x.files['upstream/packages/util/text-secrets/src/credential-scanner.ts'],
   x=>x.files['other/python.exe']=x.files['native/document-processing/dependencies/python/python.exe'],
   x=>delete x.links['upstream/apps/cli/node_modules/@pair/kb-lite'],
   x=>x.nativeComponents.kbLite.activation='active',
   x=>x.nativeComponents.kbLite.documentPlugin.files++,
   x=>x.platformScope='win32-x64-core-plus-document-private-qualification'
  ]){const bad=structuredClone(m);mutate(bad);assert.throws(()=>verifyWindowsDocumentOuterManifest(bad))}
  // The new product-intended graph has its own descriptor and proof. Real
  // startup requires the existing sealed carrier and full boot inventory.
  // This is a data fixture only, using actual W0 bytes, not a native run.
  const product=makeWindowsProductMetadata({pair:m.pair,documentPlugin:assembled.nativeComponents.kbLite.documentPlugin,
   litePlugin:assembled.nativeComponents.kbLite.litePlugin,sourceProvenance,signatures})
  assert.notEqual(product.receipt,assembled.receipt)
  const relabeled={...m,platformScope:WINDOWS_PRODUCT_SCOPE};assert.throws(()=>verifyWindowsDocumentOuterManifest(relabeled))
  rmSync(join(stage,assembled.receipt));delete m.files[assembled.receipt]
  m.platformScope=WINDOWS_PRODUCT_SCOPE;m.nativeComponents=product.nativeComponents
  writeFileSync(join(stage,product.receipt),product.bytes,{flag:'wx'})
  m.files[product.receipt]={size:product.bytes.length,sha256:sha(product.bytes),mode:statSync(join(stage,product.receipt)).mode&0o777}
  m.logicalBytes=Object.values(m.files).reduce((n,r)=>n+r.size,0);writeFileSync(join(stage,manifestFile),JSON.stringify(m))
  assert.equal(verifyWindowsDocumentOuterManifest(m),true)
  await physicalWindows(stage,m,false)
  // This physical component fixture lacks the actual compiled core boot
  // inventory and native junction realization. It must not verify as launchable.
  await assert.rejects(()=>verifyWindowsLaunch(stage,m))
  assert.throws(()=>makeCarrierPins(id,m,{},{}))
  assert.throws(()=>requireWindowsProductCarrier(m,undefined,{connected:false}),/approved verified installation carrier/)
  assert.throws(()=>requireWindowsProductCarrier(m,'a'.repeat(64),{connected:false}),/approved verified installation carrier/)
  assert.throws(()=>assertWindowsSourceAssemblyNotLaunchable({windowsAssembly:{scope:WINDOWS_PRODUCT_SCOPE}}),/not eligible to start/)
  // Pure positive metadata plan with representative direct core file pins;
  // this is not a physical startup, a signature claim or archive approval.
  const pinned=structuredClone(m),pnpm='upstream/node_modules/.pnpm/pnpm@11.28.5/node_modules/pnpm',alias='upstream/node_modules/pnpm'
  const base=['pair-runtime-prototype.mjs','upstream/apps/cli/lib/bin.js',...['source-dev/product.patch.yml','source-dev/10-engineering.patch.yml','source-dev/20-meeting.patch.yml','release/mac-20261215/30-settings.patch.yml'].map(x=>'integration/paired-native-web-030/'+x),pnpm+'/bin/pnpm.cjs']
  for(const name of base)pinned.files[name]={size:1,sha256:'a'.repeat(64),mode:420}
  pinned.links[alias]=pnpm;pinned.linkTypes[alias]='junction';pinned.logicalBytes=Object.values(pinned.files).reduce((n,r)=>n+r.size,0)
  const inventory=startupInventory(pinned);assert.equal(inventory.total,20);assert.equal(inventory.files.length,15);assert.equal(inventory.componentAliases.length,4)
  assert.throws(()=>makeCarrierPins(id,pinned,{},{}),/Missing exact reviewed optimization/)
  const digest='c'.repeat(64),policyLockSha256='d'.repeat(64),archive={bytes:100,sha256:'e'.repeat(64)}
  // New explicit full-retention admission remains a different receipt,
  // and no historical assembly/core-only/optimized payload can enter it.
  const fullId={...id,scope:'private-native-candidate'},raw=Buffer.from(JSON.stringify(pinned)),manifestSha256=createHash('sha256').update(raw).digest('hex')
  const whole={schema:1,kind:'PAIR-native-unmodified-payload-admission',pair:m.pair,archive,manifestSha256,originalManifestSha256:manifestSha256}
  admitUnmodifiedManifest(fullId,raw,Buffer.from(raw))
  assert.equal(makeCarrierPins(fullId,pinned,whole,{archive,manifestSha256}).release.launchPreflightEntries,inventory.total)
  assert.throws(()=>admitUnmodifiedManifest(fullId,raw,Buffer.concat([raw,Buffer.from('\n')])),/Original full manifest changed/)
  assert.throws(()=>admitUnmodifiedManifest({...fullId,pairCommit:'0'.repeat(40)},raw,raw),/Wrong original product source/)
  for(const lock of [{...whole,originalManifestSha256:'f'.repeat(64)},{...whole,policyLockSha256:'d'.repeat(64)}])assert.throws(()=>makeCarrierPins(fullId,pinned,lock,{archive,manifestSha256}))
  assert.throws(()=>makeCarrierPins({...fullId,scope:'release-source'},pinned,whole,{archive,manifestSha256}))
  assert.throws(()=>makeCarrierPins(fullId,pinned,whole,{archive:{...archive,bytes:101},manifestSha256}),/Approved payload changed/)
  const altered=structuredClone(pinned);altered.leanOptimization={};assert.throws(()=>makeCarrierPins(fullId,altered,whole,{archive,manifestSha256}))
  pinned.leanOptimization={kind:'reviewed-file-only-native-source-build',sourcePair:m.pair,policyLockSha256,baseManifestSha256:'f'.repeat(64),retainedContentUnchanged:true,compiledGraphUnchanged:true,removedFiles:1,removedLogicalBytes:1}
  const approved={schema:1,kind:'PAIR-native-payload-admission',pair:m.pair,archive,manifestSha256:digest,policyLockSha256}
  const pins=makeCarrierPins(id,pinned,approved,{archive,manifestSha256:digest});assert.equal(pins.release.launchPreflightEntries,inventory.total)
  assert.throws(()=>makeCarrierPins(id,pinned,approved,{archive,manifestSha256:'0'.repeat(64)}),/Approved manifest changed/)
  const incomplete=structuredClone(pinned);delete incomplete.files['upstream/.pair-plugins/kb-lite/host/pair-native-plugin.mjs'];assert.throws(()=>makeCarrierPins(id,incomplete,approved,{archive,manifestSha256:digest}))
  const productSbom={components:[]};await appendWindowsAssemblySbom(stage,m,id,productSbom)
  assert.equal(productSbom.components.length,12)
  const mixed=structuredClone(m);mixed.nativeComponents.documentProcessing=assembled.nativeComponents.documentProcessing;assert.throws(()=>verifyWindowsDocumentOuterManifest(mixed))
 })

test('dedicated historical full assembly branch builds actual source, relocates verified bytes, retains only metadata',()=>{
 const wf=readFileSync(join(repo,'.github/workflows/pair-win-full-source-assembly.yml'),'utf8')
 const branch='qualification/windows-full-source-assembly-04rc1-20261228'
 assert(wf.includes('branches: ['+branch+', qualification/windows-full-product-04rc1-20261228]'))
 assert(wf.includes("if: github.ref == 'refs/heads/"+branch+"'"))
 assert.match(wf,/permissions:\n  contents: read\n/)
 for(const call of ['qualification/windows-document-runtime/stage.py fetch','qualification/windows-document-runtime/stage.py stage',
    'scripts/pair-web.mjs prepare --work $build --windows-assembly-component-root','scripts/pair-native-candidate-receipt.mjs',
    'scripts/pair-runtime-prototype.mjs assemble --source','scripts/pair-runtime-delivery.mjs --runtime',
    'scripts/pair-runtime-win-archive.py pack','scripts/pair-runtime-win-archive.py extract','realize-win --runtime','verify --runtime',
    'qualification/windows-full-assembly/native-receipt.mjs','Get-AuthenticodeSignature','SHA256SUMS',
    'qualification/windows-wikiskill-intent/proof.mjs','nativeScannerQualified','wikiskill-intent.json','wikiskill-intent-source.json',
    'qualification/windows-linked-writer/proof.mjs','linked-writer-ordinary-source.json','pythonChildTokenElevated','allMetadataPreservationQualified=$false'])
   assert(wf.includes(call),'Missing actual native '+call)
 assert(wf.includes("WINDOWS_STORAGE_UNQUALIFIED"))
 assert(wf.includes("platformScope -ne '"+WINDOWS_ASSEMBLY_SCOPE+"'"))
 assert(wf.includes('path: ${{ env.PAIR_CI_ROOT }}/receipts/'))
 assert.equal(wf.match(/actions\/upload-artifact@v4/g)?.length,2)
 assert.match(wf,/Retain exact complete full native producer[^\n]*\n +if: success\(\) && github.ref == 'refs\/heads\/qualification\/windows-full-product-04rc1-20261228'/)
 assert.match(wf,/Retain private metadata receipts only, no runtime ZIP or release[\s\S]*?path: \$\{\{ env.PAIR_CI_ROOT \}\}\/receipts\//)
 assert(wf.indexOf('qualification/windows-full-assembly/native-receipt.mjs')<wf.indexOf('qualification/windows-wikiskill-intent/proof.mjs'))
 assert(wf.indexOf('qualification/windows-wikiskill-intent/proof.mjs')<wf.indexOf('qualification/windows-linked-writer/proof.mjs'))
 assert(wf.includes("if: always() && !cancelled() && steps.full_native_graph.outcome == 'success'"))
 assert(wf.includes('id: full_native_graph'))
 // Actual b44 native CI rejected the missing dedicated W0 input directory
 // before downloading anything. Only the dedicated new input is made; the
 // existing W0 no-overwrite and absent-output guards must remain unchanged.
 const w0Step=wf.slice(wf.indexOf('      - name: Stage exact W0 official'),wf.indexOf('      - name: Observe actual pinned Python signatures'))
 assert.match(w0Step,/\$inputRoot = Join-Path \$root 'i'/)
 assert.match(w0Step,/if \(Test-Path -LiteralPath \$inputRoot\) \{ throw 'Fresh dedicated W0 input directory required' \}/)
 assert.match(w0Step,/New-Item -ItemType Directory -Path \$inputRoot \| Out-Null\n +python -B qualification\/windows-document-runtime\/stage.py fetch --inputs \$inputRoot/)
 assert.match(w0Step,/stage --inputs \$inputRoot --out \(Join-Path \$root 'w'\)/)
 assert.doesNotMatch(w0Step,/Remove-Item|New-Item[^\n]+-Force/i)
 const publisherStep=wf.slice(wf.indexOf('      - name: Observe actual pinned Python signatures'),wf.indexOf('      - name: Normal frozen native build'))
 assert(publisherStep.includes("observeWindowsAssemblySignatures(component)"))
 assert(publisherStep.includes("receipts/w0-authenticode.json"))
 assert(publisherStep.includes("productActivated:false,releaseQualified:false"))
 assert(publisherStep.includes("if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }"))
 const outcomeStep=wf.slice(wf.indexOf('      - name: Checksum available metadata'),wf.indexOf('      - name: Retain private metadata receipts only'))
 for(const id of ['source_preflight','source_contracts','w0_component','w0_signature','native_compile','official_node','native_assemble','full_native_graph','wikiskill_journal','linked_writer']){
   assert(wf.includes('id: '+id));assert(outcomeStep.includes('steps.'+id+'.outcome'))
 }
 assert(outcomeStep.includes('job.status'))
 assert(outcomeStep.includes("'ci-step-outcomes.json'"))
 assert(outcomeStep.indexOf("'ci-step-outcomes.json'")<outcomeStep.indexOf('SHA256SUMS'))
 assert(outcomeStep.includes('productActivated=$false;storageQualified=$false;installerQualified=$false;releaseQualified=$false'))
 assert(wf.includes('realLinkedRegistryInvoked=$false;realSharedCoordinatorInvoked=$false'))
 assert(wf.includes('standardUserQualified=$false'))
 const linkedStep=wf.slice(wf.indexOf('      - name: Ordinary synthetic existing-note replacement'),wf.indexOf('      - name: Checksum available metadata'))
 assert(linkedStep.includes('git rev-parse HEAD'))
 assert(linkedStep.includes('git status --porcelain=v1 --untracked-files=all'))
 assert.match(linkedStep,/if \(\$LASTEXITCODE -ne 0 -or \$actualHead -ne \$env:GITHUB_SHA\)/)
 assert.match(linkedStep,/if \(\$LASTEXITCODE -ne 0 -or \$sourceStatus\)/)
 assert.match(linkedStep,/Assert-ExactLinkedSource\n +\$raw = & \$ownedNode qualification\/windows-linked-writer\/proof.mjs/)
 assert.match(linkedStep,/Assert-ExactLinkedSource\n +@\{pair=\$env:GITHUB_SHA;assemblyManifestSha256=/)
 assert.doesNotMatch(wf,/continue-on-error:\s*true/i)
 assert(wf.includes("if: always() && env.PAIR_CI_ROOT != ''"))
 assert.doesNotMatch(wf,/actions\/download-artifact|gh release|scripts\/pair-win-runtime-smoke.mjs|pair-web.mjs start|--executionpolicy|Unblock-File|Set-Acl|pair-carrier.mjs (?:start|setup)/i)
 const receipt=readFileSync(join(repo,'qualification/windows-full-assembly/native-receipt.mjs'),'utf8')
 for(const guarantee of ['verifySourceIdentity','verifyDocumentSourceStage','observeWindowsAssemblySignatures','verifyWindowsDocumentComponent',
   'assertWindowsSourceAssemblyNotLaunchable','assertWindowsAssemblyNotLaunchable','verifyWindowsLaunch','makeCarrierPins',
   'inspectNativeMaskScanner','nativeScannerQualified','native-mask-scanner.json',
   'productActivated:false','storageQualified:false','installerQualified:false','releaseQualified:false'])
   assert(receipt.includes(guarantee),'Missing native receipt check '+guarantee)
})
