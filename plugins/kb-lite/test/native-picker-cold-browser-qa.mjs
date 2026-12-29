// Independent physical plugin, actual native host restart; only a disposable
// profile already created by the native distinct-258 browser journey.
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES')throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const lab=await realpath(fileURLToPath(new URL('../.lab/',import.meta.url))),job=await realpath(process.argv[2]||'')
if(dirname(job)!==lab||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const proof=JSON.parse(await readFile(join(job,'before-reopen-exit-receipt.json'),'utf8'))
assert.equal(proof.requestedStop,true);assert.equal(proof.code,0);assert.equal(proof.signal,null)
const prior=JSON.parse(await readFile(join(job,'browser-proof/unified-distinct-258-result.json'),'utf8')),info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'))
assert.equal(info.job,job);assert.equal(new URL(info.url).origin,info.origin);assert.equal(new URL(info.origin).hostname,'127.0.0.1');assert(prior.checks.some(x=>x.includes('scoped revocation')))
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const p=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US',colorScheme:'dark',reducedMotion:'reduce',serviceWorkers:'block'});p.setDefaultTimeout(22000)
const errors=[],net=new Set(),routes=[],path=r=>new URL(r.url()).pathname,main=p.locator('[data-conversation-variant="main"][data-conversation-session]').first(),b=(n,r=p)=>r.getByRole('button',{name:n,exact:true})
try{
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:','about:'].includes(u.protocol))return r.continue();net.add(u.hostname);return r.abort()})
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{routes.push(path(r))})
 await p.goto(info.url);await main.waitFor();await p.waitForFunction(()=>[document.documentElement,document.body].some(e=>getComputedStyle(e).colorScheme==='dark'));const session=await main.getAttribute('data-conversation-session')
 await b('选择知识库').waitFor();await b('选择知识库').click();const picker=p.getByRole('dialog',{name:'本次对话使用的知识库'});await picker.getByRole('radio',{name:prior.fixtureTitle,exact:true}).waitFor()
 assert.equal(await picker.getByRole('radio',{checked:true}).count(),0);assert(!await b('应用到本次对话',picker).isEnabled())
 assert.equal(await picker.evaluate(e=>getComputedStyle(e).animationName),'none');assert.equal(await picker.evaluate(e=>getComputedStyle(e).colorScheme),'dark');assert.equal(routes.filter(x=>x.endsWith('/authority/task/select')).length,0)
 await picker.getByRole('radio',{name:prior.fixtureTitle,exact:true}).check();await picker.getByRole('tab',{name:'选择文档'}).click();const q=picker.getByRole('searchbox',{name:'搜索文档或版本'});await q.fill('Spec-258.md');const check=picker.getByRole('checkbox',{name:/Spec-258.md/});await check.check();await p.screenshot({path:join(job,'browser-proof/picker-cold-dark.png')})
 assert.equal(routes.filter(x=>x.endsWith('/authority/task/select')||x.endsWith('/evidence/open')).length,0)
 const answer=p.waitForResponse(r=>path(r).endsWith('/authority/task/select'));await b('应用到本次对话',picker).click();const res=await answer,body=await res.json();assert.equal(res.status(),200);assert.equal(body.boundSessionId,session);assert.deepEqual(body.effectiveDocVersions,[{docId:prior.docId,versionId:prior.versionId}])
 await picker.waitFor({state:'hidden'});await p.locator('button.pairKbChatSeat').filter({hasText:prior.fixtureTitle}).waitFor()
 await p.getByRole('button',{name:'移除本次知识库引用',exact:true}).click();const removal=p.getByRole('dialog',{name:'移除本次知识库引用'});const revoke=p.waitForResponse(r=>path(r).endsWith('/authority/task/select'));await b('移除本次引用',removal).click();assert.equal((await(await revoke).json()).scope,null);await b('选择知识库').waitFor()
 assert.deepEqual(errors,[]);assert.deepEqual([...net],[]);assert.equal(routes.filter(x=>x.endsWith('/session/prompt')).length,0);await writeFile(join(job,'browser-proof/picker-cold-dark-receipt.json'),JSON.stringify({coldProcess:true,priorNormalExit:true,actualDarkHost:true,reducedMotion:true,noInheritedGrant:true,retainedLibrary:true,exactColdVersion:true,explicitRevoke:true,cloudOrModelCalls:0,errors},null,2),{mode:0o600});console.log('PASS exact packed native cold reopen, real theme / reduced motion, no inherited authority and same selected immutable version')
}catch(e){console.error('FAIL',String(e.message).replace(/https?:\/\/\S+/g,'[local]').slice(0,1200));await p.screenshot({path:join(job,'browser-proof/picker-cold-dark-failure.png')});process.exitCode=1}
finally{await browser.close()}

