/** Synthetic local HTTP/adapter contract tests, not Windows installer acceptance. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {request} from 'node:http'
import {readFileSync,mkdtempSync,writeFileSync,rmSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {createLocalSetupServer,createCarrierAdapter} from '../distribution/windows/pair-install-web.mjs'
const html=readFileSync(new URL('../distribution/windows/pair-install-ui.html',import.meta.url),'utf8')
const root='D:\\PAIR',profile='C:\\Users\\Test\\AppData\\Local\\PAIR\\data'
function rawPlan({root:loc=root,capacity=true,selectionStamp=null,installed=false,canUninstall=false}={}){
 return {root:loc,profile,version:'f3c287e',installed,selectionStamp,changedRecommended:false,canUninstall,
 capacity:{enough:capacity,volumes:[{volume:'D:\\',available:capacity?10000000:0,estimatedRequired:1000000}]}}
}
function fixtures(t,{mode='setup',plan=rawPlan(),execute=null,launch=null,idleMs,bootstrapMs,planMs,initialProgress=true}={}){
 const trace={plans:[],executes:[],launches:0}
 let current=plan,complete
 const deferred=new Promise(ok=>{complete=ok})
 const adapter={
   plan:async a=>{trace.plans.push(a);return {...current,root:a.root??current.root}},
   execute:async(p,progress)=>{trace.executes.push(p);if(initialProgress)progress({stage:'verify',completed:1,total:2});return execute?execute(p,progress):await deferred},
   launch:async()=>{trace.launches++;if(launch)await launch()}
 }
 return createLocalSetupServer({mode,html,adapter,idleMs,bootstrapMs,planMs}).then(s=>{
   t.after(()=>{complete({installed:true,version:'f3c287e',shortcutCreated:true});s.close()})
   const u=new URL(s.url);const b=u.hash.slice(1);let session
   function call(path,{method='GET',body,origin=s.origin,host=u.host,includeAuth=true,headers={}}={}){
     return new Promise((resolve,reject)=>{
       const data=body===undefined?null:JSON.stringify(body)
       const hdr={Host:host,...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{}),...(data?{'Content-Length':Buffer.byteLength(data)}:{}),...(includeAuth&&session?{'X-PAIR-Session':session.session,'X-PAIR-CSRF':session.csrf}:{}),...headers}
       const req=request(s.origin+path,{method,headers:hdr},res=>{let b='';res.setEncoding('utf8');res.on('data',v=>b+=v);res.on('end',()=>{let j;try{j=JSON.parse(b)}catch{}resolve({status:res.statusCode,headers:res.headers,body:b,json:j})})})
       req.on('error',reject);if(data)req.write(data);req.end()
     })
   }
   const post=(path,body,options={})=>call(path,{method:'POST',body,...options})
   const boot=async()=>{const r=await post('/api/bootstrap',{bootstrap:b},{includeAuth:false});assert.equal(r.status,200);session=r.json;return r.json}
   const planFor=async()=>{const r=await post('/api/plan',mode==='setup'?{action:'setup',root,createShortcut:true}:{action:'uninstall'});assert.equal(r.status,200);return r.json.plan}
   return {s,trace,call,post,boot,planFor,complete,setPlan:p=>{current=p},bootstrap:b}
 })
}
async function poll(f,expect){
 for(let i=0;i<50;i++){const r=await f.call('/api/progress');if(r.json?.operation.status===expect)return r.json.operation;await delay(20)}
 assert.fail('operation state did not settle')
}
test('real local HTTP listener, static CSP/no token, reject hostile Host/origin/auth and bootstrap replay',async t=>{
 const f=await fixtures(t);assert.match(f.s.origin,/^http:\/\/127\.0\.0\.1:\d+$/)
 const page=await f.call('/',{includeAuth:false});assert.equal(page.status,200)
 assert.match(page.headers['content-security-policy'],/default-src 'none'; script-src 'sha256-/)
 assert.match(page.headers['content-security-policy'],/frame-ancestors 'none'/)
 assert(!page.headers['access-control-allow-origin']);assert.equal(page.headers['cache-control'],'no-store');assert(!page.body.includes(f.bootstrap))
 assert.equal((await f.call('/',{host:'attacker.example'})).status,403)
 assert.equal((await f.post('/api/bootstrap',{bootstrap:f.bootstrap},{origin:'https://example.test'})).status,403)
 assert.equal((await f.post('/api/bootstrap',{bootstrap:'bad'})).status,403)
 assert.equal((await f.call('/api/state')).status,403);assert.equal(f.trace.plans.length,0)
 await f.boot();assert.equal(f.trace.plans.length,1)
 assert.equal((await f.post('/api/bootstrap',{bootstrap:f.bootstrap})).status,403)
 assert.equal((await f.post('/api/execute',{planId:'x',confirmed:true},{headers:{'X-PAIR-CSRF':'x'}})).status,403)
 assert.equal((await f.post('/api/plan',{action:'setup',root,createShortcut:true},{origin:'https://evil.example'})).status,403)
 assert.equal((await f.post('/api/evil',{command:'anything'})).status,404)
 assert.equal(f.trace.executes.length,0)
 assert.equal((await f.post('/api/close',{confirmed:true})).status,200);await f.s.done
})
test('strict body schema/path, confirmation, stale and consumed plans never mutate',async t=>{
 const f=await fixtures(t);await f.boot()
 assert.equal((await f.post('/api/plan',{action:'setup',root:'\\\\evil\\share',createShortcut:true})).status,400)
 assert.equal((await f.post('/api/plan',{action:'setup',root,createShortcut:true,base:'C:\\other'})).status,400)
 assert.equal((await f.post('/api/plan',{action:'setup',root:'D:\\PAIR:bad',createShortcut:true})).status,400)
 const p=await f.planFor()
 assert.equal((await f.post('/api/execute',{planId:p.id,confirmed:'yes'})).status,409)
 f.setPlan(rawPlan({selectionStamp:'a'.repeat(64),installed:true}))
 assert.equal((await f.post('/api/execute',{planId:p.id,confirmed:true})).status,409)
 assert.equal((await f.post('/api/execute',{planId:p.id,confirmed:true})).status,409)
 const p2=await f.planFor();assert.equal(p2.canExecute,true)
 f.setPlan(rawPlan({selectionStamp:'a'.repeat(64),installed:true,capacity:false}))
 assert.equal((await f.post('/api/execute',{planId:p2.id,confirmed:true})).status,409)
 const p3=await f.planFor();assert.equal(p3.canExecute,false)
 assert.equal((await f.post('/api/execute',{planId:p3.id,confirmed:true})).status,409)
 assert.equal(f.trace.executes.length,0)
})
test('one actual synthetic operation, busy close/duplicate protection, result receipt and explicit launch',async t=>{
 const f=await fixtures(t);await f.boot();const plan=await f.planFor()
 const r=await f.post('/api/execute',{planId:plan.id,confirmed:true});assert.equal(r.status,202);assert.equal(f.trace.executes.length,1)
 const running=await poll(f,'running');assert.deepEqual(running.progress,{completed:1,total:2})
 assert.equal((await f.post('/api/close',{confirmed:true})).status,409)
 assert.equal((await f.post('/api/launch',{confirmed:true})).status,409)
 assert.equal((await f.post('/api/execute',{planId:plan.id,confirmed:true})).status,409)
 f.complete({installed:true,version:'f3c287e',shortcutCreated:false});const done=await poll(f,'completed')
 assert.equal(done.result.installed,true);assert(done.result.warning);assert.equal(f.trace.executes.length,1)
 assert.equal((await f.post('/api/execute',{planId:plan.id,confirmed:true})).status,409)
 const launched=await f.post('/api/launch',{confirmed:true});assert.equal(launched.status,200);assert.equal(f.trace.launches,1)
 assert.equal(launched.json.result.requested,true);assert.match(launched.json.result.message,/启动请求已发送.*首次启动.*步骤和已用时间.*服务就绪不代表所有功能已就绪/)
 assert(!Object.hasOwn(launched.json.result,'ready'))
 assert.equal((await f.post('/api/launch',{confirmed:true})).status,409)
 assert.equal((await f.post('/api/close',{confirmed:false})).status,400)
 assert.equal((await f.post('/api/close',{confirmed:true})).status,200);await f.s.done
})
test('uninstall fixed action and preserves profile, no remove-profile or launch',async t=>{
 const f=await fixtures(t,{mode:'uninstall',plan:rawPlan({installed:true,canUninstall:true,selectionStamp:'b'.repeat(64)})})
 await f.boot();assert.equal((await f.post('/api/plan',{action:'uninstall',removeProfile:true})).status,400)
 const p=await f.planFor();assert.equal(p.profilePath,profile);assert.equal(p.canExecute,true);assert.equal((await f.post('/api/execute',{planId:p.id,confirmed:true})).status,202)
 f.complete({uninstalled:true,alreadyUninstalled:false,retainedProfile:true,retainedOldVersions:true,runtimeRemoved:true,retainedRuntimeEntries:0,retainedStableFiles:[],skippedStableFiles:[],shortcutRemoved:true})
 const done=await poll(f,'completed');assert.equal(done.result.retainedProfile,true)
 assert.equal((await f.post('/api/launch',{confirmed:true})).status,409)
})
test('incomplete receipt cannot be reported successful; expired plan has no operation',async t=>{
 const f=await fixtures(t,{planMs:20});await f.boot();const p=await f.planFor();await delay(30)
 assert.equal((await f.post('/api/execute',{planId:p.id,confirmed:true})).status,409)
 assert.equal(f.trace.executes.length,0)
 const fresh=await f.planFor();assert.equal((await f.post('/api/execute',{planId:fresh.id,confirmed:true})).status,202);f.complete({installed:true})
 const failed=await poll(f,'failed');assert.equal(failed.result,null);assert.equal((await f.post('/api/launch',{confirmed:true})).status,409)
})
test('idle closes only the ephemeral server after expiry',async t=>{
 const f=await fixtures(t,{idleMs:30});await f.boot()
 await f.s.done;assert.equal(f.trace.executes.length,0)
})
test('actual synthetic Node subprocess uses only fixed plan/setup/uninstall argv and real close/receipt',async t=>{
 const dir=realpathSync(mkdtempSync(join(tmpdir(),'pair-web-child-')));t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const carrier=join(dir,'fixture.mjs'),planfile=join(dir,'argv-plan.json'),setupfile=join(dir,'argv-setup.json'),unfile=join(dir,'argv-uninstall.json')
 // This is intentionally a synthetic child; it records only fixed test argv.
 writeFileSync(carrier,`import {writeFileSync} from 'node:fs';const [command,...args]=process.argv.slice(2);
 const modes=${JSON.stringify({plan:planfile,setup:setupfile,uninstall:unfile})};writeFileSync(modes[command],JSON.stringify(args));
 if(command==='plan'){console.log('PAIR_INSTALL_PLAN='+JSON.stringify(${JSON.stringify(rawPlan())}));}
 if(command==='setup'){console.log('UNTRUSTED raw child text: local-only secret');console.log('PAIR_STAGE=verify-start elapsed-ms=2');console.log('PAIR_INSTALL_RESULT='+JSON.stringify({installed:true,version:'f3c287e',shortcutCreated:false}));}
 if(command==='uninstall'){console.log('PAIR_UNINSTALL_STAGE=verify');console.log('PAIR_UNINSTALL_PROGRESS=1/2');console.log('PAIR_UNINSTALL_RESULT='+JSON.stringify({uninstalled:true,retainedProfile:true,retainedOldVersions:true}));}
 `)
 const a=createCarrierAdapter({carrier,base:'C:\\Users\\Test\\AppData\\Local\\PAIR',launchers:{'fixture.mjs':readFileSync(carrier)}})
 const result=await a.plan({action:'setup',root})
 assert.deepEqual(result,rawPlan())
 assert.deepEqual(JSON.parse(readFileSync(planfile)),['--base','C:\\Users\\Test\\AppData\\Local\\PAIR','--diagnostics','--runtime-root',root])
 const stages=[]
 const installed=await a.execute({action:'setup',selectionStamp:null,root,createShortcut:false},event=>stages.push(event))
 assert.equal(installed.installed,true);assert.deepEqual(stages,[{stage:'verify-start'}])
 assert.deepEqual(JSON.parse(readFileSync(setupfile)),['--base','C:\\Users\\Test\\AppData\\Local\\PAIR','--diagnostics','--expected-selection','none','--runtime-root',root,'--install-only','--no-shortcut'])
 const unstages=[]
 const removed=await a.execute({action:'uninstall',selectionStamp:'a'.repeat(64)},event=>unstages.push(event))
 assert(removed.uninstalled&&removed.retainedProfile);assert.deepEqual(JSON.parse(readFileSync(unfile)),['--base','C:\\Users\\Test\\AppData\\Local\\PAIR','--diagnostics','--expected-selection','a'.repeat(64),'--confirm'])
 assert.deepEqual(unstages,[{stage:'verify'},{stage:'verify',completed:1,total:2}])
 writeFileSync(carrier,"console.log('PAIR_INSTALL_RESULT={\"installed\":true,\"version\":\"f3c287e\",\"shortcutCreated\":true}'); console.error('PAIR_DIAGNOSTIC=local-runtime-or-policy'); process.exitCode=1")
 await assert.rejects(async()=>a.execute({action:'setup',selectionStamp:null,root,createShortcut:true},()=>{}),/Installed start entry differs/)
 const b=createCarrierAdapter({carrier,base:'C:\\Users\\Test\\AppData\\Local\\PAIR',launchers:{'fixture.mjs':readFileSync(carrier)}})
 await assert.rejects(b.execute({action:'setup',selectionStamp:null,root,createShortcut:true},()=>{}),e=>e.code==='local-runtime-or-policy')
})
test('matching residual-only uninstall is distinct from a removed runtime; preserved entries reported honestly',async t=>{
 const f=await fixtures(t,{mode:'uninstall',plan:rawPlan({installed:false,canUninstall:true}),initialProgress:false})
 await f.boot();const p=await f.planFor();assert.equal(p.canExecute,true)
 await f.post('/api/execute',{planId:p.id,confirmed:true})
 f.complete({uninstalled:true,alreadyUninstalled:true,retainedProfile:true,retainedOldVersions:true,runtimeRemoved:false,retainedRuntimeEntries:0,retainedStableFiles:['node.exe'],skippedStableFiles:[],shortcutRemoved:false})
 const done=await poll(f,'completed');assert.equal(done.result.alreadyUninstalled,true);assert.equal(done.result.runtimeRemoved,false);assert.equal(done.overall.total,null);assert.equal(done.overall.confirmed,true);assert.equal(done.overall.label,'已确认残留工具检查');assert.deepEqual(done.result.retainedStableFiles,['node.exe']);assert(done.result.warning);assert.match(done.message,/没有已选/)
})

test('measured install phases, ETA, malformed/stale records, repair fallback and terminal receipts remain honest',async t=>{
 let emit
 const f=await fixtures(t,{execute:(_plan,p)=>{emit=p;return new Promise(ok=>{f.finish=ok})}})
 await f.boot();const plan=await f.planFor();assert.equal((await f.post('/api/execute',{planId:plan.id,confirmed:true})).status,202)
 const op=async()=>(await f.call('/api/progress')).json.operation
 emit({stage:'existing-verify-start'})
 emit({stage:'existing-verify-start',completed:10,total:100,phaseElapsedMs:1000})
 emit({stage:'existing-verify-start',completed:20,total:100,phaseElapsedMs:3000})
 let o=await op();assert.deepEqual(o.progress,{completed:20,total:100});assert.equal(o.phaseRemainingMs,16000);assert(Number.isInteger(o.elapsedMs)&&o.elapsedMs>=0)
 for(const bad of [
   {stage:'existing-verify-start',completed:101,total:100,phaseElapsedMs:4000},
   {stage:'existing-verify-start',completed:19,total:100,phaseElapsedMs:4000},
   {stage:'existing-verify-start',completed:21,total:101,phaseElapsedMs:4000},
   {stage:'existing-verify-start',completed:21,total:100,phaseElapsedMs:2999},
   {stage:'existing-verify-start',completed:21,total:100,phaseElapsedMs:-1},
   {stage:'realize-installed',completed:1,total:9,phaseElapsedMs:1000}
 ]){emit(bad);assert.deepEqual((await op()).progress,{completed:20,total:100})}
 emit({stage:'existing-verify-rejected'})
 emit({stage:'extract-start'});o=await op();assert.equal(o.progress,null);assert.equal(o.phaseRemainingMs,null);assert.equal(o.stepLabel,null)
 emit({stage:'realize-start'});emit({stage:'realize-payload',completed:10,total:200,phaseElapsedMs:1000});o=await op();assert.equal(o.stepLabel,'组件校验 1/3');assert.equal(o.unit,'文件');assert.equal(o.phaseRemainingMs,null)
 emit({stage:'realize-payload',completed:30,total:200,phaseElapsedMs:3000});assert.equal((await op()).phaseRemainingMs,17000)
 emit({stage:'realize-aliases',completed:1,total:20,phaseElapsedMs:10});o=await op();assert.equal(o.stepLabel,'组件校验 2/3');assert.equal(o.phaseRemainingMs,null)
 emit({stage:'realize-payload',completed:200,total:200,phaseElapsedMs:4000});assert.equal((await op()).stage,'realize-aliases')
 emit({stage:'realize-installed',completed:220,total:220,phaseElapsedMs:1000});o=await op();assert.equal(o.status,'running');assert.deepEqual(o.progress,{completed:220,total:220});assert.equal(o.phaseRemainingMs,null)
 emit({stage:'shortcut-start'});o=await op();assert.equal(o.progress,null);assert.equal(o.stepLabel,null);assert.equal(o.status,'running')
 f.finish({installed:true,version:'f3c287e',shortcutCreated:true})
 const done=await poll(f,'completed');assert.equal(done.result.installed,true);assert.equal(done.progress,null);assert(done.elapsedMs>=0)
 emit({stage:'realize-installed',completed:1,total:2,phaseElapsedMs:3000});assert.equal((await op()).status,'completed')
})

test('measured official child protocol routes setup subphases without swallowing fake or regressing records',async t=>{
 const dir=realpathSync(mkdtempSync(join(tmpdir(),'pair-progress-protocol-')));t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const carrier=join(dir,'fixture.mjs')
 const lines=[
  'PAIR_STAGE=existing-verify-start elapsed-ms=2','PAIR_INSTALL_VERIFY_PROGRESS=installed:1/10 elapsed-ms=4',
  'PAIR_STAGE=existing-verify-rejected elapsed-ms=5','PAIR_INSTALL_VERIFY_PROGRESS=installed:2/10 elapsed-ms=6',
  'PAIR_STAGE=realize-start elapsed-ms=7','PAIR_INSTALL_VERIFY_PROGRESS=payload:1/3 elapsed-ms=1',
  'PAIR_INSTALL_VERIFY_PROGRESS=payload:99/3 elapsed-ms=7','PAIR_INSTALL_VERIFY_PROGRESS=aliases:1/2 elapsed-ms=5',
  'PAIR_INSTALL_VERIFY_PROGRESS=payload:3/3 elapsed-ms=8','PAIR_INSTALL_VERIFY_PROGRESS=installed:5/5 elapsed-ms=12',
  'PAIR_STAGE=verify-start elapsed-ms=13','PAIR_INSTALL_VERIFY_PROGRESS=installed:5/5 elapsed-ms=14'
 ]
 writeFileSync(carrier,'for(const line of '+JSON.stringify(lines)+') console.log(line); console.log("PAIR_INSTALL_RESULT="+JSON.stringify({installed:true,version:"f3c287e",shortcutCreated:false}));')
 const a=createCarrierAdapter({carrier,base:'C:\\Users\\Test\\AppData\\Local\\PAIR',launchers:{'fixture.mjs':readFileSync(carrier)}}),events=[]
 await a.execute({action:'setup',selectionStamp:null,root,createShortcut:false},x=>events.push(x))
 assert.deepEqual(events,[{stage:'existing-verify-start'},{stage:'existing-verify-start',completed:1,total:10,phaseElapsedMs:4},{stage:'existing-verify-rejected'},{stage:'realize-start'},
 {stage:'realize-payload',completed:1,total:3,phaseElapsedMs:1},{stage:'realize-aliases',completed:1,total:2,phaseElapsedMs:5},
 {stage:'realize-installed',completed:5,total:5,phaseElapsedMs:12},{stage:'verify-start'}])
})

test('installer embeds exact current product artwork and only the bundled data tab icon',()=>{
 const embedded=/<img class="brand" src="data:image\/png;base64,([^"]+)"/.exec(html)[1]
 const icon=/favicon.href='data:image\/png;base64,([^']+)'/.exec(html)[1]
 assert.deepEqual(Buffer.from(embedded,'base64'),readFileSync(new URL('../plugins/brand/assets/app-512.png',import.meta.url)))
 assert.deepEqual(Buffer.from(icon,'base64'),readFileSync(new URL('../plugins/brand/assets/tab-light.png',import.meta.url)))
 assert(!/<link\b/i.test(html))
})


test('overall milestones distinguish fresh, reuse and repair; only receipt completion confirms the last step',async t=>{
 const common=['install-lock','launcher-snapshot-done','snapshot-verified','manifest-verified']
 const tail=['verify-done','pointer-selected','cleanup-done']
 for(const [kind,total,route,steps] of [
   ['fresh',10,['candidate-mkdir'],['extract-done','realize-done']],
   ['reuse',9,['existing-verify-start','existing-verify-done'],[]],
   ['repair',11,['existing-verify-start','existing-verify-rejected','candidate-mkdir'],['extract-done','realize-done']],
   ['failed repair',11,['existing-verify-start','existing-verify-rejected','candidate-mkdir'],['extract-done','realize-done']]
 ])await t.test(kind,async t=>{
   let emit,finish
   const f=await fixtures(t,{initialProgress:false,execute:(_,progress)=>{emit=progress;return new Promise(ok=>{finish=ok})}})
   await f.boot();const plan=await f.planFor();await f.post('/api/execute',{planId:plan.id,confirmed:true})
   const current=async()=>(await f.call('/api/progress')).json.operation.overall
   assert.equal((await current()).total,null)
   emit({stage:'snapshot-verified'});assert.equal((await current()).completed,0)
   for(const stage of common)emit({stage})
   assert.equal((await current()).completed,4);assert.equal((await current()).total,null)
   if(kind!=='fresh'){
     emit({stage:route[0]});assert.equal((await current()).total,null);assert.match((await current()).label,/正在评估/)
   }
   for(const stage of route)emit({stage})
   assert.equal((await current()).total,total);assert.equal((await current()).completed,kind==='fresh'?4:5)
   if(kind.includes('repair'))assert.match((await current()).label,/未通过，转新目录修复/)
   for(const stage of [...steps,...tail])emit({stage})
   emit({stage:'cleanup-done'});emit({stage:'install-done'})
   assert.equal((await current()).completed,total-1);assert.equal((await current()).confirmed,false)
   finish(kind==='failed repair'?{installed:true}:{installed:true,version:'f3c287e',shortcutCreated:false})
   const done=await poll(f,kind==='failed repair'?'failed':'completed')
   assert.equal(done.overall.confirmed,kind!=='failed repair')
   assert.equal(done.overall.completed,kind==='failed repair'?total-1:total)
 })
})

test('overall uninstall counts completed processing not outcomes, final receipt remains mandatory',async t=>{
 let emit,finish
 const f=await fixtures(t,{mode:'uninstall',initialProgress:false,plan:rawPlan({installed:true,canUninstall:true,selectionStamp:'b'.repeat(64)}),
   execute:(_,progress)=>{emit=progress;return new Promise(ok=>{finish=ok})}})
 await f.boot();const plan=await f.planFor();await f.post('/api/execute',{planId:plan.id,confirmed:true})
 const current=async()=>(await f.call('/api/progress')).json.operation.overall
 assert.equal((await current()).total,null)
 emit({stage:'verify'});emit({stage:'verify',completed:1,total:2})
 assert.equal((await current()).total,3);assert.equal((await current()).completed,0)
 emit({stage:'verify',completed:2,total:2});assert.equal((await current()).completed,0)
 emit({stage:'remove'});assert.equal((await current()).completed,1);emit({stage:'remove'});assert.equal((await current()).completed,1);emit({stage:'remove',completed:8,total:10});assert.equal((await current()).completed,1)
 emit({stage:'remove',completed:11,total:10});assert.equal((await current()).completed,1)
 emit({stage:'remove',completed:10,total:10});assert.equal((await current()).completed,2);assert.equal((await current()).confirmed,false)
 finish({uninstalled:true,alreadyUninstalled:false,retainedProfile:true,retainedOldVersions:true,runtimeRemoved:true,retainedRuntimeEntries:0,retainedStableFiles:[],skippedStableFiles:[],shortcutRemoved:true})
 const done=await poll(f,'completed');assert.equal(done.overall.completed,3);assert.equal(done.overall.confirmed,true)
})


test('uninstall full item count is not a confirmed verification before native removal starts',async t=>{
 let emit,failVerification
 const f=await fixtures(t,{mode:'uninstall',initialProgress:false,plan:rawPlan({installed:true,canUninstall:true,selectionStamp:'b'.repeat(64)}),
   execute:(_,progress)=>{emit=progress;return new Promise((_,reject)=>{failVerification=reject})}})
 await f.boot();const plan=await f.planFor();await f.post('/api/execute',{planId:plan.id,confirmed:true})
 emit({stage:'verify'});emit({stage:'verify',completed:2,total:2})
 const pending=await poll(f,'running')
 assert.deepEqual(pending.progress,{completed:2,total:2});assert.equal(pending.overall.completed,0);assert.equal(pending.overall.confirmed,false)
 failVerification(new Error('Pinned manifest verification failed'))
 const failed=await poll(f,'failed')
 assert.equal(failed.overall.completed,0);assert.equal(failed.overall.confirmed,false);assert.equal(failed.result,null)
 // Even a late removal marker must not change a failed receipt.
 emit({stage:'remove'})
 assert.equal((await f.call('/api/progress')).json.operation.overall.completed,0)
})
