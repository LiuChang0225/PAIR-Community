/* Native Settings + actual owner RPC and fake SDK-only qualified host.
   Entra remains staged/cancelled; CLI setup commits to an isolated profile.
   Copilot inference results are explicitly browser transport fixtures. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PAIR_STUDIO_PLAYWRIGHT||'playwright-core');
const run=fs.realpathSync(process.argv[2]),profile=path.join(run,'data/profiles/web/cordis.patch.yml'),out=path.join(run,'screens');
const log=fs.readFileSync(path.join(run,'host.log'),'utf8'),url=log.match(/http:\/\/127\.0\.0\.1[^\s]+/)?.[0];
if(!url||!fs.existsSync(path.join(run,'.pair-provider-test-fixture'))||!fs.readFileSync(profile,'utf8').includes('PAIR_QA_SYNTHETIC_QWEN_REFERENCE'))throw Error('Explicit synthetic host required');
const origin=new URL(url).origin;fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PAIR_STUDIO_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const ctx=await browser.newContext({locale:'zh-CN',colorScheme:'light',viewport:{width:1280,height:724},deviceScaleFactor:1}),p=await ctx.newPage();
 const errors=[],offOrigin=[],fakeChecks=[],setupCalls=[],genericWrites=[];let copilotReady=false,checkReason='quota-exhausted',checkStatus=429,step='startup';
 p.on('pageerror',error=>errors.push(error.name));p.setDefaultTimeout(8000);
 const diagnostic=[];p.on('response',async response=>{const u=new URL(response.url());if(u.origin===origin&&u.pathname.startsWith('/api/pairProviderAccounts/azureSetup')){try{const body=await response.json();diagnostic.push({method:u.pathname.split('/').at(-1),status:response.status(),ok:body.result?.ok,reason:/^PAIR_AZURE_[A-Z_]+$/.test(body.result?.error?.message??'')?body.result.error.message:undefined,code:body.result?.error?.code,gateway:body.result?.error?.code==='gateway/arguments-invalid'?body.result.error.message:undefined});}catch{diagnostic.push({method:u.pathname.split('/').at(-1),status:response.status()})}}});
 await p.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin){offOrigin.push(u.protocol);return route.abort()}
   if(u.pathname==='/api/settings/mutate')genericWrites.push('mutate');
   if(u.pathname.startsWith('/api/pairProviderAccounts/azureSetup'))setupCalls.push(u.pathname.split('/').at(-1));
   if(u.pathname==='/api/pairProviderAccounts/status'){
     const body=req.postDataJSON();
     if(JSON.stringify(body.payload).includes('github-copilot'))
       return route.fulfill({status:200,json:{type:'server-response',rpcId:body.rpcId,result:{ok:true,value:{authorized:copilotReady}}}});
   }
   if(u.pathname==='/api/pairProviderAccounts/checkConnection'){
     const body=req.postDataJSON();assert(JSON.stringify(body.payload).includes('github-copilot'),'Only Copilot test fixture is permitted');
     assert(JSON.stringify(body.payload).includes('gpt-6.2-sol'),'Fixture test must target explicit selected model');fakeChecks.push(checkReason)
     return route.fulfill({status:200,json:{type:'server-response',rpcId:body.rpcId,result:{ok:true,value:{credential:'configured',transport:'reachable',model:'failed',reason:checkReason,httpStatus:checkStatus,elapsedMs:50,checkedAt:'2026-12-29T00:00:00Z'}}}});
   }
   if(u.pathname==='/api/llm/discoverModels')return route.abort();
   if(u.pathname==='/api/pairProviderAccounts/login')return route.abort();
   return route.continue()
 });
 try {
  await p.goto(url);await p.waitForTimeout(1000);
  const b=name=>p.getByRole('button',{name}).first();
  const preview=p.getByRole('dialog').filter({hasText:/预览版说明|Preview notice|Preview release/}).last();
  if(await preview.isVisible()){await preview.getByRole('button',{name:/^(继续|Continue)$/}).click();await preview.waitFor({state:'hidden'});}
  const welcome=p.getByRole('dialog').filter({hasText:/开始使用|Get started|Welcome|配置 DeepSeek|Configure DeepSeek|配置官方/}).last();
  if(await welcome.isVisible()){const dismiss=welcome.getByRole('button',{name:/^(关闭|Close|稍后配置|Configure later)$/}).first();if(await dismiss.isVisible())await dismiss.click();}
  step='settings';await b(/^Settings$|^设置$|^Account menu$|^账号菜单$|^账户菜单$/).click();
  const menu=p.getByRole('menuitem',{name:/Settings|设置/}).first(),nav=b(/^Models$|^模型$/);
  await Promise.race([menu.waitFor({timeout:2500}),nav.waitFor({timeout:2500})]).catch(()=>{});if(await menu.isVisible())await menu.click();
  await nav.click();
  const dlg=p.getByRole('dialog').last(),edit=name=>dlg.getByRole('button',{name:new RegExp('^(Edit |编辑 )'+name)}).first();
  await edit('Azure OpenAI').waitFor();const pre=fs.readFileSync(profile,'utf8'),writesAtStart=genericWrites.length,dialogCount=await p.getByRole('dialog').count();
  const panel=dlg.locator('[data-pair-primary-route="azure"]'),setup=panel.locator('[data-pair-azure-shared-flow]'),
   e=panel.getByRole('textbox',{name:/API (地址|endpoint)|Base URL|基础 URL/i}).first();
  const auth=panel.locator('select:has(option[value="azure-cli"])').first(),
   tenant=panel.getByRole('textbox',{name:/Microsoft Entra 租户 ID/}),client=panel.getByRole('textbox',{name:/应用（客户端）ID/}),
   save=panel.getByRole('button',{name:/^保存$|^Apply$/}),modelTab=panel.getByRole('tab',{name:/^(模型|Models)\s*\d+$/}),
   generalTab=panel.getByRole('tab',{name:/^(账号与连接|Account & connection)$/}),cancel=panel.getByRole('button',{name:/^(取消|Cancel)$/}).last();
  const sbtn=name=>setup.getByRole('button',{name,exact:true});
  const open=async()=>{await edit('Azure OpenAI').click();await setup.waitFor();assert.equal(await p.getByRole('dialog').count(),dialogCount)};
  const noWrite=()=>{assert.equal(fs.readFileSync(profile,'utf8'),pre,'no configuration writes before explicit save');assert.equal(genericWrites.length,writesAtStart)};
  const assertSetup=async()=>{
    await setup.getByText('qa-engineering-chat',{exact:true}).waitFor();await setup.getByText('qa-technical-review',{exact:true}).waitFor();
    assert.equal(await setup.getByText('qa-embedding-only',{exact:true}).count(),0,'embedding-only must not enter deployment list');
    assert.equal(await e.inputValue(),'https://isolated-ui-qa.openai.azure.com/openai/v1');
  };
  const adopt=async()=>{await setup.getByRole('checkbox',{name:/qa-engineering-chat/}).check();await sbtn('采纳所选部署，待保存').click();await setup.getByText(/已放入当前配置草稿/).waitFor();noWrite()};
  const verifyModels=async()=>{await modelTab.click();const text=await panel.getByRole('tabpanel').innerText();assert.match(text,/verified-deployment-ui-qa/);assert.match(text,/qa-engineering-chat/);assert(!text.includes('qa-embedding-only'));assert.equal(await save.isEnabled(),true)};
  const screenshot=async(name,locator)=>{if(locator)await locator.evaluate(el=>el.scrollIntoView({block:'center'}));await p.waitForTimeout(160);await dlg.screenshot({path:path.join(out,name+'.png')})};
  step='Entra login';await open();assert(await sbtn('在浏览器中登录').isDisabled());await tenant.fill('11111111-1111-4111-8111-111111111111');await client.fill('33333333-3333-4333-8333-333333333333');
  assert(await save.isDisabled());await sbtn('在浏览器中登录').click();await setup.getByText('qa-entra@example.invalid',{exact:true}).waitFor();noWrite();
  await screenshot('entra-candidate',setup.getByText('qa-entra@example.invalid',{exact:true}));
  await sbtn('确认使用此账号').click();await assertSetup();await screenshot('entra-deployments',setup.getByText('qa-engineering-chat',{exact:true}));await adopt();await verifyModels();await screenshot('entra-models');await cancel.click();await edit('Azure OpenAI').waitFor();noWrite();
  step='Entra consent fallback';await open();await tenant.fill('11111111-1111-4111-8111-111111111111');await client.fill('44444444-4444-4444-8444-444444444444');
  await sbtn('使用设备代码登录').click();await setup.getByText('qa-entra@example.invalid',{exact:true}).waitFor();await sbtn('确认使用此账号').click();
  await setup.getByText(/资源发现授权未完成/).waitFor();assert(await sbtn('确认账号与地址（手动填写模型）').isEnabled());await screenshot('entra-manual-fallback',sbtn('确认账号与地址（手动填写模型）'));
  await sbtn('确认账号与地址（手动填写模型）').click();await setup.getByText(/已放入当前配置草稿/).waitFor();noWrite();await cancel.click();await edit('Azure OpenAI').waitFor();noWrite();
  step='Entra ARM401 manual fallback';await open();await tenant.fill('11111111-1111-4111-8111-111111111111');await client.fill('55555555-5555-4555-8555-555555555555');
  await sbtn('在浏览器中登录').click();await setup.getByText('qa-entra@example.invalid',{exact:true}).waitFor();await sbtn('确认使用此账号').click();
  await setup.getByText(/资源管理授权需要重新验证/).waitFor();assert(await sbtn('确认账号与地址（手动填写模型）').isEnabled());await screenshot('entra-arm401-manual',sbtn('确认账号与地址（手动填写模型）'));
  await sbtn('确认账号与地址（手动填写模型）').click();await setup.getByText(/已放入当前配置草稿/).waitFor();noWrite();await cancel.click();await edit('Azure OpenAI').waitFor();noWrite();
  step='CLI unavailable and guide';await open();await auth.selectOption('azure-cli');await sbtn('检测本机 Azure CLI 账号').click();await setup.getByText(/未检测到可用的 Azure CLI/).waitFor();
  assert.equal(await sbtn('在浏览器中登录').count(),0);assert(await setup.getByRole('link',{name:'Windows 官方安装说明'}).isVisible());assert(await setup.getByRole('link',{name:'macOS 官方安装说明'}).isVisible());await screenshot('cli-missing',setup.getByRole('link',{name:'Windows 官方安装说明'}));
  await sbtn('检测本机 Azure CLI 账号').click();await setup.getByText('qa-cli@example.invalid',{exact:true}).waitFor();noWrite();
  await sbtn('确认使用此账号').click();await assertSetup();await screenshot('cli-deployments',setup.getByText('qa-engineering-chat',{exact:true}));await adopt();await verifyModels();await screenshot('cli-adopt-models');noWrite();
  step='CLI canonical commit';await save.click();await edit('Azure OpenAI').waitFor({timeout:9000});
  const post=fs.readFileSync(profile,'utf8');assert.match(post,/qa-cli@example.invalid/);assert.match(post,/qa-engineering-chat/);assert.match(post,/verified-deployment-ui-qa/);assert.match(post,/PAIR_QA_SYNTHETIC_QWEN_REFERENCE/);assert.match(post,/qwen3-asr-flash/);assert(!post.includes('SYNTHETIC_ARM_TOKEN')&&!post.includes('SYNTHETIC_INFERENCE_TOKEN'));assert.equal(genericWrites.length,writesAtStart,'canonical setup used dedicated commit, not generic client mutation');
  step='Copilot native route';await edit('GitHub Copilot').click();const cp=dlg.locator('[data-pair-primary-route="github-copilot"]');await cp.waitFor();
  const check=cp.getByRole('button',{name:'测试连接',exact:true}),statusCheck=cp.getByRole('button',{name:'检查账号记录',exact:true}),selectModel=cp.getByRole('combobox',{name:'待检测模型'});
  await cp.getByRole('button',{name:'登录账号',exact:true}).waitFor();await screenshot('copilot-general',cp.getByRole('button',{name:'登录账号',exact:true}));copilotReady=true;await statusCheck.click();await cp.getByRole('button',{name:'重新登录',exact:true}).waitFor();
  assert.equal(await selectModel.locator('option').count(),2);await selectModel.selectOption('gpt-6.2-sol');
  for(const [reason,status,text] of [['quota-exhausted',429,/额度不足/],['billing-required',402,/提供商返回 HTTP 402/],['forbidden',403,/访问被拒绝/],['rate-limited',429,/请求频率受限/]]){
    checkReason=reason;checkStatus=status;await check.click();await cp.getByText(text).first().waitFor();
  }
  await screenshot('copilot-controlled-diagnostic',cp.getByText(/请求频率受限/).first());
  const cpModels=cp.getByRole('tab',{name:/^(模型|Models)\s*\d+$/});await cpModels.click();await cp.getByRole('button',{name:/^添加模型$|^Add model$/}).click();await cp.getByRole('tab',{name:/账号与连接/}).click();assert(await check.isDisabled(),'dirty Copilot models block old saved-route testing');assert.equal(fakeChecks.length,4);
  await cp.getByRole('button',{name:/^(取消|Cancel)$/}).last().click();await edit('GitHub Copilot').waitFor();
  step='Qwen and Go preserved';for(const [name,id,checkText] of [['Qwen AI','qwen-bailian',/语音识别模型/],['OpenCode Go','opencode-go',/API 密钥/]]){
    await edit(name).click();const block=dlg.locator('[data-pair-primary-route="'+id+'"]');await block.waitFor();assert.match(await block.innerText(),checkText);await block.getByRole('button',{name:/^(取消|Cancel)$/}).last().click();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(offOrigin,[]);
  const receipt={scope:'Mac native UI; true owner remotes + SDK/ARM fake fixtures, no real account/cloud',canonicalCliCommitPersisted:true,existingModelPreserved:true,controlledCopilotChecks:fakeChecks,entraBrowserStageCancelled:true,entraDeviceConsentManualFallback:true,entraArm401ManualFallback:true,cliOfficialInstallMissing:true,zeroPreCommitWrites:true,noGenericMutation:true,asrPreserved:true,offOrigin,errors,setupCalls};
  fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
 }catch(error){fs.writeFileSync(path.join(out,'diagnostic.json'),JSON.stringify(diagnostic,null,2));await p.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});throw Error(step+': '+String(error.message).replace(/https?:\/\/\S+/g,'[url]').slice(0,400))}
 finally{await browser.close()}
})().catch(error=>{console.error(error.message);process.exitCode=1});
