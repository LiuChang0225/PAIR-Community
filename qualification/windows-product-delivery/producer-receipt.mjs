// Producer-only actual native physical graph receipt. This script grants no
// product or platform capability; the real sealed lifecycle is subsequent.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,realpath,lstat,writeFile} from 'node:fs/promises'
import {dirname,join,resolve,relative,isAbsolute,sep} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {localSourceIdentity,verifySourceIdentity} from '../../scripts/pair-release-manifest.mjs'
import {verifyDocumentSourceStage,assertWindowsSourceAssemblyNotLaunchable} from '../../scripts/pair-web.mjs'
import {verifyWindowsDocumentComponent} from '../../apps/pair-web/windows-document-runtime.mjs'
import {observeWindowsAssemblySignatures,assemblyPackageRoster} from '../../apps/pair-web/windows-product-assembly.mjs'
import {inspectNativeMaskScanner} from '../windows-wikiskill-intent/inspect-mask-scanner.mjs'
const scope='win32-x64-native-product-private-qualification'
const sha=b=>createHash('sha256').update(b).digest('hex'),read=async p=>JSON.parse(await readFile(p,'utf8'))
const [targetArg,buildArg,identityArg,outArg]=process.argv.slice(2)
assert.equal(process.argv.length,6);assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'24.22.3')
const target=await realpath(targetArg),build=await realpath(buildArg),out=resolve(outArg),root=fileURLToPath(new URL('../../',import.meta.url))
const within=(a,b)=>{const p=relative(a,b);return p===''||(!isAbsolute(p)&&p!=='..'&&!p.startsWith('..'+sep))}
assert.equal(target,resolve(targetArg));assert.equal(build,resolve(buildArg));assert.equal((await realpath(process.execPath)).toLowerCase(),join(target,'bin/node.exe').toLowerCase());assert(!within(target,out)&&!within(build,out)&&!within(root,out))
const id=await read(resolve(identityArg));verifySourceIdentity(localSourceIdentity(id.releaseTag,{candidate:true}),id)
const raw=await readFile(join(target,'pair-runtime-prototype.json')),m=JSON.parse(raw),digest=sha(raw)
assert.equal(m.pair,id.pairCommit);assert.equal(m.platformScope,scope);assert.equal(m.releaseQualified,false)
const kb=m.nativeComponents?.kbLite,doc=m.nativeComponents?.documentProcessing
assert.equal(kb?.kind,'PAIR-native-KC-Lite-Windows-local-qualification');assert.equal(doc?.manifestSha256,'777531cfc75b448d33e5fde20b4dcbb4516b6c6a47ece539ae91517fed109595')
const marker=await read(join(build,'pair-source-build.json'));assert.equal(marker.commit,m.pair);assert.equal(marker.windowsAssembly?.scope,scope)
// Unsealed Windows source start must never stand in for actual carrier boot.
assert.throws(()=>assertWindowsSourceAssemblyNotLaunchable(marker),/not eligible to start/)
const launcherPath=join(target,'pair-runtime-prototype.mjs'),st=await lstat(launcherPath)
assert(st.isFile()&&!st.isSymbolicLink()&&await realpath(launcherPath)===launcherPath);assert.equal(sha(await readFile(launcherPath)),m.files['pair-runtime-prototype.mjs'].sha256)
const launcher=await import(pathToFileURL(launcherPath).href)
assert.equal(launcher.verifyWindowsDocumentOuterManifest(m),true)
// Actual physical installation resolution through the existing original resolver.
const resolutionHome=join(dirname(dirname(out)),'unbound-native-resolution')
assert(!within(target,resolutionHome)&&!within(build,resolutionHome)&&!within(root,resolutionHome))
const {common,lite}=await verifyDocumentSourceStage({upstream:join(target,'upstream'),kbLite:true,resolutionHome})
assert.deepEqual(kb.documentPlugin,{name:common.name,version:common.version,...assemblyPackageRoster(common.root)})
assert.deepEqual(kb.litePlugin,{name:lite.component,version:(await read(join(lite.root,'package.json'))).version,...assemblyPackageRoster(lite.root)})
assert.deepEqual(kb.sourceProvenance,lite.sourceProvenance)
const component=join(target,'native/document-processing'),verified=await verifyWindowsDocumentComponent(component),sig=observeWindowsAssemblySignatures(component)
assert.equal(verified.manifestSha256,doc.manifestSha256);assert.equal(verified.physicalFiles,929)
const proof=await read(join(target,kb.receipt));assert.deepEqual(sig,proof.signatures)
assert.equal((await read(join(target,'release-info/source-identity.json'))).pairCommit,m.pair)
const plugin=join(target,'upstream/.pair-plugins/kb-lite')
const scannerModule=join(plugin,'host/native-mask-scanner.mjs');assert.equal(sha(await readFile(scannerModule)),m.files['upstream/.pair-plugins/kb-lite/host/native-mask-scanner.mjs'].sha256)
const nativeMaskScanner=await inspectNativeMaskScanner({nativeModuleRoot:join(target,'upstream/apps/cli'),stagedPluginRoot:plugin})
await writeFile(join(dirname(out),'native-mask-scanner.json'),JSON.stringify({pair:m.pair,manifestSha256:digest,...nativeMaskScanner},null,2)+'\n',{flag:'wx'})
assert.equal(nativeMaskScanner.nativeScannerQualified,true);assert.equal(nativeMaskScanner.loaderCalled,true);assert.equal(nativeMaskScanner.loaderAvailable,true)
assert.equal(nativeMaskScanner.benign,false);assert.equal(nativeMaskScanner.positive,true);assert.equal(nativeMaskScanner.members.length,6)
for(const row of nativeMaskScanner.members){const key='upstream/packages/util/text-secrets/'+row.name;assert.equal(row.status,'ok');assert.equal(row.actualSha256,m.files[key].sha256);assert.equal(row.bytes,m.files[key].size)}
const sbom=await read(join(target,'release-info/runtime-sbom.json'));for(const name of ['Node.js','CPython','Google Knowledge Compiler','pypdf','openpyxl','python-docx','python-pptx'])assert(sbom.components.some(c=>c.name===name))
const result={schema:'pair-windows-native-product-graph/v1',scope,pair:m.pair,manifestSha256:digest,physicalFiles:Object.keys(m.files).length,links:Object.keys(m.links).length,logicalBytes:m.logicalBytes,packages:m.packages.length,
 stagedPluginResolutionVerified:true,documentPlugin:kb.documentPlugin,litePlugin:kb.litePlugin,sourceProvenance:kb.sourceProvenance,documentManifestSha256:verified.manifestSha256,documentPhysicalFiles:929,signatures:sig,nativeMaskScanner,
 sourceStartRefused:true,productActivated:false,storageQualified:false,installerQualified:false,releaseQualified:false}
await writeFile(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result))
