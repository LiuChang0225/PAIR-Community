// Mac source-workspace qualification only; never use with a sealed or installed product.
// The fixture is a disposable clone of the reviewed 3379b43c development
// build. This exercises the real native package manager and loopback Web host.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile, rename, lstat, realpath } from 'node:fs/promises'
import { join, resolve, dirname, relative, basename } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { nativeLayers, verifyReady, verifyFactoryPiDependencies } from '../../apps/pair-web/composition.mjs'
import { ownedPackageManager } from '../../apps/pair-web/owned-package-manager.mjs'
import { upstreamLock } from '../../apps/pair-web/upstream.mjs'
const here=fileURLToPath(import.meta.url), root=resolve(dirname(here),'../..')
const names=['@pair/meeting-notes','@pair/skill-center']
const sha=b=>createHash('sha256').update(b).digest('hex')
const json=async path=>JSON.parse(await readFile(path,'utf8'))
const aliasLocations=['node_modules','apps/cli/node_modules']
const fixtureMode=async f=>{
  assert(basename(f).startsWith('PAIR-Other-Plugins-Dual-Host.'),'Only an explicitly disposable source fixture')
  assert.equal(await realpath(f),f)
  const receipt=await json(join(f,'fixture.json'))
  assert.equal(receipt.sourceRevision,'3379b43ca489b7ac1e94dc9f1451c0ae9b1daafe')
  assert.equal(receipt.scope,'native-source-clone-only')
  assert(!existsSync(join(f,'pair-runtime-prototype.json')),'Not suitable for sealed runtime')
  for(const d of ['upstream','upstream/apps/cli','upstream/node_modules'])
    assert.equal(await realpath(join(f,d)),join(f,d),'Fixture points outside itself')
  return receipt
}
if(process.argv[2]==='--run-host'){
  const [f,...args]=process.argv.slice(3), mode=await fixtureMode(f),upstream=join(f,'upstream')
  assert.equal(process.versions.node,upstreamLock.node)
  assert.equal(process.env.DSH_HOME,join(f,'isolated/dsh'))
  const cli=join(upstream,'apps/cli/lib/bin.js'), pkg=await json(join(upstream,'apps/cli/package.json'))
  assert.equal(pkg.name,'@pair/agent-runtime')
  assert.equal(sha(await readFile(join(upstream,'pnpm-lock.yaml'))),upstreamLock.pnpmLockSha256)
  if(!mode.profileOwned)await verifyReady({upstream})
  else {
    // Positive checks for the deliberately changed source composition; the
    // production carrier still requires its own updated source/release gate.
    await verifyFactoryPiDependencies({upstream})
    for(const name of names){
      assert(!Object.hasOwn(pkg.dependencies,name))
      for(const loc of aliasLocations)assert(!existsSync(join(upstream,loc,name)))
    }
  }
  const layers=mode.profileOwned?nativeLayers.filter(s=>!/(10-engineering|20-meeting)/.test(s)):nativeLayers
  const argv=args[0]==='plugin'||args.includes('--version')?args:[...args.slice(0,2),...layers.flatMap(p=>['--patch',join(root,p)]),...args.slice(2)]
  if(!mode.profileOwned)process.env.PAIR_RND_CONTENT_ROOT=join(upstream,'.pair-plugins/skill-center/content')
  else delete process.env.PAIR_RND_CONTENT_ROOT
  process.argv=[process.execPath,cli,...argv]
  const {runCli}=await import(pathToFileURL(cli).href)
  await runCli({packageManager:await ownedPackageManager({upstream})})
}else{
  const [fIn,pwPath,chromePath,meetingArchive,skillArchive]=process.argv.slice(2)
  const f=resolve(fIn), tm=join(f,'isolated'),upstream=join(f,'upstream'),mode=await fixtureMode(f)
  assert(!mode.profileOwned&&!existsSync(tm),'Start with an unused disposable source fixture')
  assert.equal(sha(await readFile(meetingArchive)),'8daba74eb419d162956c77ac083b7731bb95ec737fcb9d150d3dd30646b8ef8e')
  assert.equal(sha(await readFile(skillArchive)),'9ab7ab0653641f4038ff9166c9e49d5515ff5bb9af395ebd1efac30a395d0f2b')
  const {chromium}=await import(pathToFileURL(resolve(pwPath)))
  await mkdir(tm,{mode:0o700})
  for(const sub of ['home','dsh','cache','tmp','store','approved-directory'])await mkdir(join(tm,sub),{mode:0o700})
  await writeFile(join(tm,'approved-directory','sample.txt'),'Synthetic fixture only.\n')
  const env={PATH:[dirname(process.execPath),'/usr/bin','/bin','/usr/sbin','/sbin'].join(':'),HOME:join(tm,'home'),USERPROFILE:join(tm,'home'),DSH_HOME:join(tm,'dsh'),DSH_TELEMETRY_DISABLED:'1',DSH_TELEMETRY_MODE:'DISABLED',XDG_CACHE_HOME:join(tm,'cache'),XDG_CONFIG_HOME:join(tm,'home/.config'),XDG_DATA_HOME:join(tm,'home/.local/share'),TMPDIR:join(tm,'tmp'),npm_config_offline:'true',npm_config_ignore_scripts:'true',NO_COLOR:'1',LANG:'en_US.UTF-8'}
  const args=['--profile','web'],invoke=a=>[here,'--run-host',f,...a]
  const run=a=>execFileSync(process.execPath,invoke(a),{cwd:tm,env,timeout:100000,maxBuffer:8*1024*1024,encoding:'utf8'})
  const countRows=(n,name)=>{const dump=run([...args,'--dump-config']);assert.equal(dump.split('\n').filter(x=>x.trim()==="name: '"+name+"'").length,n,'Native composition '+name)}
  const id=randomUUID(),title='Synthetic Meeting '+id.slice(0,8),chosen='weekly-report'
  const stages=[]
  async function launch(phase){
    const legacy=phase==='legacy',removed=phase==='removed'
    const child=spawn(process.execPath,invoke([...args,'--host','127.0.0.1','--port','0','--no-open']),{cwd:tm,env,stdio:['ignore','pipe','pipe']})
    let log='',browser;const ended=once(child,'exit')
    for(const s of [child.stdout,child.stderr])s.on('data',b=>{log=(log+b).slice(-150000)})
    try {
      let url
      for(let i=0;i<400;i++){
        url=log.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0];if(url||child.exitCode!==null)break;await sleep(100)
      }
      if(!url)throw Error('Native host failed: '+log.replace(/token=[^\s]+/ig,'(redacted)').slice(-3200))
      const origin=new URL(url).origin
      browser=await chromium.launch({headless:true,executablePath:resolve(chromePath),args:['--disable-background-networking','--disable-component-update','--disable-sync']})
      const ctx=await browser.newContext({locale:'en-US',permissions:[],serviceWorkers:'block',viewport:{width:1350,height:840}}),offsite=new Set(),errors=[]
      await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(['blob:','data:'].includes(u.protocol)||u.origin===origin)return r.continue();offsite.add(u.host);return r.abort()})
      await ctx.routeWebSocket('**/*',ws=>{const u=new URL(ws.url());if(u.protocol==='ws:'&&u.host===new URL(origin).host){ws.connectToServer();return}offsite.add(u.host);ws.close()})
      const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.name))
      await page.addLocatorHandler(page.getByRole('dialog'),async dialog=>{const b=dialog.getByRole('button',{name:/^(Skip|Skip for now|Not now|Later|Close|Got it|暂不|跳过|稍后|关闭)$/i}).first();if(await b.isVisible())await b.click();else await page.keyboard.press('Escape')},{times:4})
      await page.goto(url,{waitUntil:'domcontentloaded'})
      const hdr={Origin:origin,Referer:origin+'/'},get=p=>ctx.request.get(origin+p,{headers:hdr}),post=(p,key,data)=>ctx.request.post(origin+p,{headers:{...hdr,[key]:'1'},data})
      if(removed){
        await page.getByRole('button',{name:/New chat|New session|新建会话/i}).first().waitFor({timeout:15000})
        assert.equal((await get('/api/pair-skills/state')).status(),404)
        assert.equal((await get('/api/pair-meetings/catalog')).status(),404)
        return {phase,normalHostBoot:true,removedRoutes:true,browserErrors:errors.length}
      }
      for(let i=0;i<120;i++){
        if((await get('/api/pair-meetings/catalog')).status()===200&&(await get('/api/pair-skills/state')).status()===200)break
        await sleep(100)
      }
      let r=await get('/api/pair-meetings/catalog');assert.equal(r.status(),200)
      const anonymous=(await fetch(origin+'/api/pair-skills/state',{redirect:'manual'})).status
      const anonMeeting=(await fetch(origin+'/api/pair-meetings/catalog',{redirect:'manual'})).status
      assert([401,403].includes(anonymous)&&[401,403].includes(anonMeeting))
      assert.equal((await get('/api/pair-meetings/worklet.js')).status(),200)
      assert.equal((await r.json()).records.filter(x=>x.id===id).length,legacy?0:1)
      let catalog=await (await get('/api/pair-skills/state')).json()
      assert.equal(catalog.items.length,32)
      assert.deepEqual(catalog.items.filter(x=>x.installation).map(x=>x.id).sort(),legacy?[]:phase==='migrated'?[chosen]:['filesystem-mcp',chosen].sort())
      await page.getByRole('button',{name:/New chat|New session|新建会话|More|Engineering skills/i}).first().waitFor({timeout:15000})
      await page.keyboard.press('Escape')
      const skip=page.getByRole('button',{name:/^(Skip|Skip for now|Not now|Later|Close|Got it|暂不|跳过|稍后|关闭)$/i}).first()
      if(await skip.isVisible().catch(()=>false))await skip.click()
      async function open(re){const btn=page.getByRole('button',{name:re,exact:true}).first()
        if(await btn.isVisible().catch(()=>false)){await btn.click();return}
        await page.getByRole('button',{name:/^(More|更多)$/i}).first().click()
        await page.getByRole('menuitem',{name:re,exact:true}).first().click()
      }
      await open(/^(Meeting records|Meeting notes|Meeting minutes|会议记录|会议纪要)$/i)
      await (legacy?page.getByText(/No recordings yet|No meeting recordings|还没有录音记录/i).first():page.getByText(title,{exact:true}).first()).waitFor({timeout:15000})
      await open(/^Engineering skills$|^研发技能$/i)
      await page.getByText(/^(Engineering marketplace|研发技能市场|研发技能中心)$/i).first().waitFor({timeout:10000})
      await open(/^Connectors$|^连接器$/i)
      await page.getByPlaceholder(/Search connectors|搜索连接器/i).first().waitFor({timeout:10000})
      const action=async(data,status=200)=>{
        const r=await post('/api/pair-skills/action','x-pair-skills',data);assert.equal(r.status(),status,'Native action '+data.action);return await r.json()
      }
      if(legacy){
        assert.equal((await post('/api/pair-meetings/create','x-pair-meeting',{id,title,mode:'microphone',provider:'local',language:'en'})).status(),200)
        assert.equal((await post('/api/pair-meetings/finish','x-pair-meeting',{id,interrupted:false})).status(),200)
        await action({action:'install',id:chosen})
      }
      let tools=0
      if(phase==='migrated'){
        const installed=join(tm,'dsh/profiles/web/node_modules/@pair/skill-center')
        const roster=await json(join(installed,'artwork/sources.json'))
        for(const {file,sha256} of roster.assets){const img=await get('/pair/connectors/'+file);assert.equal(img.status(),200);assert.equal(sha(await img.body()),sha256)}
        await action({action:'install',id:'filesystem-mcp'})
        const folder=join(tm,'approved-directory')
        await action({action:'configure',id:'filesystem-mcp',connector:{transport:'filesystem',directory:folder}})
        let item
        for(let i=0;i<160;i++){item=(await (await get('/api/pair-skills/state')).json()).items.find(x=>x.id==='filesystem-mcp');if(item.readiness==='ready')break;await sleep(100)}
        assert.equal(item.readiness,'ready',item.problem);tools=item.toolCount;assert(tools>0)
        await action({action:'configure',id:'filesystem-mcp',connector:{transport:'filesystem',directory:join(folder,'does-not-exist')}},400)
        item=(await (await get('/api/pair-skills/state')).json()).items.find(x=>x.id==='filesystem-mcp');assert.equal(item.readiness,'ready');assert.equal(item.toolCount,tools);assert.equal(item.installation.connector.directory,folder)
        await action({action:'enable',id:'filesystem-mcp',enabled:false})
      }
      catalog=await (await get('/api/pair-skills/state')).json()
      assert.equal(catalog.items.find(x=>x.id===chosen).readiness,'ready')
      assert.equal(catalog.items.find(x=>x.id==='filesystem-mcp').toolCount,0)
      assert.equal((await (await get('/api/pair-meetings/catalog')).json()).records.find(x=>x.id===id).title,title)
      assert.deepEqual(errors,[]);assert.equal(offsite.size,0)
      return {phase,nativePanels:['pair-meetings','pair-skills','pair-connectors'],meetingPreserved:true,selectedSkillReady:chosen,ownerAccess:200,anonymous:[anonMeeting,anonymous],localToolsNegotiated:tools,unapprovedReplacementRejected:phase==='migrated',browserErrors:0,offsiteBrowserRequests:0}
    }catch(e){console.error(log.replace(/token=[^\s]+/ig,'(redacted)').slice(-6000));throw e}
    finally{if(browser)await browser.close().catch(()=>{});if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');const t=setTimeout(()=>child.kill('SIGKILL'),6000);try{await ended}finally{clearTimeout(t)}}}
  }
  for(const name of names)countRows(1,name)
  stages.push(await launch('legacy'))
  // Retire only the old built-in direct dependency and its aliases in this
  // isolated source workspace. Retain old directories in a quarantine area
  // for inspection; ordinary release must change the composition and manifest.
  const q=join(f,'retired-aliases');await mkdir(q)
  const cliManifest=join(upstream,'apps/cli/package.json'),old=await json(cliManifest)
  assert.equal(await realpath(cliManifest),cliManifest)
  const oldVersions={}
  for(const name of names){
    oldVersions[name]=old.dependencies[name];assert(oldVersions[name])
    for(const p of aliasLocations){
      const target=join(upstream,p,name);assert((await lstat(target)).isSymbolicLink());assert.equal(await realpath(target),join(upstream,'.pair-plugins',basename(name)))
      await rename(target,join(q,p.includes('apps')?'cli-'+basename(name):basename(name)))
    }
    delete old.dependencies[name]
  }
  await writeFile(cliManifest,JSON.stringify(old,null,2)+'\n')
  await writeFile(join(f,'fixture.json'),JSON.stringify({...mode,profileOwned:true},null,2))
  for(const n of names)countRows(0,n)
  const installed={}
  for(const [i,archive] of [meetingArchive,skillArchive].entries()){
    run(['plugin',...args,'add',resolve(archive),'--offline','--ignore-scripts','--store-dir',join(tm,'store')])
    const name=names[i],target=join(tm,'dsh/profiles/web/node_modules',name),m=await json(join(target,'package.json'))
    assert((await realpath(target)).startsWith(join(tm,'dsh/profiles/web/node_modules')+'/'))
    assert.equal(m.name,name);assert.notEqual(m.version,oldVersions[name])
    countRows(1,name);installed[name]={version:m.version,archiveSha256:sha(await readFile(archive)),profileLocal:true}
  }
  stages.push(await launch('migrated'),await launch('cold-restart'))
  for(const name of names){
    run(['plugin',...args,'remove',name,'--store-dir',join(tm,'store')]);countRows(0,name)
  }
  const record=await json(join(tm,'dsh/pair/meetings',id+'.json')),selected=await json(join(tm,'dsh/pair-skill-center/state.json'))
  assert.equal(record.title,title);assert.deepEqual(selected.installations.map(x=>x.id).sort(),['filesystem-mcp',chosen].sort())
  stages.push(await launch('removed'))
  console.log(JSON.stringify({scope:'disposable-source-fixture-only',hostBase:mode.sourceRevision,hostVersion:run(['--version']).trim(),oldVersions,installed,stages,removedCompositionRows:true,privateDataRetained:true,brandArtLegacyOwnerStillPresent:true,windowsOrRC2ReleasedPackageTested:false},null,2))
}
