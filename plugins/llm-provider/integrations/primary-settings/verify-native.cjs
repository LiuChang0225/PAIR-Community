/* An API token is parsed in memory from the synthetic CLI's owner launch line.
   Never print or store it. No actual account or non-loopback network is used. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require(process.env.PAIR_STUDIO_PLAYWRIGHT||'playwright-core');
const [dir,theme='light',width='1280',scale='100',mutate='no']=process.argv.slice(2),run=fs.realpathSync(dir),synthetic=path.join(run,'data/profiles/web/cordis.patch.yml');
if(!fs.existsSync(path.join(run,'.pair-provider-test-fixture'))||!fs.readFileSync(synthetic,'utf8').includes('PAIR_QA_SYNTHETIC_QWEN_REFERENCE'))throw Error('explicit synthetic profile required');
const url=fs.readFileSync(path.join(run,'host.log'),'utf8').match(/http:\/\/127\.0\.0\.1[^\s]+/)?.[0];if(!url)throw Error('synthetic source host not ready');
const origin=new URL(url).origin,out=path.join(run,'screen-'+theme+'-'+width+'-'+scale);fs.mkdirSync(out,{recursive:true});
(async()=>{let page;const browser=await chromium.launch({headless:true,executablePath:process.env.PAIR_STUDIO_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
let step='start';try{const ctx=await browser.newContext({locale:'zh-CN',colorScheme:theme,viewport:{width:Number(width),height:Number(process.env.PAIR_QA_HEIGHT||724)},deviceScaleFactor:1}),p=await ctx.newPage(),errors=[],blocked=[],cloudOps=[],writes=[];page=p;
p.on('pageerror',e=>errors.push(e.name));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){blocked.push(u.protocol);return r.abort();}
 if(/\/api\/[^/]*(?:ProviderAccounts|ProviderStudio)\/(signin|login|confirm|deployments|resources|connect|check|testRoute)/i.test(u.pathname)||u.pathname.endsWith('/llm/discoverModels')){cloudOps.push(u.pathname);return r.abort();}
 if(r.request().method()==='POST'&&/mutate|write|update|patch/i.test(u.pathname))writes.push(u.pathname);
 return r.continue();});p.setDefaultTimeout(6000);await p.goto(url);await p.waitForTimeout(1500);
const b=n=>p.getByRole('button',{name:n}).first();
const preview=p.getByRole('dialog').filter({hasText:/预览版说明|Preview notice|Preview release/}).last();
if(await preview.isVisible()){await preview.getByRole('button',{name:/^(继续|Continue)$/}).click();await preview.waitFor({state:'hidden'});}

const mobileDrawer=b(/^(打开侧边栏|Open sidebar)$/);if(Number(width)<700){await mobileDrawer.waitFor();await mobileDrawer.click();}else if(await mobileDrawer.isVisible())await mobileDrawer.click();
await b(/^Settings$|^设置$|^Account menu$|^账号菜单$|^账户菜单$/).waitFor();
const welcome=p.getByRole('dialog').filter({hasText:/开始使用|Get started|Welcome|配置 DeepSeek|Configure DeepSeek|配置官方/}).last();
if(await welcome.isVisible()){const dismiss=welcome.getByRole('button',{name:/^(关闭|Close|稍后配置|Configure later)$/}).first();if(await dismiss.isVisible())await dismiss.click();}
step='open host settings';await b(/^Settings$|^设置$|^Account menu$|^账号菜单$|^账户菜单$/).click();
const menu=p.getByRole('menuitem',{name:/Settings|设置/}).first(),modelsNav=b(/^Models$|^模型$/);
await Promise.race([menu.waitFor({timeout:2500}),modelsNav.waitFor({timeout:2500})]).catch(()=>{});if(await menu.isVisible())await menu.click();await p.waitForTimeout(350);await modelsNav.click();
const dlg=p.getByRole('dialog').last(), edit=name=>dlg.getByRole('button',{name:new RegExp('^(Edit |编辑 )'+name)}).first();
if(scale!=='100')await p.addStyleTag({content:'html{font-size:'+Number(scale)+'%!important}'});
await edit('Azure OpenAI').waitFor();const shell=await dlg.boundingBox();assert(shell&&shell.width<=Math.min(Number(width),1050));assert.equal(await p.evaluate(()=>visualViewport.scale),1);assert(!/cannot serve model|cannot.*inferred|无法提供模型/i.test(await dlg.innerText()),'fixture routes must be legitimate and not claim signed-in');
const settingsDialogElement=await dlg.elementHandle(),existingDialogs=await p.getByRole('dialog').count();assert.equal(existingDialogs,Number(width)<700?2:1,'expected stock mobile nav drawer or just Settings');await dlg.screenshot({path:path.join(out,'01-models.png')});const writesAtStart=writes.length;
const allowed=['azure','github-copilot','qwen-bailian','opencode-go'];const visited=[];
for(const id of allowed){const name={azure:'Azure OpenAI','github-copilot':'GitHub Copilot','qwen-bailian':'Qwen AI','opencode-go':'OpenCode Go'}[id];step='edit '+id;const op=edit(name);await op.click();
 const panel=dlg.locator('[data-pair-primary-route="'+id+'"]');await panel.waitFor();assert.equal(await dlg.locator('[data-pair-primary-route]').count(),1);assert.equal(await p.getByRole('dialog').count(),existingDialogs,'editing must not create an additional dialog');assert(await dlg.evaluate((node,original)=>node===original,settingsDialogElement),'same actual Settings dialog');
 assert.equal(await dlg.getByRole('button',{name:/^Edit Azure OpenAI|^编辑 Azure OpenAI/}).count(),0,'no duplicate list above active editor');
 const tab=panel.getByRole('tab',{name:/^(Account & connection|账号与连接)$/});await tab.waitFor();assert.equal(await tab.evaluate(el=>el===document.activeElement),true);
 const cmodel=panel.getByRole('tab',{name:/^(Models|模型)\s*\d+$/}), adv=panel.getByRole('tab',{name:/^高级$|^Advanced$/});
 const visible=()=>panel.getByRole('tabpanel').innerText();
 const summary=kind=>panel.locator('[data-pair-primary-status="'+kind+'"]');
 assert.equal(await panel.locator('[data-pair-primary-status]').count(),3);
 assert.match(await summary('response').innerText(),/未测试|Not tested/);assert.equal(await summary('response').getAttribute('data-tone'),'neutral');
 assert.equal(await panel.getByRole('button',{name:/^(返回模型列表|Back to models)$/}).count(),1);
 assert.match(await cmodel.innerText(),/\d+$/);

 if(id==='azure'){
   const endpoint=panel.getByRole('textbox',{name:/API (地址|endpoint)|Base URL|基础 URL/i}).first();
   const field=await endpoint.count()?endpoint:panel.getByRole('textbox').filter({visible:true}).last();const prev=await field.inputValue();assert.match(prev,/isolated-ui-qa/);
   const room=await dlg.boundingBox(),eb=await field.boundingBox();assert(eb&&room&&eb.y>=room.y&&eb.y+eb.height<room.y+room.height-52,'first viewport shows required Azure endpoint');
   assert(!/在「高级设置」填写 API 地址/.test(await visible()));await dlg.screenshot({path:path.join(out,'02-azure-general.png')});
   const visibleCenter=async locator=>{await locator.evaluate(el=>el.scrollIntoView({block:'center'}));await p.waitForTimeout(80);
      assert(await locator.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),'native control not hidden by sticky footer');};
   const login=panel.getByRole('button',{name:/^(登录账号|检查登录状态)$/});await visibleCenter(login);
   const testAzure=panel.getByRole('button',{name:/^测试连接$|^Test connection$/i});await visibleCenter(testAzure);
   await dlg.screenshot({path:path.join(out,'06-azure-connection.png')});
   const auth=panel.locator('select:has(option[value="azure-cli"])').first();
   assert.equal(await auth.inputValue(),'entra');await auth.selectOption('azure-cli');
   assert.match(await visible(),/尚未确认使用的 Azure CLI 账号/);assert.match(await summary('config').innerText(),/未保存|Unsaved/);
   await panel.evaluate(el=>{for(let a=el.parentElement;a;a=a.parentElement){if(a.scrollHeight>a.clientHeight&&['auto','scroll'].includes(getComputedStyle(a).overflowY)){a.scrollTop=0;break;}}});
   await dlg.screenshot({path:path.join(out,'02b-azure-cli-general.png')});
   await visibleCenter(panel.getByRole('button',{name:/^检测本机 Azure CLI 账号$/}));await visibleCenter(testAzure);assert(await testAzure.isDisabled());
   await dlg.screenshot({path:path.join(out,'06b-azure-cli-connection.png')});
   await panel.getByRole('button',{name:/^(取消|Cancel|关闭|Close)$/}).last().click();await op.waitFor();await op.click();await tab.waitFor();
   await cmodel.click();
   const opts=panel.getByRole('button',{name:/^(模型选项|Model options) \d+$/});assert.equal(await opts.count(),Number((await cmodel.innerText()).match(/\d+$/)[0]));
   await dlg.screenshot({path:path.join(out,'03-azure-models.png')});
   await opts.first().click();for(const re of [/^(模型 ID|Model ID) 1$/,/^(显示名称|Display name) 1$/,/^(上下文窗口|Context window) 1$/,/^(最大输出 token 数|Max output tokens) 1$/])assert(await panel.getByRole('textbox',{name:re}).isVisible());
   await dlg.screenshot({path:path.join(out,'05-azure-model-expanded.png')});await opts.first().click();await tab.click();
   await field.fill('https://changed-source-fixture.openai.azure.com/openai/v1');assert(await panel.getByRole('button',{name:/^测试连接$|^Test connection$/i}).isDisabled());
   await tab.focus();await tab.press('ArrowRight');assert.equal(await cmodel.getAttribute('aria-selected'),'true');assert.match(await visible(),/verified-deployment-ui-qa/);assert(await panel.getByRole('button',{name:/获取可用模型|Fetch/i}).isDisabled());
   await cmodel.press('End');assert.equal(await adv.getAttribute('aria-selected'),'true');await adv.press('Home');
   assert.equal(await field.inputValue(),'https://changed-source-fixture.openai.azure.com/openai/v1');
   await field.fill(prev);
   // Create an unsavable model ID on Models, return to Advanced and Apply. Host validation
   // must reveal + focus the actual invalid native field without any settings/credential write.
   await cmodel.click();await panel.getByRole('button',{name:/^添加模型$|^Add model$/i}).click();await adv.click();
   const writesBefore=writes.length;await panel.getByRole('button',{name:/^保存$|^Apply$/}).click();
   await p.waitForFunction(()=>document.activeElement?.matches('[aria-invalid="true"]')===true&&!document.activeElement.closest('[hidden]'),null,{timeout:3000});
   assert.equal(await cmodel.getAttribute('aria-selected'),'true');assert.equal(writes.length,writesBefore);
 }
 if(id==='qwen-bailian'){assert.match(await visible(),/语音识别模型|Speech recognition model/);
   const key=panel.locator('input[type=password]').first(),test=panel.getByRole('button',{name:/^测试连接$|^Test connection$/i});
   assert(!await test.isDisabled(),'canonical persisted-route action is initially enabled');await key.fill('mock-only-never-persisted');
   assert(await test.isDisabled());
   assert.match(await summary('config').innerText(),/未保存|Unsaved/);
   await panel.getByRole('button',{name:/^(返回模型列表|Back to models)$/}).click();
   assert(await panel.getByRole('button',{name:/放弃更改并返回|Discard changes and return/}).isVisible());
   const beforeDiscardCheck=writes.length;await panel.getByRole('button',{name:/继续编辑|Continue editing/}).click();
   assert.equal(writes.length,beforeDiscardCheck);assert.equal(await key.inputValue(),'mock-only-never-persisted');
   await cmodel.click();assert(await panel.getByRole('button',{name:/获取可用模型|Fetch/i}).isDisabled());
   await tab.click();assert.equal(await key.inputValue(),'mock-only-never-persisted');await key.fill('');assert(!await test.isDisabled());
   await cmodel.click();assert.match(await visible(),/qwen-canonical-ui-fixture/);
   if(mutate==='yes'){await adv.click();const target=panel.getByRole('textbox',{name:/API (地址|endpoint)|Base URL|基础 URL/i}).first();
      const field=await target.count()?target:panel.getByRole('textbox').filter({visible:true}).first();const before=await field.inputValue();assert.match(before,/dashscope/);const changed=before.endsWith('/')?before.slice(0,-1):before+'/';await field.fill(changed);
      await panel.getByRole('button',{name:/^保存$|^Apply$/}).click();await op.waitFor();assert(fs.readFileSync(synthetic,'utf8').includes('baseURL: '+changed+'\n'));assert(!fs.readFileSync(synthetic,'utf8').includes('mock-only-never-persisted'));visited.push(id);continue;}}
 if(id==='github-copilot'){await dlg.screenshot({path:path.join(out,'04-copilot.png')});}
 await panel.getByRole('button',{name:/^(取消|Cancel|关闭|Close)$/}).last().click();await op.waitFor();assert.equal(await op.evaluate(el=>el===document.activeElement),true);
 visited.push(id);}
assert.deepEqual(errors,[]);assert.deepEqual(cloudOps,[]);assert.equal(writes.length-writesAtStart,mutate==='yes'?1:0,'only synthetic endpoint may be written after Settings opens');const receipt={device:'native macOS source host/Chrome',theme,width:Number(width),textPercent:Number(scale),viewportScale:1,dialogRect:shell,canonicalRoutes:visited,syntheticData:true,storedQwenWrite:mutate==='yes',draftRetained:true,keyboardTabs:true,focusRestored:true,ASRVisible:true,errors,offOriginRequests:blocked,cloudOps,preSettingsWrites:writes.slice(0,writesAtStart),writes:writes.slice(writesAtStart),azureCliModeRenderedNoSignIn:true,azureLoginAndTestVisibleAfterScroll:true,dirtyKeyBlocksTestAndDiscover:true,azureAddressAboveFold:true,invalidTabRevealedAndFocused:true,sameSettingsDialog:true,threeTruthfulStatusCells:true,modelCountMatchesActualRows:true,modelOptionsExpanded:true,dirtyBreadcrumbGuard:true,additionalDialogsOpened:0,existingMobileDrawerDialogs:existingDialogs-1,viewportHeight:724};
fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
}catch(e){if(page)await page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});const states=page?await page.evaluate(()=>({body:document.querySelector('[role=dialog]')?.innerText.slice(0,650),buttons:[...document.querySelectorAll('[role=dialog] button')].map(x=>x.getAttribute('aria-label')||x.innerText).slice(0,20),tabs:[...document.querySelectorAll('[role=tab]')].map(x=>x.innerText),focused:document.activeElement?.outerHTML.slice(0,130)})).catch(()=>({})):{};fs.writeFileSync(path.join(out,'qa-state.json'),JSON.stringify(states));throw Error(step+': '+String(e.message).replace(/https?:\/\/\S+/g,'[url]').slice(0,370));}finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
