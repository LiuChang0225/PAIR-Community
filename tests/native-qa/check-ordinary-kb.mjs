import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {mkdir,writeFile,lstat,readFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {createConnection} from 'node:net'
const [work,source,out,tmp]=process.argv.slice(2)
assert(work&&source&&out&&tmp)
for(const f of ['profile','workspace','workspaces','chat-smoke-home'])assert(!existsSync(join(work,f)),f+' must be fresh')
await mkdir(out,{mode:0o700})
const home=join(out,'home');await mkdir(home,{mode:0o700})
const {chromium}=createRequire(import.meta.url)(join(work,'upstream/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright'))
const log=[];let origin,url
let browser,ended,result
const scrub=t=>t.replace(/([?&]token=)[^\s&"'<>]+/gi,'$1[redacted]')
const env={HOME:home,USERPROFILE:home,PATH:dirname(process.execPath)+':/usr/bin:/bin:/usr/sbin:/sbin',TMPDIR:tmp,DSH_TELEMETRY_DISABLED:'1',PYTHONDONTWRITEBYTECODE:'1',LANG:'en_US.UTF-8'}
const child=spawn(process.execPath,[join(source,'scripts/pair-web.mjs'),'start','--work',work,'--kb-lite'],{cwd:source,env,stdio:['ignore','pipe','pipe']})
ended=once(child,'exit')
let text=''
for(const s of [child.stdout,child.stderr])s.on('data',b=>{text=(text+b).slice(-1000000);const found=text.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0];if(found){url=found;origin=new URL(url).origin}})
try{
 for(let i=0;!url&&i<1500;i++){assert(child.exitCode===null,'Host exited while waiting for ordinary KB entry');await sleep(100)}
 assert(url,'ordinary entry not ready')
 browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-background-networking','--disable-sync']})
 const ctx=await browser.newContext({viewport:{width:1280,height:860},locale:'zh-CN',serviceWorkers:'block'})
 const outside=[],errors=[],promptRequests=[]
 await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||['blob:','data:'].includes(u.protocol))return route.continue();outside.push(u.hostname);return route.abort()})
 const page=await ctx.newPage()
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(new URL(r.url()).pathname==='/api/session/prompt')promptRequests.push(1)})
 page.setDefaultTimeout(24000)
 await page.goto(url,{waitUntil:'domcontentloaded'})
 await page.getByRole('button',{name:/研发技能|Engineering skills/}).first().waitFor()
 await page.screenshot({path:join(out,'ordinary-initial.png'),animations:'disabled'})
 const main=page.locator('[data-conversation-variant="main"]').first()
 const editor=main.locator('[contenteditable=true][role=textbox]').first()
 await editor.waitFor()
 await page.getByRole('button',{name:/设置对话模型|Set up a model/i}).first().waitFor()
 const unready='PAIR QA: 仅保留本地草稿'
 await editor.fill(unready)
 const send=main.getByRole('button',{name:/^发送消息$|^Send message$/i}).first();await send.waitFor()
 assert(await send.isDisabled(),'unconfigured model must disable native send')
 await editor.press('Enter');await sleep(600)
 assert((await editor.innerText()).includes(unready),'native Enter lost the draft')
 assert.equal(promptRequests.length,0,'unconfigured model must not prompt Host')
 await page.screenshot({path:join(out,'unready-main.png'),animations:'disabled'})

 const nav=page.locator('button.pairKbLiteFooter');await nav.waitFor()
 await nav.click()
 const target=page.getByRole('button',{name:/创建第一个知识库|在当前会话启用知识库|在此工作区管理知识库/}).first()
 await target.waitFor()
 await page.screenshot({path:join(out,'ordinary-kb.png'),animations:'disabled'})
 await page.setViewportSize({width:430,height:830})
 await page.emulateMedia({colorScheme:'dark'})
 await page.waitForFunction(()=>document.body.hasAttribute('data-ds-dark-theme'))
 await target.waitFor();await sleep(400)
 const width=await page.evaluate(()=>({inner:innerWidth,scroll:document.documentElement.scrollWidth}))
 assert(width.scroll<=width.inner+1,'ordinary KB shell must fit narrow viewport')
 await page.screenshot({path:join(out,'ordinary-kb-430-dark.png'),animations:'disabled'})

 assert.deepEqual(outside,[]);assert.deepEqual(errors,[])
 result={actualOrdinaryStart:true,officialKbLiteFlag:true,footerVisible:true,opensNativeLibrary:true,unreadyNativeDraftPreserved:true,unreadyHostPromptRequests:0,compactDarkWidth:width,realModelCalls:0}
} catch(e){console.error(scrub(e.message));process.exitCode=1}
finally{
 if(browser)await browser.close()
 if(child.exitCode===null)child.kill('SIGTERM')
 const [code,signal]=await Promise.race([ended,sleep(20000,[null,'timeout'],{ref:false})])
 const portClosed=origin?await new Promise(resolve=>{const s=createConnection({host:'127.0.0.1',port:Number(new URL(origin).port)});s.setTimeout(2000);s.once('error',e=>{s.destroy();resolve(e.code==='ECONNREFUSED')});s.once('connect',()=>{s.destroy();resolve(false)});s.once('timeout',()=>{s.destroy();resolve(false)})}):false
 await writeFile(join(out,'host.log'),scrub(text),{mode:0o600})
 await writeFile(join(out,'ordinary-receipt.json'),JSON.stringify({result:result??null,normalStop:code===0&&signal===null,portClosed},null,2),{mode:0o600})
 if(!result||code!==0||signal!==null||!portClosed)process.exitCode=1
 console.log(JSON.stringify({result:result??null,normalStop:code===0&&signal===null,portClosed}))
}
