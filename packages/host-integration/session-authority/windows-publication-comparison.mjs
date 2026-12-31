/** Synthetic, diagnostic-only WinSDK/Koffi comparison. Not a product API,
 * and never an alternate authority path. Every call is a separate process
 * and fresh native local-NTFS fixture. */
import assert from 'node:assert/strict'
import {mkdir,copyFile,readFile,writeFile,lstat,realpath} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {release} from 'node:os'
const own=fileURLToPath(import.meta.url)
const scratch='C:\\PAIR-QA\\publication-diagnostic'
const leaf='target.jsonl',payload='synthetic staged contents',original='synthetic existing contents'
// Single controlled axes: ABI caller, buffer capacity, Win32 name addressing,
// and the documented user-mode native API (WDK FileRenameInformation).
export const comparisonModes=Object.freeze(['rooted-full','rooted-short','null-relative','null-absolute','nt-rooted','nt-null-relative'])
export function comparisonMode(mode){
 assert(comparisonModes.includes(mode))
 return Object.freeze({rooted:['rooted-full','rooted-short','nt-rooted'].includes(mode),
  native:mode.startsWith('nt-'),short:mode==='rooted-short',absolute:mode==='null-absolute'})
}
function nativeOnly(){
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64')
 assert.equal(process.versions.node,'24.22.3');assert(Number(release().split('.')[2])>=26100)
}
function checked(exe,args,options={}){
 const r=spawnSync(exe,args,{...options,encoding:'utf8',windowsHide:true,timeout:45_000,maxBuffer:1024*1024})
 if(r.error)throw r.error
 if(r.status!==0){
  // All paths and output here are fixed synthetic CI compilation/fixtures.
  process.stderr.write((r.stdout??'').slice(-4096)+(r.stderr??'').slice(-4096))
  throw Error('Native publication comparison child did not complete')
 }
 return r.stdout.trim()
}
async function buildReference(work){
 // Standard hosted Visual Studio/WinSDK compiler. No downloaded executable,
 // execution-policy change, or user-device installation.
 const vswhere='C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe'
 const vs=checked(vswhere,['-latest','-products','*','-requires','Microsoft.VisualStudio.Component.VC.Tools.x86.x64','-property','installationPath'])
 assert(/^C:\\Program Files(?: \(x86\))?\\Microsoft Visual Studio\\[^\r\n"&|<>%]+$/u.test(vs),'Expected installed hosted Visual Studio')
 const vcvars=join(vs,'VC','Auxiliary','Build','vcvars64.bat')
 assert((await lstat(vcvars)).isFile())
 const cwd=join(work,'comparison')
 const reference=fileURLToPath(new URL('./windows-publication-reference.cpp',import.meta.url))
 const copied=join(cwd,'reference.cpp')
 await copyFile(reference,copied)
 const sourceHash=createHash('sha256').update(await readFile(reference)).digest('hex')
 assert.equal(createHash('sha256').update(await readFile(copied)).digest('hex'),sourceHash)
 const recipe='@echo off\r\ncall "'+vcvars+'" >nul\r\nif errorlevel 1 exit /b %errorlevel%\r\ncl /nologo /EHsc /std:c++17 /W4 /utf-8 /Fe:reference.exe /Fo:reference.obj reference.cpp\r\nexit /b %errorlevel%\r\n'
 await writeFile(join(cwd,'build-reference.cmd'),recipe,{flag:'wx'})
 const output=checked(join(process.env.SystemRoot,'System32','cmd.exe'),['/d','/c','build-reference.cmd'],{cwd})
 if(output)console.log(output)
 const exe=join(cwd,'reference.exe')
 assert((await lstat(exe)).isFile())
 console.log(JSON.stringify({comparisonScope:'actual-WinSDK-reference-only',referenceSourceSha256:sourceHash,
  referenceExeSha256:createHash('sha256').update(await readFile(exe)).digest('hex'),qualification:false}))
 return exe
}
async function snapshot(file){
 try{
  const st=await lstat(file)
  if(!st.isFile()||st.isSymbolicLink()||st.size>1024)return 'unexpected'
  const bytes=await readFile(file,'utf8')
  return bytes===payload?'staged-bytes':bytes===original?'existing-bytes':'unexpected'
 }catch(error){return error.code==='ENOENT'?'absent':'unreadable'}
}
function validateResult(result,which,mode,target,root,contents){
 assert.equal(result.abi,which==='sdk'?'winsdk-x64':'koffi-x64')
 assert.deepEqual([result.structSize,result.parentOffset,result.lengthOffset,result.nameOffset],[24,8,16,20])
 const spec=comparisonMode(mode),nameBytes=Buffer.byteLength(spec.absolute?join(root,leaf):leaf,'utf16le')
 assert.equal(result.nameBytes,nameBytes)
 assert.equal(result.capacity,(spec.short?22:24)+nameBytes)
 assert.equal(result.native,spec.native);assert.equal(result.rooted,spec.rooted)
 for(const key of ['raw','ioStatus'])assert(Number.isInteger(result[key])&&result[key]>=0&&result[key]<=0xffffffff)
 for(const key of ['sameId','pathMatches','parents','flushed','cleanup'])assert.equal(result[key],true,'Comparison authority observation incomplete: '+key)
 assert.equal(typeof result.success,'boolean')
 if(result.success){
  assert.equal(result.raw,0)
  assert.equal(target,'absent','No alternate comparison is permitted to replace existing bytes')
  assert.deepEqual(contents,{staged:'absent',destination:'staged-bytes'})
 }else{
  assert.notEqual(result.raw,0,'Unsuccessful native call must report its actual error')
  assert.deepEqual(contents,{staged:'staged-bytes',destination:target==='existing'?'existing-bytes':'absent'})
 }
}
export async function runWindowsPublicationComparison(work){
 nativeOnly();assert.equal(work,scratch)
 const comparison=join(work,'comparison');await mkdir(comparison)
 const neutral=join(comparison,'neutral-cwd');await mkdir(neutral)
 const reference=await buildReference(work)
 for(const mode of comparisonModes)for(const target of ['absent','existing'])for(const which of ['sdk','koffi']){
  const root=join(comparison,which+'-'+mode+'-'+target);await mkdir(root)
  assert.equal(await realpath(root),root)
  if(target==='existing')await writeFile(join(root,leaf),original,{flag:'wx'})
  // Exact same case cwd for both callers, deliberately not the target
  // parent except in the documented Win32 relative-to-cwd control. A
  // rooted call accidentally using cwd must not appear to succeed.
  const cwd=mode==='null-relative'?root:neutral
  const stdout=which==='sdk'?checked(reference,[mode,target],{cwd})
   :checked(process.execPath,[own,'--koffi-case',mode,target],{cwd})
  const result=JSON.parse(stdout)
  const contents={staged:await snapshot(join(root,'stage.jsonl')),destination:await snapshot(join(root,leaf))}
  console.log(JSON.stringify({comparison:which,mode,target,...result,contents}))
  validateResult(result,which,mode,target,root,contents)
 }
 console.log('Native comparison observations complete only; strict original authority qualification follows unchanged.')
}
async function koffiCase(mode,target){
 nativeOnly();const spec=comparisonMode(mode)
 assert(['absent','existing'].includes(target))
 const root=join(scratch,'comparison','koffi-'+mode+'-'+target)
 assert.equal(process.cwd(),mode==='null-relative'?root:join(scratch,'comparison','neutral-cwd'))
 assert.equal(await realpath(root),root)
 const {windowsPhysicalPath,decodeWindowsFileState,encodeWindowsRenameInfo}=await import(pathToFileURL(join(scratch,'windows-native.mjs')).href)
 const peer=join(scratch,'node_modules','@deepseek-ai','dsh-session-persistence-jsonl','package.json')
 const req=createRequire(peer),pkgPath=join(dirname(req.resolve('koffi')),'package.json')
 assert.equal(JSON.parse(await readFile(pkgPath,'utf8')).version,'3.1.1')
 const koffi=req('koffi'),kernel=koffi.load('kernel32.dll')
 // Independently observe Koffi's actual pointer alignment on this native
 // process; rooted-full still serializes with the exact product function.
 const layout=koffi.struct({flags:'uint32',root:'intptr',length:'uint32',name:'uint16'})
 const structSize=koffi.sizeof(layout),parentOffset=koffi.offsetof(layout,'root'),
  lengthOffset=koffi.offsetof(layout,'length'),nameOffset=koffi.offsetof(layout,'name')
 const fn=(name,result,args)=>kernel.func('__stdcall',name,result,args)
 const open=fn('CreateFileW','intptr',['str16','uint32','uint32','void*','uint32','uint32','intptr'])
 const close=fn('CloseHandle','int',['intptr']),info=fn('GetFileInformationByHandleEx','int',['intptr','int','void*','uint32'])
 const final=fn('GetFinalPathNameByHandleW','uint32',['intptr','void*','uint32','uint32'])
 const drive=fn('GetDriveTypeW','uint32',['str16'])
 const volume=fn('GetVolumeInformationByHandleW','int',['intptr','void*','uint32','void*','void*','void*','void*','uint32'])
 const error=fn('GetLastError','uint32',[]),write=fn('WriteFile','int',['intptr','void*','uint32','void*','void*'])
 const flush=fn('FlushFileBuffers','int',['intptr']),setInfo=fn('SetFileInformationByHandle','int',['intptr','int','void*','uint32'])
 const extended=p=>'\\\\?\\'+p,ids=[],handles=[],namePaths=[]
 const take=h=>{assert(![0,0n,-1,-1n,0xffffffffffffffffn].includes(h),'direct comparison native open');handles.push(h);return h}
 function observed(h,path,directory,recordMismatch=false){
  const get=(kind,n)=>{const bytes=Buffer.alloc(n);assert(info(h,kind,bytes,n),'direct comparison native info');return bytes}
  const st=decodeWindowsFileState(get(18,24),get(0,40),get(1,24),get(9,8))
  const bytes=Buffer.alloc(32768*2),n=final(h,bytes,32768,0)
  assert(n&&n<32768)
  const pathMatches=bytes.subarray(0,n*2).toString('utf16le')===extended(path)
  if(!recordMismatch)assert(pathMatches)
  assert.equal(st.isDirectory(),directory)
  return {...st,pathMatches}
 }
 let result
 try{
  const parsed=windowsPhysicalPath(root);assert.equal(drive(parsed.drive),3)
  let current=parsed.drive
  for(const component of [null,...parsed.components]){
   if(component!==null)current=join(current,component)
   const h=take(open(extended(current),0x80000000,1,null,3,0x02200000,0)),st=observed(h,current,true)
   if(ids.length)assert.equal(st.dev,ids[0].dev)
   ids.push(st);namePaths.push(current)
  }
  const fs=Buffer.alloc(128);assert(volume(handles[0],null,0,null,null,null,fs,64))
  assert.equal(fs.toString('utf16le').split('\0')[0],'NTFS')
  const parent=handles.at(-1),stage=join(root,'stage.jsonl'),dest=join(root,leaf)
  const h=take(open(extended(stage),0xc0010000,1,null,1,0x80200000,0)),before=observed(h,stage,false)
  const payloadBytes=Buffer.from(payload),written=Buffer.alloc(4)
  assert(write(h,payloadBytes,payloadBytes.length,written,null)&&written.readUInt32LE(0)===payloadBytes.length&&flush(h))
  const name=Buffer.from(spec.absolute?dest:leaf,'utf16le')
  // Only the chosen same-parent candidate uses the actual product serializer.
  // Other historical/API comparison controls remain diagnostic-only, each
  // a fresh file; no alternate callable publication path in the product.
  let buf
  if(mode==='nt-null-relative')buf=encodeWindowsRenameInfo(leaf)
  else{
   buf=Buffer.alloc((spec.short?22:24)+name.length)
   if(spec.rooted)buf.writeBigUInt64LE(BigInt(parent),8)
   buf.writeUInt32LE(name.length,16);name.copy(buf,20)
  }
  let raw=0,ioStatus=0,success=false
  if(spec.native){
   const ntdll=koffi.load('ntdll.dll'),nativeSet=ntdll.func('__stdcall','NtSetInformationFile','int32',['intptr','void*','void*','uint32','int'])
   const ios=Buffer.alloc(16);raw=nativeSet(h,ios,buf,buf.length,10)>>>0;ioStatus=ios.readUInt32LE(0);success=raw===0
  }else{success=!!setInfo(h,3,buf,buf.length);raw=success?0:error()}
  const after=observed(h,success?dest:stage,false,true),parents=namePaths.every((path,i)=>observed(handles[i],path,true).identity===ids[i].identity)
  result={abi:'koffi-x64',structSize,parentOffset,lengthOffset,nameOffset,capacity:buf.length,nameBytes:name.length,
   rooted:spec.rooted,native:spec.native,success,raw,ioStatus,sameId:before.identity===after.identity,pathMatches:after.pathMatches,parents,flushed:!success||!!flush(h)}
 }finally{
  let ok=true;while(handles.length)if(!close(handles.pop()))ok=false
  if(result)result.cleanup=ok
 }
 console.log(JSON.stringify(result))
}
if(process.argv[2]==='--koffi-case'){
 assert.equal(process.argv.length,5)
 await koffiCase(process.argv[3],process.argv[4])
}
