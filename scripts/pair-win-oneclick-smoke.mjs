#!/usr/bin/env node
/** Native Windows CI acceptance. All profiles are fixtures, never uploaded.
 * The authenticated URL is received only in private IPC from the stable helper.
 */
import assert from 'node:assert/strict'
import {spawn, fork, execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {createReadStream, existsSync, lstatSync, realpathSync, mkdirSync, readFileSync, readdirSync, writeFileSync, unlinkSync, copyFileSync, openSync, closeSync, readSync, writeSync, statSync, renameSync} from 'node:fs'
import {join, dirname, basename, resolve, relative, isAbsolute, sep, delimiter} from 'node:path'
import {connect} from 'node:net'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
const pin='d13d019b85058f21bbd84f6c366790c41a607aeb0baf9d58cbe919ea34f48047'
const manifestPin='026c2d54aff3adebbf34e44c84c28c394307241e5560b6bb3990874f277e3d4a'
const pair='757e21c9739d635027f57a1a15efd2dc70cc1d9b'
const nodePin='86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6'
const licensePin='ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9'
const nodeArchivePin='e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f'
const nodeSignerPin='387DC5A15A4B785E506DF9870ED4590FD794F267'
const carrierVersion='node24.22.3-1'
assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(process.versions.node,'24.22.3')
const [carrierArg,toolArg,workArg,receiptArg,manifestArg]=process.argv.slice(2)
assert(carrierArg&&toolArg&&workArg&&receiptArg&&manifestArg)
const carrier=realpathSync(carrierArg),tool=realpathSync(toolArg),work=resolve(workArg),receipt=resolve(receiptArg)
const inside=(a,b)=>{const r=relative(a,b);return r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
assert(!inside(carrier,work)&&!inside(work,carrier)&&!existsSync(work)&&!existsSync(receipt))
mkdirSync(work)
const local=join(work,'local'),home=join(work,'home'),roaming=join(work,'roaming'),temp=join(work,'temp')
for(const p of [local,home,roaming,temp])mkdirSync(p)
const base=join(local,'PAIR'),runtimeRoot=join(dirname(work),'r'),sourcePayload=join(carrier,'payload.zip'),stable=join(base,'pair-carrier.mjs'),installedNode=join(base,'node.exe')
assert(!existsSync(runtimeRoot),'Short local runtime fixture must be new')
const selected=join(work,'qa-workspace');mkdirSync(selected)
const json=p=>JSON.parse(readFileSync(p,'utf8'))
const sha=async p=>{const h=createHash('sha256');for await(const chunk of createReadStream(p))h.update(chunk);return h.digest('hex')}
const ps=join(process.env.SystemRoot??'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
const env={...Object.fromEntries(['SystemRoot','SystemDrive','COMSPEC','PATHEXT','NUMBER_OF_PROCESSORS','WINDIR','USERDOMAIN','USERNAME'].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),
 HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming,TEMP:temp,TMP:temp,
 PATH:[join(process.env.SystemRoot??'C:\\Windows','System32'),process.env.SystemRoot??'C:\\Windows',dirname(ps)].join(delimiter),
 CI:'true',OneDriveCommercial:carrier,DSH_TELEMETRY_DISABLED:'1',NO_COLOR:'1',LANG:'en_US.UTF-8',HTTP_PROXY:'http://127.0.0.1:1',HTTPS_PROXY:'http://127.0.0.1:1',NO_PROXY:'localhost,127.0.0.1',NODE_USE_ENV_PROXY:'1'}
const checks={},stopDurations=[],nativeNodeImages=[]
// The test harness can use actions/setup-node, but the actual BAT/Shell/host
// children receive only ordinary Windows directories unless explicitly testing conflict.
const conflictEnv={PATH:[dirname(process.execPath),env.PATH].join(delimiter)}
let currentPhase='initialization'
function phase(name){currentPhase=name;console.log('One-click gate: '+name)}
// Emit only fixed diagnostic categories and bounded machine-readable error identifiers.
// Do not print raw stderr, exception messages, local paths, URLs or auth state.
function diagnose(error,stage=currentPhase){
 const raw=String(error?.stderr??'')+'\n'+String(error?.stdout??'')+'\n'+String(error?.message??'')
 const categories=[
   [/PrivilegeNotHeldException|privilege.*not held/i,'acl-privilege'],
   [/UnauthorizedAccessException|Access.*denied|EACCES|EPERM/i,'permission-denied'],
   [/InvalidCast|Cannot convert|Cannot bind argument/i,'powershell-cast'],
   [/MethodException|MethodInvocationException|Cannot find an overload/i,'powershell-method'],
   [/ParserError|Unexpected token|Missing expression/i,'powershell-parser'],
   [/No mapping between account names and security IDs/i,'acl-sid-mapping'],[/Invalid parameter|The parameter is incorrect/i,'native-parameter'],
   [/ENOENT|Cannot find path/i,'missing-path'],[/EEXIST/i,'path-exists'],
   [/checksum mismatch/i,'checksum'],[/ETIMEDOUT|timed out/i,'timeout'],
 ]
 const safe=x=>typeof x==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(x)?x:undefined
 console.error('One-click diagnostic '+JSON.stringify({stage,name:safe(error?.name),code:safe(error?.code),syscall:safe(error?.syscall),exitStatus:Number.isInteger(error?.status)?error.status:undefined,category:categories.find(([re])=>re.test(raw))?.[1]??'unclassified'}))
}
function powershell(code,extra={}){
 return execFileSync(ps,['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; "+code],{env:{...process.env,...extra},encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim()
}
// Use the native Windows DACL tool directly. Windows PowerShell 5.1's
// Get-Acl failed in the hosted runner; access-control provider/module loading is
// not needed when calling the documented icacls save/deny/restore interfaces.
// https://learn.microsoft.com/windows-server/administration/windows-commands/icacls
const system32=join(process.env.SystemRoot??'C:\\Windows','System32')
function assertNoSystemNode(){
 const where=join(system32,'where.exe')
 assert.throws(()=>execFileSync(where,['node.exe'],{cwd:work,env,stdio:'pipe',windowsHide:true}),e=>e?.status===1,'Actual launcher PATH must not resolve system Node')
 const conflict=execFileSync(where,['node.exe'],{cwd:work,env:{...env,...conflictEnv},stdio:'pipe',encoding:'utf8',windowsHide:true}).trim().split(/\r?\n/u)[0]
 assert.equal(realpathSync(conflict).toLowerCase(),realpathSync(process.execPath).toLowerCase(),'Actual conflict PATH must resolve a different runner Node location')
 checks.pathFreeActualLaunchEnvironment=true
}
function assertPrivateNodeImages(s,label){
 // Native process image identity, not a CLI/version string or self-reported path.
 assert(Number.isSafeInteger(s.pid)&&s.pid>0&&Number.isSafeInteger(s.hostPid)&&s.hostPid>0&&s.pid!==s.hostPid,'Missing actual supervisor/host process IDs')
 for(const pid of [s.pid,s.hostPid]){
  const image=powershell('([Diagnostics.Process]::GetProcessById([int]$env:QA_PID)).MainModule.FileName',{QA_PID:String(pid)})
  assert.equal(realpathSync(image).toLowerCase(),realpathSync(installedNode).toLowerCase(),'Actual supervisor/host did not use the pinned local Node path')
 }
 nativeNodeImages.push({label,supervisorAppLocal:true,hostAppLocal:true})
 console.log('Verified actual private Node process images '+label)
}
async function verifyInstalledNode(original){
 for(const name of ['node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json']){
  const file=join(base,name)
  const st=lstatSync(file);assert(st.isFile()&&!st.isSymbolicLink())
  assert.equal(realpathSync(file).toLowerCase(),file.toLowerCase())
  assert.equal(st.size,original[name].size);assert.equal(await sha(file),original[name].sha256)
 }
 checks.installedNodeAndNoticeByteEqual=true
}
function nativeAcl(args){
 return execFileSync(join(system32,'icacls.exe'),args,{cwd:dirname(carrier),env:process.env,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:30000})
}
function readScopedDaclBackup(file,expected){
 // icacls /save uses alternating relative names and SDDL DACLs in UTF-16LE.
 // Fail before touching permissions if the backup is not exactly this fixture.
 const text=readFileSync(file,'utf16le').replace(/^\uFEFF/u,'')
 const lines=text.split(/\r?\n/u).filter(Boolean)
 assert.equal(lines.length,expected.length*2,'ACL backup record count differs from isolated carrier')
 const result={}
 for(let i=0;i<lines.length;i+=2){
  const name=lines[i].replace(/^\.\\/u,'').replaceAll('\\','/').toLowerCase()
  assert(expected.includes(name)&&!Object.hasOwn(result,name),'ACL backup scope escaped or duplicated')
  assert(lines[i+1].startsWith('D:'),'ACL backup is missing DACL record')
  result[name]=lines[i+1]
 }
 assert.deepEqual(Object.keys(result).sort(),expected)
 return result
}
function daclDiff(before,after){
 const report={changed:0,rootChanged:false,headerChanges:{},aceOrderChanged:0,aceSetChanged:0,aceCountChanged:0,protectionChanged:0}
 const names=Object.keys(before)
 const shape=s=>{
  const i=s.indexOf('('), header=i<0?s:s.slice(0,i)
  // Standard SDDL ACEs can contain conditional nested parentheses: preserve
  // each complete balanced ACE, and compare full ACEs privately (not logged).
  const aces=[];let depth=0,start=-1
  for(let j=i;j>=0&&j<s.length;j++){if(s[j]==='('){if(depth++===0)start=j}else if(s[j]===')'&&--depth===0)aces.push(s.slice(start,j+1))}
  assert.equal(depth,0,'Invalid ACL ACE serialization')
  return {header,aces}
 }
 for(const name of names){
  if(before[name]===after[name])continue
  report.changed++;if(!name.includes('/'))report.rootChanged=true
  const a=shape(before[name]),b=shape(after[name])
  if(a.header!==b.header){
   const safe=x=>/^D:[A-Z_]*$/u.test(x)?x:'other'
   const k=safe(a.header)+' -> '+safe(b.header);report.headerChanges[k]=(report.headerChanges[k]??0)+1
   if(a.header.includes('P')!==b.header.includes('P'))report.protectionChanged++
  }
  if(a.aces.length!==b.aces.length)report.aceCountChanged++
  if(JSON.stringify(a.aces)!==JSON.stringify(b.aces))report.aceOrderChanged++
  if(JSON.stringify([...a.aces].sort())!==JSON.stringify([...b.aces].sort()))report.aceSetChanged++
 }
 return report
}
function assertEffectiveFixtureDaclsRestored(before,after){
 const diff=daclDiff(before,after)
 assert.equal(diff.aceOrderChanged,0,'Ordered ACEs must remain exactly identical')
 assert.equal(diff.aceSetChanged,0);assert.equal(diff.aceCountChanged,0);assert.equal(diff.protectionChanged,0)
 // Windows sets SE_DACL_AUTO_INHERITED during automatic inheritance. The
 // observed native restore adds AI to D: or D:P, with all other bytes unchanged.
 // Only these specific automatic metadata additions are accepted, never
 // reordered ACEs, changed inheritance flags, protection, or permissions.
 // https://learn.microsoft.com/windows/win32/secauthz/security-descriptor-control
 for(const name of Object.keys(before)){
  if(before[name]===after[name])continue
  const i=before[name].indexOf('('),header=i<0?before[name]:before[name].slice(0,i)
  const approved=header==='D:'?'D:AI':header==='D:P'?'D:PAI':null
  const aceBytes=i<0?'':before[name].slice(i)
  assert(approved&&after[name]===approved+aceBytes,'Unexpected DACL control/ACE change')
 }
 return diff
}
function harmlessFixtureWriteProbe(){
 const probe=join(carrier,'qa-original-write-probe')
 assert(!existsSync(probe),'Unexpected pre-existing fixture write probe')
 const bytes=Buffer.from('PAIR fixture ACL probe only','utf8')
 writeFileSync(probe,bytes,{flag:'wx'})
 try{assert.deepEqual(readFileSync(probe),bytes)}finally{unlinkSync(probe)}
 assert(!existsSync(probe))
}
function quote(a){assert(!/[\x00-\x1f"%%!^&|<>]/u.test(a),'Unsafe test argument');return '"'+a+'"'}
function bat(path,args,extraEnv={},response){
 const cmd=process.env.ComSpec??process.env.COMSPEC??join(process.env.SystemRoot??'C:\\Windows','System32','cmd.exe')
 // cmd /d /s /c removes the outermost pair; exact quoted BAT invocation follows.
 const command='"'+[path,...args].map(quote).join(' ')+'"'
 const child=spawn(cmd,['/d','/s','/c',command],{env:{...env,...extraEnv},cwd:work,windowsVerbatimArguments:true,windowsHide:true,stdio:[response===undefined?'ignore':'pipe','pipe','pipe']})
 return trackProcess(child,response)
}
function trackProcess(child,response){
 const started=Date.now(),markers=new Map(),helperMarkers=new Map()
 const allow=new Set(['path-preflight-start','path-prompt','path-selected','owner-base-start','owner-base-done','install-lock-start','install-lock','shortcut-preflight-start','shortcut-preflight-done','launcher-snapshot-start','launcher-snapshot-done','snapshot-start','snapshot-verified','runtime-root-start','runtime-root-done','manifest-start','manifest-verified','existing-verify-start','existing-verify-done','existing-verify-rejected','candidate-mkdir','extract-start','extract-done','realize-start','realize-done','verify-start','verify-done','pointer-selected','shortcut-start','shortcut-done','shortcut-unavailable','cleanup-start','cleanup-done','install-done','host-verify-start','host-verify-done','host-start','host-ready','browser-open-start','browser-open-done','host-stop-start','host-exit','stop-preflight-start','stop-preflight-done','stop-request-start','stop-request-written','stop-receipt','stop-receipt-cancelled','stop-receipt-invalid','stop-no-active','stop-startup-in-progress'])
 let tail='',stdoutTail='',stderrTail='',failureStage,promptObserved=false,responseSent=false,responseWriteFailed=false
 if(response!==undefined)child.stdin.on('error',()=>{responseWriteFailed=true})
 child.stdout.on('data',b=>{
  const chunk=b.toString();tail=(tail+chunk).slice(-16000);stdoutTail=(stdoutTail+chunk).slice(-16000)
  for(const match of stdoutTail.matchAll(/(?:^|\r?\n)PAIR_STAGE=([a-z-]+) elapsed-ms=(\d+)(?=\r?\n)/g)){
   const stage=match[1];if(!allow.has(stage)||markers.has(stage))continue
   const elapsedMs=Date.now()-started,stageElapsedMs=Number(match[2])
   if(!Number.isSafeInteger(stageElapsedMs)||stageElapsedMs<0)continue
   markers.set(stage,elapsedMs);helperMarkers.set(stage,stageElapsedMs)
   console.log('Native BAT progress '+JSON.stringify({stage,elapsedMs,stageElapsedMs:Number.isSafeInteger(stageElapsedMs)?stageElapsedMs:undefined}))
  }
  if(/PAIR_RUNTIME_ROOT>/.test(stdoutTail)&&!promptObserved){
   promptObserved=true;console.log('Native BAT root prompt observed')
   if(response!==undefined&&!responseSent){responseSent=true;child.stdin.end(response+'\r\n')}
  }
 })
 child.stderr.on('data',b=>{
  const chunk=b.toString();tail=(tail+chunk).slice(-16000);stderrTail=(stderrTail+chunk).slice(-16000)
  const matches=[...stderrTail.matchAll(/(?:^|\r?\n)PAIR_FAILURE_STAGE=([a-z-]+)(?=\r?\n)/g)]
  for(const match of matches){if(!allow.has(match[1])||failureStage===match[1])continue;failureStage=match[1];console.error('Native BAT failure stage '+failureStage)}
 }) // Never relay raw output.
 const exit=once(child,'exit')
 return {child,exit,tail:()=>tail,markers,helperMarkers,started,progress:()=>({stages:[...markers.keys()],promptObserved,responseSent,responseWriteFailed,failureStage,elapsedMs:Date.now()-started})}
}
async function terminal(run,ms=720000){
 const result=await Promise.race([run.exit,sleep(ms,'timeout',{ref:false})])
 if(result==='timeout'){console.error('Native BAT wrapper deadline '+JSON.stringify(run.progress?.()??{}));throw Object.assign(Error('BAT did not return within deadline'),{code:'PAIR_BAT_WRAPPER_DEADLINE'})} // No forced kill accepted.
 return result[0]
}
async function ok(run,ms){
 const code=await terminal(run,ms)
 if(code!==0){
  // Whitelist diagnostic categories only; no bearer URL, paths, or full logs.
  const tail=run.tail?.()??''
  const known=[[/checksum mismatch/i,'checksum'],[/path is too long/i,'path-budget'],[/physical local/i,'local-path'],[/already running/i,'duplicate'],[/shortcut/i,'shortcut'],[/node\.js/i,'node-version'],[/normal stop/i,'stop'],[/browser/i,'browser'],[/access is denied|EACCES|EPERM/i,'permission'],[/timed out|ETIMEDOUT/i,'timeout']]
  console.error('BAT failure exit='+code+' category='+(known.find(([r])=>r.test(tail))?.[1]??'unclassified'))
 }
 assert.equal(code,0,'BAT failed')
}
async function snapshot(dir){
 const out={}
 async function walk(p){for(const name of readdirSync(p).sort()){
 const q=join(p,name),s=lstatSync(q);assert(!s.isSymbolicLink(),'Carrier must be physical')
 if(s.isDirectory())await walk(q);else{assert(s.isFile());out[relative(dir,q).split(sep).join('/')]={size:s.size,sha256:await sha(q)}}
 }}
 await walk(dir);return out
}
async function waitFor(fn,ms=300000,code='PAIR_WAIT_DEADLINE'){const end=Date.now()+ms;while(Date.now()<end){let v=await fn();if(v)return v;await sleep(150)}throw Object.assign(Error('One-click deadline exceeded'),{code})}
async function portReleased(port){return new Promise(done=>{const s=connect({host:'127.0.0.1',port});s.setTimeout(1200);s.once('connect',()=>{s.destroy();done(false)});s.once('error',e=>{s.destroy();done(e.code==='ECONNREFUSED')});s.once('timeout',()=>{s.destroy();done(false)})})}
async function listening(port){return !(await portReleased(port))}
const statusPath=join(base,'status.json')
function status(){try{return json(statusPath)}catch{return null}}
async function ready(run,ms=300000){
 return waitFor(async()=>{assert.equal(run.child.exitCode,null,'Launcher exited before ready');const s=status();if(s?.state==='ready'&&s.pair===pair&&Number.isInteger(s.port)&&s.port>0&&await listening(s.port)){assert(!JSON.stringify(s).includes('token='),'Status must not carry bearer URL');return s}},ms,'PAIR_HOST_READY_DEADLINE')
}
async function installed(run,ms=900000){
 return waitFor(()=>{assert.equal(run.child.exitCode,null,'Setup exited before install completion');return run.markers.has('install-done')},ms,'PAIR_SETUP_INSTALL_DEADLINE')
}
function safeSetupFailure(run){
 const s=status()
 let privateStageExists=false,candidateManifestExists=false
 if(existsSync(base))privateStageExists=readdirSync(base).some(x=>x.startsWith('.carrier-stage-'))
 if(existsSync(runtimeRoot))candidateManifestExists=readdirSync(runtimeRoot,{withFileTypes:true}).some(x=>x.isDirectory()&&existsSync(join(runtimeRoot,x.name,'pair-runtime-prototype.json')))
 console.error('Native Setup/Start state '+JSON.stringify({...run.progress(),childExit:run.child.exitCode,statusState:['starting','ready'].includes(s?.state)?s.state:null,selectedPointerExists:existsSync(join(base,'current.json')),runtimeRootExists:existsSync(runtimeRoot),candidateManifestExists,privateStageExists}))
}
function boundedHostDisposal(ms){
 assert(Number.isSafeInteger(ms)&&ms>=0&&ms<=5000,'Actual requested host disposal exceeded 5 seconds or was not measured')
 return ms
}
function verifyNormalExit(nonce){
 assert.match(nonce,/^[a-f0-9-]{36}$/u,'Missing active run nonce')
 const exit=json(join(base,'last-exit.json'))
 assert.equal(exit.nonce,nonce,'Stop receipt belongs to another run')
 assert.equal(exit.requested,true);assert.equal(exit.code,0);assert.equal(exit.signal,null);assert.equal(exit.normal,true)
 assert.equal(exit.cancelledBeforeLaunch,false,'Expected normal exit of an actually started host')
 checks.matchingNormalExitReceipt=true
 return boundedHostDisposal(exit.hostDisposalMs)
}
function stageDelta(run,from,to){
 const a=run.helperMarkers.get(from),b=run.helperMarkers.get(to)
 assert(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&b>=a,'Missing/invalid monotonic carrier stage timing')
 return b-a
}
async function requestNormalStop(extraEnv={}){
 // Stop BAT has its own ordinary local-path/receipt wrapper work. Previous
 // native runner needed ~46s for metadata preflight; keep its independent
 // deadline distinct from the strict 5s actual host disposal gate.
 const began=Date.now(),wrapper=bat(join(base,'Stop.bat'),['--base',base],extraEnv)
 await ok(wrapper,90000)
 await waitFor(()=>wrapper.helperMarkers.has('stop-receipt'),2000,'PAIR_STOP_RECEIPT_MARKER_MISSING')
 assert(wrapper.helperMarkers.has('stop-request-written'),'Stop wrapper never wrote the owner request')
 return {began,wrapperElapsedMs:Date.now()-began,stopPreflightMs:stageDelta(wrapper,'stop-preflight-start','stop-preflight-done'),requestWriteMs:stageDelta(wrapper,'stop-request-start','stop-request-written'),receiptWaitMs:stageDelta(wrapper,'stop-request-written','stop-receipt')}
}
async function stop(run,port,label='captured-host',extraEnv={}){
 const stopping=status();assert(stopping?.nonce&&stopping.port===port)
 const wrapper=await requestNormalStop(extraEnv)
 assert.equal(await terminal(run,30000),0,'Supervisor did not gracefully return')
 await waitFor(()=>run.helperMarkers.has('host-exit'),2000,'PAIR_HOST_EXIT_MARKER_MISSING')
 const markerDisposalMs=boundedHostDisposal(stageDelta(run,'host-stop-start','host-exit'))
 const receiptDisposalMs=verifyNormalExit(stopping.nonce)
 // Both timestamps are monotonic within the same actual supervisor, and
 // neither may exceed 5s. Allow only small event/log rounding overhead.
 assert(Math.abs(markerDisposalMs-receiptDisposalMs)<=100,'Host disposal receipt and progress timeline disagree')
 await waitFor(()=>portReleased(port),10000)
 const totalMs=Date.now()-wrapper.began
 const {began,...wrapperTiming}=wrapper
 const record={label,...wrapperTiming,requestToHostStopObservedMs:Math.max(0,run.started+run.markers.get('host-stop-start')-began),markerDisposalMs,receiptDisposalMs,totalMs,directMarkerTiming:true}
 stopDurations.push(record);console.log('Verified native stop timings '+JSON.stringify(record))
 return totalMs
}
function runtime(){
 // No assumptions about version length; only one actual version may exist here.
 const children=readdirSync(runtimeRoot,{withFileTypes:true}).filter(x=>x.isDirectory())
 const matches=children.map(x=>join(runtimeRoot,x.name)).filter(p=>existsSync(join(p,'pair-runtime-prototype.json')))
 assert.equal(matches.length,1,'Expected exactly one tested runtime version')
 const p=realpathSync(matches[0]);assert(inside(runtimeRoot,p))
 const selected=json(join(base,'current.json'))
 assert.equal(selected.carrierVersion,carrierVersion)
 assert.equal(selected.kind,'PAIR-selected-runtime')
 assert.equal(realpathSync(selected.runtime),p)
 assert.equal(realpathSync(selected.runtimeRoot),realpathSync(runtimeRoot))
 assert.equal(selected.pair,pair);assert.equal(selected.manifestSha256,manifestPin);assert.equal(selected.archiveSha256,pin)
 assert.equal(selected.platform,'win32');assert.equal(selected.arch,'x64');assert.equal(selected.node,'24.22.3')
 return p
}
async function verifyRuntime(){
 const p=runtime();assert.equal(await sha(join(p,'pair-runtime-prototype.json')),manifestPin)
 const m=json(join(p,'pair-runtime-prototype.json'))
 assert.equal(m.pair,pair);assert.equal(m.platform,'win32');assert.equal(m.arch,'x64');assert.equal(m.node,'24.22.3')
 execFileSync(installedNode,[join(p,'pair-runtime-prototype.mjs'),'verify','--runtime',p],{env,cwd:work,stdio:['ignore','pipe','pipe'],windowsHide:true,timeout:180000})
 const longestRelativePath=Math.max(...Object.keys(m.files).map(x=>x.length),...Object.keys(m.links).map(x=>x.length))
 const longestWindowsPath=p.length+1+longestRelativePath
 // Report only lengths, not runner/user directory or artifact paths.
 const defaultRunnerPathLength=join(process.env.LOCALAPPDATA,'PAIR','r',relative(runtimeRoot,p)).length+1+longestRelativePath
 return {runtime:p,longestRelativePath,longestWindowsPath,defaultRunnerPathLength}
}
const {chromium}=createRequire(join(tool,'package.json'))('playwright-core')
async function authenticatedUI({register=false}={}){
 const child=fork(stable,['start','--base',base,'--no-open'],{execPath:installedNode,cwd:work,env,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
 const run=trackProcess(child) // Only allowlisted stage tokens; auth URL remains private IPC.
 let url, browser,port;child.on('message',m=>{if(m?.type==='pair-carrier-ready')url=m.url})
 let result=false
 try{
  const s=await ready(run);port=s.port
  assertPrivateNodeImages(s,register?'authenticated-register':'authenticated-reopen')
  await waitFor(()=>url,30000)
  const u=new URL(url);assert.equal(u.hostname,'127.0.0.1');assert.equal(Number(u.port),port);assert(u.searchParams.get('token'))
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--disable-sync']})
  const ctx=await browser.newContext({locale:'zh-CN',serviceWorkers:'block',viewport:{width:1360,height:900}})
  await ctx.route('**/*',route=>{const t=new URL(route.request().url());return t.origin===u.origin||t.protocol==='data:'||t.protocol==='blob:'?route.continue():route.abort()})
  let picks=0,created=false
  if(register)await ctx.route(t=>t.origin===u.origin&&t.pathname==='/api/directoryPicker/pick',async route=>{
   const req=route.request().postDataJSON();picks++;await route.fulfill({json:{type:'server-response',rpcId:req.rpcId,result:{ok:true,value:selected}}})
  })
  const page=await ctx.newPage();page.setDefaultTimeout(40000)
  if(register)page.on('response',async r=>{if(r.url().endsWith('/api/workspace/create'))try{const body=await r.json();created=body.result?.ok===true&&body.result?.value?.created===true}catch{}})
  await page.goto(url,{waitUntil:'domcontentloaded'})
  const skills=page.getByRole('button',{name:/研发技能|Engineering skills/i}).first()
  await skills.waitFor();assert.match(await page.title(),/PAIR/i)
  if(register){
   await page.getByRole('button',{name:/^(添加工作区|Add workspace)$/i}).first().click()
   const menu=page.getByRole('menuitem',{name:/添加工作区|Add workspace/i}).first()
   if(await menu.isVisible())await menu.click()
   await page.getByText('qa-workspace',{exact:true}).first().waitFor()
   await waitFor(()=>created,5000);assert.equal(picks,1)
  }else await page.getByText('qa-workspace',{exact:true}).first().waitFor()
  await skills.click();await page.getByText('需求解析',{exact:true}).first().waitFor()
  result=true
 }finally{
  if(browser)await browser.close()
  if(port)await stop(run,port,register?'authenticated-register':'authenticated-reopen')
  else if(child.connected&&child.exitCode===null){child.send({type:'pair-carrier-stop'});await terminal(run,30000)}
 }
 assert(result,'Authenticated real UI did not reopen')
}
let acl,shortcut,owned=false,result,problem,liveBat,livePort
try{
 phase('immutable source: read physical files and hash payload')
 const original=await snapshot(carrier);assert.equal(original['payload.zip'].sha256,pin)
 phase('immutable source: validate exact carrier descriptor and file inventory')
 const inputKeys=Object.keys(original).sort()
 assert.deepEqual(inputKeys,['README.txt','Setup.bat','Start.bat','Stop.bat','carrier.json','pair-carrier.mjs','pair.ico','payload.zip','node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json'].sort())
 const descriptor=json(join(carrier,'carrier.json'))
 assert.equal(descriptor.kind,'PAIR-Windows-one-click-carrier')
 assert.equal(descriptor.release.archiveSha256,pin);assert.equal(descriptor.release.manifestSha256,manifestPin)
 for(const [name,item] of Object.entries(descriptor.files)){assert.equal(item.bytes,original[name].size);assert.equal(item.sha256,original[name].sha256)}
 assert.equal(Object.keys(descriptor.files).length,inputKeys.length-1)
 assert.equal(descriptor.carrierVersion,carrierVersion)
 phase('official Node exact bytes, license, and native Authenticode proof')
 assert.equal(original['node.exe'].sha256,nodePin);assert.equal(original['node.exe'].size,93944648)
 assert.equal(original['NODE-LICENSE.txt'].sha256,licensePin);assert.equal(original['NODE-LICENSE.txt'].size,160555)
 const nodeProof=json(join(carrier,'NODE-PROVENANCE.json'))
 assert.equal(nodeProof.schema,1);assert.equal(nodeProof.source,'https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip')
 assert.equal(nodeProof.archiveSha256,nodeArchivePin);assert.equal(nodeProof.nodeSha256,nodePin);assert.equal(nodeProof.licenseSha256,licensePin)
 assert.equal(nodeProof.platform,'win32');assert.equal(nodeProof.arch,'x64');assert.equal(nodeProof.version,'24.22.3')
 assert.equal(nodeProof.authenticode.status,'Valid');assert.equal(nodeProof.authenticode.thumbprint,nodeSignerPin);assert.match(nodeProof.authenticode.subject,/OpenJS Foundation/u);assert(nodeProof.authenticode.issuer)
 checks.officialNodeAndLicenseVerified=true;checks.nativeAuthenticodeProofVerified=true
 phase('actual launcher environment has no system Node on PATH')
 assertNoSystemNode()
 phase('path budget: exact immutable manifest and actual default LocalAppData projection')
 assert.equal(await sha(manifestArg),manifestPin)
 const pinnedManifest=json(manifestArg)
 const {manifestBudget}=await import(pathToFileURL(join(carrier,'pair-carrier.mjs')).href)
 const longestRelative=Math.max(...Object.keys(pinnedManifest.files).map(x=>x.length),...Object.keys(pinnedManifest.links).map(x=>x.length),'pair-runtime-prototype.json'.length)
 assert.equal(longestRelative,212)
 const defaultRunnerRoot=join(process.env.LOCALAPPDATA,'PAIR','r','757e21c')
 const fixtureDefaultRoot=join(base,'r','757e21c'),shortRoot=join(runtimeRoot,'757e21c')
 const lengths={longestRelative,maximumRuntimeRoot:240-1-longestRelative,defaultRunnerFull:defaultRunnerRoot.length+1+longestRelative,fixtureDefaultFull:fixtureDefaultRoot.length+1+longestRelative,selectedShortFull:shortRoot.length+1+longestRelative}
 if(lengths.defaultRunnerFull>240)assert.throws(()=>manifestBudget(pinnedManifest,defaultRunnerRoot),/too long/i)
 else assert.equal(manifestBudget(pinnedManifest,defaultRunnerRoot).longestFull,lengths.defaultRunnerFull)
 assert.throws(()=>manifestBudget(pinnedManifest,fixtureDefaultRoot),/too long/i)
 assert.equal(manifestBudget(pinnedManifest,shortRoot).longestFull,lengths.selectedShortFull)
 console.log('Verified runtime path budget '+JSON.stringify(lengths))
 checks.actualDefaultPathFits=lengths.defaultRunnerFull<=240;checks.explicitShortPathFits=true
 phase('readonly ACL: diagnose legacy PowerShell Get-Acl provider')
 // Read-only probe for the previous runner failure. This is diagnostic only:
 // native icacls must still save, deny, prove real writes fail and restore.
 try{
  const probe=JSON.parse(powershell("try { $null=Get-Acl -LiteralPath $env:QA_SOURCE -ErrorAction Stop; @{status='ok'} | ConvertTo-Json -Compress } catch { @{status='error';type=$_.Exception.GetType().FullName;id=$_.FullyQualifiedErrorId} | ConvertTo-Json -Compress }",{QA_SOURCE:carrier}))
  const identifier=x=>typeof x==='string'&&/^[a-zA-Z0-9_.,-]{1,180}$/.test(x)?x:undefined
  console.log('Legacy Get-Acl diagnostic '+JSON.stringify({status:probe.status==='ok'?'ok':'error',type:identifier(probe.type),id:identifier(probe.id)}))
 }catch(e){diagnose(e)}
 phase('readonly ACL: prove original fixture write access before restriction')
 harmlessFixtureWriteProbe()
 phase('readonly ACL: identify current Windows user SID')
 const whoami=execFileSync(join(system32,'whoami.exe'),['/user','/fo','csv','/nh'],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']})
 const sid=whoami.match(/\bS-1-\d+(?:-\d+)+\b/u)?.[0]
 assert(sid,'Windows current user SID unavailable')
 phase('readonly ACL: save exact isolated carrier DACL inventory')
 const leaf=basename(carrier),backup=join(work,'qa-dacl-original.txt')
 const expected=[leaf,...inputKeys.map(x=>leaf+'/'+x)].map(x=>x.toLowerCase()).sort()
 nativeAcl([leaf,'/save',backup,'/T','/L','/Q'])
 const before=readScopedDaclBackup(backup,expected)
 acl={backup,before,expected,digest:await sha(backup)}
 phase('readonly ACL: add current-user deny-write rule only to isolated carrier')
 // WD/AD/WEA/WA/DE/DC deny data writes, file creation, attributes and deletes.
 // OI/CI inherit to children. Never deny read/control, change owner, or grant rights.
 nativeAcl([leaf,'/deny','*'+sid+':(OI)(CI)(WD,AD,WEA,WA,DE,DC)','/L','/Q'])
 phase('readonly ACL: actual file creation must be permission denied')
 assert.throws(()=>writeFileSync(join(carrier,'qa-should-not-write'), 'blocked',{flag:'wx'}),e=>['EACCES','EPERM'].includes(e?.code),'Carrier write must fail specifically for permission denial')
 phase('readonly ACL: existing payload and signed Node must reject write access')
 for(const file of [sourcePayload,join(carrier,'node.exe')])assert.throws(()=>{const fd=openSync(file,'r+');closeSync(fd)},e=>['EACCES','EPERM'].includes(e?.code),'Existing shared carrier bytes must reject write access')
 checks.readOnlySharePointStyleCarrier=true
 // Negative checksum candidate is separate; never mutate approved source.
 phase('missing source Node Setup must fail without system Node fallback')
 const missingSource=join(work,'missing-source-node');mkdirSync(missingSource)
 for(const name of ['Setup.bat','pair-carrier.mjs'])copyFileSync(join(carrier,name),join(missingSource,name))
 const missingSourceBase=join(work,'missing-source-base')
 const missingSetup=bat(join(missingSource,'Setup.bat'),['--base',missingSourceBase,'--install-only'],conflictEnv)
 assert.notEqual(await terminal(missingSetup,60000),0);assert.match(missingSetup.tail(),/PAIR bundled official Node\.js is missing or failed checksum/i)
 assert(!existsSync(missingSourceBase));checks.missingSourceNodeNoFallback=true
 phase('negative checksum: create private fixture from readable carrier')
 const bad=join(work,'bad carrier');mkdirSync(bad)
 for(const name of Object.keys(original)){if(name==='payload.zip')continue;const target=join(bad,...name.split('/'));mkdirSync(dirname(target),{recursive:true});copyFileSync(join(carrier,...name.split('/')),target)}
 const badZip=join(bad,'payload.zip');copyFileSync(sourcePayload,badZip)
 phase('negative checksum: alter one byte in private fixture only')
 const fd=openSync(badZip,'r+');try{const byte=Buffer.alloc(1);assert.equal(readSync(fd,byte,0,1,0),1);byte[0]^=1;assert.equal(writeSync(fd,byte,0,1,0),1)}finally{closeSync(fd)}
 assert.equal(statSync(badZip).size,original['payload.zip'].size)
 assert.notEqual(await sha(badZip),pin)
 const badBase=join(work,'bad-base'),badDesktop=join(work,'bad-desktop');mkdirSync(badDesktop)
 phase('negative checksum: invoke BAT on same-length corrupt fixture')
 const badRun=bat(join(bad,'Setup.bat'),['--base',badBase,'--runtime-root',join(dirname(work),'b'),'--shortcut-dir',badDesktop,'--install-only'])
 const badExit=await terminal(badRun,180000);console.log('Negative checksum BAT result: '+JSON.stringify({exit:badExit,checksumRejected:/checksum mismatch/i.test(badRun.tail())}));assert.notEqual(badExit,0);assert.match(badRun.tail(),/checksum mismatch/i,'Expected byte checksum rejection rather than generic start failure')
 assert(!existsSync(join(badBase,'current.json')),'Bad hash must not select runtime');assert(!existsSync(badBase)||!readdirSync(badBase).some(x=>x.startsWith('.carrier-stage-')),'Rejected payload staging must be cleaned');checks.badHashRejected=true
 phase('synced path: reject runtime installation into readonly source')
 const forbidden=join(carrier,'not-local-runtime');const rejectedBase=join(work,'rejected-base')
 const rejectRun=bat(join(carrier,'Setup.bat'),['--base',rejectedBase,'--runtime-root',forbidden,'--shortcut-dir',badDesktop,'--install-only'])
 const rejectExit=await terminal(rejectRun,180000);assert.notEqual(rejectExit,0,'Runtime root in shared carrier must be rejected')
 assert.match(rejectRun.tail(),/synced|delivered package|sharepoint|too long/i)
 assert(!existsSync(forbidden)&&!existsSync(join(rejectedBase,'current.json')));assert(!existsSync(rejectedBase)||!readdirSync(rejectedBase).some(x=>x.startsWith('.carrier-stage-')));checks.sharedSourceRuntimePathRejected=true
 // This separate short, simulated synced folder fits the path budget so the
 // actual sync-boundary rejection is tested independently of the length limit.
 phase('synced path: reject short projected path inside simulated OneDrive root')
 const synced=join(dirname(work),'s'),syncBase=join(work,'sync-base')
 assert(!existsSync(synced));assert.equal(manifestBudget(pinnedManifest,join(synced,'757e21c')).longestFull,synced.length+1+7+1+longestRelative)
 const syncRun=bat(join(carrier,'Setup.bat'),['--base',syncBase,'--runtime-root',synced,'--shortcut-dir',badDesktop,'--install-only'],{OneDriveCommercial:synced})
 const syncExit=await terminal(syncRun,180000)
 console.log('Short synced path BAT result: '+JSON.stringify({exit:syncExit,boundaryRejected:/synced|delivered package|sharepoint/i.test(syncRun.tail())}))
 assert.notEqual(syncExit,0);assert.match(syncRun.tail(),/synced|delivered package|sharepoint/i)
 assert(!existsSync(synced)&&!existsSync(syncBase),'Rejected synced root must not write installer state')
 checks.shortSyncedRuntimePathRejected=true
 phase('first-run cancellation: no-argument Setup must not write personal install')
 const desktop=powershell('[Environment]::GetFolderPath([Environment+SpecialFolder]::DesktopDirectory)')
 assert(desktop&&isAbsolute(desktop)&&existsSync(desktop));shortcut=join(desktop,'PAIR.lnk')
 assert(!existsSync(shortcut),'Existing Desktop PAIR shortcut is outside test ownership')
 const cancelledLocal=join(work,'cancel-local');mkdirSync(cancelledLocal)
 const cancelRun=bat(join(carrier,'Setup.bat'),[],{LOCALAPPDATA:cancelledLocal,USERPROFILE:process.env.USERPROFILE},'')
 assert.equal(await terminal(cancelRun,180000),0,'Blank root prompt cancellation should exit normally')
 assert(cancelRun.progress().promptObserved&&cancelRun.progress().responseSent&&!cancelRun.progress().responseWriteFailed,'No-argument Setup cancellation never reached path selector')
 assert(!existsSync(join(cancelledLocal,'PAIR'))&&!existsSync(shortcut),'Cancelled Setup must leave no installation or shortcut')
 checks.firstRunCancelLeavesNoInstall=true
 phase('actual no-argument Setup.bat with ordinary local root prompt and auto launch')
 const setup=bat(join(carrier,'Setup.bat'),[],{USERPROFILE:process.env.USERPROFILE},runtimeRoot);liveBat=setup
 await installed(setup)
 phase('actual no-argument Setup installed; now separate native host readiness deadline')
 const setupStatus=await ready(setup,300000);livePort=setupStatus.port
 assert(setup.progress().promptObserved&&setup.progress().responseSent&&!setup.progress().responseWriteFailed,'Actual no-argument Setup never reached path selector')
 assert(setup.markers.has('extract-start')&&setup.markers.has('extract-done'),'Actual initial extraction milestones missing')
 // Setup parent and installed app-local Node supervisor own distinct monotonic clocks.
 const initialSetupProgress=Object.fromEntries(setup.markers)
 const initialExtractionMs=stageDelta(setup,'extract-start','extract-done')
 assert(existsSync(shortcut));owned=true
 checks.firstRunPromptSelectedShortRoot=true;checks.setupAutoLaunch=true
 await verifyInstalledNode(original);assertPrivateNodeImages(setupStatus,'path-free-setup')
 await stop(setup,setupStatus.port,'first-setup');liveBat=undefined;livePort=undefined
 const link=JSON.parse(powershell('$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:QA_LNK); @{target=$s.TargetPath;arguments=$s.Arguments;working=$s.WorkingDirectory;icon=$s.IconLocation}|ConvertTo-Json -Compress',{QA_LNK:shortcut}))
 assert.equal(resolve(link.target).toLowerCase(),join(base,'Start.bat').toLowerCase())
 assert.equal(resolve(link.working).toLowerCase(),base.toLowerCase())
 assert(link.arguments.includes(base)&&link.arguments.includes('--base'))
 assert(link.icon.toLowerCase().includes(join(base,'pair.ico').toLowerCase())&&existsSync(join(base,'pair.ico')))
 checks.actualSetupBat=true;checks.realKnownFolderShortcut=true
 const first=await verifyRuntime();checks.initialRuntimeHashVerified=true
 assert.equal(first.longestWindowsPath,lengths.selectedShortFull);assert.equal(first.longestRelativePath,lengths.longestRelative)
 assert(!readdirSync(base).some(x=>x.startsWith('.carrier-stage-')),'Verified private staging copy must not remain');checks.privateStagingCleaned=true
 const driveType=powershell('([IO.DriveInfo]::new([IO.Path]::GetPathRoot($env:QA_RT))).DriveType.ToString()',{QA_RT:first.runtime})
 assert(['Fixed','Removable'].includes(driveType),'Runtime drive not local')
 checks.localFixedOrRemovableDrive=true
 phase('actual installed Start.bat duplicate and graceful stop')
 const start=bat(join(base,'Start.bat'),['--base',base,'--no-open']);liveBat=start
 const a=await ready(start);livePort=a.port
 assertPrivateNodeImages(a,'path-free-start')
 const duplicate=bat(join(base,'Start.bat'),['--base',base,'--no-open'])
 assert.notEqual(await terminal(duplicate,90000),0,'Duplicate launch must not create another supervisor');assert.match(duplicate.tail(),/already running or installing/i,'Duplicate launch must be rejected by actual ownership lock')
 assert.equal(status().port,a.port);checks.duplicateRejected=true
 const firstStopMs=await stop(start,a.port,'start-bat');liveBat=undefined;livePort=undefined;checks.actualStartBat=true;checks.actualStopBat=true
 phase('ordinary Shell activation of actual desktop LNK')
 let shortcutReady=null, shortcutActivationNote, shortcutShellInvoked=false
 try{
  // Native shell uses actual LNK target/Arguments/WorkingDirectory. No
  // rewriting shortcut with a test command or passing a browser-token URL.
  execFileSync(ps,['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Start-Process -FilePath $env:QA_LNK"],{env:{...env,QA_LNK:shortcut},encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:30000})
  shortcutShellInvoked=true
  shortcutReady=await waitFor(async()=>{const s=status();if(s?.state==='ready'&&s.pair===pair&&Number.isInteger(s.port)&&s.port>0&&await listening(s.port))return s},300000)
 }catch(e){shortcutActivationNote=shortcutShellInvoked?'Shell activation returned, but PAIR readiness not observed in native runner':'Native Shell activation command failed'
  console.error('Shortcut launch acceptance: '+shortcutActivationNote+'; '+String(e?.code??e?.name??'Error'))}
 const lnkStatus=shortcutReady??status()
 if(lnkStatus){
  let imageProblem
  if(shortcutReady)try{assertPrivateNodeImages(shortcutReady,'actual-desktop-shell')}catch(e){imageProblem=e}
  const wrapper=await requestNormalStop()
  await waitFor(()=>!status(),30000)
  if(Number.isInteger(lnkStatus.port))await waitFor(()=>portReleased(lnkStatus.port),10000)
  if(shortcutReady){
   const receiptDisposalMs=verifyNormalExit(shortcutReady.nonce),{began,...wrapperTiming}=wrapper
   // Native Shell shortcut stdout intentionally isn't intercepted. The
   // matching real supervisor receipt still proves actual disposal <=5s.
   const record={label:'desktop-shell',...wrapperTiming,receiptDisposalMs,totalMs:Date.now()-began,directMarkerTiming:false}
   stopDurations.push(record);console.log('Verified native Shell stop timings '+JSON.stringify(record))
  }
  if(imageProblem)throw imageProblem
 }
 assert(shortcutReady,'Actual shortcut activation/readiness not verified; carrier delivery blocked')
 checks.actualShortcutShellActivation=true
 phase('existing different system Node path cannot override app-local Node')
 const conflict=bat(join(base,'Start.bat'),['--base',base,'--no-open'],conflictEnv);liveBat=conflict
 const conflictStatus=await ready(conflict);livePort=conflictStatus.port
 assertPrivateNodeImages(conflictStatus,'system-node-path-conflict')
 await stop(conflict,conflictStatus.port,'system-node-path-conflict',conflictEnv);liveBat=undefined;livePort=undefined;checks.systemNodePathConflictUsesAppLocal=true
 phase('missing or corrupted installed Node refuses ordinary launch even with external Node available')
 const savedNode=join(base,'node.qa-original.exe');assert(!existsSync(savedNode));renameSync(installedNode,savedNode)
 try{
  const missing=bat(join(base,'Start.bat'),['--base',base,'--no-open'],conflictEnv)
  assert.notEqual(await terminal(missing,60000),0);assert.match(missing.tail(),/PAIR bundled official Node\.js is missing or failed checksum/i)
  assert(!status());checks.missingAppLocalNodeNoFallback=true
  const missingStop=bat(join(base,'Stop.bat'),['--base',base],conflictEnv)
  assert.notEqual(await terminal(missingStop,60000),0);assert.match(missingStop.tail(),/PAIR bundled official Node\.js is missing or failed checksum/i)
  assert(!status());checks.missingAppLocalStopNoFallback=true
  copyFileSync(savedNode,installedNode)
  const fd=openSync(installedNode,'r+');try{const byte=Buffer.alloc(1);assert.equal(readSync(fd,byte,0,1,0),1);byte[0]^=1;assert.equal(writeSync(fd,byte,0,1,0),1)}finally{closeSync(fd)}
  assert.notEqual(await sha(installedNode),nodePin)
  const corrupted=bat(join(base,'Start.bat'),['--base',base,'--no-open'],conflictEnv)
  assert.notEqual(await terminal(corrupted,60000),0);assert.match(corrupted.tail(),/PAIR bundled official Node\.js is missing or failed checksum/i)
  assert(!status());checks.corruptAppLocalNodeNoFallback=true
 }finally{if(existsSync(installedNode))unlinkSync(installedNode);renameSync(savedNode,installedNode)}
 await verifyInstalledNode(original)
 phase('actual authenticated web and workspace registration')
 await authenticatedUI({register:true});checks.authenticatedWeb=true;checks.actualWorkspaceRegistered=true
 // Distinct explicit synthetic files prove upgrade/reinstall does not replace the
 // separate personal data tree. This is not a functional provider/MCP/persona test.
 const profile=join(base,'data','profile'),workspace=join(base,'data','workspace')
 assert(existsSync(profile)&&existsSync(workspace))
 const fixtureDir=join(profile,'qa-preservation-fixtures');mkdirSync(fixtureDir)
 const markers={}
 for(const name of ['settings.json','plugins.json','mcp.json','persona.md']){
  const p=join(fixtureDir,name);writeFileSync(p,JSON.stringify({fixture:name,synthetic:true})+'\n',{flag:'wx'});markers[p]=await sha(p)
 }
 const workspaceMarker=join(workspace,'qa-marker.txt');writeFileSync(workspaceMarker,'synthetic workspace fixture\n',{flag:'wx'});markers[workspaceMarker]=await sha(workspaceMarker)
 phase('negative foreign shortcut collision; no overwrite')
 const collision=join(work,'foreign desktop');mkdirSync(collision)
 const foreign=join(collision,'PAIR.lnk');writeFileSync(foreign,'synthetic foreign shortcut collision',{flag:'wx'})
 const foreignHash=await sha(foreign)
 assert.notEqual(await terminal(bat(join(carrier,'Setup.bat'),['--base',base,'--runtime-root',runtimeRoot,'--shortcut-dir',collision,'--install-only']),180000),0)
 assert.equal(await sha(foreign),foreignHash);checks.foreignShortcutPreserved=true
 phase('retained valid runtime root is reused without path prompt')
 const retained=bat(join(carrier,'Setup.bat'),['--install-only'],{USERPROFILE:process.env.USERPROFILE})
 await ok(retained);assert.doesNotMatch(retained.tail(),/PAIR_RUNTIME_ROOT>/)
 assert.equal(runtime(),first.runtime)
 for(const [p,h] of Object.entries(markers))assert.equal(await sha(p),h)
 checks.retainedShortRootReusedWithoutPrompt=true
 phase('same version reinstall with explicit short root and stable shortcut')
 const reinstall=bat(join(carrier,'Setup.bat'),['--base',base,'--runtime-root',runtimeRoot,'--no-open'],{USERPROFILE:process.env.USERPROFILE});liveBat=reinstall
 await installed(reinstall)
 phase('explicit root setup installed; now separate host readiness deadline')
 const b=await ready(reinstall,300000);livePort=b.port
 await verifyInstalledNode(original);assertPrivateNodeImages(b,'explicit-reinstall')
 assert.doesNotMatch(reinstall.tail(),/PAIR_RUNTIME_ROOT>/);checks.explicitShortRootWithoutPrompt=true
 await stop(reinstall,b.port,'explicit-reinstall');liveBat=undefined;livePort=undefined
 checks.setupAutoLaunch=true
 assert(!readdirSync(base).some(x=>x.startsWith('.carrier-stage-')))
 for(const [p,h] of Object.entries(markers))assert.equal(await sha(p),h)
 checks.syntheticProfileAndWorkspaceFilesPreserved=true;checks.sameVersionReinstall=true
 await authenticatedUI();checks.actualWorkspaceReopened=true;checks.secondAuthenticatedWeb=true
 for(const [p,h] of Object.entries(markers))assert.equal(await sha(p),h)
 phase('verify exact runtime after two launches and source byte equality')
 const last=await verifyRuntime();assert.equal(first.runtime,last.runtime)
 await verifyInstalledNode(original)
 assert.deepEqual(await snapshot(carrier),original)
 checks.finalRuntimeHashVerified=true;checks.carrierUnchanged=true
 result={schema:'pair-win-oneclick-native-acceptance/v1',pair,carrierVersion,innerZipSha256:pin,innerManifestSha256:manifestPin,platform:'win32-x64',node:process.versions.node,
    bundledNode:{archiveSha256:nodeArchivePin,nodeSha256:nodePin,nodeBytes:93944648,licenseSha256:licensePin,licenseBytes:160555,authenticode:nodeProof.authenticode,nativeNodeImages},
    checks,pathBudget:lengths,initialSetupProgress,initialExtractionMs,stopDurations,firstStopMs,longestRelativePath:first.longestRelativePath,longestWindowsPath:first.longestWindowsPath,defaultRunnerPathLength:first.defaultRunnerPathLength,
    syntheticPickerSelection:true,realWebUI:true,realCloudCredentials:false,modelCalls:0,
    unverified:['Corporate Windows and actual synced SharePoint ACL/product policies','Native OS folder picker UI','Visible default-browser UX (actual Shell activation and readiness proved, authenticated UI tested with private IPC and no-open)','Real provider login and model inference','Functional MCP/plugin/persona changes (only synthetic file preservation measured)','Cross-version upgrade (same version reinstall tested)']}
}catch(e){problem=e;diagnose(e);if(liveBat)safeSetupFailure(liveBat)}
finally{
 if(liveBat&&liveBat.child.exitCode===null)try{
  if(livePort)await stop(liveBat,livePort,'cleanup')
  else if(status()?.nonce){
   const s=status();await ok(bat(join(base,'Stop.bat'),['--base',base]),90000)
   await terminal(liveBat,30000);const exit=json(join(base,'last-exit.json'))
   assert.equal(exit.nonce,s.nonce);assert.equal(exit.requested,true)
   assert(exit.normal===true||exit.cancelledBeforeLaunch===true,'Test-owned startup did not stop normally')
   if(Number.isInteger(s.port))await waitFor(()=>portReleased(s.port),10000)
  }else console.error('No local host status yet; cannot claim a normal installer stop')
 }catch(e){diagnose(e,'test-owned setup cleanup');problem??=Error('Failed to stop test-owned BAT supervisor')}
 // Restore only QA carrier ACL and remove only exact test-owned Desktop shortcut.
 if(acl)try{
  phase('readonly ACL: restore only validated original fixture DACLs')
  assert.equal(await sha(acl.backup),acl.digest,'ACL backup changed')
  assert.deepEqual(readScopedDaclBackup(acl.backup,acl.expected),acl.before)
  nativeAcl([dirname(carrier),'/restore',acl.backup,'/L','/Q'])
  phase('readonly ACL: confirm exact original DACL inventory restored')
  const restored=join(work,'qa-dacl-restored.txt')
  nativeAcl([basename(carrier),'/save',restored,'/T','/L','/Q'])
  const restoredDacls=readScopedDaclBackup(restored,acl.expected)
  const diff=daclDiff(acl.before,restoredDacls)
  console.log('Native ACL restore comparison '+JSON.stringify(diff))
  assertEffectiveFixtureDaclsRestored(acl.before,restoredDacls)
  phase('readonly ACL: prove original fixture write access restored')
  harmlessFixtureWriteProbe()
  checks.originalFixtureEffectiveDaclsRestored=true
  if(result)result.aclRestore={rawIdentical:diff.changed===0,autoInheritedMetadataAdditions:diff.changed,orderedAcesIdentical:true,protectionUnchanged:true,actualWriteRestored:true}
 }catch(e){diagnose(e);problem??=Error('Unable to restore QA source ACL')}
 if(owned&&existsSync(shortcut))try{
  const target=powershell('(New-Object -ComObject WScript.Shell).CreateShortcut($env:QA_LNK).TargetPath',{QA_LNK:shortcut})
  assert.equal(resolve(target).toLowerCase(),join(base,'Start.bat').toLowerCase());unlinkSync(shortcut)
 }catch{problem??=Error('Unable to safely remove only test-owned shortcut')}
}
if(problem||!result){console.error('One-click native acceptance failed (no release receipt): '+String(problem?.name??'Error'));process.exitCode=1}
else{writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result))}
