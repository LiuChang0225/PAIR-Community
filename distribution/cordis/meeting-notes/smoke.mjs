// Native macOS acceptance in a fresh disposable profile. No model calls, audio
// input, existing user data, publishing, or network registry lookup. Pass two
// individually built archives to test replacement, not just first install.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { once } from 'node:events'
const [cliPath,playwrightPath,chromePath,first,second]=process.argv.slice(2)
if(!cliPath||!playwrightPath||!chromePath||!first)throw new Error('Usage: node smoke.mjs <dsh-bin> <playwright-index.mjs> <chrome-bin> <candidate.tgz> [next-candidate.tgz]')
const cli=resolve(cliPath), {chromium}=await import(pathToFileURL(resolve(playwrightPath)))
const scratch=await mkdtemp(join(tmpdir(),'pair-meeting-profile-'));await chmod(scratch,0o700)
for(const sub of ['home','dsh','cache','store','documents','tmp'])await mkdir(join(scratch,sub),{mode:0o700})
const env={PATH:process.env.PATH,HOME:join(scratch,'home'),USERPROFILE:join(scratch,'home'),DSH_HOME:join(scratch,'dsh'),DSH_TELEMETRY_DISABLED:'1',XDG_CACHE_HOME:join(scratch,'cache'),XDG_CONFIG_HOME:join(scratch,'home/.config'),XDG_DATA_HOME:join(scratch,'home/.local/share'),TMPDIR:join(scratch,'tmp'),npm_config_offline:'true',npm_config_ignore_scripts:'true',NO_COLOR:'1',LANG:'en_US.UTF-8'}
const args=['--profile','web']
const run=items=>execFileSync(cli,items,{cwd:scratch,encoding:'utf8',env,timeout:70000,maxBuffer:8*1024*1024})
const info=[]
const id=randomUUID(), title='Plugin upgrade proof ('+id.slice(0,8)+')'
const requireItemCount=(model,n)=>assert.equal(model.records.filter(r=>r.id===id&&r.title===title).length,n)
function expectDump(n){
  const equality=run([...args,'--dump-config']).split('\n').filter(x=>x.trim()==="name: '@pair/meeting-notes'").length
  assert.equal(equality,n,'meeting row count')
}
async function snapshot(mode){
  const child=spawn(cli,[...args,'--host','127.0.0.1','--port','0','--no-open'],{env,cwd:scratch,stdio:['ignore','pipe','pipe']})
  const ended=once(child,'exit');let browser,out=''
  const collect=b=>{out=(out+b).slice(-128000)};child.stderr.on('data',collect);child.stdout.on('data',collect)
  try{
    let url
    for(let i=0;i<300;i++){
      url=out.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0]
      if(url||child.exitCode!==null)break
      await sleep(100)
    }
    assert(url,'isolated host did not start')
    const origin=new URL(url).origin
    browser=await chromium.launch({headless:true,executablePath:resolve(chromePath),args:['--disable-background-networking','--disable-component-update','--disable-sync']})
    const cx=await browser.newContext({locale:'en-US',permissions:[],serviceWorkers:'block',viewport:{width:1300,height:850}})
    const offsite=new Set()
    await cx.route('**/*',route=>{
      const u=new URL(route.request().url())
      if(u.protocol==='data:'||u.protocol==='blob:'||u.origin===origin)return route.continue()
      offsite.add(u.hostname);return route.abort()
    })
    await cx.routeWebSocket('**/*',ws=>{const u=new URL(ws.url());if(u.protocol==='ws:'&&u.host===new URL(origin).host){ws.connectToServer();return};offsite.add(u.host);ws.close()})
    const page=await cx.newPage(),errors=[]
    await page.addLocatorHandler(page.getByRole('dialog'),async dialog=>{const b=dialog.getByRole('button',{name:/^(Skip|Skip for now|Not now|Later|Close|Got it|暂不|跳过|稍后|关闭)$/i}).first();if(await b.isVisible())await b.click();else await page.keyboard.press('Escape')},{times:4})
    page.on('pageerror',e=>errors.push(e.name))
    await page.goto(url,{waitUntil:'domcontentloaded'})
    const nativePath=origin+'/api/pair-meetings',header={Origin:origin,Referer:origin+'/'}
    const req=async(path,body)=>{const r=body===undefined?await cx.request.get(nativePath+path,{headers:header}):await cx.request.post(nativePath+path,{headers:{...header,'x-pair-meeting':'1'},data:body});return r}
    for(let i=0;i<100;i++){const r=await req('/catalog');if(r.status()===200)break;await sleep(100)}
    const outside=await fetch(nativePath+'/catalog',{redirect:'manual'});assert([401,403].includes(outside.status),'unauthenticated request must be refused')
    const rows=await req('/catalog');assert.equal(rows.status(),200);let model=await rows.json();requireItemCount(model,mode==='first'?0:1)
    const worklet=await req('/worklet.js');assert.equal(worklet.status(),200);assert((await worklet.text()).includes('registerProcessor'))
    // The unmodified distribution may present its first-start model wizard.
    // Dismiss only through the ordinary UI; never force-click through a guard.
    await page.getByRole('button',{name:/More|Meeting/i}).first().waitFor({timeout:15000})

    await page.keyboard.press('Escape')
    const skip=page.getByRole('button',{name:/^(Skip|Skip for now|Not now|Later|Close|Got it|暂不|跳过|稍后|关闭)$/i}).first()
    if(await skip.isVisible().catch(()=>false))await skip.click()
    const btn=page.getByRole('button',{name:/^(Meeting records|Meeting notes|Meeting minutes|会议记录|会议纪要)$/i}).first()
    const menu=page.getByRole('button',{name:/^(More|更多)$/i}).first()
    if(!await btn.isVisible().catch(()=>false)){await menu.waitFor({timeout:15000});await menu.click({timeout:4500})}
    const entry=page.getByRole('menuitem',{name:/Meeting records|Meeting notes|Meeting minutes|会议记录|会议纪要/i}).first()
    if(await btn.isVisible().catch(()=>false))await btn.click();else await entry.click({timeout:8000})
    const text=mode==='first'?page.getByText(/No recordings yet|No meeting recordings|还没有录音记录/i).first():page.getByText(title,{exact:true}).first()
    await text.waitFor({timeout:15000})
    if(mode==='first'){
      const created=await req('/create',{id,title,mode:'microphone',provider:'local',language:'en'})
      assert.equal(created.status(),200);assert.equal((await created.json()).id,id)
      const finished=await req('/finish',{id,interrupted:false});assert.equal(finished.status(),200)
      model=await (await req('/catalog')).json();requireItemCount(model,1)
    }
    assert.deepEqual(errors,[],'browser page error');assert.equal(offsite.size,0,'unexpected cross-origin page request or WebSocket')
    return {phase:mode,ownerCatalog:200,anonymousBlocked:outside.status,worklet:200,realUI:true,syntheticMeetingRetained:true,pageErrors:errors.length,blockedCrossOriginHosts:offsite.size}
  }finally{
    if(browser)await browser.close().catch(()=>{})
    if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');const timeout=setTimeout(()=>child.kill('SIGKILL'),4500);try{await ended}finally{clearTimeout(timeout)}}
  }
}
function installedManifest(){return readFile(join(scratch,'dsh/profiles/web/node_modules/@pair/meeting-notes/package.json'),'utf8').then(JSON.parse)}
for(const [n,file] of [first,second].filter(Boolean).entries()){
  const tgz=resolve(file)
  run(['plugin',...args,'add',tgz,'--offline','--ignore-scripts','--store-dir',join(scratch,'store')])
  const installed=await installedManifest()
  assert.equal(installed.name,'@pair/meeting-notes');if(n)assert.notEqual(installed.version,info[0].version)
  expectDump(1);info.push({version:installed.version,archiveSha256:createHash('sha256').update(await readFile(tgz)).digest('hex'),...await snapshot(!n?'first':'upgrade')})
}
if(!second)info.push(await snapshot('cold-restart'))
run(['plugin',...args,'remove','@pair/meeting-notes','--store-dir',join(scratch,'store')])
expectDump(0)
assert.equal(JSON.parse(await readFile(join(scratch,'dsh/pair/meetings',id+'.json'),'utf8')).title,title,'Removing plugin must not remove the synthetic user record')
console.log(JSON.stringify({numberOfRealArchives:second?2:1,hostVersion:run(['--version']).trim(),info,removedFromComposition:true,dataPreservedAfterUninstall:true},null,2))
