// Internal builder-only qualification. No product boot, policy change,
// alternate interpreter, or runtime dependency install.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {lstatSync,readFileSync,realpathSync,readdirSync} from 'node:fs'
import {dirname,join,relative,resolve,isAbsolute,sep} from 'node:path'
import {createHash} from 'node:crypto'
import {verifyWindowsDocumentComponent} from './windows-document-runtime.mjs'
import {WIN_SIGNED,windowsDocumentMetadata} from '../../plugins/document-processing/host/windows-runtime-contract.mjs'

export const WINDOWS_ASSEMBLY_SCOPE='win32-x64-full-source-assembly-private-qualification'
export const WINDOWS_PRODUCT_SCOPE='win32-x64-native-product-private-qualification'
const sha=b=>createHash('sha256').update(b).digest('hex')
const inside=(a,b)=>{const r=relative(a,b);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep))}
const physical=(p,dir=false)=>{
 const s=lstatSync(p)
 assert(realpathSync(p)===p&&!s.isSymbolicLink()&&(dir?s.isDirectory():s.isFile()),'Assembly source must be physical')
 return s
}
export function windowsAssemblyOptions(values,cmd,platform=process.platform,arch=process.arch){
 const path=values['windows-assembly-component-root']
 if(path===undefined)return
 assert(cmd==='prepare'&&platform==='win32'&&arch==='x64','Windows assembly-only component applies only to native win32-x64 prepare')
 assert(!values['document-runtime-root']&&!values['document-runtime-manifest-sha256'],'Do not mix Windows assembly and Mac donor')
 assert(isAbsolute(path),'Use an absolute physical verified Windows document component root')
 return {componentRoot:path}
}
// Internal Windows CI builder uses the same official PowerShell 7 edition
// already used to verify the original signed W0 files in native CI. Avoid the
// documented cross-edition module lookup problem. The installed standard
// builder executable is required; not a user-runtime dependency or fallback.
export const WINDOWS_ASSEMBLY_SIGNATURE_COMMAND=[
 '$ErrorActionPreference="Stop"',
 'if($PSVersionTable.PSEdition -ne "Core" -or $PSVersionTable.PSVersion.Major -ne 7){throw "Expected the official PowerShell 7 builder"}',
 String.raw`$s=Microsoft.PowerShell.Security\Get-AuthenticodeSignature -LiteralPath $env:PAIR_ASSEMBLY_SIGNATURE_FILE -ErrorAction Stop`,
 String.raw`@{status=$s.Status.ToString();subject=$s.SignerCertificate.Subject;thumbprint=$s.SignerCertificate.Thumbprint;edition=$PSVersionTable.PSEdition;psVersion=$PSVersionTable.PSVersion.ToString()}|Microsoft.PowerShell.Utility\ConvertTo-Json -Compress`
].join(';')

// Parser test surface only: a supplied JSON object is not a native signature
// observation. The real observer below requires actual native execution and
// pinned physical bytes before calling this strict receipt parser.
export function parseWindowsAssemblySignatureResult(result,file,pin){
 const {status,subject,thumbprint,edition,psVersion}=JSON.parse(result)
 assert(edition==='Core'&&typeof psVersion==='string'&&/^7(?:\.|$)/.test(psVersion),'Unexpected Windows publisher verification provider')
 assert(status==='Valid'&&typeof subject==='string'&&/(^|,\s*)CN=Python Software Foundation(,|$)/i.test(subject)&&typeof thumbprint==='string'&&/^[0-9a-f]{40}$/i.test(thumbprint),'Native Python publisher signature unavailable')
 return {file,sha256:pin.sha256,status,subject,thumbprint}
}

// Ordinary native publisher verification, no shell interpretation of paths
// and no execution-policy flags. The signed files are already byte-pinned.
export function observeWindowsAssemblySignatures(component){
 assert(process.platform==='win32'&&process.arch==='x64','Native Windows required for publisher verification')
 const programFiles=process.env.ProgramFiles??process.env.PROGRAMFILES
 assert(programFiles&&isAbsolute(programFiles),'Official Windows PowerShell 7 builder location unavailable')
 const expected=join(programFiles,'PowerShell','7','pwsh.exe'),st=lstatSync(expected),ps=realpathSync(expected)
 // Normal Windows path spelling is case-insensitive; reject redirected
 // aliases rather than searching PATH or a user-configured interpreter.
 assert(st.isFile()&&!st.isSymbolicLink()&&ps.toLowerCase()===expected.toLowerCase(),'Official PowerShell 7 builder executable unavailable')
 return Object.entries(WIN_SIGNED).map(([file,pin])=>{
   const path=join(component,'dependencies/python',file),st=physical(path)
   assert.equal(st.size,pin.size);assert.equal(sha(readFileSync(path)),pin.sha256,'Original signed PE bytes changed')
   const result=execFileSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command',WINDOWS_ASSEMBLY_SIGNATURE_COMMAND],{
     encoding:'utf8',timeout:30000,windowsHide:true,shell:false,
     env:{...process.env,PAIR_ASSEMBLY_SIGNATURE_FILE:path}
   })
   return parseWindowsAssemblySignatureResult(result,file,pin)
 })
}
export async function verifyWindowsAssemblyDocument({componentRoot,source,work}){
 assert(process.platform==='win32'&&process.arch==='x64','Native Windows assembly only')
 const component=resolve(componentRoot);physical(component,true)
 for(const other of [resolve(source),resolve(work)])assert(!inside(component,other)&&!inside(other,component),'Choose a separate complete component, not source/build/installed data')
 const result=await verifyWindowsDocumentComponent(component)
 assert.equal(result.manifestSha256,windowsDocumentMetadata().manifestSha256)
 return {componentRoot:component,manifestSha256:result.manifestSha256,physicalFiles:result.physicalFiles,
   signatures:observeWindowsAssemblySignatures(component)}
}
// Actual staged plugin roster (native mode is not POSIX provenance). The
// existing source stage verifiers also validate KC's exact original Git tree.
export function assemblyPackageRoster(dir){
 dir=resolve(dir);physical(dir,true)
 const rows=[]
 function walk(base){
   for(const name of readdirSync(base)){
     const p=join(base,name),s=lstatSync(p)
     assert(!s.isSymbolicLink(),'Unexpected plugin stage alias')
     if(s.isDirectory()){physical(p,true);walk(p)}
     else{physical(p);rows.push([relative(dir,p).split(sep).join('/'),s.size,sha(readFileSync(p))])}
   }
 }
 walk(dir);rows.sort(([a],[b])=>a<b?-1:a>b?1:0)
 return {files:rows.length,bytes:rows.reduce((n,r)=>n+r[1],0),rosterSha256:sha(JSON.stringify(rows))}
}
function fullNativeMarker(document,common,lite,scope,activation){
 const commonRoster=assemblyPackageRoster(common.root),liteRoster=assemblyPackageRoster(lite.root)
 assert.equal(commonRoster.files,common.files);assert.equal(commonRoster.bytes,common.bytes)
 assert.equal(liteRoster.files,lite.files);assert.equal(liteRoster.bytes,lite.bytes)
 assert(lite.sourceProvenance&&lite.sourceProvenance.fileCount===165,'Original KC Windows source provenance required')
 return {schema:1,scope,activation,releaseQualified:false,document,
  documentPlugin:{name:common.name,version:common.version,...commonRoster},
  litePlugin:{name:lite.component,version:JSON.parse(readFileSync(join(lite.root,'package.json'),'utf8')).version,...liteRoster},
  sourceProvenance:lite.sourceProvenance}
}

export function windowsAssemblyMarker(document,common,lite){return fullNativeMarker(document,common,lite,WINDOWS_ASSEMBLY_SCOPE,'none')}
// The normal verified input creates a distinct full product candidate graph.
// This marker is builder metadata, not permission to start or install.
export function windowsProductMarker(document,common,lite){return fullNativeMarker(document,common,lite,WINDOWS_PRODUCT_SCOPE,'verified-product-bootstrap')}
