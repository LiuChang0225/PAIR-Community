// Run only against a separate disposable DSH_HOME and synthetic catalog selection.
// No company source, real documents, credentials, model requests or external MCP.
import assert from 'node:assert/strict'
import { spawn,execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod,mkdir,mkdtemp,readFile,writeFile } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
const [cliIn,pwIn,chromeIn,fileIn,priorIn]=process.argv.slice(2)
if(!fileIn)throw Error('Usage: smoke.mjs <stock-dsh-cli> <playwright-module> <chrome> <new.tgz> [previous-dev.tgz]')
const cli=resolve(cliIn),{chromium}=await import(pathToFileURL(resolve(pwIn))),file=resolve(fileIn),storeName='@pair/skill-center'
const temp=await mkdtemp(join(tmpdir(),'pair-feature-skills-'));await chmod(temp,0o700)
for(const p of ['home','dsh','cache','store','tmp'])await mkdir(join(temp,p),{mode:0o700})
const env={PATH:process.env.PATH,HOME:join(temp,'home'),USERPROFILE:join(temp,'home'),DSH_HOME:join(temp,'dsh'),DSH_TELEMETRY_DISABLED:'1',XDG_CONFIG_HOME:join(temp,'home/.config'),XDG_CACHE_HOME:join(temp,'cache'),XDG_DATA_HOME:join(temp,'home/.local/share'),TMPDIR:join(temp,'tmp'),npm_config_offline:'true',npm_config_ignore_scripts:'true',NO_COLOR:'1',LANG:'en_US.UTF-8'}
const args=['--profile','web'],run=a=>execFileSync(cli,a,{cwd:temp,env,timeout:90000,maxBuffer:8*1024*1024,encoding:'utf8'}),sha=b=>createHash('sha256').update(b).digest('hex')
const dumpCount=()=>run([...args,'--dump-config']).split('\n').filter(line=>line.trim()==="name: '@pair/skill-center'").length
const archiveSha256=sha(await readFile(file)),chosen='weekly-report',connector='filesystem-mcp'
const fixture=join(temp,'approved-fixture');await mkdir(fixture,{mode:0o700});await writeFile(join(fixture,'README.txt'),'Synthetic local MCP qualification only.\n',{mode:0o600})
const receipts=[]
const install=path=>{run(['plugin',...args,'add',path,'--offline','--ignore-scripts','--store-dir',join(temp,'store')]);assert.equal(dumpCount(),1)}
install(priorIn?resolve(priorIn):file)
const installed=join(temp,'dsh/profiles/web/node_modules',storeName),prod=JSON.parse(await readFile(join(installed,'package.json'))),roster=JSON.parse(await readFile(join(installed,'artwork/sources.json')))
async function snapshot(phase){
  const first=phase==='initial'||phase==='prior', cold=phase==='cold-restart', qualifyMcp=phase==='initial'||phase==='upgrade'
  const child=spawn(cli,[...args,'--host','127.0.0.1','--port','0','--no-open'],{env,cwd:temp,stdio:['ignore','pipe','pipe']})
  const ended=once(child,'exit');let log='',browser=''
  for(const s of [child.stdout,child.stderr])s.on('data',b=>{log=(log+b).slice(-120000)})
  try{
    let url;for(let i=0;i<350;i++){url=log.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0];if(url||child.exitCode!==null)break;await sleep(100)}
    if(!url){throw Error('No ordinary owner launch URL. '+log.replace(/token=[^\s]+/ig,'(redacted)').slice(-900))}
    const origin=new URL(url).origin
    browser=await chromium.launch({headless:true,executablePath:resolve(chromeIn),args:['--disable-background-networking','--disable-component-update','--disable-sync']})
    const ctx=await browser.newContext({locale:'en-US',permissions:[],viewport:{width:1350,height:840},serviceWorkers:'block'}),external=new Set(),failures=[]
    await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(['blob:','data:'].includes(u.protocol)||u.origin===origin)return r.continue();external.add(u.host);return r.abort()})
    await ctx.routeWebSocket('**/*',ws=>{const u=new URL(ws.url());if(u.protocol==='ws:'&&u.host===new URL(origin).host){ws.connectToServer();return};external.add(u.host);ws.close()})
    const page=await ctx.newPage();
    await page.addLocatorHandler(page.getByRole('dialog'),async dialog=>{const dismiss=dialog.getByRole('button',{name:/^(Skip|Skip for now|Not now|Later|Close|Got it|暂不|跳过|稍后|关闭)$/i}).first();if(await dismiss.isVisible())await dismiss.click();else await page.keyboard.press('Escape')},{times:4})
    page.on('pageerror',e=>failures.push(e.name))
    await page.goto(url,{waitUntil:'domcontentloaded'})
    const hdr={Origin:origin,Referer:origin+'/'},state=()=>ctx.request.get(origin+'/api/pair-skills/state',{headers:hdr})
    let status;for(let i=0;i<100;i++){status=(await state()).status();if(status===200)break;await sleep(100)}
    if(status!==200)throw Error('State status '+status+'. '+log.replace(/token=[^\s]+/ig,'(redacted)').slice(-1400))
    const outside=await fetch(origin+'/api/pair-skills/state',{redirect:'manual'});assert([401,403].includes(outside.status))
    let snapshot=await (await state()).json();assert.equal(snapshot.items.length,32);assert.equal(snapshot.items.filter(x=>x.type==='skill').length,31);assert.equal(snapshot.items.filter(x=>x.type==='mcp').length,1)
    const selections=m=>m.items.filter(x=>x.installation).map(x=>x.id);assert.deepEqual(selections(snapshot).sort(),first?[]:cold?[chosen,connector].sort():[chosen])
    assert.equal(snapshot.items.find(x=>x.type==='mcp').readiness,cold?'disabled':'uninstalled')
    const badges=[]
    for(const {file,sha256} of roster.assets){const r=await ctx.request.get(origin+'/pair/connectors/'+file);assert.equal(r.status(),200,file);assert.equal(sha(await r.body()),sha256);badges.push(file)}
    const missing=await ctx.request.get(origin+'/pair/connectors/no-such-mark.svg');assert.equal(missing.status(),404)
    // Native sidebar may put entries under "More". Select the real product
    // panel and verify its distinctive content, not merely its sidebar name.
    await page.getByRole('button',{name:/More|Engineering skills/i}).first().waitFor({timeout:15000})
    await page.keyboard.press('Escape')
    const skip=page.getByRole('button',{name:/^(Skip|Skip for now|Not now|Later|Close|Got it|暂不|跳过|稍后|关闭)$/i}).first()
    if(await skip.isVisible().catch(()=>false))await skip.click()
    async function open(label){const b=page.getByRole('button',{name:label,exact:true}).first()
      if(await b.isVisible().catch(()=>false)){await b.click();return}
      await page.getByRole('button',{name:/^(More|更多)$/i}).first().click()
      await page.getByRole('menuitem',{name:label,exact:true}).first().click()
    }
    await open(/^Engineering skills$|^研发技能$/i)
    await page.getByText(/^(Engineering marketplace|研发技能市场|研发技能中心)$/i).first().waitFor({timeout:10000})
    await open(/^Connectors$|^连接器$/i)
    await page.getByPlaceholder(/Search connectors|搜索连接器/i).first().waitFor({timeout:10000})
    const mutate=async data=>{const res=await ctx.request.post(origin+'/api/pair-skills/action',{headers:{...hdr,'x-pair-skills':'1'},data});assert.equal(res.status(),200,'native action '+data.action)}
    let negotiatedTools=0
    if(first){
      await mutate({action:'install',id:chosen})
      snapshot=await (await state()).json();assert.deepEqual(selections(snapshot),[chosen])
    }
    if(qualifyMcp){
      // Merely opening the native catalog did not start an MCP. Explicitly
      // install and grant only our newly created, synthetic test directory.
      await mutate({action:'install',id:connector});snapshot=await (await state()).json()
      assert.equal(snapshot.items.find(x=>x.id===connector).readiness,'setup-required')
      await mutate({action:'configure',id:connector,connector:{transport:'filesystem',directory:fixture}})
      let item
      for(let i=0;i<140;i++){snapshot=await (await state()).json();item=snapshot.items.find(x=>x.id===connector);if(item.readiness==='ready')break;await sleep(100)}
      if(item.readiness!=='ready')console.error(log.split('\n').filter(x=>/MCP|mcp|transport|stdio|process|ERROR|failed|Cannot find|MODULE_NOT_FOUND|timeout|exited|exit code|ERR_|Error:|stack|ELECTRON/i.test(x)&&!/token=|authorization:|bearer |password|secret=/i.test(x)).slice(-35).join('\n').slice(-6500));assert.equal(item.readiness,'ready','stock-host MCP could not connect: '+item.problem)
      assert(item.toolCount>0,'real tool discovery');negotiatedTools=item.toolCount
      assert.equal(item.installation.connector.directory,fixture)
      const invalid=await ctx.request.post(origin+'/api/pair-skills/action',{headers:{...hdr,'x-pair-skills':'1'},data:{action:'configure',id:connector,connector:{transport:'filesystem',directory:join(fixture,'not-created')}}})
      assert.equal(invalid.status(),400);assert.equal((await invalid.json()).problem,'directory-missing')
      const stillReady=(await (await state()).json()).items.find(x=>x.id===connector);assert.equal(stillReady.readiness,'ready');assert.equal(stillReady.installation.connector.directory,fixture);assert.equal(stillReady.toolCount,negotiatedTools)
      await mutate({action:'enable',id:connector,enabled:false})
    }
    snapshot=await (await state()).json();assert.equal(snapshot.items.find(x=>x.id===connector).readiness,phase==='prior'?'uninstalled':'disabled');assert.equal(snapshot.items.find(x=>x.id===connector).toolCount,0)
    assert.equal(snapshot.items.find(x=>x.id===chosen)?.readiness,'ready');assert.deepEqual(failures,[]);assert.equal(external.size,0)
    return {phase,ownerCatalog:status,anonymousBlocked:outside.status,knownMarks:badges.length,mcp:{initiallyOff:first||undefined,syntheticFolderOnly:true,toolsNegotiated:negotiatedTools,...(qualifyMcp?{invalidReplacementRejectedWithoutDisconnect:true}:{}),finalState:phase==='prior'?'uninstalled':'disabled'},catalog:{skills:31,localMcpTemplates:1},selectedSkillReady:chosen,actualNativePanels:['pair-skills','pair-connectors'],browserErrors:0,blockedCrossOriginWebOrigins:0}
  }finally{if(browser)await browser.close().catch(()=>{});if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');const t=setTimeout(()=>child.kill('SIGKILL'),5500);try{await ended}finally{clearTimeout(t)}}}
}
let priorVersion
if(priorIn){
  priorVersion=prod.version;const before=sha(await readFile(join(installed,'lib/index.js')))
  receipts.push(await snapshot('prior'));install(file)
  const after=JSON.parse(await readFile(join(installed,'package.json')));assert.notEqual(after.version,priorVersion)
  assert.notEqual(sha(await readFile(join(installed,'lib/index.js'))),before,'upgrade should exercise changed host code')
  Object.assign(prod,after);receipts.push(await snapshot('upgrade'))
}else receipts.push(await snapshot('initial'))
receipts.push(await snapshot('cold-restart'))
run(['plugin',...args,'remove',storeName,'--store-dir',join(temp,'store')]);assert.equal(dumpCount(),0)
const privateState=JSON.parse(await readFile(join(temp,'dsh/pair-skill-center/state.json')));assert.deepEqual(privateState.installations.map(x=>x.id).sort(),[chosen,connector].sort())
console.log(JSON.stringify({archiveSha256,name:prod.name,version:prod.version,stockWebHost:run(['--version']).trim(),...(priorIn?{priorVersion,priorArchiveSha256:sha(await readFile(priorIn)),changedHostCode:true}:{}),receipts,removedFromComposition:true,privateSelectionRetained:true},null,2))
