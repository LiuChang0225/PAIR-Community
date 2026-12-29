// Read-only qualification diagnostic for the actual prepared/relocated stock
// host, not an alternate credential scanner. Missing/mismatched dependencies
// never authorize WikiSkill or native message capture. No user text inputs.
import { createHash } from 'node:crypto'
import { lstat, realpath, readFile } from 'node:fs/promises'
import { resolve, join, isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'

// Deliberately bind this diagnostic to the existing reviewed exact loader
// contract. Any new upstream source or non-identical native compiler output
// requires separate review, not a newly accepted hash from this receipt.
const pins=Object.freeze({
 'package.json':'2d0d43fa4d0c2b5093e08b173d27c28831dca96131156520276786b50909b3a8',
 'src/index.ts':'c9d23ad899165ca33658d2231dcece35b6d7fe1167c93490a1f7833e1fcf11d8',
 'src/credential-formats.ts':'79c98c1c28030dccc6d26c179b9959a3ffd7fc33cc36733d5799df0824a7642c',
 'src/credential-scanner.ts':'95d006a63ce81a66896d4b50fb2b7727837a912e11e7281b3d8e60b30e13cf1f',
 'src/format-tables.ts':'ab70f20da34381df476b122fbd971b0d90e877bce37a18220a0bac0009a39cb9',
 'lib/index.js':'85905b6ea6cad058ac626fa7c3b5d964b47c80e6665ee0eeff7183c64c6bd302'
})
const hash=b=>createHash('sha256').update(b).digest('hex')
const unobserved=e=>['ENOENT','ENOTDIR'].includes(e?.code)?'missing':'unavailable'
async function rootState(path){
 try{
  const s=await lstat(path)
  if(!s.isDirectory()||s.isSymbolicLink()||await realpath(path)!==path)return 'non-physical-path'
  return 'ok'
 }catch(e){return unobserved(e)}
}
async function inspectMember(dir,name,expected){
 const row={name,expectedSha256:expected,actualSha256:null,bytes:null,status:'unavailable'}
 const p=join(dir,name)
 try{
  const s=await lstat(p)
  row.bytes=s.size
  if(!s.isFile()||s.isSymbolicLink()||await realpath(p)!==p){row.status='non-physical-path';return row}
  // Bound diagnostic reads of the six known package files, even on a broken
  // candidate. Do not follow another location to find a matching hash.
  if(s.size>1024*1024){row.status='unexpected-size';return row}
  row.actualSha256=hash(await readFile(p))
  row.status=row.actualSha256===expected?'ok':'sha-mismatch'
 }catch(e){row.status=unobserved(e)}
 return row
}
export async function inspectNativeMaskScanner({nativeModuleRoot,stagedPluginRoot}={}){
 if(!isAbsolute(nativeModuleRoot??'')||!isAbsolute(stagedPluginRoot??''))throw new Error('Explicit native candidate roots required')
 const dir=resolve(nativeModuleRoot,'../../packages/util/text-secrets')
 const rootStatus=await rootState(dir),members=[]
 for(const [name,expected] of Object.entries(pins)){
  members.push(rootStatus==='ok'?await inspectMember(dir,name,expected):{name,expectedSha256:expected,actualSha256:null,bytes:null,status:'not-inspected-root'})
 }
 const result={scope:'read-only exact packaged stock native scanner; synthetic predicates only',platform:process.platform+'-'+process.arch,
  rootStatus,members,pluginRootStatus:await rootState(resolve(stagedPluginRoot)),loaderCalled:false,loaderAvailable:false,benign:null,positive:null,
  nativeScannerQualified:false,productActivationChanged:false,releaseQualified:false}
 if(rootStatus!=='ok'||members.some(x=>x.status!=='ok')||result.pluginRootStatus!=='ok')return result
 // This is the very same staged implementation used by the native host,
 // not a duplicate detector, external replacement or fallback.
 try{
  const path=join(resolve(stagedPluginRoot),'host/native-mask-scanner.mjs'),stat=await lstat(path)
  if(!stat.isFile()||stat.isSymbolicLink()||await realpath(path)!==path){result.loaderError='non-physical-loader';return result}
  const {loadQualifiedNativeMaskScanner}=await import(pathToFileURL(path).href)
  if(typeof loadQualifiedNativeMaskScanner!=='function'){result.loaderError='loader-export-unavailable';return result}
  result.loaderCalled=true
  const scanner=await loadQualifiedNativeMaskScanner(nativeModuleRoot)
  result.loaderAvailable=typeof scanner==='function'
  if(result.loaderAvailable){
   result.benign=scanner('Synthetic engineering example.')
   result.positive=scanner('sk-'+'X'.repeat(24)+'0')
   result.nativeScannerQualified=result.benign===false&&result.positive===true
  }
 }catch{result.loaderError='loader-unavailable'}
 return result
}
