// Called only after the actual native relocation and complete byte verification.
// No product Host, launcher start, installer, profile or real user library.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,realpath,writeFile,lstat} from 'node:fs/promises'
import {dirname,join,resolve,relative,isAbsolute,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {localSourceIdentity,verifySourceIdentity} from '../../scripts/pair-release-manifest.mjs'
import {verifyDocumentSourceStage,assertWindowsSourceAssemblyNotLaunchable} from '../../scripts/pair-web.mjs'
import {verifyWindowsDocumentComponent} from '../../apps/pair-web/windows-document-runtime.mjs'
import {observeWindowsAssemblySignatures,assemblyPackageRoster,WINDOWS_ASSEMBLY_SCOPE} from '../../apps/pair-web/windows-product-assembly.mjs'
import {makeCarrierPins} from '../../scripts/pair-delivery-pins.mjs'
import {inspectNativeMaskScanner} from '../windows-wikiskill-intent/inspect-mask-scanner.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const read=async p=>JSON.parse(await readFile(p,'utf8'))
const source=fileURLToPath(new URL('../../',import.meta.url))
const [targetArg,buildArg,identityArg,outputArg,...extra]=process.argv.slice(2)
assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
assert(targetArg&&buildArg&&identityArg&&outputArg&&!extra.length)
const target=await realpath(targetArg),build=await realpath(buildArg),out=resolve(outputArg)
assert.equal(target,resolve(targetArg));assert.equal(build,resolve(buildArg))
const within=(parent,child)=>{const r=relative(parent,child);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
assert(!within(target,out)&&!within(build,out)&&!within(source,out),'Receipt must be outside source and sealed artifacts')
const identity=await read(resolve(identityArg));verifySourceIdentity(localSourceIdentity(identity.releaseTag,{candidate:true}),identity)
const manifestFile=join(target,'pair-runtime-prototype.json'),bytes=await readFile(manifestFile),m=JSON.parse(bytes)
assert.equal(m.pair,identity.pairCommit);assert.equal(m.platformScope,WINDOWS_ASSEMBLY_SCOPE);assert.equal(m.releaseQualified,false)
const kb=m.nativeComponents.kbLite,doc=m.nativeComponents.documentProcessing
const marker=await read(join(build,'pair-source-build.json'))
assert.equal(marker.commit,m.pair);assert.equal(marker.windowsAssembly.scope,WINDOWS_ASSEMBLY_SCOPE)
assert.throws(()=>assertWindowsSourceAssemblyNotLaunchable(marker),/not eligible to start/)
const launcherPath=join(target,'pair-runtime-prototype.mjs'),s=await lstat(launcherPath)
assert(s.isFile()&&!s.isSymbolicLink()&&await realpath(launcherPath)===launcherPath)
assert.equal(sha(await readFile(launcherPath)),m.files['pair-runtime-prototype.mjs'].sha256)
const launcher=await import(pathToFileURL(launcherPath).href)
assert.throws(()=>launcher.assertWindowsAssemblyNotLaunchable(m),/not qualified/)
await assert.rejects(()=>launcher.verifyWindowsLaunch(target,m),/internal verification only/)
assert.throws(()=>makeCarrierPins(identity,m,{},{}),/full source assembly qualification cannot be an installer/)
const resolutionHome=join(dirname(dirname(out)),'unbound-native-resolution')
assert(!within(target,resolutionHome)&&!within(build,resolutionHome)&&!within(source,resolutionHome)&&!within(dirname(out),resolutionHome))
const {common,lite}=await verifyDocumentSourceStage({upstream:join(target,'upstream'),kbLite:true,resolutionHome})
assert.deepEqual(kb.documentPlugin,{name:common.name,version:common.version,...assemblyPackageRoster(common.root)})
assert.deepEqual(kb.litePlugin,{name:lite.component,version:(await read(join(lite.root,'package.json'))).version,...assemblyPackageRoster(lite.root)})
assert.deepEqual(kb.sourceProvenance,lite.sourceProvenance)
const component=join(target,'native/document-processing'),verified=await verifyWindowsDocumentComponent(component)
assert.equal(verified.manifestSha256,doc.manifestSha256);assert.equal(verified.physicalFiles,929)
const proof=await read(join(target,kb.receipt)),sig=observeWindowsAssemblySignatures(component)
assert.deepEqual(sig,proof.signatures)
assert.equal((await read(join(target,'release-info/source-identity.json'))).pairCommit,m.pair)
// Use the sealed product's existing exact source-and-compiled qualifier,
// not an alternate scanner or a test double. Both strings are synthetic.
const plugin=join(target,'upstream/.pair-plugins/kb-lite')
const scannerModule=join(plugin,'host/native-mask-scanner.mjs')
assert.equal(sha(await readFile(scannerModule)),m.files['upstream/.pair-plugins/kb-lite/host/native-mask-scanner.mjs'].sha256)
const nativeMaskScanner=await inspectNativeMaskScanner({nativeModuleRoot:join(target,'upstream/apps/cli'),stagedPluginRoot:plugin})
// Preserve path-free actual diagnostics even when the existing loader
// refuses the scanner. That failure prevents the assembly success record
// and the subsequent journal step, without discarding the failed evidence.
await writeFile(join(dirname(out),'native-mask-scanner.json'),JSON.stringify({pair:m.pair,manifestSha256:sha(bytes),...nativeMaskScanner},null,2)+'\n',{flag:'wx'})
assert.equal(nativeMaskScanner.nativeScannerQualified,true,'Existing native scanner qualification unavailable')
assert.equal(nativeMaskScanner.loaderCalled,true);assert.equal(nativeMaskScanner.loaderAvailable,true)
assert.equal(nativeMaskScanner.benign,false);assert.equal(nativeMaskScanner.positive,true)
assert.equal(nativeMaskScanner.members.length,6)
for(const member of nativeMaskScanner.members){
 const key='upstream/packages/util/text-secrets/'+member.name
 assert.equal(member.status,'ok');assert.equal(member.actualSha256,m.files[key].sha256);assert.equal(member.bytes,m.files[key].size)
}
const sbom=await read(join(target,'release-info/runtime-sbom.json'))
for(const name of ['Node.js','CPython','Google Knowledge Compiler','pypdf','openpyxl','python-docx','python-pptx'])assert(sbom.components.some(c=>c.name===name),'Required native SBOM entry '+name)
const result={schema:'pair-windows-full-assembly-native-receipt/v1',scope:WINDOWS_ASSEMBLY_SCOPE,pair:m.pair,manifestSha256:sha(bytes),physicalFiles:Object.keys(m.files).length,
  links:Object.keys(m.links).length,logicalBytes:m.logicalBytes,packages:m.packages.length,
  stagedPluginResolutionVerified:true,documentPlugin:kb.documentPlugin,litePlugin:kb.litePlugin,sourceProvenance:kb.sourceProvenance,
  documentManifestSha256:verified.manifestSha256,documentPhysicalFiles:verified.physicalFiles,signatures:sig,
  nativeMaskScanner,
  sourceStartRefused:true,sealedStartRefused:true,installerRefused:true,productActivated:false,storageQualified:false,installerQualified:false,releaseQualified:false}
await writeFile(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify(result))
