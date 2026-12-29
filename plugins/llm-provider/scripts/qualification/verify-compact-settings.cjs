// Non-user synthetic profile, local browser only, no real identity or inference.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PAIR_STUDIO_PLAYWRIGHT||'playwright-core');
const [dir,argHost,theme,width='1280',large='no',persistence='draft']=process.argv.slice(2);
const work=fs.realpathSync(dir);
if(!fs.existsSync(path.join(work,'.pair-provider-test-fixture'))||!['pair','stock'].includes(argHost)||!['dark','light'].includes(theme)||!['draft','write','read','reauth'].includes(persistence))throw Error('Synthetic host required.');
const fixtureRevision=process.env.PAIR_STUDIO_FIXTURE_REV||'alpha10';if(!/^[a-zA-Z0-9-]{1,64}$/.test(fixtureRevision))throw Error('Invalid fixture revision.');
const log=fs.readFileSync(path.join(work,'runtime-'+fixtureRevision+'-signed.log'),'utf8'),url=log.match(/https?:\/\/127\.0\.0\.1[^\s]+/u)?.[0];
if(!url)throw Error('No synthetic host is ready.');const origin=new URL(url).origin;
const installedConfig=argHost==='pair'?'work/profile/profiles/web':'dsh/profiles/pair-provider-fixture';
const install=JSON.parse(fs.readFileSync(path.join(work,installedConfig,'node_modules/@pair/llm-provider-bundle/package.json'),'utf8'));
if(install.version!=='0.4.0-alpha.10')throw Error('Unexpected installed plugin version.');
const crypto=require('node:crypto'),hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const repo=path.resolve(__dirname,'../..'),archive=path.join(repo,'dist/cordis/pair-llm-provider-bundle-'+install.version+'.tgz');
const pkgSha=hash(archive),qual=path.join(work,'alpha10-'+pkgSha.slice(0,12));fs.mkdirSync(qual,{recursive:true});
const out=path.join(qual,['compact',theme,width,large,...(persistence==='draft'?[]:[persistence])].join('-'));fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.PAIR_STUDIO_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
if(persistence==='reauth'){assert.equal(fs.readFileSync(path.join(work,'fixture-cli/az'),'utf8'),fs.readFileSync(path.join(__dirname,'azure-cli-fixture.sh'),'utf8'),'reauth check requires exact local dummy Azure CLI');}
let step='load',pageRef,permitOneFakeTest=false,fakeTests=0;try{const context=await browser.newContext({viewport:{width:Number(width),height:Number(width)<800?780:900},locale:'zh-CN',colorScheme:theme,deviceScaleFactor:1});
const p=await context.newPage(),errors=[],forbidden=[],remote=[];pageRef=p;p.on('pageerror',e=>errors.push(e.name));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){remote.push(u.protocol);return r.abort();}if(permitOneFakeTest&&persistence==='reauth'&&u.pathname==='/api/pairProviderStudio/testRoute'&&/azure/.test(r.request().postData()??'')){permitOneFakeTest=false;fakeTests++;return r.continue();}
if(/\/api\/pairProviderStudio\/(login|signin|testRoute|check|resources|deployments|confirm|save|probe)$/.test(u.pathname)){forbidden.push(u.pathname.split('/').at(-1));return r.abort();}return r.continue();});p.setDefaultTimeout(9500);
await p.goto(url);if(Number(width)<700){const sidebar=p.getByRole('button',{name:/^打开侧边栏$|^Open sidebar$/}).first();await sidebar.waitFor();await sidebar.click();}await p.getByRole('button',{name:/Settings|Account menu|设置|账号菜单|账户菜单/}).first().waitFor();await p.waitForTimeout(1500);const btn=(n,scope=p)=>scope.getByRole('button',{name:n}).first();
for(const name of ['Continue','Add API Key','Configure later','继续','添加 API 密钥','稍后配置']){const b=btn(new RegExp('^'+name+'$'));if(await b.isVisible())await b.click();}
step='host settings';const s=btn(/^Settings$|^设置$|^Account menu$|^账号菜单$|^账户菜单$/);await s.click();const mi=p.getByRole('menuitem',{name:/Settings|设置/}).first();
const mt=btn(/^Models$|^模型$/);await Promise.race([mt.waitFor({timeout:2500}),mi.waitFor({timeout:2500})]).catch(()=>{});if(await mi.isVisible())await mi.click();await p.waitForTimeout(350);await mt.click();
if(large==='yes')await p.addStyleTag({content:'html{font-size:125%!important}'});
const entry=p.locator('.pair-provider-studio-entry'),footer=btn(/^配置 PAIR 提供商$|^Configure PAIR providers$/),card=p.getByRole('button',{name:/^Configure PAIR route|^配置此 PAIR 路由/});
await Promise.any([footer.waitFor(),card.first().waitFor()]).catch(async()=>{throw Error('no entries; '+(await p.getByRole('button').allTextContents()).slice(-15).join(' | ').slice(0,300));});
const baselineDialogs=await p.getByRole('dialog').count();assert(baselineDialogs>=1);
let initial='';async function choose(id){const name={'qwen-bailian':'Qwen AI / 百炼',azure:'Azure OpenAI','github-copilot':'GitHub Copilot'}[id];
 if(await footer.isVisible()){initial='single footer fallback';await footer.focus();await footer.press('Enter');
   const b=p.getByRole('button',{name:'配置 '+name,exact:true});await b.click();}
 else{initial='keyed add-on card';const all=await card.all();assert(all.length>0,'no supported add-on entry');
   const target=p.locator('.pair-provider-studio-entry').filter({has:card}).filter({hasNot:p.locator('.ps-surface')});
   let matched=false;for(const b of all){const context=await b.evaluate(el=>{let n=el;for(let i=0;n&&i<9;i++,n=n.parentElement){if(n.querySelectorAll('.pair-provider-studio-entry').length>1)break;const title=n.querySelector('h3,h4,[class*=name i],[class*=title i]');if(title&&title.textContent.trim())return n.innerText.slice(0,320);}return '';});
    if((id==='azure'?/Azure OpenAI|PAIR Azure/i:id==='qwen-bailian'?/Qwen|百炼/i:/Copilot/i).test(context)){await b.click();matched=true;break;}}
   if(!matched)throw Error('Provider card not addressable: '+id+' card count '+await target.count());}
 await p.locator('.ps-surface .pair-owned-route:visible').waitFor();}
async function listBack(){const editor=p.locator('.ps-surface .pair-owned-route:visible');await btn(/^返回$|^Back$/,editor).click();
 if(initial==='single footer fallback'){assert.equal(await p.getByRole('button',{name:/^(配置|Configure) (Qwen AI|Azure OpenAI|GitHub Copilot)/}).evaluateAll(buttons=>buttons.some(b=>b===document.activeElement)),true,'focus not returned to provider row');await btn(/^收起$|^Close$/,p.locator('.ps-surface')).click();}}
const w=p.locator('.ps-surface .pair-owned-route:visible');
step='entry';await choose('qwen-bailian');await w.getByRole('tab',{name:/通用|General/}).waitFor();
const ownerDialogs=p.getByRole('dialog');assert.equal(await ownerDialogs.count(),baselineDialogs,'the plugin must not add any dialog; narrow hosts may already have a separate navigation drawer');
const owner=ownerDialogs.filter({has:p.locator('.pair-provider-studio-entry .ps-surface')});assert.equal(await owner.count(),1,'exactly one owning host Settings dialog');const dlg=owner.first();assert.equal(await w.evaluate(e=>!!e.closest('[role=dialog],dialog')),true);
const size=await dlg.boundingBox();const geom=await p.evaluate(()=>({viewport:innerWidth,cssViewport:document.documentElement.clientWidth,devicePixelRatio,scale:visualViewport.scale}));
assert.equal(geom.scale,1);assert(size.width<=Math.min(Number(width),1080),'modal exceeds compact parent');
await dlg.screenshot({path:path.join(out,'01-general.png')});
step='edit and retain';const name=w.getByRole('textbox',{name:/供应商名称|Provider display name/});const prior=await name.inputValue();
const savedMarker='Compact qualification alpha10 '+argHost;
if(persistence==='read')assert.equal(prior,savedMarker,'real form write must persist after process restart');
const marker='Compact fixture unsaved';await name.fill(marker);
const models=w.getByRole('tab',{name:/^模型$|^Models$/});const gen=w.getByRole('tab',{name:/通用|General/});await gen.focus();await gen.press('ArrowRight');
assert.equal(await models.getAttribute('aria-selected'),'true');const details=w.getByRole('button',{name:/编辑模型详情|Edit model details/}).first();await details.waitFor();
assert.equal(await details.getAttribute('aria-expanded'),'false');await details.focus();await details.press('Enter');assert.equal(await details.getAttribute('aria-expanded'),'true');
await dlg.screenshot({path:path.join(out,'02-model-details.png')});
await gen.click();assert.equal(await name.inputValue(),marker);await name.fill(persistence==='write'?savedMarker:prior);
if(persistence==='write'){await btn(/^保存配置$|^Save configuration$/,w).click();await w.getByText(/已保存配置。没有自动|Configuration saved. No test request/).waitFor();}
await listBack();
step='azure';await choose('azure');const azi=btn(/配置 Azure 账号和实际部署|Set up Azure account and deployments/,w);await azi.click();
const aw=p.locator('.ps .pair-azure-studio:visible');await aw.waitFor();await p.waitForFunction(()=>document.querySelector('.ps .pair-azure-studio')?.getAttribute('aria-busy')==='false');
await dlg.screenshot({path:path.join(out,'03-azure.png')});
const azClose=aw.getByRole('button').first();await azClose.click();assert.equal(await azi.evaluate(e=>e===document.activeElement),true,'focus not returned from Azure');
step='Azure diagnostics uses CLI workspace';
const azDiag=btn(/查看连接与测试|Connection and test/,w);await azDiag.click();
const ah=p.locator('.ps .pair-provider-health:visible');await ah.waitFor();await p.waitForFunction(()=>document.querySelector('.ps .pair-provider-health')?.getAttribute('aria-busy')==='false');
const launch=btn(/配置 Azure 部署|Set up Azure deployments/,ah);assert.equal(await launch.count(),1,'Azure diagnostics lost its CLI workspace entry');
assert.equal(await ah.getByRole('button',{name:/^登录$|^Sign in$/}).count(),0,'Azure CLI must not show generic account login');
let action=launch;
if(persistence==='reauth'){const count=()=>{try{return fs.readFileSync(path.join(work,'fixture-token-counts'),'utf8').split('\n').filter(s=>s==='inference-token').length;}catch{return 0;}};const old=count();
permitOneFakeTest=true;await btn(/^测试连接$|^Test connection$/,ah).click();action=btn(/重新验证 Azure 账号|Reauthenticate Azure account/,ah);await action.waitFor();assert.equal(fakeTests,1);assert.equal(count()-old,1,'local synthetic token denial once, no retries');assert.match(await ah.locator('.metric-grid').innerText(),/未执行|Not (run|tested)/i);}
await action.click();await aw.waitFor();await aw.getByRole('button').first().click();
assert.equal(await action.evaluate(e=>e===document.activeElement),true,'return control to the diagnostics action');await ah.getByRole('button').first().click();assert.equal(await azDiag.evaluate(e=>e===document.activeElement),true);await listBack();
step='copilot';await choose('github-copilot');const ci=btn(/登录与连接状态|Sign-in and connection/,w);await ci.click();
const health=p.locator('.ps .pair-provider-health:visible');await health.waitFor();await p.waitForFunction(()=>document.querySelector('.ps .pair-provider-health')?.getAttribute('aria-busy')==='false');
assert.equal(await health.getByRole('combobox').count(),1,'pinned diagnostic must not reselect provider');
assert.match(await health.innerText(),/尚未测试|未测试|未运行|Not tested/i);
await dlg.screenshot({path:path.join(out,'04-copilot.png')});
const overflow=await p.locator('.ps-surface:visible').evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}));assert(overflow.scroll<=overflow.client+1,'plugin horizontal overflow');
assert.deepEqual(errors,[]);assert.deepEqual(forbidden,[]); // Webfonts can be blocked in stock; disclose external attempts separately.
const receipt={host:argHost,hostBaseline:argHost==='pair'?'sealed PAIR 3379b43c / DSH 0.4 RC1':'official original macOS DSH 0.4.0-rc.1',pluginVersion:install.version,archiveSha256:pkgSha,installedClientSha256:hash(path.join(work,installedConfig,'node_modules/@pair/llm-provider-bundle/dist/client.js')),baselineDialogs,owningSettingsDialog:1,extraDialogsIntroduced:0,theme,width:Number(width),persistence,largeText:large==='yes',mode:initial,dialogRect:size,scale:geom.scale,viewport:geom.viewport,draftRetained:true,keyboardDetails:true,focusReturned:true,localAccountOnly:true,remoteAttempts:remote,prohibitedCalls:forbidden,syntheticPreInferenceTests:fakeTests,noCloudInference:true,pageErrors:errors,pluginOverflow:overflow};
fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
}catch(e){if(pageRef){await pageRef.screenshot({path:path.join(out,'qa-state.png')}).catch(()=>{});const diagnostics=await pageRef.evaluate(()=>({heads:[...document.querySelectorAll('h1,h2,h3,h4')].map(el=>el.innerText).filter(Boolean).slice(0,32),buttons:[...document.querySelectorAll('[role=dialog] button')].map(el=>el.innerText).filter(Boolean).slice(0,32),dialogCount:document.querySelectorAll('[role=dialog]').length,entries:document.querySelectorAll('.pair-provider-studio-entry').length})).catch(()=>null);fs.writeFileSync(path.join(out,'qa-state.json'),JSON.stringify(diagnostics,null,2));}throw new Error(step+': '+String(e.message).replace(/https?:\/\/\S+/g,'[url]').slice(0,480));}finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
