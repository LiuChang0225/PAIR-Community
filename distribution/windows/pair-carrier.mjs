/** PAIR one-click user install. No remote fetch, runtime rewrite or privilege escalation. */
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, rmdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { ChildProcess, execFile, execFileSync, fork, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { dirname, isAbsolute, join, resolve, relative, sep, win32 } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { createInterface } from 'node:readline'

const here=dirname(fileURLToPath(import.meta.url))
// Build-only template. The checked-out source cannot launch/install any runtime.
// The packer replaces this exact marker with a verified, immutable artifact pin.
const generatedCarrierPins=/* @PAIR_GENERATED_CARRIER_PINS@ */null
export const sealedCarrier=generatedCarrierPins!==null
export const release=Object.freeze(generatedCarrierPins?.release??{
 pair:'0'.repeat(40),dsh:'0'.repeat(40),provider:'0'.repeat(40),
 archiveSha256:'0'.repeat(64),archiveBytes:1,manifestSha256:'0'.repeat(64),node:'24.22.3',platform:'win32',arch:'x64',version:'0000000',longestRelativePath:212
})
export const bundledNode=Object.freeze({
 version:'24.22.3', platform:'win32', arch:'x64',
 source:'https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip',
 archiveSha256:'e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f',
 nodeSha256:'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6',nodeBytes:93944648,
 licenseSha256:'ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9',licenseBytes:160555
})
const isStandardProfile=['standard-profile-v1','standard-profile-v2'].includes(release.profileMode)
export const carrierVersion=release.profileMode==='standard-profile-v2'?'node24.22.3-8-web-canonical-profile':release.profileMode==='standard-profile-v1'?'node24.22.3-7-web-standard-profile':'node24.22.3-6-web'
// Exact immutable lean runtime inventory. The delivery producer verifies these values against the pinned manifest.
export const runtimeSpace=Object.freeze(generatedCarrierPins?.runtimeSpace??{logicalBytes:1,files:1,aliases:0})
export function validateNodeProof(proof){
 assert(proof?.schema===1,'Invalid bundled Node evidence schema')
 assert.deepEqual(Object.keys(proof).sort(),['schema','version','platform','arch','source','archiveSha256','nodeSha256','licenseSha256','authenticode'].sort(),'Unexpected Node provenance fields')
 for(const k of ['version','platform','arch','source','archiveSha256','nodeSha256','licenseSha256'])assert.equal(proof[k],bundledNode[k],'Official Node evidence mismatch '+k)
 const a=proof.authenticode
 assert(a?.status==='Valid'&&typeof a.subject==='string'&&a.subject.includes('CN=OpenJS Foundation')&&typeof a.issuer==='string'&&a.issuer.trim()&&typeof a.thumbprint==='string'&&a.thumbprint.toUpperCase()==='387DC5A15A4B785E506DF9870ED4590FD794F267','Native valid exact OpenJS Authenticode signer evidence required')
 assert.deepEqual(Object.keys(a).sort(),['status','subject','issuer','thumbprint'].sort(),'Unexpected Authenticode evidence fields')
}
export function privateNodeEnvironment(env,nodeDir,priorDir=nodeDir){
 const out={...env},pathKey=Object.keys(out).find(k=>k.toLowerCase()==='path')??'Path'
 for(const k of Object.keys(out))if(k.toLowerCase()==='path'&&k!==pathKey)delete out[k]
 const prior=String(out[pathKey]??'').split(';').filter(p=>p&&p.toLowerCase()!==nodeDir.toLowerCase()&&p.toLowerCase()!==priorDir.toLowerCase())
 out[pathKey]=[nodeDir,...prior].join(';')
 return out
}
const manifestFile='pair-runtime-prototype.json', marker='carrier-owner.json', pointer='current.json', status='status.json',exitReceipt='last-exit.json'
export const stableFiles=Object.freeze(['node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json','pair-carrier.mjs','Start.bat','Stop.bat','pair.ico','pair-install-web.mjs','pair-install-ui.html','Uninstall.bat','pair-uninstall.mjs'])
export const carrierDescriptorKind='PAIR-Windows-one-click-carrier'
export const distributionFiles=Object.freeze([...stableFiles,'Setup.bat','README.txt','payload.zip'])
function validateNodeBytes(files){
 assert.equal(files['node.exe'].length,bundledNode.nodeBytes,'Official Node binary length mismatch')
 assert.equal(sha(files['node.exe']),bundledNode.nodeSha256,'Official Node binary checksum mismatch')
 assert.equal(files['NODE-LICENSE.txt'].length,bundledNode.licenseBytes,'Official Node license length mismatch')
 assert.equal(sha(files['NODE-LICENSE.txt']),bundledNode.licenseSha256,'Official Node license checksum mismatch')
 validateNodeProof(JSON.parse(files['NODE-PROVENANCE.json']))
}
async function assertPrivateNode(){
 const bin=join(here,'node.exe')
 assert(same(realpathSync(process.execPath),bin)&&lstatSync(bin).isFile()&&!lstatSync(bin).isSymbolicLink(),'Use the bundled official Node via Setup/Start/Stop; no system Node fallback')
 assert.equal(statSync(bin).size,bundledNode.nodeBytes,'Bundled Node length mismatch')
 assert.equal(await fileSha(bin),bundledNode.nodeSha256,'Bundled Node checksum mismatch')
 const env=privateNodeEnvironment(process.env,here)
 for(const k of Object.keys(process.env))if(k.toLowerCase()==='path'&&!(k in env))delete process.env[k]
 for(const k of Object.keys(env))if(k.toLowerCase()==='path')process.env[k]=env[k]
}

const sha=b=>createHash('sha256').update(b).digest('hex')
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
const below=(root,p)=>{const r=relative(root,p);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const exists=p=>{try{return lstatSync(p)}catch(e){if(e.code==='ENOENT')return null;throw e}}
const stageClock=performance.now()
let lastStage='initial'
let diagnostics=false, diagnosticBase=null
const diagnosticEvents=[]
function recordDiagnostic(event){
 // Only fixed operation codes and numeric timing, never raw Host output, URLs or paths.
 diagnosticEvents.push({...event,elapsedMs:Math.round(performance.now()-stageClock)})
 if(diagnosticEvents.length>120)diagnosticEvents.shift()
}
function flushDiagnostic(){
 if(!diagnosticBase)return
 try{
   const file=join(diagnosticBase,'last-delivery-diagnostic.json'),s=exists(file)
   if(s){
     if(!s.isFile()||s.isSymbolicLink()||!same(realpathSync(file),file)||s.size>64*1024)return
     const old=read(file);if(old?.schema!==1||old?.kind!=='PAIR-delivery-diagnostic')return
   }
   atomicJson(file,{kind:'PAIR-delivery-diagnostic',schema:1,carrierVersion,events:diagnosticEvents})
 }catch{} // Diagnostics must not change operation success/failure.
}
function machineLog(value,error=false){if(diagnostics)(error?console.error:console.log)(value)}
const stageNames=new Set(['path-preflight-start','path-prompt','path-selected','owner-base-start','owner-base-done','install-lock-start','install-lock','capacity-check','shortcut-preflight-start','shortcut-preflight-done','launcher-snapshot-start','launcher-snapshot-done','snapshot-start','snapshot-verified','runtime-root-start','runtime-root-done','manifest-start','manifest-verified','existing-verify-start','existing-verify-done','existing-verify-rejected','candidate-mkdir','extract-start','extract-done','realize-start','realize-done','verify-start','verify-done','pointer-selected','shortcut-start','shortcut-done','shortcut-unavailable','cleanup-start','cleanup-done','install-done','host-check-install-start','host-preflight-start','host-preflight-done','host-preflight-cancelled','host-verify-start','host-verify-done','host-verify-cancelled','host-start','host-ready','browser-open-start','browser-open-done','browser-open-failed','host-stop-start','host-exit','stop-preflight-start','stop-preflight-done','stop-request-start','stop-request-written','stop-receipt','stop-receipt-cancelled','stop-receipt-invalid','stop-no-active','stop-startup-in-progress'])
const stageText={
 'path-preflight-start':'正在检查安装位置…','capacity-check':'正在检查磁盘可用空间…','install-lock-start':'正在准备本机安装或更新…','snapshot-start':'正在校验安装包，请稍候…',
 'extract-start':'正在解压到本机…','realize-start':'正在检查安装文件并建立组件链接…',
 'existing-verify-start':'正在完整校验已安装版本…','existing-verify-rejected':'原版本完整性异常，将从安装包修复。',
 'verify-start':'正在确认安装结果…','pointer-selected':'安装校验通过，版本已选定。',
 'shortcut-done':'已创建桌面 PAIR 快捷方式。','install-done':'安装完成。您的个人配置和数据保留。',
 'host-check-install-start':'正在检查已安装的 PAIR…','host-preflight-start':'正在检查启动必需文件…','host-verify-start':'正在完整校验 PAIR 安装文件…',
 'host-start':'正在启动 PAIR 服务…','host-ready':'PAIR 服务已就绪。',
 'browser-open-start':'正在请求打开默认浏览器…','browser-open-done':'已发送打开浏览器请求。','browser-open-failed':'服务已启动，但浏览器打开请求未确认。请正常停止后重试或联系 IT。','host-stop-start':'正在停止 PAIR…','stop-preflight-start':'正在确认 PAIR 运行状态…','stop-request-written':'已请求停止，正在等待确认…'
}
function milestone(name){
 assert(stageNames.has(name),'Unknown fixed PAIR progress stage')
 lastStage=name
 if(stageText[name])console.log(stageText[name])
 recordDiagnostic({stage:name});machineLog('PAIR_STAGE='+name+' elapsed-ms='+Math.round(performance.now()-stageClock))
}

export function safeReadyUrl(value){
 const m=String(value).match(/^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/\?token=([A-Za-z0-9_-]+)$/)
 assert(m&&Number(m[1])<=65535,'Unexpected local readiness URL')
 return {url:m[0],port:Number(m[1])}
}
// Pinned to the existing immutable Win manifest, SHA-256 above. Compute the
// actual final version-directory length before creating any installer data.
export function projectedRuntimeBudget(root,version=release.version){
 assert(typeof root==='string'&&/^[A-Za-z]:[\\/]/.test(root),'Enter an absolute local drive folder (for example D:\\PAIR).')
 const runtimeRoot=win32.normalize(root)
 const versionPath=win32.join(runtimeRoot,version)
 const maxVersionPath=240-1-release.longestRelativePath
 const longestFull=versionPath.length+1+release.longestRelativePath
 return {runtimeRoot,versionPath,maxVersionPath,longestFull,fits:longestFull<=240}
}
export function manifestBudget(manifest,target,limit=240){
 for(const k of ['pair','dsh','provider','node','platform','arch'])assert.equal(manifest[k],release[k],'Unexpected runtime identity '+k)
 assert.equal(manifest.kind,'PAIR-Web-Pi-runtime-prototype')
 if(isStandardProfile)assert(manifest.platformScope===(release.profileMode==='standard-profile-v2'?'win32-x64-canonical-standard-profile-candidate':'win32-x64-rc3-standard-profile-candidate')&&manifest.releaseQualified===false&&manifest.profileStandardBundles?.schema===(release.profileMode==='standard-profile-v2'?2:1),'Wrong sealed standard-profile runtime scope')
 const keys=[manifestFile,...Object.keys(manifest.files),...Object.keys(manifest.links)]
 let longest=0,longestRelative=0
 for(const name of keys){
   assert(typeof name==='string'&&!name.includes('\\')&&!name.includes(':')&&!name.startsWith('/')&&name.split('/').every(x=>x&&x!=='.'&&x!=='..'),'Unsafe runtime manifest path')
   const full=target.length+1+name.length;longest=Math.max(longest,full);longestRelative=Math.max(longestRelative,name.length)
 }
 assert(longestRelative<=release.longestRelativePath,'Immutable runtime exceeds pinned preflight path budget')
 assert(longest<=limit,'The local runtime path is too long. Choose a shorter local NTFS folder (e.g. D:\\PAIR) using --runtime-root; no system policy change.')
 return {files:Object.keys(manifest.files).length,aliases:Object.keys(manifest.links).length,longestFull:longest}
}
async function fileSha(p){
 const hash=createHash('sha256')
 for await(const chunk of createReadStream(p))hash.update(chunk)
 return hash.digest('hex')
}
export function validateVolume(type,format){
 assert(['Fixed','Removable'].includes(type)&&format==='NTFS','Choose an approved local NTFS fixed/removable drive; mapped or network drives are not supported.')
}
export function validatePathProbeResponse(output){
 const lines=output.trim().split(/\r?\n/)
 const volume=lines[0]?.match(/^PAIR_VOLUME=([A-Za-z]+)\|([A-Za-z0-9]*)$/)
 assert(volume,'Invalid local volume probe response')
 validateVolume(volume[1],volume[2])
 assert.deepEqual(lines,[lines[0],'PAIR_LOCAL_PATH_OK'],'Physical local path probe did not complete')
}
function assertLocalPath(p){
 // Native .NET metadata only, one PowerShell process per path. Check volume
 // before any filesystem path inspection, then parents root-to-candidate.
 const command=[
   "$path=$env:PAIR_LOCAL_PATH;",
   "$d=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($path)); $kind=$d.DriveType.ToString();",
   "if ($kind -notin @('Fixed','Removable')) { [Console]::WriteLine('PAIR_VOLUME='+$kind+'|'); exit 0 };",
   "if (!$d.IsReady) { throw 'Drive is not ready' }; $format=$d.DriveFormat; [Console]::WriteLine('PAIR_VOLUME='+$kind+'|'+$format); if ($format -ne 'NTFS') { exit 0 };",
   "$chain=[Collections.Generic.List[string]]::new(); $cursor=$path; while ($null -ne $cursor) { [void]$chain.Add($cursor); $parent=[IO.Directory]::GetParent($cursor); if ($null -eq $parent) { $cursor=$null } else { $cursor=$parent.FullName } };",
   "for ($i=$chain.Count-1; $i -ge 0; $i--) { try { $attr=[IO.File]::GetAttributes($chain[$i]) } catch { $e=$_.Exception; while ($null -ne $e.InnerException) { $e=$e.InnerException }; if (($e -is [IO.FileNotFoundException]) -or ($e -is [IO.DirectoryNotFoundException])) { break }; throw }; if (([int64]$attr -band 0x441400) -ne 0) { throw 'Reparse/offline/cloud path is not local physical storage' }; if (([int64]$attr -band 0x10) -eq 0) { throw 'Local path ancestor is not a directory' } };",
   "[Console]::WriteLine('PAIR_LOCAL_PATH_OK')"
 ].join(' ')
 validatePathProbeResponse(powershell(command,{PAIR_LOCAL_PATH:p}))
}
function physicalPath(p,{create=false}={}){
 p=resolve(p)
 assert(/^[A-Za-z]:\\/.test(p),'Choose a local Windows drive, not UNC/network path')
 assertLocalPath(p)
 let anc=p;while(!exists(anc)&&dirname(anc)!==anc)anc=dirname(anc)
 assert(exists(anc)?.isDirectory()&&!exists(anc).isSymbolicLink()&&same(realpathSync(anc),anc),'Path parent is not a physical local directory')
 if(create&&!exists(p))mkdirSync(p,{recursive:true})
 if(exists(p))assert(exists(p).isDirectory()&&!exists(p).isSymbolicLink()&&same(realpathSync(p),p),'Path is not a physical directory')
 return p
}
// RC3 profile admission uses Node's native realpath binding (also used by
// fs.promises.realpath), not the older component-walk implementation. Keep
// the existing local-NTFS/no-reparse check on the supplied spelling before
// establishing the single native spelling used by the actual child.
export function sameOrdinaryStandardRoot(input,actual){
 const ordinary=p=>typeof p==='string'&&/^[A-Za-z]:\\/.test(p)&&p.length>3&&win32.normalize(p)===p&&p.slice(3).split('\\').every(n=>
  n&&!/[<>:"|?*\x00-\x1f]/u.test(n)&&!/[ .]$/u.test(n)&&!/^(?:con|conin\$|conout\$|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(n))
 return ordinary(input)&&ordinary(actual)&&same(input,actual)
}
export function canonicalStandardStartupRoot(path){
 assert(process.platform==='win32'&&process.arch==='x64','Windows standard startup path unavailable')
 assert(sameOrdinaryStandardRoot(path,path),'Invalid ordinary Windows standard startup path')
 const supplied=physicalPath(path),before=lstatSync(supplied,{bigint:true})
 const actual=realpathSync.native(supplied)
 // Normal stored casing may differ, but short-name aliases, namespaces,
 // changed components or redirected paths are never implicitly admitted.
 assert(sameOrdinaryStandardRoot(supplied,actual),'Windows standard startup path is not the same ordinary directory spelling')
 if(actual!==supplied)physicalPath(actual)
 const sameEntry=x=>x.isDirectory()&&!x.isSymbolicLink()&&x.ino>0n&&x.dev===before.dev&&x.ino===before.ino&&x.birthtimeNs===before.birthtimeNs
 assert(sameEntry(before)&&sameEntry(lstatSync(actual,{bigint:true}))&&sameEntry(lstatSync(supplied,{bigint:true}))&&realpathSync.native(actual)===actual,'Windows standard startup directory changed')
 return actual
}
function atomicJson(p,data){
 const tmp=p+'.'+randomUUID()+'.tmp'
 writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600})
 renameSync(tmp,p)
}
function requireLocalData(p){
 for(const key of ['OneDrive','OneDriveCommercial','OneDriveConsumer']){
   const root=process.env[key]
   if(root)assert(!same(resolve(root),p)&&!below(resolve(root),p),'PAIR data/runtime must be local, outside synced OneDrive/SharePoint folders.')
 }
 if(exists(join(here,'payload.zip')))assert(!same(here,p)&&!below(here,p),'PAIR data/runtime must not be inside the delivered package.')
 return p
}
function priorRuntimeRoot(base){
 if(!exists(base))return null
 const p=join(base,marker)
 if(!exists(p)){assert(readdirSync(base).length===0,'Existing folder is not a PAIR carrier installation; choose a new local folder.');return null}
 assert(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink(),'Invalid installation marker')
 const m=read(p);assert(m.kind==='PAIR-local-carrier'&&m.schema===1,'Not a PAIR local carrier installation')
 const c=join(base,pointer)
 if(!exists(c))return null
 assert(lstatSync(c).isFile()&&!lstatSync(c).isSymbolicLink(),'Invalid selected runtime pointer')
 const value=read(c)
 return value.kind==='PAIR-selected-runtime'&&typeof value.runtimeRoot==='string'?value.runtimeRoot:null
}
function promptRoot(){
 if(process.stdin.readableEnded||process.stdin.destroyed)return Promise.resolve(null)
 return new Promise(resolve=>{
   const rl=createInterface({input:process.stdin,output:process.stdout,terminal:process.stdin.isTTY===true})
   let done=false
   const finish=value=>{if(done)return;done=true;if(!process.stdin.isTTY)process.stdout.write('\n');rl.close();resolve(value)}
   rl.once('close',()=>finish(null))
   rl.once('SIGINT',()=>finish(null))
   milestone('path-prompt')
   rl.question('PAIR_RUNTIME_ROOT> ',answer=>finish(answer.trim()||null))
 })
}
function validateRuntimeSelection(base,root){
 // Use lexical projection first; on failure do not inspect/create a path.
 const budget=projectedRuntimeBudget(root)
 const candidate=requireLocalData(resolve(budget.runtimeRoot))
 assert(budget.fits,'Version path too long ('+budget.longestFull+' > 240). Choose a shorter folder; final version path must be at most '+budget.maxVersionPath+' characters.')
 const p=physicalPath(candidate)
 const data=join(base,'data')
 assert(!same(p,data)&&!below(data,p)&&!below(p,data),'Runtime root cannot overlap personal data')
 return p
}
async function chooseRuntimeRoot(base,options){
 // Metadata-only validation; no marker, data, payload staging, pointer or
 // runtime folder is written until the user has selected an acceptable root.
 base=physicalPath(requireLocalData(resolve(base)))
 const previous=priorRuntimeRoot(base), requested=options['runtime-root']
 const initial=requested??previous??join(base,'r')
 try{return validateRuntimeSelection(base,initial)}
 catch(error){
   if(requested||(!options.launch&&!process.stdin.isTTY))throw error
   console.log('安装目录需要更短的本机路径。')
   console.log('个人数据仍保存在本机。请输入短的本地 NTFS 目录（例如 D:\\PAIR），直接回车可取消。')
   for(;;){
     const answer=await promptRoot()
     if(!answer)return null
     const value=answer.startsWith('"')&&answer.endsWith('"')?answer.slice(1,-1):answer
     try{return validateRuntimeSelection(base,value)}
     catch{console.log('目录不可用。请选择更短的本地 NTFS 路径，或回车取消。')}
   }
 }
}
// Volume estimates are based on exact runtime logical bytes plus ordinary
// allocation/metadata headroom. They are estimates, not quota guarantees.
export function capacityBudget(archiveBytes=release.archiveBytes,space=runtimeSpace){
 const stagingBytes=archiveBytes+bundledNode.nodeBytes+32*1024*1024
 const newRuntimeBytes=space.logicalBytes+(space.files+space.aliases)*4096+64*1024*1024
 return {stagingBytes,newRuntimeBytes}
}
function freeVolumes(paths){
 const probes=[...new Set(paths.map(p=>win32.parse(p).root.toUpperCase()))]
 const output=powershell("$roots=ConvertFrom-Json $env:PAIR_VOLUME_ROOTS; foreach($root in $roots){$d=[IO.DriveInfo]::new($root); if (!$d.IsReady) {throw 'Drive is not ready'}; [Console]::WriteLine($root+'|'+$d.AvailableFreeSpace.ToString([Globalization.CultureInfo]::InvariantCulture))}",{PAIR_VOLUME_ROOTS:JSON.stringify(probes)})
 const rows=output.trim().split(/\r?\n/).map(line=>{const match=line.match(/^([A-Z]:\\)\|([0-9]+)$/);assert(match,'Invalid disk-space response');const bytes=Number(match[2]);assert(Number.isSafeInteger(bytes)&&bytes>=0,'Invalid disk-space bytes');return [match[1],bytes]})
 const values=Object.fromEntries(rows);assert.deepEqual(Object.keys(values).sort(),probes.sort(),'Disk-space probe mismatch');return values
}
function capacityPlan(base,root,stageNeeded=true,runtimeNeeded=true){
 const b=win32.parse(base).root.toUpperCase(),r=win32.parse(root).root.toUpperCase(),budget=capacityBudget()
 const required={}
 if(stageNeeded)required[b]=budget.stagingBytes
 if(runtimeNeeded)required[r]=(required[r]??0)+budget.newRuntimeBytes
 const free=freeVolumes([base,root]),volumes=Object.keys(free).map(volume=>({volume,available:free[volume],estimatedRequired:required[volume]??0}))
 return {volumes,enough:volumes.every(v=>v.available>=v.estimatedRequired)}
}
function assertCapacity(base,root,stageNeeded,runtimeNeeded){
 const plan=capacityPlan(base,root,stageNeeded,runtimeNeeded)
 assert(plan.enough,'Insufficient local disk space. Choose a local drive with more free space or release space; no user data moved.')
}
function recommendedRoots(){
 const result=powershell("foreach($d in [IO.DriveInfo]::GetDrives()){if($d.IsReady -and $d.DriveType.ToString() -in @('Fixed','Removable') -and $d.DriveFormat -eq 'NTFS'){[Console]::WriteLine($d.Name)}}")
 return result.trim().split(/\r?\n/).filter(s=>/^[A-Za-z]:\\$/.test(s)).map(s=>join(s,'PAIR'))
}
function selectedPointerStamp(base){
 const p=join(base,pointer),st=exists(p)
 if(!st)return null
 assert(st.isFile()&&!st.isSymbolicLink()&&same(realpathSync(p),p)&&st.size<=1024*1024,'Invalid selected runtime pointer')
 return sha(readFileSync(p))
}
function validateExpectedSelection(base,expected){
 if(expected===undefined)return
 assert(expected==='none'||/^[a-f0-9]{64}$/.test(expected),'Invalid expected installation selection')
 assert(selectedPointerStamp(base)===(expected==='none'?null:expected),'Selected installation changed; confirm a fresh plan')
}
function installPlan(base,options){
 base=physicalPath(requireLocalData(resolve(base)))
 const previous=priorRuntimeRoot(base),selectionStamp=selectedPointerStamp(base)
 if(options.uninstall){
   // Exact descriptor/version preflight, no Stop or writes before confirmation.
   let canUninstall=false
   if(exists(join(base,marker))&&exists(join(base,'carrier.json'))){
     ownerBase(base,false)
     const old=readCarrierDescriptor(base),source=readCarrierDescriptor(here)
     assert(sha(old.bytes)===sha(source.bytes),'Use the matching approved package for the selected installation')
     if(selectionStamp!==null)current(base,true,{createData:false})
     canUninstall=true
   }
   return {root:previous,installed:selectionStamp!==null,changedRecommended:false,capacity:null,profile:join(base,'data'),version:release.version,canUninstall,selectionStamp}
 }
 let root=null,invalid=false
 const requested=options['runtime-root']
 const first=[requested,previous,join(base,'r')].filter(Boolean)
 for(const value of requested?[requested]:first){
   try{root=validateRuntimeSelection(base,value);break}catch{invalid=true}
 }
 if(!requested&&!root)for(const value of recommendedRoots()){
   try{root=validateRuntimeSelection(base,value);break}catch{invalid=true}
 }
 if(requested&&!root)throw Error('Choose a shorter approved local NTFS folder, outside synchronized and personal data folders.')
 const capacity=root?capacityPlan(base,root,true,true):null
 // No writes, no archive read, no guarantee the chosen directory is writable.
 return {root,installed:Boolean(previous),changedRecommended:!requested&&invalid,capacity,profile:join(base,'data'),version:release.version,canUninstall:Boolean(previous),selectionStamp}
}
function ownerBase(base,create=false){
 base=physicalPath(requireLocalData(resolve(base)),{create})
 const p=join(base,marker)
 if(!exists(p)){
   assert(create&&readdirSync(base).length===0,'Existing folder is not a PAIR carrier installation; choose a new local folder.')
   writeFileSync(p,JSON.stringify({kind:'PAIR-local-carrier',schema:1})+'\n',{flag:'wx'})
 }
 assert(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink(),'Invalid installation marker')
 const m=read(p)
 assert(m.kind==='PAIR-local-carrier'&&m.schema===1,'Not a PAIR local carrier installation')
 return base
}
function lock(base){
 const pipe='\\\\.\\pipe\\PAIR-Carrier-'+sha(base.toLowerCase()).slice(0,32)
 return new Promise((ok,fail)=>{
   const server=createServer(socket=>socket.destroy()) // OS lifetime only, no commands or credentials.
   server.once('error',e=>{if(e.code==='EADDRINUSE')fail(Error('PAIR is already running or installing. Use the existing browser or Stop PAIR.'));else fail(e)})
   server.listen(pipe,()=>{
     const unlock=()=>new Promise(resolve=>server.close(resolve))
     unlock.assertHeld=()=>assert(server.listening,'PAIR owner lease not held')
     ok(unlock)
   })
 })
}
// Explicit isolated Darwin source qualification of the original Carrier
// exclusion owner. Node uses a local Unix socket here, not a Windows pipe;
// no Windows or installed-product authorization follows from this seam.
const qualificationOwnerLeases=new WeakMap(),qualificationStoppedOwners=new WeakMap(),observedChildClosures=new WeakMap()
const macQualificationOwner=owner=>!!owner&&owner.kind===undefined&&process.platform==='darwin'&&process.arch==='arm64'&&process.env.PAIR_M28_CANONICAL_INSTALL_QUALIFICATION==='1'
const windowsQualificationOwner=owner=>!!owner&&owner.kind==='windows-canonical'&&process.platform==='win32'&&process.arch==='x64'&&sealedCarrier&&release.profileMode==='standard-profile-v2'
export async function acquireCarrierOwnerLeaseForQualification(base,qualificationOnly){
 const cwd=process.cwd()
 assert(qualificationOnly===true&&process.platform==='darwin'&&process.arch==='arm64'&&process.env.PAIR_M27_CARRIER_FIRST_QUALIFICATION==='1'&&realpathSync(cwd)===cwd&&realpathSync(base)===base&&base===join(cwd,'profile'),'Isolated Carrier owner qualification required')
 const lease=await lock(base);qualificationOwnerLeases.set(lease,Object.freeze({base,assertHeld:lease.assertHeld}));return lease
}
function live(pid){
 if(!Number.isInteger(pid)||pid<=0)return false
 try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}
}
function checkPrior(base){
 const path=join(base,status)
 if(!exists(path))return
 assert(lstatSync(path).isFile()&&!lstatSync(path).isSymbolicLink(),'Invalid run status')
 const s=read(path)
 assert(!live(s.pid)&&!live(s.hostPid),'Previous PAIR instance is still stopping; retry after it finishes.')
 // Named-pipe lock is held, so only this owner can clear stale local status.
 unlinkSync(path)
}
function verifyManifest(runtime,manifestSha256=release.manifestSha256){
 const p=join(runtime,manifestFile), launcher=join(runtime,'pair-runtime-prototype.mjs')
 assert(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink()&&same(realpathSync(p),p),'Runtime manifest is not physical')
 const bytes=readFileSync(p);assert.equal(sha(bytes),manifestSha256,'Runtime manifest checksum mismatch')
 const manifest=JSON.parse(bytes), item=manifest.files['pair-runtime-prototype.mjs']
 assert(item&&lstatSync(launcher).isFile()&&!lstatSync(launcher).isSymbolicLink()&&same(realpathSync(launcher),launcher),'Runtime launcher not physical')
 assert.equal(sha(readFileSync(launcher)),item.sha256,'Runtime verification launcher checksum mismatch')
 return manifest
}
function runtimeCommand(runtime,command){
 try{execFileSync(process.execPath,[join(runtime,'pair-runtime-prototype.mjs'),command,'--runtime',runtime,'--progress'],
   {stdio:['ignore','inherit','pipe'],windowsHide:true,timeout:45*60_000})}
 catch(error){throw Error(error?.code==='ETIMEDOUT'?'Installation verification timed out':'Installation integrity verification failed')}
}
// This ordinary install receipt is written only after successful full
// verification. It binds the selected release, not a signature or evidence
// that every same-user-writable dependency remains unchanged after install.
export function createInstallReceipt(manifest,pins){
 return {schema:1,policy:'full-install-verification',manifestSha256:pins.manifestSha256,archiveSha256:pins.archiveSha256,
   launcherSha256:manifest.files['pair-runtime-prototype.mjs'].sha256,files:Object.keys(manifest.files).length,aliases:Object.keys(manifest.links).length}
}
export function validateInstallReceipt(record,manifest,pins){
 assert.deepEqual(record,createInstallReceipt(manifest,pins),'Missing or mismatched verified installation. Run the approved Setup.bat to verify/repair.')
}
// Generated only by the existing exact reviewed payload admission. The
// immutable native product inventory uses twenty direct entries; historical
// core carriers retain their original eight. The host's actual progress must
// match this generated count, not a user option or mutable local setting.
const launchPreflightEntries=release.launchPreflightEntries??8
assert(release.profileMode==='standard-profile-v2'?launchPreflightEntries===45:release.profileMode==='standard-profile-v1'?Number.isSafeInteger(launchPreflightEntries)&&launchPreflightEntries>=20&&launchPreflightEntries<=40:release.profileMode===undefined&&[8,20].includes(launchPreflightEntries),'Unexpected sealed startup inventory')
function current(base,requireRelease=true,{createData=true}={}){
 const p=join(base,pointer)
 assert(exists(p)?.isFile()&&!exists(p).isSymbolicLink(),'PAIR is not installed. Run Setup.bat first.')
 const c=read(p)
 assert(c.kind==='PAIR-selected-runtime'&&typeof c.runtime==='string'&&typeof c.runtimeRoot==='string','Invalid selected runtime')
 const rt=requireLocalData(physicalPath(c.runtime)),root=requireLocalData(physicalPath(c.runtimeRoot)),data=requireLocalData(physicalPath(join(base,'data'),{create:createData}))
 assert(below(root,rt)&&!below(rt,data)&&!below(data,rt)&&!same(rt,data),'Runtime/data path overlap')
 // The pointer is the carrier's locally validated release identity, not a URL.
 if(requireRelease){
   assert.equal(c.carrierVersion,carrierVersion,'Use the matching approved installation carrier')
   const descriptor=readCarrierDescriptor(base)
   assert.equal(sha(descriptor.bytes),c.carrierDescriptorSha256,'Installed carrier descriptor checksum mismatch')
   verifyStableMembers(base,descriptor.value,{skipNode:true})
   for(const k of ['pair','provider','dsh','platform','arch','node','manifestSha256','archiveSha256'])assert.equal(c[k],release[k],'Use the approved package for the selected release')
 }
 const manifest=verifyManifest(rt,c.manifestSha256)
 if(requireRelease)validateInstallReceipt(c.installVerification,manifest,release)
 for(const k of ['pair','provider','dsh','platform','arch','node'])assert.equal(manifest[k],c[k],'Selected runtime identity mismatch '+k)
 assert.equal(sha(readFileSync(join(rt,manifestFile))),c.manifestSha256,'Selected manifest drift')
 return {...c,runtime:rt,runtimeRoot:root,data,verificationEntries:Object.keys(manifest.files).length+Object.keys(manifest.links).length}
}
function powershell(command,env={}){
 const system=process.env.SystemRoot
 assert(system,'Windows SystemRoot not found')
 return execFileSync(join(system,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; "+command],
   {env:{...process.env,...env},encoding:'utf8',windowsHide:true,maxBuffer:64*1024*1024,timeout:600000})
}
function readZipManifest(payload){
 const encoded=powershell("Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead($env:PAIR_PAYLOAD); try { $e=$z.GetEntry('pair-runtime-prototype.json'); if ($null -eq $e -or $e.Length -gt 67108864) { throw 'Missing/oversize manifest' }; $r=$e.Open(); $m=New-Object IO.MemoryStream; try { $r.CopyTo($m); [Convert]::ToBase64String($m.ToArray()) } finally { $r.Dispose(); $m.Dispose() } } finally { $z.Dispose() }",{PAIR_PAYLOAD:payload})
 const bytes=Buffer.from(encoded.trim(),'base64');assert.equal(sha(bytes),release.manifestSha256,'Inner ZIP manifest checksum mismatch')
 return bytes.toString('utf8')
}
function expandZip(payload,target){
 // The archive is the verified exact private snapshot. Use the standard
 // .NET Framework two-argument native ZIP extractor, with no overwrite.
 const st=lstatSync(target)
 assert(st.isDirectory()&&!st.isSymbolicLink()&&same(realpathSync(target),target)&&readdirSync(target).length===0,'Extraction target must be a new empty physical directory')
 powershell('Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:PAIR_PAYLOAD,$env:PAIR_TARGET)',{PAIR_PAYLOAD:payload,PAIR_TARGET:target})
}
const shortcutNotOwned='![string]::Equals($link.TargetPath,$env:PAIR_SHORTCUT_TARGET,[StringComparison]::OrdinalIgnoreCase) -or ![string]::Equals($link.Arguments,$env:PAIR_SHORTCUT_ARGS,[StringComparison]::Ordinal) -or ![string]::Equals($link.WorkingDirectory,$env:PAIR_BASE,[StringComparison]::OrdinalIgnoreCase)'
function installShortcut(base,options,checkOnly=false){
 const args='--base "'+base+'"'
 const output=powershell(
   "$desktop=$env:PAIR_SHORTCUT_DIR; if ([string]::IsNullOrEmpty($desktop)) { $desktop=[Environment]::GetFolderPath('DesktopDirectory') }; if (![IO.Directory]::Exists($desktop)) { throw 'Desktop folder not found' }; "+
   "$path=Join-Path $desktop 'PAIR.lnk'; if ([IO.File]::Exists($path) -and ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Existing PAIR.lnk is a reparse point' }; $shell=New-Object -ComObject WScript.Shell; $link=$shell.CreateShortcut($path); if ([IO.File]::Exists($path) -and ("+shortcutNotOwned+")) { throw 'Existing unrelated PAIR.lnk; not overwritten' }; "+
   "if ($env:PAIR_SHORTCUT_CHECK -eq '1') { Write-Output 'PAIR shortcut available.'; exit 0 }; $link.TargetPath=$env:PAIR_SHORTCUT_TARGET; $link.Arguments=$env:PAIR_SHORTCUT_ARGS; $link.WorkingDirectory=$env:PAIR_BASE; $link.IconLocation=$env:PAIR_ICON+',0'; $link.Description='PAIR personal local workspace'; $link.Save(); Write-Output 'PAIR shortcut installed.'",
   {PAIR_SHORTCUT_CHECK:checkOnly?'1':'0',PAIR_SHORTCUT_DIR:options['shortcut-dir']??'',PAIR_SHORTCUT_TARGET:join(base,'Start.bat'),PAIR_SHORTCUT_ARGS:args,PAIR_BASE:base,PAIR_ICON:join(base,'pair.ico')})
 assert(output.includes(checkOnly?'PAIR shortcut available.':'PAIR shortcut installed.'),'Desktop shortcut was not created')
}
function removeOwnedShortcut(base,options){
 const args='--base "'+base+'"'
 const output=powershell(
   "$desktop=$env:PAIR_SHORTCUT_DIR; if ([string]::IsNullOrEmpty($desktop)) { $desktop=[Environment]::GetFolderPath('DesktopDirectory') }; if (![IO.Directory]::Exists($desktop)) { Write-Output 'PAIR_SHORTCUT_ABSENT'; exit 0 }; "+
   "$path=Join-Path $desktop 'PAIR.lnk'; if (![IO.File]::Exists($path)) { Write-Output 'PAIR_SHORTCUT_ABSENT'; exit 0 }; if (((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Existing PAIR.lnk is a reparse point' }; "+
   "$shell=New-Object -ComObject WScript.Shell; $link=$shell.CreateShortcut($path); if ("+shortcutNotOwned+"){Write-Output 'PAIR_SHORTCUT_FOREIGN'; exit 0}; "+
   "[IO.File]::Delete($path); Write-Output 'PAIR_SHORTCUT_REMOVED'",
   {PAIR_SHORTCUT_DIR:options['shortcut-dir']??'',PAIR_SHORTCUT_TARGET:join(base,'Start.bat'),PAIR_SHORTCUT_ARGS:args,PAIR_BASE:base})
 return output.trim()==='PAIR_SHORTCUT_REMOVED'
}
function openBrowser(url,signal){
 safeReadyUrl(url)
 const executable=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 return new Promise(resolve=>{
   // Bounded, owned dispatch helper only. Never terminate the service or
   // another browser process on request failure/timeout.
   execFile(executable,['-NoLogo','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Start-Process -FilePath $env:PAIR_LOCAL_URL"],
     {env:{...process.env,PAIR_LOCAL_URL:url},windowsHide:true,timeout:10_000,signal,maxBuffer:64*1024},error=>resolve(!error))
 })
}
// Stage only the specific payload into an owned directory; after verification
// all subsequent reads use this snapshot rather than mutable delivery source.
export async function snapshotPayload(source,base,expected){
 assert(lstatSync(source).isFile()&&!lstatSync(source).isSymbolicLink(),'Missing physical release payload.zip')
 const dir=mkdtempSync(join(base,'.carrier-stage-')),payload=join(dir,'payload.zip')
 const cleanup=()=>{if(exists(payload))unlinkSync(payload);rmdirSync(dir)}
 try{
   copyFileSync(source,payload)
   assert(lstatSync(payload).isFile()&&!lstatSync(payload).isSymbolicLink(),'Missing staged ZIP')
   assert.equal(statSync(payload).size,expected.archiveBytes,'Release ZIP size mismatch')
   assert.equal(await fileSha(payload),expected.archiveSha256,'Release ZIP checksum mismatch; obtain the approved complete package')
   return {payload,cleanup}
 }catch(error){cleanup();throw error}
}
function readCarrierDescriptor(root){
 const file=join(root,'carrier.json'),st=lstatSync(file)
 assert(st.isFile()&&!st.isSymbolicLink()&&same(realpathSync(file),file),'Missing physical carrier descriptor')
 const bytes=readFileSync(file),value=JSON.parse(bytes)
 assert.equal(value.kind,carrierDescriptorKind)
 assert.equal(value.schema,1)
 assert.equal(value.carrierVersion,carrierVersion,'Carrier version mismatch')
 assert.equal(value.carrierSourceRevision,release.pair,'Carrier source revision must match the sealed runtime source')
 assert.deepEqual(value.release,release,'Carrier release description mismatch')
 assert.deepEqual(Object.keys(value.files).sort(),[...distributionFiles].sort(),'Unexpected carrier inventory')
 return {bytes,value}
}
function verifyStableMembers(root,descriptor,{skipNode=false}={}){
 const bytes={}
 for(const name of stableFiles){
   if(skipNode&&name==='node.exe')continue // assertPrivateNode performed exact official Node hash first.
   const p=join(root,name),file=descriptor.files[name]
   assert(lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink()&&same(realpathSync(p),p),'Missing physical launcher '+name)
   const b=readFileSync(p)
   assert(file&&file.bytes===b.length&&file.sha256===sha(b),'Carrier launcher checksum mismatch '+name)
   bytes[name]=b
 }
 if(!skipNode)validateNodeBytes(bytes)
 return bytes
}
function snapshotLaunchers(){
 const descriptor=readCarrierDescriptor(here)
 return {...verifyStableMembers(here,descriptor.value),'carrier.json':descriptor.bytes}
}
function validateNewStableOwnership(base,launchers){
 // Old lean carriers did not own these names. A matching new file is safe
 // to keep/replace; a previous wizard's different bytes must be bound to
 // its selected local descriptor receipt. Unknown names are never overwritten.
 const added=['pair-install-web.mjs','pair-install-ui.html','pair-uninstall.mjs','Uninstall.bat','carrier.json']
 let previous=null
 const descriptor=join(base,'carrier.json'),ptr=join(base,pointer)
 const d=exists(descriptor),p=exists(ptr)
 if(d?.isFile()&&!d.isSymbolicLink()&&same(realpathSync(descriptor),descriptor)&&p?.isFile()&&!p.isSymbolicLink()){
   try{
     const bytes=readFileSync(descriptor),selected=read(ptr),parsed=JSON.parse(bytes)
     if(selected.kind==='PAIR-selected-runtime'&&selected.carrierDescriptorSha256===sha(bytes)&&parsed.kind===carrierDescriptorKind&&parsed.schema===1&&parsed.carrierVersion===selected.carrierVersion)
       previous={descriptor:{bytes:bytes.length,sha256:sha(bytes)},files:parsed.files}
   }catch{} // Unrecognized prior files cannot be claimed during setup.
 }
 for(const name of added){
   const target=join(base,name),st=exists(target)
   if(!st)continue
   assert(st.isFile()&&!st.isSymbolicLink()&&same(realpathSync(target),target),'Unowned new launcher path; existing file not overwritten')
   const data=readFileSync(target)
   if(sha(data)===sha(launchers[name]))continue
   const expected=name==='carrier.json'?previous?.descriptor:previous?.files?.[name]
   assert(expected&&expected.bytes===data.length&&expected.sha256===sha(data),'Unowned new launcher file; existing file not overwritten')
 }
}
async function setup(base,options){
 milestone('install-lock-start')
 const unlock=await lock(base)
 milestone('install-lock')
 let staged
 try{
   validateExpectedSelection(base,options['expected-selection'])
   checkPrior(base)
   if(!options['no-shortcut']){
     milestone('shortcut-preflight-start')
     try{installShortcut(base,options,true);milestone('shortcut-preflight-done')}catch{
       // Never overwrite foreign or reparse targets. Continue installation
       // with an explicit warning; local Start.bat is still available.
       options['no-shortcut']=true;milestone('shortcut-unavailable')
       console.error('桌面快捷方式不可用；不会覆盖其他图标，将继续安装。安装后可使用本机 Start.bat。')
     }
   }
   milestone('launcher-snapshot-start')
   const launchers=snapshotLaunchers()
   validateNewStableOwnership(base,launchers)
   milestone('launcher-snapshot-done')
   milestone('capacity-check')
   assertCapacity(base,options['runtime-root'],true,false)
   milestone('snapshot-start')
   staged=await snapshotPayload(join(here,'payload.zip'),base,release)
   milestone('snapshot-verified')
   const payload=staged.payload
   let old=null
   if(exists(join(base,pointer))){try{old=current(base,false)}catch{console.log('原版本无法确认，将保留原目录并安装新版本。') }}
   milestone('runtime-root-start')
   const runtimeRoot=physicalPath(requireLocalData(resolve(options['runtime-root']??old?.runtimeRoot??join(base,'r'))),{create:true})
   const data=requireLocalData(physicalPath(join(base,'data'),{create:true}))
   assert(!same(runtimeRoot,data)&&!below(data,runtimeRoot)&&!below(runtimeRoot,data),'Runtime root cannot overlap personal data')
   // Preflight exact immutable ZIP before creating the version directory.
   milestone('runtime-root-done')
   milestone('manifest-start')
   const zipManifest=JSON.parse(readZipManifest(payload))
   assert.deepEqual({logicalBytes:zipManifest.logicalBytes,files:Object.keys(zipManifest.files).length,aliases:Object.keys(zipManifest.links).length},runtimeSpace,'Pinned runtime capacity inventory mismatch')
   milestone('manifest-verified')
   let candidate=join(runtimeRoot,release.version),validatedExisting=false
   // Reuse a previously repaired selected copy only after checking the same
   // release/root; full verification below is mandatory before selecting it.
   if(old?.archiveSha256===release.archiveSha256&&old?.manifestSha256===release.manifestSha256&&same(old.runtimeRoot,runtimeRoot)&&same(dirname(old.runtime),runtimeRoot)){
     const leaf=win32.basename(old.runtime)
     if(leaf===release.version||leaf.startsWith(release.version+'-')&&/^[a-f0-9]{4}$/.test(leaf.slice(release.version.length+1)))candidate=old.runtime
   }
   const has=exists(candidate)
   if(has){
     assert(has.isDirectory()&&!has.isSymbolicLink(),'Version path is not physical')
     try{
       milestone('existing-verify-start')
       manifestBudget(zipManifest,candidate)
       const actual=verifyManifest(candidate)
       assert.deepEqual(actual,zipManifest,'Existing version differs')
       runtimeCommand(candidate,'verify')
       validatedExisting=true
       milestone('existing-verify-done')
     }catch{
       milestone('existing-verify-rejected')
       // Never delete another/partial version. Install a new candidate.
       candidate=join(runtimeRoot,release.version+'-'+randomUUID().slice(0,4))
     }
   }
   const budget=manifestBudget(zipManifest,candidate)
   // mkdir's exclusive create, rather than a second existence check, is
   // required: a colliding/dangling repair candidate was never full-verified.
   if(!validatedExisting){
     milestone('capacity-check')
     assertCapacity(base,runtimeRoot,false,true)
     milestone('candidate-mkdir')
     try{mkdirSync(candidate,{recursive:false})}catch(e){if(e.code==='EEXIST')throw Error('Repair candidate path already exists; no files changed. Retry the approved installer.');throw e}
     milestone('extract-start')
     expandZip(payload,candidate)
     milestone('extract-done')
     assert.deepEqual(verifyManifest(candidate),zipManifest,'Extracted manifest differs from immutable ZIP')
     milestone('realize-start')
     runtimeCommand(candidate,'realize-win')
     milestone('realize-done')
   }
   milestone('verify-start')
   // Existing version: full verification above. New version: realize-win
   // verified every physical file before and after creating aliases. No
   // runtime mutation follows either successful path; pin again before select.
   assert.deepEqual(verifyManifest(candidate),zipManifest,'Final installed manifest differs from immutable ZIP')
   milestone('verify-done')
   const manifestSha256=sha(readFileSync(join(candidate,manifestFile)))
   // Install only carrier-owned stable launch files, not personal data or credentials.
   validateNewStableOwnership(base,launchers)
   for(const name of [...stableFiles,'carrier.json']){
     const p=join(base,name),oldFile=exists(p)
     if(oldFile)assert(oldFile.isFile()&&!oldFile.isSymbolicLink(),'Stable launcher path is not physical')
     const tmp=p+'.'+randomUUID()+'.tmp';writeFileSync(tmp,launchers[name],{flag:'wx'});renameSync(tmp,p)
   }
   const next={kind:'PAIR-selected-runtime',carrierVersion,carrierDescriptorSha256:sha(launchers['carrier.json']),runtime:candidate,runtimeRoot,manifestSha256,archiveSha256:release.archiveSha256,
     pair:release.pair,dsh:release.dsh,provider:release.provider,platform:release.platform,arch:release.arch,node:release.node,
     installVerification:createInstallReceipt(zipManifest,release)}
   atomicJson(join(base,pointer),next)
   milestone('pointer-selected')
   let shortcutCreated=false
   if(!options['no-shortcut']){
     milestone('shortcut-start')
     try{installShortcut(base,options);shortcutCreated=true;milestone('shortcut-done')}
     catch{milestone('shortcut-unavailable');console.error('安装已完成，但桌面快捷方式未能创建。可使用本机 Start.bat；未覆盖其他应用快捷方式。')}
   }
   console.log('PAIR 已安装并完成校验；旧版本及个人数据已保留。')
   const result={installed:true,shortcutCreated,version:release.version,manifestSha256,...budget}
   machineLog(JSON.stringify(result));machineLog('PAIR_INSTALL_RESULT='+JSON.stringify(result))
 }finally{
   try{
     const previous=lastStage
     milestone('cleanup-start')
     staged?.cleanup()
     milestone('cleanup-done')
     lastStage=previous
   }finally{await unlock()}
 }
}
function stopFile(base,nonce){assert(/^[a-f0-9-]{36}$/.test(nonce),'Invalid owner nonce');return join(base,'stop-'+nonce+'.request')}
export function makeExitReceipt(nonce,requested,outcome,cancelledBeforeLaunch=false,disposalMs=null,cancelledDuringVerification=false,startupFailure=null){
 const normal=Boolean(requested&&outcome?.code===0&&!outcome?.signal&&!outcome?.error&&!startupFailure)
 const hostDisposalMs=normal&&!cancelledBeforeLaunch&&Number.isFinite(disposalMs)&&disposalMs>=0?Math.round(disposalMs):null
 return {nonce,requested:Boolean(requested),code:outcome?.code??null,signal:outcome?.signal??null,
   normal,cancelledBeforeLaunch:Boolean(cancelledBeforeLaunch),cancelledDuringVerification:Boolean(normal&&cancelledDuringVerification),startupFailure,hostDisposalMs}
}
export function stopOutcome(receipt,nonce){
 if(!receipt||receipt.nonce!==nonce||!receipt.requested)return 'unknown'
 if(receipt.normal&&receipt.code===0&&!receipt.signal)return 'normal'
 if(receipt.cancelledBeforeLaunch&&!receipt.normal&&receipt.code===null)return 'cancelled'
 return 'failed'
}
function reportStop(base,nonce){
 const file=join(base,exitReceipt),receipt=exists(file)?read(file):null
 const result=stopOutcome(receipt,nonce)
 if(result==='normal'){milestone('stop-receipt');console.log(receipt.cancelledDuringVerification?'已取消启动，PAIR 服务未启动。':'PAIR 已正常停止。');return}
 if(result==='cancelled'){milestone('stop-receipt-cancelled');console.log('已取消启动，PAIR 服务未启动。');return}
 milestone('stop-receipt-invalid')
 throw Error(result==='failed'?'PAIR exited abnormally; normal shutdown was not confirmed.':'PAIR is no longer reporting that instance; a matching normal shutdown receipt is unavailable.')
}
async function stop(base){
 const p=join(base,status)
 if(!exists(p)){
   let releaseLock
   try{releaseLock=await lock(base)}catch{milestone('stop-startup-in-progress');throw Error('Installation/startup in progress; normal stop is unconfirmed. Retry Stop.bat.')}
   await releaseLock()
   milestone('stop-no-active');console.log('PAIR 当前未运行。');return
 }
 const s=read(p)
 if(!live(s.pid))throw Error('PAIR supervisor is not running; normal shutdown is unverified. Retry once prior host has exited.')
 const request=stopFile(base,s.nonce)
 milestone('stop-request-start')
 try{closeSync(openSync(request,'wx'))}catch(e){if(e.code!=='EEXIST')throw e}
 milestone('stop-request-written')
 for(let i=0;i<300;i++){
   if(!exists(p)){reportStop(base,s.nonce);return}
   let now;try{now=read(p)}catch(e){if(e.code==='ENOENT'){reportStop(base,s.nonce);return}throw e}
   if(now.nonce!==s.nonce){reportStop(base,s.nonce);return}
   await delay(100)
 }
 throw Error('PAIR did not confirm a normal stop. No process was forcibly terminated.')
}
async function launchInstalled(base,options){
 const args=[join(base,'pair-carrier.mjs'),'start','--base',base]
 if(options['no-open'])args.push('--no-open')
 if(options['full-verify'])args.push('--full-verify')
 const child=spawn(join(base,'node.exe'),args,{stdio:['inherit','inherit','inherit',...(process.connected?['ipc']:[])],env:privateNodeEnvironment(process.env,base,here)})
 if(process.connected)child.on('message',message=>{if(process.connected)process.send(message)})
 // The Windows console delivers Ctrl+C to the installed supervisor too.
 // Keep the parent alive until that supervisor completes its normal stop.
 const interrupt=()=>{}
 process.on('SIGINT',interrupt)
 try{
   const result=await new Promise((ok,fail)=>{child.once('error',fail);child.once('exit',(code,signal)=>ok({code,signal}))})
   assert(!result.signal&&result.code===0,'Installed PAIR launcher did not exit normally')
 }finally{process.removeListener('SIGINT',interrupt);if(process.connected)process.disconnect()}
}
// Presentation only: authoritative initial-profile messages are accepted by
// startupVerification first. A completed step is not a percentage or ETA.
// Cold startup never starts the ticker; host readiness is not feature readiness.
export function firstLaunchProgress({now=()=>performance.now(),emit=line=>console.log(line),
 schedule=(fn,ms)=>{const timer=setInterval(fn,ms);timer.unref();return timer},
 unschedule=timer=>clearInterval(timer),heartbeatMs=15_000}={}){
 const phases=['prepare','install','verify','ready']
 const labels=['准备个人插件','安装本机独立插件','核对插件文件与归属','插件初始化已完成，等待 PAIR 服务就绪']
 let index=-1,started=null,current=null,timer=null,closed=false
 const seconds=ms=>Math.max(0,Math.floor(ms/1000))
 const duration=ms=>{const n=seconds(ms);return n>=60?Math.floor(n/60)+' 分 '+n%60+' 秒':n+' 秒'}
 const say=line=>{try{emit(line)}catch{}}
 const report=()=>{
   if(closed||started===null)return
   const at=now()
   say('首次启动 · '+(index+1)+'/4：'+labels[index]+' · 本阶段已用 '+duration(at-current)+' · 初始化及等待服务已用 '+duration(at-started))
 }
 const close=()=>{closed=true;if(timer!==null){unschedule(timer);timer=null}}
 return {
   stage(phase){
     if(closed)return
     const next=phases.indexOf(phase)
     assert.equal(next,index+1,'Unexpected first-launch presentation stage')
     const at=now()
     index=next;current=at
     if(started===null){started=at;timer=schedule(report,heartbeatMs)}
     report()
   },
   hostReady(){
     if(!closed&&started!==null){
       assert.equal(index,3,'First-launch profile not ready')
       say('首次启动：个人插件初始化与 PAIR 服务启动完成，已用 '+duration(now()-started)+'。各项功能是否就绪，请以应用内状态为准。')
     }
     close()
   },
   close
 }
}

// Verification and bootstrap each have an independent deadline. Forward
// progress can renew the idle budget, never the absolute verification budget.
export function startupVerification({total,manifestSha256,progress,verified,bootStarted=()=>{},timeout,
 verificationMs=45*60_000,idleMs=180_000,bootMs=180_000,standardProfile=false,seedMs=20*60_000,seedStage=()=>{},seedFailure=()=>{}}){
 assert(Number.isSafeInteger(total)&&total>0)
 assert(/^[a-f0-9]{64}$/.test(manifestSha256))
 let count=-1,phase='verifying',begun=false,absolute,idle,boot,seedIndex=-1
 const seedPhases=['prepare','install','verify','ready']
 const clear=()=>{clearTimeout(absolute);clearTimeout(idle);clearTimeout(boot)}
 const expire=kind=>{if(phase==='closed')return;phase='closed';clear();timeout(kind)}
 const renew=()=>{clearTimeout(idle);idle=setTimeout(()=>expire('verification-stalled'),idleMs);idle.unref()}
 absolute=setTimeout(()=>expire('verification-deadline'),verificationMs);absolute.unref();renew()
 return {
  accept(message){
   if(phase==='closed')return
   if(message?.type==='pair-runtime-verification-progress'){
     assert.equal(phase,'verifying','Unexpected verification progress after completion')
     assert.equal(message.total,total,'Verification inventory count mismatch')
     assert(Number.isSafeInteger(message.completed)&&message.completed>=0&&message.completed>=count&&message.completed<=total,'Invalid verification progress')
     if(message.completed>count){count=message.completed;renew();progress(count,total)}
   }else if(message?.type==='pair-runtime-verified'){
     assert.equal(phase,'verifying','Duplicate verification completion')
     assert.equal(count,total,'Verification completion without full inventory progress')
     assert.equal(message.manifestSha256,manifestSha256,'Verification completion manifest mismatch')
     clearTimeout(absolute);clearTimeout(idle)
     phase='verified'
     verified()
   }else if(message?.type==='pair-runtime-standard-profile-failed'){
     assert(standardProfile&&phase==='booting'&&!begun,'Unexpected standard profile failure before authorization or after host boot')
     assert.equal(message.manifestSha256,manifestSha256,'Seed failure manifest mismatch')
     const allowed=['PAIR_RC3_CANONICAL_REQUIRED_REPAIR','PAIR_RC3_CUSTOM_PNPM_CONFIG_REVIEW_REQUIRED','PAIR_RC3_EXPLICIT_LEGACY_OVERRIDE_REVIEW_REQUIRED','PAIR_RC3_NATIVE_SEED_REPAIR_REQUIRED','PAIR_RC3_PROFILE_METADATA_CHANGED','PAIR_RC3_PROFILE_METADATA_UNQUALIFIED','PAIR_RC3_PROFILE_OWNER_UNQUALIFIED','PAIR_RC3_PROFILE_PATH_UNQUALIFIED','PAIR_RC3_PROFILE_RECEIPT_UNQUALIFIED','PAIR_RC3_PROFILE_STAGE_ORDER','PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED','PAIR_RC3_SEED_UNQUALIFIED','PAIR_RC3_PROFILE_ADMISSION_FAILED','PAIR_RC3_CHECKPOINT_PATH','PAIR_RC3_CHECKPOINT_NATIVE_IMPORT','PAIR_RC3_CHECKPOINT_PROFILE_STORAGE','PAIR_RC3_CHECKPOINT_SEED_CATALOG','PAIR_RC3_CHECKPOINT_PROFILE_INIT','PAIR_RC3_CHECKPOINT_PROFILE_RESOLUTION','PAIR_RC3_CHECKPOINT_SEED_CACHE','PAIR_RC3_CHECKPOINT_NATIVE_ADD','PAIR_RC3_CHECKPOINT_PACKAGE_CLOSURE','PAIR_RC3_CHECKPOINT_SHIM_REFERENCE','PAIR_RC3_CHECKPOINT_SEED_TRANSITION','PAIR_RC3_CHECKPOINT_OWNER_RECEIPT','PAIR_RC3_CHECKPOINT_CONTEXT_DISPOSE','PAIR_RC3_UPDATE_CHILD_AUTHORIZATION','PAIR_RC3_UPDATE_CHILD_BOUNDARY','PAIR_RC3_UPDATE_CHILD_OWNER_RECEIPT','PAIR_RC3_UPDATE_CHILD_ROSTER','PAIR_RC3_UPDATE_CHILD_WITNESS','PAIR_RC3_UPDATE_CHILD_WITNESS_METADATA','PAIR_RC3_UPDATE_CHILD_WITNESS_SEED','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_PROVIDER','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_DOCUMENT','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_KB','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_MEETING','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_SKILL','PAIR_RC3_UPDATE_CHILD_WITNESS_PROGRAM_MODELS']
     // Closed role/step/reason vocabulary, mirrored by the independently tested CI observer.
     const isClosedPackageFailure=code=>typeof code==='string'&&/^PAIR_RC3_CLOSURE_(PROVIDER|DOCUMENT|KB|MEETING|SKILL|MODELS)_(ROSTER|PROFILE_ROOT|STORE_ROOT|PACKAGE_ROOT|SELECTION|SHIMS_BEFORE|OBSERVE_BEFORE|TREE_SCAN|SHIMS_AFTER|OBSERVE_AFTER)_(REJECTED|CASE|PATH|TYPE_SIZE|CONTENT_IDENTITY|CHANGED|UNEXPECTED_DIR|UNEXPECTED_FILE|MISSING_MEMBER|SHIM_SHAPE|SHIM_COMPARE|OBSERVER_FAILED|OBSERVER_REJECTED|OBSERVER_PROTOCOL|IO_MISSING|IO_DENIED|IO_BUSY|IO_OTHER)$/.test(code)&&!/[^A-Z0-9_]/.test(code)
     const code=allowed.includes(message.code)||isClosedPackageFailure(message.code)?message.code:'PAIR_RC3_PROFILE_ADMISSION_FAILED'
     phase='closed';clear();seedFailure(code)
   }else if(message?.type==='pair-runtime-standard-profile-stage'){
     assert(standardProfile&&phase==='booting'&&!begun,'Unexpected standard profile seed phase before authorization or after host boot')
     assert.equal(message.manifestSha256,manifestSha256,'Seed phase manifest mismatch')
     assert(seedIndex<3,'Duplicate seed completion');assert.equal(message.phase,seedPhases[seedIndex+1],'Unexpected or repeated seed phase')
     seedIndex++
     if(seedIndex===0){clearTimeout(boot);boot=setTimeout(()=>expire('seed-deadline'),seedMs);boot.unref()}
     if(message.phase==='ready'){clearTimeout(boot);boot=setTimeout(()=>expire('boot-deadline'),bootMs);boot.unref()}
     seedStage(message.phase)
   }else if(message?.type==='pair-runtime-boot-start'){
     assert(seedIndex===-1||seedIndex===3,'Host boot before complete seed transition')
     assert(phase==='booting'&&!begun,'Boot started before verification completion or more than once')
     assert.equal(message.manifestSha256,manifestSha256,'Boot manifest mismatch')
     begun=true;bootStarted()
   }
  },
  authorize(){
   assert.equal(phase,'verified','Cannot authorize incomplete verification')
   phase='booting'
   boot=setTimeout(()=>expire('boot-deadline'),bootMs);boot.unref()
  },
  ready(){
   assert(phase==='booting'&&begun,'Host ready before verification completion and boot start')
   phase='closed';clear()
  },
  isBooting(){return phase==='booting'},
  hasBootStarted(){return begun},
  canAcceptReady(){return phase==='booting'&&begun},
  close(){phase='closed';clear()}
 }
}
// Child exit may precede delivery of the last IPC frame (including a
// pre-import cancellation). Retain exact process outcome, but do not settle
// the owner receipt or release its lock until streams and IPC have closed.
export function observeChildClose(child){
 let exit,error
 const completion=new Promise(resolve=>{
   child.once('error',reason=>{error=reason})
   child.once('exit',(code,signal)=>{exit={code,signal,exitAt:performance.now()}})
   child.once('close',(code,signal)=>resolve({...exit??{code,signal,exitAt:performance.now()},closeAt:performance.now(),error}))
 })
 observedChildClosures.set(completion,child)
 return completion
}
/** Qualification-only verified child handoff seam. The caller owns the
 * existing Carrier lifetime pipe and one observeChildClose(child) promise.
 * Never installs, restarts, widens the old Stop receipt or claims a proof
 * from a child that has not actually closed. No normal start() invocation. */
export function observeOwnedUpdateStop({child,ended,binding,assertOwnerHeld,participantId,deadlineMs=5000,qualificationLease}){
 const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v)
 const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===[...keys].sort().join('|')
 const keys=['runNonce','manifestSha256','generation','releaseSha256','priorProfileStamp']
 assert(exact(binding,keys)&&uuid(binding.runNonce)&&uuid(binding.generation)&&hex(binding.manifestSha256)&&hex(binding.releaseSha256)&&hex(binding.priorProfileStamp),'Invalid owned update binding')
 assert(Number.isSafeInteger(deadlineMs)&&deadlineMs>=1&&deadlineMs<=120000,'Invalid update stop deadline')
 assert(typeof participantId==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(participantId),'Invalid update participant')
 const ownedQualification=qualificationLease!==undefined,qualificationOwner=qualificationOwnerLeases.get(qualificationLease)
 if(ownedQualification){
   assert((macQualificationOwner(qualificationOwner)||windowsQualificationOwner(qualificationOwner)&&qualificationOwner.child===child&&qualificationOwner.ended===ended&&
     qualificationOwner.nonce===binding.runNonce&&qualificationOwner.manifestSha256===binding.manifestSha256)&&child instanceof ChildProcess&&child.pid>0&&observedChildClosures.get(ended)===child&&child.connected&&participantId==='pair-native-profile','Exact native qualification Carrier lifetime required')
 }
 const callerAssert=assertOwnerHeld
 assertOwnerHeld=()=>{callerAssert();if(ownedQualification)qualificationOwner.assertHeld()}
 assertOwnerHeld();binding=Object.freeze({...binding})
 const bound=x=>exact(x,keys)&&keys.every(k=>x[k]===binding[k])
 let requested=false,invalid=false,proof=null,refusal=null,closed=false,consumed=false,sendFailed=false,actualClose=false,expiresAt=0
 child.once('close',()=>{actualClose=true})
 const receive=m=>{
   if(!['pair-runtime-update-stop-proof','pair-runtime-update-stop-refused'].includes(m?.type))return
   try{assertOwnerHeld()}catch{invalid=true;return}
   if(!requested||closed||proof||refusal||!bound(m.binding)){invalid=true;return}
   if(m.type==='pair-runtime-update-stop-proof'){
     if(performance.now()>=expiresAt){invalid=true;return}
     if(!exact(m,['type','binding','closure'])||!exact(m.closure,['kind','participantId','epoch','drainSha256','disposalSha256'])||m.closure.kind!=='disposed'||m.closure.participantId!==participantId||!uuid(m.closure.epoch)||!hex(m.closure.drainSha256)||!hex(m.closure.disposalSha256)){invalid=true;return}
     proof=Object.freeze({...m.closure})
   }else{
     if(!exact(m,['type','binding','closure'])||!exact(m.closure,['kind','reason','irreversible'])||!['blocked','unknown'].includes(m.closure.kind)||typeof m.closure.irreversible!=='boolean'||!['unsupported-participant','admission-drain-failed','interrupted','native-dispose-unconfirmed','already-stopping'].includes(m.closure.reason)){invalid=true;return}
     if(m.closure.kind==='blocked'&&(m.closure.irreversible||!['unsupported-participant','admission-drain-failed'].includes(m.closure.reason))){invalid=true;return}
     refusal=Object.freeze({...m.closure})
   }
 }
 child.on('message',receive)
 return {
   request(){assertOwnerHeld();assert(!requested&&!closed&&child.connected,'Update request already used or child disconnected');requested=true;expiresAt=performance.now()+deadlineMs;child.send({type:'pair-runtime-update-stop-request',binding},error=>{if(error)sendFailed=true})},
   state(){return Object.freeze({requested,proofPendingClose:!!proof&&!invalid,refusal,invalid,hostObservedLive:child.exitCode===null&&child.signalCode===null&&!closed})},
   finishLiveRefusal(){
     assertOwnerHeld();assert(!consumed&&requested&&!invalid&&!sendFailed&&refusal?.kind==='blocked'&&refusal.irreversible===false&&!proof&&child.connected&&child.exitCode===null&&child.signalCode===null&&!actualClose,'Exact reversible live refusal required')
     consumed=true;child.removeListener('message',receive)
     return Object.freeze({kind:'blocked',reason:refusal.reason,irreversible:false,childCloseConfirmed:false,installAuthorized:false})
   },
   async finish(){
     assert(!consumed,'Update handoff already consumed');consumed=true
     const outcome=await ended;closed=true;child.removeListener('message',receive)
     try{assertOwnerHeld()}catch{invalid=true}
     const accepted=actualClose&&requested&&!invalid&&!sendFailed&&!!proof&&!refusal&&outcome?.code===0&&!outcome.signal&&!outcome.error&&!child.connected&&child.exitCode===0
     if(!accepted)return Object.freeze({kind:'blocked',reason:refusal?.reason??'stop-proof-unconfirmed',irreversible:refusal?.irreversible??null,childCloseConfirmed:actualClose,installAuthorized:false})
     const result=Object.freeze({kind:'owned-native-update-stopped-qualification',binding,closure:proof,childCloseConfirmed:true,installAuthorized:false})
     // Only the original positively closed real child under this exact still
     // held original qualification lease can mint the in-process one-use
     // component mutation authority. A serialized/cold old receipt cannot.
     if(ownedQualification)qualificationStoppedOwners.set(result,{lease:qualificationLease,base:qualificationOwner.base,assertHeld:qualificationOwner.assertHeld,child,binding,consumed:false})
     return result
   }
 }
}
export function consumeOwnedCanonicalStoppedQualification({receipt,lease,profileRoot,binding,qualificationOnly}){
 const owner=qualificationStoppedOwners.get(receipt)
 const authority=qualificationOwnerLeases.get(lease)
 assert(qualificationOnly===true&&(macQualificationOwner(authority)||windowsQualificationOwner(authority)&&authority.child===owner?.child&&authority.nonce===binding?.runNonce&&authority.manifestSha256===binding?.manifestSha256)&&
   owner&&owner.lease===lease&&!owner.consumed&&owner.base===profileRoot&&qualificationOwnerLeases.get(lease)?.base===profileRoot&&
   realpathSync(profileRoot)===profileRoot&&owner.child.exitCode===0&&owner.child.signalCode===null&&!owner.child.connected&&
   receipt.kind==='owned-native-update-stopped-qualification'&&receipt.childCloseConfirmed===true&&receipt.installAuthorized===false&&
   binding&&Object.keys(binding).sort().join('|')===Object.keys(owner.binding).sort().join('|')&&Object.keys(owner.binding).every(k=>binding[k]===owner.binding[k]),'Actual original stopped Carrier qualification required')
 owner.assertHeld();owner.consumed=true
 return Object.freeze({binding:owner.binding,closure:receipt.closure,assertOwnerHeld:owner.assertHeld,installAuthorized:false})
}
/** One existing Carrier lifetime, the actual authenticated child update
 * request, and one real replacement child. Current isolated source
 * qualification only. No user profile, alternate manager or normal Stop
 * shortcut. The existing Windows Start path remains gated separately. */
export async function runOwnedCanonicalRestart({child,ended,lease,profileRoot,origin,input,prepareBinding,prepareCurrentChild,startCold,inspectInstalled,withNativeProfileLock,mutateNative,checkpoint=()=>{},requestDeadlineMs=90000,deadlineMs=30000,observedRequest,observeStop}){
 const authority=qualificationOwnerLeases.get(lease),windows=windowsQualificationOwner(authority)
 assert(input.qualificationOnly===true&&(windows&&authority.updateRequest===observedRequest||macQualificationOwner(authority)&&process.env.PAIR_M29_CANONICAL_RESTART_QUALIFICATION==='1'&&observedRequest===undefined))
 const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|')
 assert(authority?.base===profileRoot&&realpathSync(profileRoot)===profileRoot&&child instanceof ChildProcess&&observedChildClosures.get(ended)===child&&child.connected)
 assert(/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin));const owner=()=>authority.assertHeld();owner()
 const waitMessage=(process,closed,type,valid,timeout)=>new Promise((resolve,reject)=>{
  assert(process instanceof ChildProcess&&observedChildClosures.get(closed)===process&&process.connected)
  let done=false;const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);process.removeListener('message',receive);if(error)reject(error);else resolve(value)}
  const receive=m=>{if(m?.type!==type)return;try{owner();assert(valid(m),'Exact inherited canonical restart message required');finish(null,m)}catch(e){finish(e)}}
  const timer=setTimeout(()=>finish(Error('PAIR_CANONICAL_RESTART_DEADLINE')),timeout);process.on('message',receive);void closed.then(()=>finish(Error('PAIR_CANONICAL_RESTART_CHILD_CLOSED')),e=>finish(e))
 })
 const validRequest=m=>exact(m,['type','generation','releaseSha256','attemptId'])&&uuid(m.generation)&&uuid(m.attemptId)&&hex(m.releaseSha256)
 const request=windows?observedRequest:await waitMessage(child,ended,'pair-runtime-update-ready',validRequest,requestDeadlineMs)
 assert(validRequest(request))
 owner();const binding=await prepareBinding(request)
 assert(binding.generation===request.generation&&binding.releaseSha256===request.releaseSha256)
 const carrierGeneration=randomUUID()
 const successor={attemptId:request.attemptId,generation:request.generation,releaseSha256:request.releaseSha256,carrierGeneration}
 const observer=observeOwnedUpdateStop({child,ended,binding,assertOwnerHeld:owner,participantId:'pair-native-profile',deadlineMs,qualificationLease:lease})
 await prepareCurrentChild({binding,deadlineMs,successor});owner()
 await new Promise((resolve,reject)=>child.send({type:'pair-runtime-update-successor-arm',...successor},error=>error?reject(error):resolve()))
 owner();observer.request();if(windows)try{checkpoint('handoff-stop-requested')}catch{/* observation only */}
 const expires=performance.now()+deadlineMs
 while(true){const state=observer.state()
  if(state.refusal?.kind==='blocked'&&state.refusal.irreversible===false&&state.hostObservedLive&&!state.invalid){const receipt=observer.finishLiveRefusal();try{observeStop?.('stop-result',receipt)}catch{}return Object.freeze({kind:'canonical-source-update-refused-live',child,ended,receipt,installAuthorized:false})}
  if(state.proofPendingClose||state.refusal||state.invalid||!state.hostObservedLive){try{if(state.refusal&&!state.invalid)observeStop?.('stop-result',state.refusal);else if(state.proofPendingClose&&!state.invalid)observeStop?.('stop-proof')}catch{}break}
  if(performance.now()>=expires)throw Error('PAIR_CANONICAL_RESTART_STOP_UNCONFIRMED')
  await delay(10)
 }
 // Unknown irreversible result retains original owner: do not release, kill,
 // or start a replacement. Parent must preserve the unconfirmed child.
 const stop=await observer.finish();owner();try{observeStop?.(stop.kind==='owned-native-update-stopped-qualification'?'stopped':'stop-result',stop)}catch{}
 if(stop.kind!=='owned-native-update-stopped-qualification'||!stop.childCloseConfirmed)return Object.freeze({kind:'canonical-source-update-blocked',receipt:stop,installAuthorized:false})
 const observePostStop=phase=>{if(windows)try{checkpoint(phase)}catch{/* observation only */}}
 observePostStop('post-stop-enter')
 let next,selected
 const ownedProgram=name=>windows?pathToFileURL(join(authority.runtime,'distribution','enterprise-update',name)).href:'../enterprise-update/'+name
 const {runOwnedCanonicalStoppedPluginUpdate}=await import(ownedProgram('startup-update.mjs'))
 const {digestIntent}=await import(ownedProgram('intent-journal.mjs'))
 const journal=await runOwnedCanonicalStoppedPluginUpdate({...input,binding,stopReceipt:stop,ownerLease:lease},{withNativeProfileLock,inspectInstalled,mutateNative,checkpoint,probeCold:async selection=>{
  owner();selected=selection
  // The actual replacement process owns normal startup. Its private message
  // cannot be forged by a browser or by a completed/stopped child.
  next=await startCold({selection,successor,origin})
  assert(next?.child instanceof ChildProcess&&next.child!==child&&observedChildClosures.get(next.ended)===next.child&&next.child.connected)
  observePostStop('cold-start')
  const ready=await waitMessage(next.child,next.ended,'pair-runtime-update-native-ready',m=>exact(m,['type','carrierGeneration','generation','releaseSha256','intentDigest','profileStamp','origin'])&&
   m.carrierGeneration===carrierGeneration&&m.generation===selection.generation&&m.releaseSha256===selection.releaseSha256&&m.intentDigest===selection.intentDigest&&m.profileStamp===selection.selectedProfileStamp&&m.origin===origin,requestDeadlineMs)
  if(windows)assert(await next.readyOrigin===origin,'Actual replacement native readiness URL mismatch')
  owner();const healthy=next.child.connected&&next.child.exitCode===null&&next.child.signalCode===null&&ready.origin===origin
  if(healthy)observePostStop('cold-ready');return healthy
 }})
 owner()
 if(!['ready','rolled-back'].includes(journal.phase)||!next?.child.connected||next.child.exitCode!==null||next.child.signalCode!==null){
  observePostStop(journal.phase==='blocked'?'post-stop-blocked':'post-stop-unknown')
  return Object.freeze({kind:'canonical-source-update-blocked',receipt:stop,journal,child:next?.child,ended:next?.ended,installAuthorized:false})
 }
 assert(selected&&journal.generation===selected.generation&&journal.target.releaseSha256===selected.releaseSha256)
 const terminalRaw=windows?input.windowsPublication.inspect().intent:readFileSync(join(input.stateRoot,'intent.json'))
 assert(terminalRaw!==null)
 if(windows)assert(terminalRaw.equals(Buffer.from(JSON.stringify(journal))),'PAIR_CANONICAL_UPDATE_TERMINAL_CHANGED')
 const intentDigest=digestIntent(terminalRaw);observePostStop('terminal-verified')
 await new Promise((resolve,reject)=>next.child.send({type:'pair-runtime-update-successor-ready',...successor,intentDigest,phase:journal.phase},error=>error?reject(error):resolve()))
 owner();assert(next.child.connected&&next.child.exitCode===null);observePostStop('successor-ready-sent')
 // Do not release the original lease: the caller continues supervising
 // this same live replacement child, including its normal eventual Stop.
 return Object.freeze({kind:'canonical-source-restarted-qualification',receipt:stop,journal,child:next.child,ended:next.ended,carrierGeneration,intentDigest,installAuthorized:false})
}

export function verificationCancellation(message,{manifestSha256,stopRequested,bootStarted,ready}){
 return message?.type==='pair-runtime-verification-cancelled'&&message.manifestSha256===manifestSha256&&stopRequested&&!bootStarted&&!ready
}
async function start(base,options){
 const unlock=await lock(base)
 const firstLaunch=firstLaunchProgress()
 let browserTask,browserAbort
 let updateOwner,updateAuthority,updateRequestResolve,updateRequest,actualReadyOrigin,updateUnconfirmed=false,normalizeUpdateDrain,acceptUpdateDrain
 let child,interval,nonce,ended,outcome,stopSent=false,stopRequested=false,cancelledBeforeLaunch=false,ready=false,openingFailed=false,startTimedOut=false,protocolFailed=false,userInterrupt=false,hostStopAt=null,stopForwarded=false,verification,verificationCancelled=false,startupFailure=null,unconfirmedTimer
 const p=join(base,status)
 const askStop=()=>{
   if(stopSent)return
   stopSent=true
   firstLaunch.close()
   browserAbort?.abort()
   milestone('host-stop-start')
   if(child?.connected){hostStopAt=performance.now();child.send({type:'pair-runtime-stop'},error=>{if(!error)stopForwarded=true})}
 }
 // A foreground Ctrl+C is also delivered to the console-attached Windows
 // Host; do not forward a second forced upstream signal. Non-console
 // supervisor exits use the explicit inherited IPC stop path.
 const interrupt=()=>{if(process.stdin.isTTY){userInterrupt=true;firstLaunch.close()}else askStop()}
 const terminate=()=>askStop()
 try{
   milestone('host-check-install-start')
   checkPrior(base)
   const c=current(base)
   nonce=randomUUID()
   atomicJson(p,{pid:process.pid,nonce,state:'starting',pair:c.pair,ready:false})
   const req=stopFile(base,nonce)
   if(exists(req)){stopRequested=true;cancelledBeforeLaunch=true;console.log('已取消启动，PAIR 服务未启动。');return}
   const strict=Boolean(options['full-verify']),scanName=strict?'host-verify':'host-preflight'
   milestone(scanName+'-start')
   machineLog('PAIR_VERIFICATION_MODE='+(strict?'full-byte':'verified-install-launch-preflight'))
   // current() pinned the verified installation, descriptor and launcher.
   // Default Start checks only exact direct bootstrap inputs in the child.
   // Explicit --full-verify checks the entire runtime before importing CLI.
   // The installed-pointer/data checks above remain authoritative. For the
   // new standard profile only, pass the resulting exact native physical
   // spellings to both the command-line receipt and the launcher. Legacy
   // RC1/RC2 startup is unchanged.
   const runtime=isStandardProfile?canonicalStandardStartupRoot(c.runtime):c.runtime
   const work=isStandardProfile?canonicalStandardStartupRoot(c.data):c.data
   if(process.env.PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE==='1'){
     assert(sealedCarrier&&release.profileMode==='standard-profile-v2'&&process.connected)
     const program=join(runtime,'distribution','enterprise-update','windows-update-owner.mjs'),m=verifyManifest(runtime,c.manifestSha256)
     const pin=m.files['distribution/enterprise-update/windows-update-owner.mjs']
     assert(pin&&realpathSync(program)===program&&lstatSync(program).nlink===1&&statSync(program).size===pin.size&&sha(readFileSync(program))===pin.sha256)
     const {prepareWindowsCarrierUpdate,qualificationNativeDrainDiagnostic,createQualificationNativeDrainTrace}=await import(pathToFileURL(program).href)
     normalizeUpdateDrain=qualificationNativeDrainDiagnostic;acceptUpdateDrain=createQualificationNativeDrainTrace()
     const assertUpdateOwner=()=>{unlock.assertHeld();assert(!stopSent&&!stopRequested&&!exists(req),'PAIR_CANONICAL_UPDATE_OWNER_INTERRUPTED')}
     updateOwner=prepareWindowsCarrierUpdate({base,runtime,manifestSha256:c.manifestSha256,assertOwnerHeld:assertUpdateOwner})
     updateAuthority={kind:'windows-canonical',base:updateOwner.profileRoot,carrierBase:base,runtime,manifestSha256:c.manifestSha256,nonce,assertHeld:assertUpdateOwner}
     qualificationOwnerLeases.set(unlock,updateAuthority)
     updateRequest=new Promise(resolve=>{updateRequestResolve=resolve})
   }
   const args=['start','--runtime',runtime,'--work',work,'--manifest-sha256',c.manifestSha256]
   if(strict)args.push('--full-verify')
   child=fork(join(runtime,'pair-runtime-prototype.mjs'),args,{stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
   ended=observeChildClose(child)
   if(updateAuthority){updateAuthority.child=child;updateAuthority.ended=ended}
   atomicJson(p,{pid:process.pid,hostPid:child.pid,nonce,state:'starting',phase:strict?'verifying':'preflighting',pair:c.pair,ready:false})
   process.on('SIGINT',interrupt);process.on('SIGTERM',terminate)
   if(process.connected)process.on('disconnect',terminate)
   interval=setInterval(()=>{if(exists(req)){stopRequested=true;askStop()}},100)
   let pending=''
   const parseReady=()=>{
     if(ready||stopSent||!verification.canAcceptReady())return
     const m=pending.match(/http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/\?token=[A-Za-z0-9_-]+(?=\s)/)
     if(!m)return
     try{
       const local=safeReadyUrl(m[0]);verification.ready();ready=true;pending='';actualReadyOrigin=new URL(local.url).origin
       atomicJson(p,{pid:process.pid,hostPid:child.pid,nonce,state:'ready',port:local.port,pair:c.pair,ready:true})
       milestone('host-ready');firstLaunch.hostReady();flushDiagnostic()
       console.log('使用期间请保留此窗口；按 Ctrl+C 或运行 Stop.bat 可正常退出。')
       if(!stopSent){
         if(!options['no-open']){
           milestone('browser-open-start');browserAbort=new AbortController()
           browserTask=openBrowser(local.url,browserAbort.signal).then(ok=>{
             if(!stopSent)milestone(ok?'browser-open-done':'browser-open-failed')
           },()=>{if(!stopSent)milestone('browser-open-failed')})
         }
         else if(process.connected)process.send({type:'pair-carrier-ready',url:local.url})
       }
     }catch{openingFailed=true;askStop()}
   }
   verification=startupVerification({total:strict?c.verificationEntries:launchPreflightEntries,manifestSha256:c.manifestSha256,
     standardProfile:isStandardProfile,
     seedFailure:code=>{
       startupFailure='profile-admission'
       const text=({
          PAIR_RC3_CANONICAL_REQUIRED_REPAIR:'模型插件缺失。个人数据已保留；请通过批准的插件管理或安装程序进行修复。',
          PAIR_RC3_PROFILE_VERSION_REVIEW_REQUIRED:'发现不同版本的个人插件，需要先核对兼容性；不会覆盖已安装插件。',
          PAIR_RC3_EXPLICIT_LEGACY_OVERRIDE_REVIEW_REQUIRED:'发现旧版个人插件配置需要迁移确认；未自动修改配置或个人数据。',
          PAIR_RC3_CUSTOM_PNPM_CONFIG_REVIEW_REQUIRED:'发现自定义插件管理配置，需要核对后再继续。'
       })[code]||'个人插件未通过完整性或归属检查。已停止启动，保留个人数据；请使用批准的修复流程。'
       console.error(text);machineLog('PAIR_PROFILE_FAILURE='+code,true);recordDiagnostic({failure:'profile-admission'});askStop()
     },
     seedStage:phase=>{firstLaunch.stage(phase);machineLog('PAIR_PROFILE_STAGE='+phase)},
     progress:(completed,total)=>{
       if(strict)console.log('完整性校验：'+completed+'/'+total+'，已用 '+Math.round((performance.now()-stageClock)/1000)+' 秒')
       machineLog('PAIR_VERIFY_PROGRESS='+completed+'/'+total)
     },
     verified:()=>{
       milestone(scanName+'-done')
       atomicJson(p,{pid:process.pid,hostPid:child.pid,nonce,state:'starting',phase:'verified',pair:c.pair,ready:false})
       // A Stop marker written before authorization must win even if the
       // polling interval has not observed it. After authorization the
       // ordinary owned host-startup stop protocol remains available.
       if(exists(req)){stopRequested=true;askStop();return}
       if(stopSent||userInterrupt){askStop();return}
       verification.authorize()
       child.send({type:'pair-runtime-boot-authorized',manifestSha256:c.manifestSha256,...updateOwner?{windowsUpdateAuthorization:updateOwner.authorization()}:{}},error=>{
         if(error&&!stopSent){protocolFailed=true;startupFailure='verification-authorization';askStop()}
       })
       atomicJson(p,{pid:process.pid,hostPid:child.pid,nonce,state:'starting',phase:'booting',pair:c.pair,ready:false})
     },
     bootStarted:()=>{milestone('host-start');parseReady()},
     timeout:kind=>{
       startTimedOut=true;startupFailure=kind
       console.error(kind==='seed-deadline'?'首次插件初始化超时。正在请求停止；请使用批准的安装程序进行修复。':kind==='boot-deadline'?'PAIR 服务启动超时。正在请求停止。':'安装校验超时。正在请求停止；可重新运行 Setup.bat 修复。');machineLog('PAIR_STARTUP_TIMEOUT='+kind+'; cancellation requested.',true);recordDiagnostic({failure:kind})
       askStop()
       // An OS-blocked filesystem read/stat can outlive AbortSignal. Never
       // claim a normal stop, release the lock, or kill an unconfirmed host.
       unconfirmedTimer=setTimeout(()=>console.error('尚未确认停止，请不要重复启动。正在等待本次进程退出。\nPAIR_STOP_UNCONFIRMED'),30_000)
       unconfirmedTimer.unref()
     }
   })
   child.on('message',message=>{
     if(message?.type==='pair-runtime-verification-cancelled'){
       if(verificationCancellation(message,{manifestSha256:c.manifestSha256,stopRequested:stopSent||userInterrupt,bootStarted:verification.hasBootStarted(),ready})){verificationCancelled=true;milestone(scanName+'-cancelled')}
       return
     }
     if(ready){
       if(updateAuthority?.updateRequest&&message?.type==='pair-runtime-update-handoff-drain'&&!stopSent&&process.connected&&Object.keys(message).sort().join('|')==='diagnostic|type'){
         try{const diagnostic=acceptUpdateDrain(message.diagnostic);if(diagnostic){process.send({type:'pair-carrier-update-handoff-drain',diagnostic},()=>{})}}catch{/* observation only */}
       }
       if(updateAuthority?.updateRequest&&message?.type==='pair-runtime-update-handoff-claim'&&!stopSent&&process.connected&&Object.keys(message).sort().join('|')==='elapsedMs|phase|type'&&
         ['owner-refused','expired','canonical-scope-refused','accepted'].includes(message.phase)&&Number.isSafeInteger(message.elapsedMs)&&message.elapsedMs>=0&&message.elapsedMs<=20*60_000){
         try{process.send({type:'pair-carrier-update-handoff-claim',phase:message.phase,elapsedMs:message.elapsedMs},()=>{})}catch{/* observation only */}
       }
       if(updateAuthority&&message?.type==='pair-runtime-update-ready'&&!updateAuthority.updateRequest&&!stopSent){
         unlock.assertHeld();updateAuthority.updateRequest=Object.freeze({...message});updateRequestResolve(updateAuthority.updateRequest)
       }
       return
     }
     if(message?.type==='pair-runtime-verification-failed'){
       const category=['manifest','content','missing','inventory','io'].includes(message.category)?message.category:'unknown'
       startupFailure='verification-'+category
       console.error('安装完整性异常，请重新运行批准的 Setup.bat 校验或修复。');machineLog('PAIR_VERIFY_FAILED='+category+'. Run the approved Setup.bat to verify/repair the installation.',true);recordDiagnostic({failure:'verify-'+category})
       return
     }
     try{verification.accept(message)}
     catch{protocolFailed=true;startupFailure='verification-protocol';machineLog('PAIR_VERIFICATION_PROTOCOL_FAILED',true);recordDiagnostic({failure:'verification-protocol'});askStop()}
   })
   child.stdout.on('data',b=>{
     if(ready||stopSent)return
     pending=(pending+b.toString()).slice(-8192)
     parseReady()
   })
   child.stderr.resume() // Never print tokens or provider details from Host output.
   if(updateOwner){
     const observed=await Promise.race([updateRequest,ended.then(()=>null)])
     if(observed&&!stopSent){
       const handoffAt=performance.now(),handoffPhase=(phase)=>{if(process.connected)try{process.send({type:'pair-carrier-update-handoff-stage',phase,elapsedMs:Math.round(performance.now()-handoffAt)},()=>{})}catch{/* observation only */}}
       handoffPhase('request-observed')
       // Real authenticated panel arm requested over this exact original child.
       const {createWindowsStoppedAdapters,canonicalWindowsProfileStamp}=await import(pathToFileURL(join(runtime,'distribution','enterprise-update','windows-update-owner.mjs')).href)
       const live=updateOwner.live(observed.generation,observed.releaseSha256);handoffPhase('live-stage-verified')
       const adapters=await createWindowsStoppedAdapters(updateOwner,live);handoffPhase('adapters-prepared')
       const binding={runNonce:nonce,manifestSha256:c.manifestSha256,generation:live.generation,releaseSha256:live.releaseSha256,priorProfileStamp:canonicalWindowsProfileStamp(updateOwner.profileRoot)}
       const prepareCurrentChild=({binding,deadlineMs})=>new Promise((resolve,reject)=>{
         const timer=setTimeout(()=>finish(Error('PAIR_CANONICAL_UPDATE_BIND_TIMEOUT')),5000)
         const receive=m=>{if(m?.type!=='pair-runtime-update-binding-ready')return;try{assert.deepEqual(m.binding,binding);handoffPhase('binding-ready');finish()}catch(e){finish(e)}}
         const finish=e=>{clearTimeout(timer);child.removeListener('message',receive);e?reject(e):resolve()}
         child.on('message',receive);child.send({type:'pair-runtime-update-prepare-binding',binding,deadlineMs},e=>{if(e)finish(e)})
       })
       const startCold=async({selection,successor,origin})=>{
         updateAuthority.assertHeld()
         const port=new URL(origin).port
         assert(/^[1-9][0-9]{0,4}$/.test(port))
         verification.close()
         const selectedUpdate={stageInput:updateOwner.stageInput(),expectedIntentDigest:selection.intentDigest,phase:selection.phase}
         const next=fork(join(runtime,'pair-runtime-prototype.mjs'),[...args,'--port',port],{stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
         const nextEnded=observeChildClose(next)
         child=next;ended=nextEnded
         let nextReady=false,buffer='',rejectReady,resolveReady
         const readyOrigin=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject})
         // The original native verifier/protocol is shared. No liveness-only
         // or stdout-only readiness; the actual selected owner proof follows.
         const nextVerification=startupVerification({total:strict?c.verificationEntries:launchPreflightEntries,manifestSha256:c.manifestSha256,standardProfile:true,
           seedFailure:code=>{startupFailure='profile-admission';rejectReady(Error(code));askStop()},
           seedStage:phase=>machineLog('PAIR_PROFILE_STAGE='+phase),
           progress:(completed,total)=>machineLog('PAIR_VERIFY_PROGRESS='+completed+'/'+total),
           verified:()=>{if(stopSent||exists(req)){askStop();return}nextVerification.authorize();next.send({type:'pair-runtime-boot-authorized',manifestSha256:c.manifestSha256,
             windowsUpdateAuthorization:updateOwner.authorization(selectedUpdate,{...successor,origin})},e=>{if(e){rejectReady(e);askStop()}})},
           bootStarted:()=>parseNextReady(),timeout:kind=>{rejectReady(Error(kind));askStop()}})
         verification=nextVerification
         function parseNextReady(){
           if(nextReady||stopSent||!nextVerification.canAcceptReady())return
           const match=buffer.match(/http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/\?token=[A-Za-z0-9_-]+(?=\s)/)
           if(!match)return
           try{const local=safeReadyUrl(match[0]);assert.equal(new URL(local.url).origin,origin);nextVerification.ready();nextReady=true;buffer=''
             atomicJson(p,{pid:process.pid,hostPid:next.pid,nonce,state:'ready',port:local.port,pair:c.pair,ready:true});resolveReady(origin)
           }catch(e){rejectReady(e);askStop()}
         }
         atomicJson(p,{pid:process.pid,hostPid:next.pid,nonce,state:'starting',phase:'preflighting',pair:c.pair,ready:false})
         next.on('message',m=>{
           if(nextReady||m?.type==='pair-runtime-update-native-ready')return
           if(m?.type==='pair-runtime-verification-failed'){rejectReady(Error('replacement verification failed'));askStop();return}
           try{nextVerification.accept(m)}catch(e){rejectReady(e);askStop()}
         })
         next.stdout.on('data',chunk=>{if(!nextReady){buffer=(buffer+chunk.toString()).slice(-8192);parseNextReady()}})
         next.stderr.resume();void nextEnded.then(()=>{nextVerification.close();rejectReady(Error('replacement closed before native readiness'))})
         void readyOrigin.catch(()=>{})
         return {child:next,ended:nextEnded,readyOrigin}
       }
       // Unknown after irreversible entry retains the same actual owner; no
       // automatic replay, ordinary-stop shortcut or duplicate child.
       updateUnconfirmed=true
       let result,stoppedConfirmed=false
       try{result=await runOwnedCanonicalRestart({child,ended,lease:unlock,profileRoot:updateOwner.profileRoot,origin:actualReadyOrigin,
         input:{qualificationOnly:true,profileRoot:updateOwner.profileRoot,profile:updateOwner.profileDir,stateRoot:updateOwner.stateRoot,highWaterPath:updateOwner.highWaterPath,
          stageInput:updateOwner.stageInput(),priorCatalogManifestSha256:live.priorCatalogManifestSha256,targetCatalogManifestSha256:live.targetCatalogManifestSha256,
          windowsPublication:updateOwner.writer,carrierBase:base,catalogRoot:runtime,catalogManifestSha256:c.manifestSha256},
         prepareBinding:()=>binding,prepareCurrentChild,startCold,...adapters,observedRequest:observed,
         observeStop:(phase,receipt)=>{if(phase==='stopped'&&receipt?.kind==='owned-native-update-stopped-qualification'&&receipt.childCloseConfirmed===true)stoppedConfirmed=true;if(process.connected)try{const diagnostic=normalizeUpdateDrain({phase,elapsedMs:Math.round(performance.now()-handoffAt),kind:receipt?.kind,reason:receipt?.reason,reopened:receipt?.reopened,irreversible:receipt?.irreversible});if(diagnostic)process.send({type:'pair-carrier-update-handoff-drain',diagnostic},()=>{})}catch{}},
         checkpoint:phase=>{machineLog('PAIR_UPDATE_STAGE='+phase);if(['handoff-stop-requested','post-stop-enter','stopped-authority-consumed','native-profile-lock','prior-installed-verified','applying','native-mutated','native-verified','rollback-verified','cold-start','cold-ready','terminal-verified','successor-ready-sent','post-stop-blocked','post-stop-unknown'].includes(phase))handoffPhase(phase)},requestDeadlineMs:300000,deadlineMs:120000})
       }catch(error){if(stoppedConfirmed)handoffPhase('post-stop-unknown');throw error}
       if(result.kind==='canonical-source-update-refused-live'){
         updateUnconfirmed=false
         // This exact live refusal was consumed by the original stop observer.
         // It is not a stop receipt or retry authority. Inform the same old
         // child, then the fixture; a lost delivery does not fabricate UI state.
         const reason=result.receipt.reason
         handoffPhase('live-refused')
         if(child.connected)try{child.send({type:'pair-runtime-update-carrier-refused',binding,attemptId:observed.attemptId,reason},()=>{})}catch{/* known parent refusal, UI delivery unconfirmed */}
         if(process.connected)process.send({type:'pair-carrier-update-refused',reason})
       }
       else if(result.kind==='canonical-source-restarted-qualification'){
         updateUnconfirmed=false;assert(child===result.child&&ended===result.ended)
         if(process.connected)process.send({type:'pair-carrier-update-complete',phase:result.journal.phase,source:c.pair,intentDigest:result.intentDigest,installAuthorized:false})
       }else throw Error('PAIR_CANONICAL_RESTART_STOP_UNCONFIRMED')
     }
   }
   outcome=await ended
   milestone('host-exit')
   verification.close()
   if(stopRequested&&!verificationCancelled&&!verification.hasBootStarted()&&!startupFailure){
     protocolFailed=true;startupFailure='unconfirmed-verification-cancellation'
   }
   if(startTimedOut)throw Error('Startup timed out')
   if(startupFailure?.startsWith('verification-'))throw Error('Installation integrity verification failed')
   if(startupFailure==='profile-admission')throw Error('Profile plugin admission failed; repair required')
   assert(!outcome.error,'Owned process failed before confirmed closure')
   assert((outcome.code===0||userInterrupt&&outcome.code===130)&&!outcome.signal,'PAIR host did not complete normal shutdown')
   assert((ready||stopSent||userInterrupt)&&!startTimedOut,'PAIR did not announce a ready local service')
   assert(!protocolFailed,'PAIR verification protocol failed. Install the matching approved runtime.')
   assert(!openingFailed,'Could not open default browser. PAIR stopped normally; use an approved browser setup.')
   console.log(verificationCancelled?'已取消启动，PAIR 服务未启动。':'PAIR 已正常停止。')
 }finally{
   firstLaunch.close()
   // A local bookkeeping/pipe error after fork must not detach ownership
   // from a live verifier/host. Request its normal stop and await closure.
   if(child&&ended&&!outcome){
     if(!updateUnconfirmed)askStop()
     if(!unconfirmedTimer){
       unconfirmedTimer=setTimeout(()=>console.error('尚未确认停止，请不要重复启动。正在等待本次进程退出。\nPAIR_STOP_UNCONFIRMED'),30_000)
       unconfirmedTimer.unref()
     }
     outcome=await ended
   }
   if(updateUnconfirmed){
     console.error('PAIR_UPDATE_OWNER_UNCONFIRMED; retained original exclusive ownership')
     // Retain this process/lease. A qualified fixture may separately stop
     // its exact owner; never publish readiness or release automatically.
     await new Promise(()=>{})
   }
   browserAbort?.abort();await browserTask
   verification?.close()
   clearTimeout(unconfirmedTimer)
   if(interval)clearInterval(interval)
   process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',terminate);process.removeListener('disconnect',terminate)
   // Preserve status if child is still alive; never taskkill or hand ownership to duplicate start.
   try{
     if(nonce&&exists(p)&&read(p).nonce===nonce&&(!child||child.exitCode!==null||child.signalCode!==null||!live(child.pid))){
       const req=stopFile(base,nonce);const disposalMs=stopForwarded&&hostStopAt!==null&&outcome?.closeAt>=hostStopAt?outcome.closeAt-hostStopAt:null;atomicJson(join(base,exitReceipt),makeExitReceipt(nonce,stopRequested,outcome,cancelledBeforeLaunch,disposalMs,verificationCancelled,startupFailure));if(exists(req))unlinkSync(req);unlinkSync(p)
     }
   }finally{
     await unlock()
     if(process.connected)process.disconnect()
   }
 }
}

export function friendlyFailure(error,stage){
 const message=String(error?.message??'')
 if(/already running or installing/.test(message))return ['PAIR 正在运行或安装。请使用已打开的浏览器，或运行 Stop.bat。','already running or installing']
 if(/not installed|selected release|verified installation|Invalid selected runtime/i.test(message))return ['尚未安装或版本不一致。请先运行批准的 Setup.bat。','setup-required']
 if(/checksum mismatch|manifest drift|manifest checksum|launcher checksum/i.test(message))return ['安装包或启动文件完整性异常。请重新获取批准的安装包并运行 Setup.bat。','checksum mismatch']
 if(/synced|delivered package|SharePoint|too long|local NTFS|network path/i.test(message))return ['请选择短的本地 NTFS 目录，不要安装到同步或网络目录。','synced or invalid local path']
 if(/No.*stop|normal shutdown|normal stop|stop.*confirm|exited abnormally/i.test(message)||stage.startsWith('stop-'))return ['尚未确认 PAIR 已正常停止，请稍候再运行 Stop.bat。','stop-unconfirmed']
 if(/Unowned new launcher/i.test(message))return ['安装目录已有无法确认归属的文件，未覆盖。请保留它并联系 IT。','unowned-launch-file']
 if(/repair candidate path already exists/i.test(message))return ['修复所需的新目录已存在，未覆盖。请重新运行安装程序。','repair-path-occupied']
 if(/insufficient local disk space|disk full|ENOSPC/i.test(message))return ['本地磁盘空间不足。请选择容量足够的磁盘，或安全释放空间后重试。','insufficient-space']
 if(/timed out|timeout|ETIMEDOUT/i.test(message))return ['安装或启动超时。请查看当前阶段，使用 Setup.bat 修复或联系 IT。','timeout']
 if(/integrity|verification|manifest|physical runtime/i.test(message))return ['安装完整性异常，请使用批准的 Setup.bat 校验或修复。','integrity-failure']
 if(/Local tools remain after uninstall/i.test(message))return ['当前运行版本已卸载。如需移除本地残留工具，请使用同一份批准的原安装包。','matching-source-required']
 if(/Selected installation changed/i.test(message))return ['安装状态已改变，请重新确认计划。','selection-changed']
 if(/Node|policy|permission|blocked|EACCES|EPERM/i.test(message))return ['本机运行条件不满足。请使用批准的安装包，如被公司策略阻止请联系 IT。','local-runtime-or-policy']
 if(/browser/i.test(message))return ['无法打开浏览器。请检查系统默认浏览器后重试。','browser-open-failure']
 return [stage.startsWith('host-')?'PAIR 启动未完成，请尝试运行 Setup.bat 修复或联系 IT。':'操作未完成，请使用批准的 Setup.bat 或联系 IT。','local-operation-failed']
}

function defaultOwnerBase(){
 // Ordinary installed Start/Stop/Uninstall directly use their physical owner.
 // A delivered package always uses the per-user LocalAppData default.
 return exists(join(here,marker))&&!exists(join(here,'payload.zip'))?here:join(process.env.LOCALAPPDATA,'PAIR')
}
async function showLocalInstaller(base,options){
 // Verify exact sealed Web module and static UI alongside original launcher assets.
 const launchers=snapshotLaunchers()
 if(same(here,resolve(base))&&exists(join(here,marker))&&exists(join(here,pointer))){
   const selected=join(here,pointer)
   assert(lstatSync(selected).isFile()&&!lstatSync(selected).isSymbolicLink()&&same(realpathSync(selected),selected),'Invalid selected runtime pointer')
   assert.equal(read(selected).carrierDescriptorSha256,sha(launchers['carrier.json']),'Installed carrier descriptor checksum mismatch')
 }
 const {runLocalInstaller}=await import('./pair-install-web.mjs')
 await runLocalInstaller({carrier:join(here,'pair-carrier.mjs'),base:resolve(base),initialRoot:options['runtime-root']??null,
   shortcutDir:options['shortcut-dir']??null,mode:options.uninstall?'uninstall':'setup',launchers})
}
function reportCliFailure(error){
   if(error?.uninstallPartial){console.error('卸载未完全完成，已保留恢复记录。请联系 IT 评估或使用批准的安装包修复。');machineLog('PAIR_DIAGNOSTIC=uninstall-partial',true);recordDiagnostic({failure:'uninstall-partial'});process.exitCode=1}
   else{
   // Do not dump command buffers (could contain local bearer URLs).
   machineLog('PAIR_FAILURE_STAGE='+lastStage,true)
   const [message,category]=friendlyFailure(error,lastStage)
   console.error(message)
   machineLog('PAIR_DIAGNOSTIC='+category,true);recordDiagnostic({failure:category,stage:lastStage})
   process.exitCode=1
   }
}
if(import.meta.main){
 let startOwnsCompletion=false
 try{
   assert(sealedCarrier,'This source template is not an approved delivery. Use the complete verified PAIR package.')
   assert(process.platform===release.platform&&process.arch===release.arch&&process.versions.node===release.node,
     'PAIR requires its approved Windows x64 Node.js 24.22.3 runtime; contact IT if blocked.')
   await assertPrivateNode()
   const {positionals:[command],values}=parseArgs({allowPositionals:true,options:{base:{type:'string'},'runtime-root':{type:'string'},'shortcut-dir':{type:'string'},'no-shortcut':{type:'boolean'},'no-open':{type:'boolean'},'full-verify':{type:'boolean'},'install-only':{type:'boolean'},launch:{type:'boolean'},diagnostics:{type:'boolean'},uninstall:{type:'boolean'},confirm:{type:'boolean'},'expected-selection':{type:'string'}}})
   assert(['setup','start','stop','web','plan','uninstall'].includes(command),'Run Setup.bat, Start.bat, Stop.bat or Uninstall.bat')
   diagnostics=Boolean(values.diagnostics||process.env.CI==='true')
   const requestedBase=values.base??defaultOwnerBase()
   if(command==='web'){await showLocalInstaller(requestedBase,values)}
   else if(command==='plan'){
     const plan=installPlan(requestedBase,values);console.log('PAIR_INSTALL_PLAN='+JSON.stringify(plan))
   }else if(command==='setup'){
     milestone('path-preflight-start')
     const root=await chooseRuntimeRoot(requestedBase,values)
     if(root===null)console.log('已取消安装，原版本及数据未更改。')
     else{
       milestone('path-selected')
       values['runtime-root']=root
       milestone('owner-base-start')
       // Check the confirmed selection before any owner-directory/marker write.
       // setup() also revalidates while holding the exclusive carrier lock.
       if(values['expected-selection']!==undefined)validateExpectedSelection(physicalPath(requireLocalData(resolve(requestedBase))),values['expected-selection'])
       const base=ownerBase(requestedBase,true)
       diagnosticBase=base
       milestone('owner-base-done')
       await setup(base,values)
       milestone('install-done')
       if(values.launch&&!values['install-only'])await launchInstalled(base,values)
     }
   }else{
     if(command==='stop')milestone('stop-preflight-start')
     const base=ownerBase(requestedBase,false);diagnosticBase=base
     if(command==='start'){
       // The actual Start async operation enters its original ref'ed native
       // owner pipe before its first await. Finish main-module evaluation
       // so the stopped transaction can import this SAME module's private
       // one-use authority without waiting on its own Start lifetime.
       // Start alone owns terminal/error diagnostics (including lock failure).
       startOwnsCompletion=true
       void start(base,values).catch(reportCliFailure).finally(flushDiagnostic)
     }
     else if(command==='uninstall'){
       assert(values.confirm,'Uninstall requires an explicit confirmation. Open Uninstall.bat or use --confirm.')
       const launchers=snapshotLaunchers()
       if(same(here,base)&&exists(join(base,pointer))){
         const selected=read(join(base,pointer))
         assert.equal(selected.carrierDescriptorSha256,sha(launchers['carrier.json']),'Local uninstall carrier descriptor checksum mismatch; obtain matching approved source package')
       }
       const expectedStableFiles=Object.fromEntries(Object.entries(launchers).map(([name,b])=>[name,{bytes:b.length,sha256:sha(b)}]))
       const {uninstallLocal}=await import('./pair-uninstall.mjs')
       const result=await uninstallLocal({base,confirm:true,localCarrier:same(here,base),release,carrierVersion,expectedStableFiles,
         retainStableFiles:same(here,base)?['node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json','pair-carrier.mjs','pair-uninstall.mjs','pair-install-web.mjs','pair-install-ui.html','Uninstall.bat','pair.ico','carrier.json']:[],
         expectedSelection:values['expected-selection'],
         stop,lock,physicalPath:p=>physicalPath(requireLocalData(p)),removeShortcut:()=>removeOwnedShortcut(base,values),onProgress:event=>{
           const {phase,completed,total}=event
           if(['verify','remove'].includes(phase)&&Number.isSafeInteger(completed)&&Number.isSafeInteger(total)&&completed>=0&&completed<=total){
             machineLog('PAIR_UNINSTALL_STAGE='+phase)
             machineLog('PAIR_UNINSTALL_PROGRESS='+completed+'/'+total)
             recordDiagnostic({stage:'uninstall',phase,completed,total})
           }
         }})
       if(result.stableRemovalBlocked){
         console.error('当前没有可启动的已选版本，但有运行工具未能删除；已保留卸载凭据。请在文件正常关闭后使用同一份原安装包重试。')
         process.exitCode=2
       }else console.log(result.alreadyUninstalled?'PAIR 当前没有选中的运行版本；仅处理了匹配的残留工具。个人数据保留。':'PAIR 已移除选中的运行版本，个人数据保留。其他旧版本或未识别文件不会被删除。')
       if(result.retainedStableFiles?.includes('node.exe'))console.log('本地卸载工具及其官方 Node 仍保留；如需移除这些工具，请从批准的完整安装包运行卸载。')
       if(result.skippedStableFiles?.length||result.retainedRuntimeEntries>0||!result.shortcutRemoved)console.log('部分文件、目录或快捷方式未处理（被占用、不存在或不属于此版本）。保留原安装包；如需清理，请在正常关闭后使用匹配的安装包重试，不要删除未知文件。')
       machineLog('PAIR_UNINSTALL_RESULT='+JSON.stringify(result))
     }else{milestone('stop-preflight-done');await stop(base)}
   }
 }catch(error){reportCliFailure(error)}finally{if(!startOwnsCompletion)flushDiagnostic()}
}
