/** Local-only product installer UI. The sealed Node carrier remains the actual
 * installer authority. No PS wizard invocation, interpreter fallback, policy
 * change, generic shell endpoint, remote asset, or profile removal. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { spawn, execFile } from 'node:child_process'
import { join,dirname,basename } from 'node:path'
import { readFileSync,lstatSync,realpathSync } from 'node:fs'
import { StringDecoder } from 'node:string_decoder'

const random=()=>randomBytes(32).toString('base64url')
const hash=b=>createHash('sha256').update(b).digest('hex')
const tokenPattern=/^[A-Za-z0-9_-]{43}$/
const exactKeys=(x,keys)=>Boolean(x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)))
const safeEq=(a,b)=>typeof a==='string'&&tokenPattern.test(a)&&typeof b==='string'&&tokenPattern.test(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const rootPattern=/^[A-Za-z]:\\[^\r\n\0<>"|?*:]*$/
class UiError extends Error{constructor(code,message,status=400){super(message);this.code=code;this.status=status}}
const fail=(code,message,status)=>{throw new UiError(code,message,status)}
const stages={
 'path-preflight-start':'正在检查本机安装位置…','path-selected':'已确认本机路径。','owner-base-start':'正在准备本机个人目录…','owner-base-done':'个人目录已确认。',
 'install-lock-start':'正在获取本机安装锁…','install-lock':'正在准备安装/更新…','capacity-check':'正在检查磁盘剩余空间…','shortcut-preflight-start':'正在检查桌面快捷方式归属…','shortcut-unavailable':'桌面快捷方式不可用；不会覆盖其他图标。',
 'shortcut-preflight-done':'快捷方式预检通过。','launcher-snapshot-start':'正在校验启动工具…','launcher-snapshot-done':'启动工具校验完成。','snapshot-start':'正在校验本机安装包…','snapshot-verified':'安装包校验完成。',
 'runtime-root-start':'正在准备已确认的目录…','runtime-root-done':'目录已确认。','manifest-start':'正在确认程序清单…','manifest-verified':'程序清单已校验。',
 'existing-verify-start':'正在完整校验原安装…','existing-verify-done':'原安装校验完成。','existing-verify-rejected':'原安装未通过校验，将使用新目录修复。',
 'candidate-mkdir':'正在创建独立版本目录…','extract-start':'正在解压经过校验的软件…','extract-done':'解压完成。','realize-start':'正在检查文件及组件链接…','realize-done':'文件和组件链接已检查。',
 'realize-payload':'正在校验已解压的实际文件…','realize-aliases':'正在建立本地组件链接…','realize-installed':'正在复核安装文件与组件链接…',
 'verify-start':'正在复核安装完整性…','verify-done':'安装内容校验完成。','pointer-selected':'已选择验证过的安装版本。','shortcut-start':'正在创建桌面快捷方式…','shortcut-done':'已创建快捷方式。',
 'cleanup-start':'正在整理本次安装临时文件…','cleanup-done':'临时文件整理完成。','install-done':'安装阶段已完成，正在等待正式结果。',
 'verify':'正在核对选中的运行版本…','remove':'正在移除已核对的运行文件…',
 'stop-preflight-start':'正在确认 PAIR 当前状态…','stop-preflight-done':'已确认当前状态。','stop-request-start':'正在请求正常停止…','stop-request-written':'正在等待正常停止确认…','stop-receipt':'已确认正常停止。','stop-no-active':'没有正在运行的 PAIR。'
}
// The displayed denominators are measured by the existing native verifiers,
// not a prediction of total installation work. New install and repair routes
// differ; only these real sub-sequences have a known step count.
const measurement=Object.freeze({
 'existing-verify-start':{unit:'文件及链接'},'realize-payload':{unit:'文件',stepLabel:'组件校验 1/3'},
 'realize-aliases':{unit:'链接',stepLabel:'组件校验 2/3'},'realize-installed':{unit:'文件及链接',stepLabel:'组件校验 3/3'},
 verify:{unit:'项',stepLabel:'卸载 1/2'},remove:{unit:'项',stepLabel:'卸载 2/2'}
})
// Coarse overall progress uses observed, ordered native completion milestones,
// never weights measured phases by guessed duration. The path is not known until
// the existing-version check concludes or a new candidate is chosen. Optional
// shortcut work is part of the ordinary closeout, not an assumed extra step.
const setupPrefix=['install-lock','launcher-snapshot-done','snapshot-verified','manifest-verified']
const setupSuffix=['verify-done','pointer-selected','cleanup-done','receipt']
const setupRoutes=Object.freeze({
 fresh:{label:'新目录安装',steps:[...setupPrefix,'extract-done','realize-done',...setupSuffix],outline:'准备 → 安装包 → 新目录安装 → 选定版本 → 收尾'},
 reuse:{label:'复用已校验版本',steps:[...setupPrefix,'existing-verify-done',...setupSuffix],outline:'准备 → 安装包 → 原版本校验 → 选定版本 → 收尾'},
 repair:{label:'原版本校验未通过，转新目录修复',steps:[...setupPrefix,'existing-verify-rejected','extract-done','realize-done',...setupSuffix],outline:'准备 → 安装包 → 原版本评估 → 新目录修复 → 选定版本 → 收尾'}
})
function overallTracker(mode){
 let route=null,completed=0,checkingExisting=false,confirmed=false,verifyCountComplete=false
 const runtimeRemoval={label:'卸载当前运行版本',steps:['verified-items','processed-items','receipt'],outline:'核验清单 → 处理已核验项目 → 收尾'}
 const unknown=()=>mode==='setup'
   ?{label:checkingExisting?'正在评估原版本':'安装路线待确认',outline:'准备 → 安装包 → 确认安装路线 → 选定版本 → 收尾'}
   :{label:'正在确认卸载范围',outline:'确认卸载范围 → 处理已核验项目 → 收尾'}
 const advance=step=>{if((route?.steps??(mode==='setup'?setupPrefix:[]))[completed]===step)completed++}
 return {
   stage(stage){
     if(mode==='uninstall'){
       // The native verifier still pins the manifest after its last counted
       // item. Only entering the normal removal stage confirms that check.
       if(stage==='remove'&&route===runtimeRemoval&&verifyCountComplete)advance('verified-items')
       return
     }
     if(!route&&completed===setupPrefix.length){
       if(stage==='existing-verify-start')checkingExisting=true
       else if(checkingExisting&&stage==='existing-verify-done')route=setupRoutes.reuse
       else if(checkingExisting&&stage==='existing-verify-rejected')route=setupRoutes.repair
       else if(!checkingExisting&&stage==='candidate-mkdir')route=setupRoutes.fresh
     }
     advance(stage)
   },
   measurement(stage,done,total){
     if(mode!=='uninstall')return
     // Only a real runtime verification counter proves the runtime route.
     // Residual-only operations have no such progress callback.
     if(!route&&stage==='verify')route=runtimeRemoval
     if(!route||done!==total)return
     if(stage==='verify')verifyCountComplete=true
     if(stage==='remove')advance('processed-items')
   },
   confirm(result){
     confirmed=true
     advance('receipt')
     if(mode==='uninstall'&&!route&&result.alreadyUninstalled)
       route={label:'已确认残留工具检查',steps:null,outline:'检查残留工具 → 确认结果'}
   },
   snapshot(){
     const info=route??unknown(),total=route?.steps?.length??null
     // Receipt wins for confirmation, but do not fabricate a milestone count
     // if earlier telemetry is missing. Never show a full bar before receipt.
     return {label:info.label,outline:info.outline,completed,
       total:confirmed&&completed!==total?null:total,confirmed}
   }
 }
}
const errors={
 'already running or installing':'PAIR 正在运行或安装。请正常停止后重试。','setup-required':'没有可用的匹配安装。请使用批准的完整安装包。',
 'checksum mismatch':'完整性验证失败。请重新获取批准的安装包。','synced or invalid local path':'请选择较短的本机 NTFS 路径，不要使用网络或同步目录。',
 'stop-unconfirmed':'无法确认正常停止；未强制关闭任何进程。','unowned-launch-file':'已有文件无法确认归属，未覆盖。',
 'repair-path-occupied':'修复所需目录已存在，未覆盖。','insufficient-space':'本机磁盘空间不足。','timeout':'操作未能在允许的时间内完成。',
 'integrity-failure':'安装完整性异常，请使用批准的安装包。','matching-source-required':'需要匹配的批准安装包。','selection-changed':'安装状态已改变，请重新确认计划。',
 'uninstall-partial':'卸载未完全完成，已保留恢复记录及个人数据。请联系 IT。','local-runtime-or-policy':'本机运行条件或权限不满足；如被公司策略阻止，请联系 IT。',
 'local-operation-failed':'操作未完成，请联系 IT 或使用批准的安装包。'
}
function publicError(error){
 if(error instanceof UiError)return {code:error.code,message:error.message}
 return {code:'local-operation-failed',message:errors['local-operation-failed']}
}
function headers(res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY')
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
}
function reply(res,status,data){
 headers(res);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))
}
function makeCsp(html){
 // The caller has already verified the sealed HTML bytes. Hash exactly its
 // trusted inline script/style blocks (HTML parser normalizes CR/LF).
 const normalized=html.replace(/\r\n?/g,'\n')
 const hashes=tag=>[...normalized.matchAll(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+tag+'>','gi'))].map(m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'")
 assert(!/<script\b[^>]*\bsrc\s*=/i.test(html)&&!/<link\b/i.test(html),'Installer UI must use sealed local inline assets')
 const scripts=hashes('script'),styles=hashes('style')
 assert(scripts.length>=1&&styles.length>=1,'Installer UI requires pinned assets')
 return "default-src 'none'; script-src "+scripts.join(' ')+"; style-src "+styles.join(' ')+"; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'"
}
async function requestJson(req){
 if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json')fail('invalid-body','请求格式不正确。',415)
 const length=Number(req.headers['content-length'])
 if(Number.isFinite(length)&&length>8192)fail('invalid-body','请求内容过大。',413)
 let bytes=0,chunks=[]
 for await(const chunk of req){bytes+=chunk.length;if(bytes>8192)fail('invalid-body','请求内容过大。',413);chunks.push(chunk)}
 try{const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!data||Object.getPrototypeOf(data)!==Object.prototype)throw Error();return data}
 catch{fail('invalid-body','请求格式不正确。')}
}
const fixedMode=mode=>mode==='setup'||mode==='uninstall'
const stampOk=s=>s===null||typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
function normalizedPlan(action,p,createShortcut){
 assert(p&&typeof p==='object'&&typeof p.installed==='boolean'&&typeof p.profile==='string'&&typeof p.version==='string'&&stampOk(p.selectionStamp),'Invalid backend plan')
 assert(p.root===null||typeof p.root==='string'&&rootPattern.test(p.root),'Invalid prepared root')
 if(p.capacity!==null){
   assert(p.capacity&&Array.isArray(p.capacity.volumes)&&typeof p.capacity.enough==='boolean','Invalid capacity data')
   for(const v of p.capacity.volumes)assert(typeof v.volume==='string'&&Number.isSafeInteger(v.available)&&v.available>=0&&Number.isSafeInteger(v.estimatedRequired)&&v.estimatedRequired>=0,'Invalid disk capacity')
 }
 const canExecute=action==='setup'?Boolean(p.root&&p.capacity?.enough):Boolean(p.canUninstall)
 return {action,root:p.root,profilePath:p.profile,installed:p.installed,version:p.version,capacity:p.capacity,createShortcut:action==='setup'&&createShortcut,
   canExecute,reason:canExecute?null:action==='setup'?'请选择有效位置并确保本机空间足够。':'没有可确认归属的本机安装或残留工具。',selectionStamp:p.selectionStamp}
}
const exposedPlan=p=>{const {selectionStamp,...result}=p;return result}
const planSame=(a,b)=>a.action===b.action&&a.root===b.root&&a.profilePath===b.profilePath&&a.installed===b.installed&&a.version===b.version&&a.selectionStamp===b.selectionStamp&&a.createShortcut===b.createShortcut
const verifiedResult=(action,result,plan)=>{
 if(action==='setup'){
   assert(result?.installed===true&&result.version===plan.version&&typeof result.shortcutCreated==='boolean','Missing explicit installation success receipt')
   return {installed:true,version:result.version,shortcutCreated:result.shortcutCreated,
     warning:plan.createShortcut&&!result.shortcutCreated?'安装已完成，但未能创建桌面快捷方式；可使用本机 Start.bat。':null}
 }
 assert(result?.uninstalled===true&&result.retainedProfile===true&&result.retainedOldVersions===true&&!result.stableRemovalBlocked,'Missing explicit uninstall success receipt')
 assert(typeof result.alreadyUninstalled==='boolean'&&typeof result.runtimeRemoved==='boolean'&&typeof result.shortcutRemoved==='boolean'&&Number.isSafeInteger(result.retainedRuntimeEntries)&&result.retainedRuntimeEntries>=0,'Missing verified uninstall outcome')
 const stableNames=new Set(['node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json','pair-carrier.mjs','Start.bat','Stop.bat','pair.ico','pair-install-web.mjs','pair-install-ui.html','Uninstall.bat','pair-uninstall.mjs','carrier.json'])
 const names=list=>{assert(Array.isArray(list)&&list.length<=stableNames.size&&list.every(n=>stableNames.has(n))&&new Set(list).size===list.length,'Invalid stable tool receipt');return [...list]}
 const retainedStableFiles=names(result.retainedStableFiles),skippedStableFiles=names(result.skippedStableFiles)
 return {uninstalled:true,alreadyUninstalled:result.alreadyUninstalled,retainedProfile:true,retainedOldVersions:true,runtimeRemoved:result.runtimeRemoved,
   retainedRuntimeEntries:result.retainedRuntimeEntries,retainedStableFiles,skippedStableFiles,shortcutRemoved:result.shortcutRemoved,
   warning:!result.runtimeRemoved&&!result.alreadyUninstalled||result.retainedRuntimeEntries>0||skippedStableFiles.length||retainedStableFiles.length||!result.shortcutRemoved?'个人数据、旧版本、未确认归属或仍在使用的文件已保留；未确认移除的快捷方式也保留。':null}
}
/** Injectable adapter makes the HTTP/session/confirmation contract testable on
 * non-Windows using synthetic backends. Production supplies only the fixed
 * carrier adapter below. No HTTP endpoint accepts an executable or base path. */
export async function createLocalSetupServer({mode,html,adapter,initialRoot=null,idleMs=20*60_000,bootstrapMs=5*60_000,planMs=5*60_000}){
 assert(fixedMode(mode)&&typeof html==='string'&&adapter&&typeof adapter.plan==='function'&&typeof adapter.execute==='function')
 const csp=makeCsp(html),created=Date.now(),bootstrap=random()
 let session=null,csrf=null,host,origin,closed=false,lastActivity=created,busy=false,latest=null,state=null
 let operation={status:'idle',stage:null,message:'等待确认安装计划。',progress:null,result:null}
 let launchRequested=false,started=null,ended=null,epoch=0,baseline=null,lastSample=null,overall=null
 // Use the monotonic server clock. Only advancing, same-phase measurements
 // can estimate remaining work; stale samples never invent new progress.
 function presentation(){
   const at=performance.now(),elapsedMs=started===null?null:Math.round((ended??at)-started)
   return {...operation,elapsedMs,overall:overall?.snapshot()??null,unit:measurement[operation.stage]?.unit??null,stepLabel:measurement[operation.stage]?.stepLabel??null,
      phaseRemainingMs:operation.status==='running'&&lastSample&&at-lastSample.observedAt<=12000?lastSample.remainingMs:null}
 }
 const startState=()=>({mode,installed:false,root:initialRoot,profilePath:null,version:null,capacity:null,changedRecommended:false,canUninstall:false,busy})
 const readState=()=>({...(state??startState()),busy})
 const stateFromPlan=(p,raw)=>({mode,installed:p.installed,root:p.root,profilePath:p.profilePath,version:p.version,capacity:p.capacity,changedRecommended:Boolean(raw.changedRecommended),canUninstall:mode==='uninstall'?p.canExecute:p.installed})
 const authenticate=req=>session&&safeEq(req.headers['x-pair-session'],session)&&safeEq(req.headers['x-pair-csrf'],csrf)
 const invalidate=()=>{latest=null}
 let closeResolve
 const done=new Promise(resolve=>{closeResolve=resolve})
 function stopServer(){
   if(closed||busy)return false
   closed=true;invalidate();session=null;csrf=null;clearInterval(timer)
   server.close(()=>closeResolve());server.closeIdleConnections();return true
 }
 async function initialState(){
   busy=true
   try{
     const raw=await adapter.plan({action:mode,root:mode==='setup'?initialRoot:null})
     const p=normalizedPlan(mode,raw,true);state=stateFromPlan(p,raw)
   }catch(e){state={...startState(),planError:publicError(e)}}
   finally{busy=false;lastActivity=Date.now()}
 }
 const touch=()=>{lastActivity=Date.now()}
 async function handle(req,res){
   try{
     if(closed)fail('closed','安装页面会话已关闭。',410)
     // Exact host and loopback listener prevent DNS rebinding. Only the root static
     // page is unauthenticated; sensitive state and every operation require tokens.
     if(req.headers.host!==host)fail('host-denied','本机安装地址不匹配。',403)
     const path=req.url
     if(req.method==='GET'&&path==='/'){
       headers(res);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp});res.end(html);return
     }
     if(req.method==='POST'&&req.headers.origin!==origin)fail('origin-denied','仅允许当前本机安装页面请求。',403)
     if(req.method==='POST'&&path==='/api/bootstrap'){
       const body=await requestJson(req)
       if(!exactKeys(body,['bootstrap'])||session||Date.now()-created>bootstrapMs||!safeEq(body.bootstrap,bootstrap))fail('bootstrap-denied','安装会话无效或已使用，请重新打开安装程序。',403)
       session=random();csrf=random();await initialState();return reply(res,200,{ok:true,session,csrf,state:readState()})
     }
     const methods={'/api/state':'GET','/api/progress':'GET','/api/plan':'POST','/api/execute':'POST','/api/launch':'POST','/api/close':'POST'}
     if(!Object.hasOwn(methods,path)||methods[path]!==req.method)fail('not-found','未知安装操作。',404)
     if(!authenticate(req))fail('session-denied','安装会话无效，请重新打开安装程序。',403)
     touch()
     if(path==='/api/state')return reply(res,200,{ok:true,state:readState()})
     if(path==='/api/progress')return reply(res,200,{ok:true,operation:presentation(),busy})
     if(busy)fail('busy','操作进行中，请等待实际完成。',409)
     // Lock the command gate before asynchronous body reads or backend plans.
     busy=true
     let closing=false
     try{
       const body=await requestJson(req)
       if(path==='/api/plan'){
         invalidate()
         if(mode==='setup'){
           if(!exactKeys(body,['action','root','createShortcut'])||body.action!=='setup'||typeof body.root!=='string'||body.root.length>240||!rootPattern.test(body.root)||typeof body.createShortcut!=='boolean')fail('invalid-plan','请选择有效的本机安装目录。')
         }else if(!exactKeys(body,['action'])||body.action!=='uninstall')fail('invalid-plan','卸载选项不正确；个人资料始终保留。')
         const raw=await adapter.plan({action:mode,root:mode==='setup'?body.root:null})
         const p=normalizedPlan(mode,raw,mode==='setup'?body.createShortcut:false)
         latest={...p,id:random(),expires:Date.now()+planMs}
         state=stateFromPlan(p,raw)
         return reply(res,200,{ok:true,plan:exposedPlan(latest)})
       }
       if(path==='/api/execute'){
         if(!exactKeys(body,['planId','confirmed'])||body.confirmed!==true||!latest||!safeEq(body.planId,latest.id)||Date.now()>latest.expires)fail('confirmation-required','请先检查并明确确认新的安装计划。',409)
         const selected=latest;invalidate()
         if(!selected.canExecute)fail('plan-denied',selected.reason??'本机条件不满足。',409)
         // Read back current physical root, exact selected pointer and free space.
         const raw=await adapter.plan({action:mode,root:mode==='setup'?selected.root:null})
         const fresh=normalizedPlan(mode,raw,selected.createShortcut)
         if(!fresh.canExecute||!planSame(selected,fresh))fail('selection-changed','本机安装选择或空间已变化，请重新检查并确认计划。',409)
         operation={status:'running',stage:null,message:'已开始，请等待操作完成。',progress:null,result:null}
         launchRequested=false;started=performance.now();ended=null;baseline=lastSample=null;overall=overallTracker(mode)
         const attempt=++epoch
         const progress=x=>{
           if(epoch!==attempt||operation.status!=='running'||!x||!Object.hasOwn(stages,x.stage))return
           const measured=Object.hasOwn(x,'completed')||Object.hasOwn(x,'total')
           const sourceElapsed=x.phaseElapsedMs
           if(measured&&(!Object.hasOwn(measurement,x.stage)||!Number.isSafeInteger(x.completed)||!Number.isSafeInteger(x.total)||x.total<=0||x.completed<0||x.completed>x.total||
               sourceElapsed!==undefined&&(!Number.isSafeInteger(sourceElapsed)||sourceElapsed<0)))return
           if(measured&&x.stage!==operation.stage&&operation.stage!==null){
             // The native transport emits an ordinary stage marker before an
             // install/repair/removal phase, or advances within realize-win.
             const ordered=['realize-start','realize-payload','realize-aliases','realize-installed']
             const prior=ordered.indexOf(operation.stage),next=ordered.indexOf(x.stage)
             if(prior<0||next<=prior)return
           }
           if(x.stage!==operation.stage){baseline=lastSample=null;operation={...operation,stage:x.stage,message:stages[x.stage],progress:null}}
           if(!measured){overall.stage(x.stage);return}
           const at=performance.now()
           const reportedTime=sourceElapsed??at
           if(lastSample&&(lastSample.total!==x.total||lastSample.completed>x.completed||lastSample.time>reportedTime||lastSample.sourceClock!==(sourceElapsed!==undefined)))return
           if(lastSample&&lastSample.completed===x.completed)return
           const row={completed:x.completed,total:x.total,time:reportedTime,sourceClock:sourceElapsed!==undefined,observedAt:at,remainingMs:null}
           baseline??=row
           if(row.completed>baseline.completed&&row.time-baseline.time>=1000&&row.completed<row.total){
             const remaining=Math.ceil((row.total-row.completed)*(row.time-baseline.time)/(row.completed-baseline.completed))
             if(Number.isSafeInteger(remaining)&&remaining>0&&remaining<=2*60*60_000)row.remainingMs=remaining
           }
           lastSample=row;operation={...operation,progress:{completed:x.completed,total:x.total}}
           overall.measurement(x.stage,x.completed,x.total)
         }
         // The request returns while the owned child runs. The server remains
         // active and refuses close/idle shutdown until the mutation settles.
         void (async()=>{
           try{
             const result=verifiedResult(mode,await adapter.execute(fresh,progress),fresh)
             overall.confirm(result)
             operation={status:'completed',stage:null,message:mode==='setup'?'安装完成，个人数据已保留。':result.alreadyUninstalled?'当前没有已选运行版本；保留个人数据。':result.runtimeRemoved?'已移除已选运行版本，个人数据已保留。':'已取消所选版本；未确认归属的剩余文件及个人数据保留。',progress:null,result}
             state={...stateFromPlan(fresh,raw),installed:mode==='setup',canUninstall:mode==='setup'}
           }catch(e){operation={status:'failed',stage:operation.stage,message:publicError(e).message,progress:null,result:null,error:publicError(e)}}
           finally{ended=performance.now();busy=false;touch()}
         })()
         return reply(res,202,{ok:true,operation:presentation(),busy})
       }
       if(path==='/api/launch'){
         if(!exactKeys(body,['confirmed'])||body.confirmed!==true||mode!=='setup'||operation.status!=='completed'||!operation.result?.installed||launchRequested)fail('launch-denied','请先完成安装；启动须明确确认。',409)
         launchRequested=true
         try{await adapter.launch();return reply(res,200,{ok:true,result:{requested:true,message:'安装已完成，启动请求已发送。首次启动可能还需要初始化个人插件；请在 PAIR 启动窗口查看实际步骤和已用时间。服务就绪不代表所有功能已就绪。'}})}
         catch(e){launchRequested=false;throw e}
       }
       if(path==='/api/close'){
         if(!exactKeys(body,['confirmed'])||body.confirmed!==true)fail('confirmation-required','请确认关闭安装程序。')
         closing=true;reply(res,200,{ok:true});setImmediate(()=>{busy=false;stopServer()});return
       }
     }finally{
       if(operation.status!=='running'&&!closing)busy=false
       touch()
     }
   }catch(e){
     // Never return raw OS errors/command output; fixed categories only.
     if(!res.headersSent)reply(res,e instanceof UiError?e.status:500,{ok:false,error:publicError(e)})
   }
 }
 const server=createServer({maxHeaderSize:8192,requestTimeout:30000,headersTimeout:10000},(req,res)=>{void handle(req,res)})
 server.keepAliveTimeout=2000;server.maxRequestsPerSocket=256
 // Abort malformed sockets without printing attacker-controlled headers.
 server.on('clientError',(_error,socket)=>socket.destroy())
 const timer=setInterval(()=>{if(!busy&&Date.now()-lastActivity>(session?idleMs:bootstrapMs))stopServer()},1000)
 timer.unref()
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',()=>{server.removeListener('error',fail);ok()})})
 const address=server.address();assert(address.address==='127.0.0.1'&&address.family==='IPv4')
 host='127.0.0.1:'+address.port;origin='http://'+host
 return {url:origin+'/#'+bootstrap,origin,done,close:stopServer,isBusy:()=>busy}
}
function runCarrier({node,carrier,base,command,args=[],onProgress,expectedPrefix}){
 assert(['plan','setup','uninstall'].includes(command),'Unsupported fixed installer backend operation')
 return new Promise((resolve,reject)=>{
   // All dynamic values are just individually validated path/selection arguments.
   const child=spawn(node,[carrier,command,'--base',base,'--diagnostics',...args],{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false})
   let parsed=null,category=null,bad=false,settled=false
   const decode=[new StringDecoder('utf8'),new StringDecoder('utf8')],tails=['','']
   const processLine=line=>{
     if(line.length>65536){bad=true;return}
     try{
       if(line.startsWith(expectedPrefix)){if(parsed!==null){bad=true;return}parsed=JSON.parse(line.slice(expectedPrefix.length));return}
       const stage=/^PAIR_STAGE=([a-z-]+) elapsed-ms=[0-9]+$/.exec(line)
       if(stage&&onProgress&&Object.hasOwn(stages,stage[1])){
         lastCarrierStage=stage[1];lastInstallRank=-1;onProgress({stage:stage[1]})
       }
       const installRatio=/^PAIR_INSTALL_VERIFY_PROGRESS=(payload|aliases|installed):([0-9]{1,10})\/([0-9]{1,10}) elapsed-ms=([0-9]{1,12})$/.exec(line)
       if(command==='setup'&&installRatio&&onProgress){
         const [_,phase,done,total,elapsed]=installRatio,rank=['payload','aliases','installed'].indexOf(phase)
         const target=lastCarrierStage==='realize-start'?'realize-'+phase:lastCarrierStage==='existing-verify-start'&&phase==='installed'?'existing-verify-start':null
         const completed=Number(done),maximum=Number(total),phaseElapsedMs=Number(elapsed)
         if(target&&rank>=lastInstallRank&&maximum>0&&completed<=maximum){
           lastInstallRank=rank;onProgress({stage:target,completed,total:maximum,phaseElapsedMs})
         }
       }
       const phase=/^PAIR_UNINSTALL_STAGE=(verify|remove)$/.exec(line)
       if(command==='uninstall'&&phase&&onProgress&&(lastPhase!=='remove'||phase[1]==='remove')){
         if(lastPhase!==phase[1]){lastPhase=phase[1];onProgress({stage:lastPhase})}
       }
       const ratio=/^PAIR_UNINSTALL_PROGRESS=([0-9]{1,10})\/([0-9]{1,10})$/.exec(line)
       if(command==='uninstall'&&ratio&&onProgress&&lastPhase)onProgress({stage:lastPhase,completed:Number(ratio[1]),total:Number(ratio[2])})
       const diagnostic=/^PAIR_DIAGNOSTIC=([a-z -]+)$/.exec(line)
       if(diagnostic&&Object.hasOwn(errors,diagnostic[1]))category=diagnostic[1]
     }catch{bad=true}
   }
   let lastPhase=null,lastCarrierStage=null,lastInstallRank=-1
   const handle=(b,i)=>{
     tails[i]+=decode[i].write(b)
     // A malformed long line is never allowed to become a return payload.
     if(tails[i].length>131072){tails[i]='';bad=true;return}
     const lines=tails[i].split(/\r?\n/);tails[i]=lines.pop();for(const line of lines)processLine(line)
   }
   child.stdout.on('data',b=>handle(b,0));child.stderr.on('data',b=>handle(b,1))
   // A read-only plan can time out independently. Never kill a mutating
   // install/uninstall child; its existing fixed OS operation bounds apply.
   const timer=command==='plan'?setTimeout(()=>{category='timeout';child.kill()},12*60_000):null
   child.once('error',()=>{if(!settled){settled=true;if(timer)clearTimeout(timer);reject(new UiError('local-runtime-or-policy',errors['local-runtime-or-policy'],500))}})
   child.once('close',(code,signal)=>{
     if(timer)clearTimeout(timer)
     if(settled)return;settled=true
     for(let i=0;i<2;i++)processLine(tails[i]+decode[i].end())
     if(code!==0||signal||bad||!parsed){const k=category??'local-operation-failed';reject(new UiError(k,errors[k],500));return}
     resolve(parsed)
   })
 })
}
function exactLocalFile(file,expected){
 const s=lstatSync(file)
 assert(s.isFile()&&!s.isSymbolicLink()&&realpathSync(file).toLowerCase()===file.toLowerCase(),'Installed file is not physical')
 const b=readFileSync(file);assert(expected&&b.length===expected.length&&hash(b)===hash(expected),'Installed start entry differs from sealed approved carrier')
}
function dispatchCmdStart(target){
 // Only fixed internally validated URL or exact installed Start.bat. No HTTP
 // input can name an executable. Reject CMD metacharacters even for local path.
 assert(process.platform==='win32'&&typeof process.env.SystemRoot==='string')
 const url=/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/#([A-Za-z0-9_-]{43})$/.test(target)
 const file=/^[A-Za-z]:\\[^\r\n\0<&>|^%!"]+\\Start\.bat$/i.test(target)
 assert(url||file,'Only the fixed normal local browser/start entry may dispatch')
 const cmd=join(process.env.SystemRoot,'System32','cmd.exe')
 return new Promise((ok,fail)=>execFile(cmd,['/d','/s','/c','start "" "'+target+'"'],{windowsHide:true,shell:false,windowsVerbatimArguments:true,timeout:10000,maxBuffer:65536},error=>error?fail(new UiError('local-runtime-or-policy',errors['local-runtime-or-policy'],500)):ok()))
}
export function createCarrierAdapter({carrier,base,shortcutDir=null,launchers}){
 const node=process.execPath
 assert(launchers&&Object.hasOwn(launchers,basename(carrier)),'Initial exact approved launcher snapshot required')
 function verifySource(){
   for(const [name,bytes] of Object.entries(launchers))exactLocalFile(join(dirname(carrier),name),bytes)
 }
 function run(command,args,onProgress,expectedPrefix){
   // Refuse changed carrier/module/UI/official node files from the selected
   // source between the initial sealed snapshot and each new backend process.
   verifySource();return runCarrier({node,carrier,base,command,args,onProgress,expectedPrefix})
 }
 const plan=({action,root})=>run('plan',[...(root?['--runtime-root',root]:[]),...(action==='uninstall'?['--uninstall']:[])],null,'PAIR_INSTALL_PLAN=')
 return {plan,execute:(p,onProgress)=>run(p.action==='setup'?'setup':'uninstall',
   [...((shortcutDir)?['--shortcut-dir',shortcutDir]:[]),'--expected-selection',p.selectionStamp??'none',...(p.action==='setup'?['--runtime-root',p.root,'--install-only',...(!p.createShortcut?['--no-shortcut']:[])]:['--confirm'])],
   onProgress,p.action==='setup'?'PAIR_INSTALL_RESULT=':'PAIR_UNINSTALL_RESULT='),
   launch:async()=>{
     verifySource()
     for(const name of ['Start.bat','node.exe','pair-carrier.mjs','carrier.json'])exactLocalFile(join(base,name),launchers[name])
     await dispatchCmdStart(join(base,'Start.bat'))
   }}
}

export async function runLocalInstaller({carrier,base,initialRoot,shortcutDir,mode,launchers}){
 assert(process.platform==='win32'&&launchers['pair-install-ui.html']&&launchers['pair-install-web.mjs'])
 const server=await createLocalSetupServer({mode,html:launchers['pair-install-ui.html'].toString('utf8'),adapter:createCarrierAdapter({carrier,base,shortcutDir,launchers}),initialRoot})
 const interrupt=()=>{if(!server.close())console.log('安装操作尚未完成，请等待正常结束；未强制终止正在安装的进程。')}
 process.on('SIGINT',interrupt)
 try{
   try{await dispatchCmdStart(server.url)}
   catch(e){server.close();await server.done;throw e}
   console.log('已请求打开本机 PAIR 安装页面；操作完成后可在页面关闭。')
   await server.done
 }finally{process.removeListener('SIGINT',interrupt);server.close()}
}
