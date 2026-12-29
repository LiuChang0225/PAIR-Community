// Read-only QA of a prior isolated synthetic host. Never print an owner launch URL or examine installed user profiles.
const {readFileSync,existsSync,mkdirSync,writeFileSync,realpathSync}=require('node:fs'),{join,resolve,basename}=require('node:path'),assert=require('node:assert/strict');
const sdk=process.env.DSH_BUILD_WORKSPACE;if(!sdk)throw Error('DSH_BUILD_WORKSPACE required');
const {chromium}=require(join(sdk,'node_modules/.pnpm/playwright-core@1.61.1/node_modules/playwright-core'));
const [runArg,logName='runtime2.log',host='stock',release='alpha2',theme='light',locale='en-US',scenario='absent']=process.argv.slice(2),run=realpathSync(runArg);
if(!existsSync(join(run,'.pair-provider-test-fixture'))||basename(logName)!==logName||!['stock','pair'].includes(host)||!/^alpha[0-9]+$/.test(release)||!['dark','light'].includes(theme)||!['zh-CN','en-US'].includes(locale)||!['absent','signed','cold','review','catalog-illustration','expired'].includes(scenario))throw Error('Isolated, expressly marked synthetic fixture required');
const url=readFileSync(join(run,logName),'utf8').match(/https?:\/\/127\.0\.0\.1[^\s]+/u)?.[0];if(!url)throw Error('No isolated owner launch found');
const origin=new URL(url).origin,out=join(run,'screen-'+release+'-'+theme+'-'+locale+'-'+scenario);
const marker=release==='alpha6'?'':('-'+release),manualAlias='manual-verified'+marker,qwenDisplay='Acceptance Qwen'+marker;
let pageRef;const targets=['github-copilot','azure','qwen-bailian','opencode-go'];mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({executablePath:process.env.PAIR_STUDIO_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{const context=await browser.newContext({locale,colorScheme:theme,viewport:{width:1500,height:1120}});const page=await context.newPage(),errors=[],remote=[],paths=[];pageRef=page;page.on('pageerror',e=>errors.push(e.name));page.on('request',r=>{const u=new URL(r.url());if(u.origin===origin && /\/api\/pairProvider(Studio|Accounts)\//u.test(u.pathname))paths.push(u.pathname)});
await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();remote.push(u.hostname);return r.abort()});page.on('response',async response=>{const u=new URL(response.url());if(u.origin===origin&&u.pathname.endsWith('/api/pairProviderStudio/confirm')){let details='';try{const body=await response.json();details=JSON.stringify({keys:Object.keys(body??{}),resultKeys:Object.keys(body?.result??{}),error:body?.result?.error?.code??body?.result?.code??body?.error?.code??body?.code??null,reason:String(body?.result?.error?.message??body?.result?.message??body?.error?.message??body?.message??'').replace(/[A-Fa-f0-9-]{24,}/g,'[id]').slice(0,320)});}catch{}writeFileSync(join(out,'confirm-transport.json'),JSON.stringify({status:response.status(),details})+'\n');}});page.setDefaultTimeout(8000);
await page.goto(url);await page.waitForTimeout(1700);const btn=matcher=>page.getByRole('button',{name:matcher}).first();
await page.getByRole('button',{name:/Settings|Account menu|设置|账号菜单|账户菜单/}).first().waitFor();
for(const name of ['Continue','Add API Key','Configure later','继续','添加 API 密钥','稍后配置']){const b=page.getByRole('button',{name,exact:true});if(await b.isVisible())await b.click();}
await btn(/^Settings$|^设置$|^Account menu$|^账号菜单$|^账户菜单$/).click();const m=page.getByRole('menuitem',{name:/Settings|设置/}).first();await Promise.race([m.waitFor({timeout:3000}),btn(/^Models$|^模型$/).waitFor({timeout:3000})]).catch(()=>{});if(await m.isVisible())await m.click();await page.waitForTimeout(350);
await btn(/^Models$|^模型$/).click();const deep=page.getByRole('button',{name:/account and model diagnostics|账户与模型诊断/i}).last();await deep.click();
const panel=page.locator('section.pair-provider-health');await panel.waitFor();
const provider=panel.getByRole('combobox').first();await provider.locator('option').nth(3).waitFor({state:'attached'});
for(const id of targets){await provider.selectOption(id);await panel.scrollIntoViewIfNeeded();assert.equal(await provider.inputValue(),id);const visible=await panel.innerText();assert.match(visible,/Not tested|尚未测试|not tested/i);assert(visible.toLowerCase().includes('fixture-'));await panel.screenshot({path:join(out,id+'.png')});}
if(scenario==='expired'){
 await provider.selectOption('azure');
 const countPath=join(run,'fixture-token-counts');const counts=()=>!existsSync(countPath)?0:readFileSync(countPath,'utf8').split('\n').filter(x=>x==='inference-token').length;
 const before=counts();await panel.getByRole('button',{name:/^Test connection$|^测试连接$/}).click();
 await panel.getByText(/需要重新验证|请重新验证|重新验证 Azure|renew|reauthenticat|sign in again/i).first().waitFor({timeout:20000});
 await page.waitForFunction(()=>document.querySelector('.pair-provider-health')?.getAttribute('aria-busy')==='false',{timeout:20000});
 const after=counts();assert.equal(after-before,1,'native check must obtain a synthetic token once and never auto-retry');
 assert.equal(paths.filter(x=>x.endsWith('/testRoute')).length,1,'one deliberate test only');assert.deepEqual(errors,[]);
 const metrics=await panel.locator('.metric strong').allTextContents();assert.match(metrics[2],/^未执行$|^Not tested$|^Not run$/i);assert.match(metrics[1],/^未确认$|^Unknown$|^Not confirmed$|^Unconfirmed$/i);
 const note=panel.locator('.panel');await note.evaluate(e=>e.scrollIntoView({block:'center'}));await note.screenshot({path:join(out,'azure-reauth.png')});
 const result={host,release,scenario,nativeSingleModelCheck:true,syntheticTokenReturn:'AADSTS50076',credentialAttempts:after-before,model:'not-tested',transport:'unknown',automaticRetries:0,backendCloudOrInferenceCalls:0,pageErrors:errors};writeFileSync(join(out,'receipt.json'),JSON.stringify(result)+'\n');console.log(JSON.stringify(result));return;
}
// The native footer and four branched tabs are real, not a standalone mock. Use only a harmless
// synthetic display label to prove ConfigForm.mutate and native persistence on both hosts.
await provider.selectOption('qwen-bailian');
await panel.getByRole('button',{name:/Edit PAIR model configuration|编辑 PAIR 模型配置/}).click();
const editor=page.locator('section.pair-owned-route');await editor.waitFor();
const general=editor.getByRole('tab',{name:/^General$|^通用$/}),modelsTab=editor.getByRole('tab',{name:/^Models$|^模型$/}),advanced=editor.getByRole('tab',{name:/^Advanced$|^高级$/});
await general.click();const display=editor.getByRole('textbox',{name:/display name|供应商名称/i});await display.waitFor();
if(scenario==='signed'){assert(await display.isEnabled());await display.fill(qwenDisplay);await editor.getByRole('button',{name:/^Save configuration$|^保存配置$/}).click();await editor.getByText(/Configuration saved. No test request|已保存配置。没有自动/).waitFor();}
if(scenario==='cold')assert.equal(await display.inputValue(),qwenDisplay,'true ConfigForm write missing after restart');
await editor.screenshot({path:join(out,'qwen-settings-general.png')});
await modelsTab.click();assert((await editor.locator('input').evaluateAll(xs=>xs.map(x=>x.value))).some(v=>v.startsWith('fixture-')));
await editor.screenshot({path:join(out,'qwen-settings-models.png')});
await advanced.click();await editor.screenshot({path:join(out,'qwen-settings-advanced.png')});
await editor.locator('.head button').click();await deep.click();await panel.waitFor();await provider.selectOption('azure');
const setup=panel.getByRole('button',{name:/Azure/}).last();await setup.click();const az=page.locator('section.pair-azure-studio');await az.waitFor();
const detect=az.getByRole('button',{name:/Detect local account|检测本机/}),edit=az.getByRole('button',{name:/Edit configuration.*detect account|编辑配置.*重新检测账号/}),begin=detect.or(edit);
await begin.first().waitFor();await page.waitForFunction(()=>document.querySelector('.pair-azure-studio')?.getAttribute('aria-busy')==='false'&&!document.querySelector('.pair-azure-studio .status[role="status"]')?.textContent?.includes('Reading local settings'),{timeout:8000});await begin.first().waitFor();assert(await begin.first().isEnabled(),'real adapter did not enroll; read-only is not a pass');
await az.screenshot({path:join(out,'azure-setup.png')});
if(scenario==='cold'){
 const snap=await az.innerText();assert(snap.includes(manualAlias),'native saved alias did not survive cold restart');assert(snap.includes('fixture-azure-saved'),'existing saved alias disappeared');assert(snap.includes('demo@example.invalid'),'explicit bound account did not survive restart');assert.deepEqual(errors,[]);
 const data={host,release,scenario,source:'actual native owner UI after cold restart',qwenNativeConfigFormSaved:true,preservedOldAlias:true,persistedNewAlias:true,account:'synthetic',pageErrors:errors};writeFileSync(join(out,'receipt.json'),JSON.stringify(data,null,2)+'\n');console.log(JSON.stringify(data));return;
}
// 'review' is an actual Host invocation. The OPTIONAL 'catalog-illustration' fixtures ONLY the
// two ARM-derived HTTP responses for screenshot composition; separate artifacts/receipts never count
// as cloud or end-to-end ARM acceptance, and every other RPC still runs on the real Host.
if(scenario==='catalog-illustration'){
 for(const name of ['resources','deployments']){
  await page.route(origin+'/api/pairProviderStudio/'+name,async route=>{
   const response=await route.fetch();const body=await response.json();assert(body?.type&&body?.result&&typeof body.result.ok==='boolean');
   const endpoint='https://existing-ci-fixture.openai.azure.com/openai/v1';const value=name==='resources'?[{name:'existing-ci-fixture',resourceGroup:'knowledge-fixture',location:'swedencentral',kind:'OpenAI',endpoint}]:
    {endpoint,models:[{id:'engineering-chat',name:'example-chat',modelName:'example-chat',modelVersion:'2026-01-01'},{id:'technical-review',name:'example-reasoning',modelName:'example-reasoning'}]};
   await route.fulfill({response,json:{...body,result:{ok:true,value}}});
  });
 }
}
await begin.first().click();
if(scenario==='review'||scenario==='catalog-illustration'){
 const confirm=az.getByRole('button',{name:/Use this account|确认使用此账号/});await confirm.waitFor();await confirm.click();await az.getByText(/Confirmed for this setup|已确认，用于本次配置/).first().waitFor();
 await page.waitForFunction(()=>document.querySelector('.pair-azure-studio')?.getAttribute('aria-busy')==='false',{timeout:20000});
 const resources=az.locator('.block').filter({has:page.locator('input[type=url]')});await resources.scrollIntoViewIfNeeded();
 if(scenario==='catalog-illustration'){await az.getByText('engineering-chat',{exact:true}).waitFor();await az.getByText('engineering-chat',{exact:true}).click();}
 // Browser clips must respect the scrollable native settings viewport. Capture the visible
 // section itself, without reflowing production CSS or altering the default theme.
 const target=scenario==='review'?az.locator('.block').first():resources;
 await target.evaluate(e=>e.scrollIntoView({block:'center'}));await page.waitForTimeout(180);
 const clip=await target.evaluate(e=>{let a=e.getBoundingClientRect();let b={left:a.left,top:a.top,right:a.right,bottom:a.bottom};for(let p=e.parentElement;p;p=p.parentElement){if(['auto','hidden','scroll','clip'].includes(getComputedStyle(p).overflowY)){const r=p.getBoundingClientRect();b.top=Math.max(b.top,r.top);b.bottom=Math.min(b.bottom,r.bottom);}}return {x:Math.max(0,b.left),y:Math.max(0,b.top),width:Math.min(innerWidth,b.right)-Math.max(0,b.left),height:Math.min(innerHeight,b.bottom)-Math.max(0,b.top)}});
 assert(clip.height>120);await page.screenshot({path:join(out,'azure-detail.png'),clip});
 assert.deepEqual(errors,[]);writeFileSync(join(out,'receipt.json'),JSON.stringify({host,release,scenario,actualNativeShell:true,configuredRealHostAccount:false,sourceOfDeployments:scenario==='review'?'not available offline':'two labelled synthetic HTTP response fixtures',pageErrors:errors})+'\n');console.log(scenario+' screenshot complete');return;
}
let state='';
if(scenario==='signed'){
 const confirm=az.getByRole('button',{name:/Use this account|确认使用此账号/});await confirm.waitFor();await confirm.click();
 await az.getByText(/Confirmed for this setup|已确认，用于本次配置/).first().waitFor();
 await page.waitForFunction(()=>document.querySelector('.pair-azure-studio')?.getAttribute('aria-busy')==='false',{timeout:20000});
 const urlField=az.locator('input[type=url]');assert.match(await urlField.inputValue(),/existing-ci-fixture/);
 await az.locator('textarea').fill(manualAlias);
 const save=az.getByRole('button',{name:/Save configuration|保存配置/}).first();assert(await save.isEnabled());await save.click();
 await az.getByText(/Configuration saved. No inference request|已保存配置。未自动发送推理/).first().waitFor({timeout:15000});
 assert((await az.innerText()).includes(manualAlias));await az.screenshot({path:join(out,'azure-confirmed-saved.png')});
 state='synthetic account confirmed; ARM credential unavailable; manual alias persisted by native host';
}else{
const install=az.getByRole('link',{name:/Install.*Azure CLI|Azure CLI.*install|安装.*Azure CLI|安装指南/i});await install.first().waitFor();assert.equal(await install.first().getAttribute('href'),'https://learn.microsoft.com/cli/azure/install-azure-cli');
assert.equal(await az.getByRole('button',{name:/Save configuration|保存配置/}).first().isEnabled(),false);await az.screenshot({path:join(out,'azure-unavailable.png')});state='no installed CLI; actionable Microsoft install guide';}
await page.screenshot({path:join(out,'native-settings-context.png')});
assert.deepEqual(errors,[]);const sensitive=paths.filter(x=>/\/(testRoute|checkConnection|resources|deployments|login|signin)$/.test(x));if(scenario==='signed'){assert(sensitive.some(x=>x.endsWith('/resources')));assert(!sensitive.some(x=>/(testRoute|checkConnection|login|signin|test)$/.test(x)));}else assert.deepEqual(sensitive,[]);
const themeBackground=await az.evaluate(e=>getComputedStyle(e).backgroundColor);const data={host,release,theme,themeBackground,locale,ui:'actual native Host + Chrome',screenshots:targets.length+5,targets,adapterWritable:true,syntheticCredentialsOnly:true,scenario,azureCli:state,noImplicitModelTest:true,mutatedInference:false,remoteRequestsBlocked:remote.length,pageErrors:errors,observedPaths:[...new Set(paths)]};writeFileSync(join(out,'receipt.json'),JSON.stringify(data,null,2)+'\n');console.log(JSON.stringify(data));
}catch(error){if(pageRef){writeFileSync(join(out,'last-visible.txt'),(await pageRef.locator('body').innerText()).slice(-7000));await pageRef.screenshot({path:join(out,'last-visible.png')}).catch(()=>{});}throw error;}finally{await browser.close()}})().catch(e=>{console.error('Native UI failed: '+String(e).replace(/token=\S+/giu,'[redacted]').slice(0,500));process.exitCode=1});
