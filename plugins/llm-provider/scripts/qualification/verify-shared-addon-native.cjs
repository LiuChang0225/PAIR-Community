// Real stock/P AIR Settings and exact installed plugin with the marked, synthetic
// SDK/ARM transport. Never reveal host bootstrap URL or access-token strings.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require(process.env.PAIR_STUDIO_PLAYWRIGHT||'playwright-core');
const [fixture,host,mode,theme='light']=process.argv.slice(2),root=fs.realpathSync(fixture);
if(!fs.existsSync(path.join(root,'.pair-provider-test-fixture'))||!['pair','stock'].includes(host)||!['entra','azure-cli'].includes(mode))throw Error('Synthetic fixture required');
const hostURL=fs.readFileSync(path.join(root,'shared-host.log'),'utf8').match(/https?:\/\/127\.0\.0\.1[^\s]+/u)?.[0];
if(!hostURL)throw Error('Host has not started');
const proof=JSON.parse(fs.readFileSync(path.join(root,'shared-preload-ready'),'utf8'));
if(proof.mode!=='synthetic-sdk-and-arm'||proof.pid!==Number(fs.readFileSync(path.join(root,'shared-host.pid'),'utf8')))throw Error('Explicit synthetic SDK/ARM loader for this exact process was not verified; never click login');
process.kill(proof.pid,0); // host must still be running
const origin=new URL(hostURL).origin,config=path.join(root,host==='stock'?'dsh/profiles/pair-provider-fixture':'work/profile/profiles/web');
const packageDir=path.join(config,'node_modules/@pair/llm-provider-bundle');
assert.equal(JSON.parse(fs.readFileSync(path.join(packageDir,'package.json'),'utf8')).version,'0.4.0-alpha.12');
const yaml=path.join(config,'cordis.patch.yml');
function ownedSettings(){const raw=require('node:child_process').execFileSync('python3',['-c','import json,sys,yaml; data=yaml.load(open(sys.argv[1]),Loader=yaml.BaseLoader); print(json.dumps([x.get("config") for x in data if isinstance(x,dict) and x.get("id")=="pair-provider-routes"],sort_keys=True))',yaml],{encoding:'utf8'});return raw.trim();}
const out=path.join(root,'result-'+mode);fs.mkdirSync(out,{recursive:true});let mark='start',page;
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.PAIR_STUDIO_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try{
 const p=await browser.newPage({viewport:{width:1280,height:900},locale:'zh-CN',colorScheme:theme,deviceScaleFactor:1});
 page=p;const errors=[],blocked=[];p.on('pageerror',e=>errors.push(e.name));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){blocked.push(u.protocol);return r.abort();}return r.continue();});p.setDefaultTimeout(11000);
 await p.goto(hostURL);await p.waitForTimeout(1200);const b=(n,s=p)=>s.getByRole('button',{name:n}).first();
 for(const name of ['继续','Continue','稍后配置','Configure later','Add API Key','添加 API 密钥']){let x=b(name);if(await x.isVisible())await x.click();}
 mark='settings';await b(/^Settings$|^设置$|^Account menu$|^账号菜单$|^账户菜单$/).click();
 const mi=p.getByRole('menuitem',{name:/Settings|设置/}).first(),nv=b(/^模型$|^Models$/);
 await Promise.race([mi.waitFor({timeout:2500}),nv.waitFor({timeout:2500})]).catch(()=>{});if(await mi.isVisible())await mi.click();await nv.click();
 const footer=b(/^配置 PAIR 提供商$|^Configure PAIR providers$/),cards=p.getByRole('button',{name:/^配置此 PAIR 路由|^Configure PAIR route/});
 await Promise.any([footer.waitFor(),cards.first().waitFor()]);
 if(await footer.isVisible()){await footer.click();await b(/^配置 Azure OpenAI$/).click();}
 else {let found=false;for(const card of await cards.all()){const text=await card.evaluate(el=>{let n=el;for(let i=0;n&&i<9;i++,n=n.parentElement){if(n.querySelectorAll('.pair-provider-studio-entry').length>1)break;const t=n.querySelector('h3,h4,[class*=name i],[class*=title i]');if(t?.textContent?.trim())return n.innerText.slice(0,320);}return '';});if(/Azure OpenAI|PAIR Azure/i.test(text)){await card.click();found=true;break;}}assert(found,'Azure keyed add-on card');}
 const owner=p.getByRole('dialog').filter({has:p.locator('.ps-surface:visible')});assert.equal(await owner.count(),1);
 await b(/配置 Azure 账号和实际部署|Set up Azure account and deployments/,p.locator('.pair-owned-route:visible')).click();
 const w=p.locator('.azsh:visible');const auth=w.locator('select').first();await auth.waitFor();
 const before=ownedSettings();mark='auth';await auth.selectOption(mode);
 if(mode==='entra'){
  await w.getByLabel('公司租户 ID',{exact:true}).fill('11111111-1111-1111-1111-111111111111');await w.getByLabel('应用（客户端）ID',{exact:true}).fill('33333333-3333-3333-3333-333333333333');
  await b(/^在浏览器中登录$/,w).click();await w.getByText('engineer@example.invalid',{exact:true}).waitFor();
 }else{await b(/^检测本机 Azure CLI 账号$/,w).click();await w.getByText('demo@example.invalid',{exact:true}).waitFor();}
 await owner.screenshot({path:path.join(out,'01-candidate.png')});
 await b(/^确认使用此账号$/,w).click();await w.getByText(/账号已确认.*待保存配置/).waitFor();
 const sub=w.getByLabel('选择订阅',{exact:true});await sub.waitFor();
 if(await sub.inputValue()!=='22222222-2222-2222-2222-222222222222')await sub.selectOption('22222222-2222-2222-2222-222222222222');
 const resource=w.getByLabel('选择 Azure 资源',{exact:true});
 await resource.locator('option').filter({hasText:/fixture-openai/}).waitFor({state:'attached'});
 if(await resource.inputValue()!=='https://fixture-openai.openai.azure.com/openai/v1')await resource.selectOption('https://fixture-openai.openai.azure.com/openai/v1');
 mark='deployments';await w.getByText('qa-deployed-chat',{exact:true}).waitFor();
 assert.equal(await w.getByText('qa-embedding-excluded',{exact:true}).count(),0,'embedding route must not be offered as chat deployment');
 await w.getByRole('checkbox',{name:/qa-deployed-chat/}).check();
 await owner.screenshot({path:path.join(out,'02-deployments.png')});
 const adopt=b(/采纳所选部署，待保存/,w);await adopt.click();
 mark='stage pre-save';await p.waitForFunction(()=>{const s=[...document.querySelectorAll('.azsh button')].find(e=>e.innerText==='保存配置');return s&&!s.disabled;});
 assert(ownedSettings()===before,'stage must not mutate its provider settings; unrelated host bootstrap changes allowed');
 await owner.screenshot({path:path.join(out,'03-staged.png')});
 mark='commit';await b(/^保存配置$/,w).click();await w.getByText(/已保存配置和账号确认。尚未测试实际模型/).waitFor();
 const after=fs.readFileSync(yaml,'utf8');assert(after.includes('qa-deployed-chat')&&after.includes('fixture-openai.openai.azure.com/openai/v1'));
 assert(after.includes('authMode: '+mode),'mode saved in real add-on profile');assert(after.includes('fixture-qwen')&&after.includes('fixture-copilot'));
 const counters=fs.readFileSync(path.join(root,'shared-azure-counters'),'utf8').split('\n').filter(Boolean);
 assert(counters.includes('arm:resources')&&counters.includes('arm:deployments'));
 if(mode==='entra')assert(counters.includes('authenticate:inference')&&counters.includes('authenticate:arm')&&counters.includes('arm:subscriptions'));
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);assert.equal(await p.evaluate(()=>visualViewport.scale),1);
 const receipt={host,mode,theme,realSettings:true,scope:'Actual pinned RC1 source-host owner RPC with explicitly verified synthetic SDK/ARM preload; standard package install was independently checked against original packaged hosts.',installedPluginVersion:'0.4.0-alpha.12',sameSettingsDialog:true,stageDidNotWrite:true,realSettingsCommit:true,embeddingExcluded:true,explicitAccountConfirm:true,actualDeploymentID:true,unrelatedRoutesPreserved:true,syntheticSDK:true,counters,noRealCloud:true,pageErrors:errors,blockedExternal:blocked,archiveSha256:crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../../dist/cordis/pair-llm-provider-bundle-0.4.0-alpha.12.tgz'))).digest('hex')};
 fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
 }catch(e){if(page){await page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});const safe=await page.evaluate(()=>({buttons:[...document.querySelectorAll('[role=dialog] button')].filter(e=>e.offsetParent!==null).map(e=>e.innerText).slice(-25),azsh:document.querySelectorAll('.azsh').length,shared:document.querySelectorAll('[data-pair-azure-shared-flow]').length,legacy:document.querySelectorAll('.pair-azure-studio').length,dialogCount:document.querySelectorAll('[role=dialog]').length})).catch(()=>null);fs.writeFileSync(path.join(out,'state.json'),JSON.stringify(safe))}throw Error(mark+': '+String(e.message).replace(/https?:\/\/\S+/g,'[url]').slice(0,300));}finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
