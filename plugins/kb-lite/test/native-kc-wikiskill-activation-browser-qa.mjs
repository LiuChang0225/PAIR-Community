// Actual native PAIR + stock KC evaluation, installed synthetic workspace
// Skill update through native UI/RC4 sandbox CAS; no user data or model calls.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_WIKISKILL_ACTIVATION!=='YES')throw Error('DISPOSABLE_WIKISKILL_ACTIVATION_REQUIRED')
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),job=await realpath(process.argv[2]??'');assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const sha=b=>createHash('sha256').update(b).digest('hex')
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const trace=Buffer.from([{type:'ACTION',status:'ERROR',content:'Synthetic fixture timed out.'},{type:'ACTION',status:'ERROR',content:'Synthetic fixture timed out.'},{type:'USER_INPUT',source:'USER_EXPLICIT',content:'No, please preserve previous calibration instead.'}].map(r=>JSON.stringify(r)).join('\n')+'\n')
const errorsTrace=Buffer.from(JSON.stringify({tool_name:'synthetic-tool',error:'Synthetic fixture timed out.'})+'\n')
const baseline=Buffer.from('---\nname: synthetic-calibration\ndescription: Synthetic fixture review.\n---\nAllow nominal timing.\n')
const proposal=Buffer.concat([baseline,Buffer.from('Review the variant.\n')]),suite=Buffer.from(JSON.stringify({cases:[{id:'previous',required_patterns:['nominal timing']},{id:'new',required_patterns:['Review the variant.']}]}))
const files=[['已脱敏会话 JSONL','trace.jsonl',trace],['可选已脱敏错误记录 JSONL','errors.jsonl',errorsTrace],['当前基准 Skill Markdown','baseline.md',baseline],['待评估候选 Skill Markdown','proposed.md',proposal],['评估用例（JSON）','cases.json',suite]]
const workspace=join(job,'workspaces','default-workspace'),skill=join(workspace,'.agents','skills','synthetic-calibration','SKILL.md')
assert.equal(await realpath(join(job,'workspaces')),join(job,'workspaces'))
await mkdir(dirname(skill),{recursive:true,mode:0o700});assert.equal(await realpath(dirname(skill)),dirname(skill))
// RC4 native skill discovery intentionally finds nearest project .git. This
// synthetic workspace lives in the outer code repo's .lab; give it its own
// genuine local project marker instead of using the outer repository.
execFileSync('/usr/bin/git',['init','--quiet','--template='],{cwd:workspace,env:{PATH:'/usr/bin:/bin',HOME:join(job,'home'),GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}})
await writeFile(skill,baseline,{flag:'wx',mode:0o600})
const checks=[],responses=[],errors=[],external=[];let page,stage='init'
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 const facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 const chat=async phase=>{
  const composer=page.getByRole('textbox',{name:/Describe what you want to build|Message or run a task/})
  if(phase==='BASELINE')await composer.waitFor()
  else if(!await composer.isVisible()){await page.getByText('QA_ONLY_NATIVE_WIKISKILL_BASELINE',{exact:false}).first().click();await composer.waitFor()}
  await composer.click();await page.keyboard.insertText('QA_ONLY_NATIVE_WIKISKILL_'+phase);await composer.press('Enter')
  await page.getByText('QA actual native Skill '+phase+' body verified.',{exact:true}).last().waitFor({timeout:45000})
 }
 const openKb=async create=>{
  await page.getByText('Knowledge Lite',{exact:true}).click()
  const bind=page.getByRole('button',{name:'在当前会话启用知识库'})
  await bind.or(page.getByLabel('当前知识库')).or(page.getByRole('button',{name:'创建第一个知识库'})).first().waitFor()
  if(await bind.isVisible())await bind.click()
  if(create){
    if(await page.getByRole('button',{name:'创建第一个知识库'}).isVisible())await page.getByRole('button',{name:'创建第一个知识库'}).click()
    else{await page.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'新建库',exact:true}).click()}
    await page.getByLabel('知识库名称').fill('KC 原生 Skill 激活合成验收库');await page.getByRole('button',{name:'创建',exact:true}).click();await page.getByText('还没有已登记的文档').waitFor()
  }else{await page.getByLabel('当前知识库').waitFor();await page.getByLabel('当前知识库').selectOption({label:'KC 原生 Skill 激活合成验收库'})}
  await page.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await page.getByRole('button',{name:'改进技能（WikiSkill）',exact:true}).click()
  const d=page.getByRole('dialog',{name:'改进技能 · WikiSkill'});await d.waitFor();return d
 }
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor()
 await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1000)
 stage='native-baseline';await chat('BASELINE');assert.deepEqual(await readFile(skill),baseline)
 checks.push('actual native assistant model fixture explicitly used real skill tool and verified installed baseline before evaluation')
 stage='create-kb';let d=await openKb(true)
 const initial=await facts();assert.equal(initial.capabilities.kcWikiSkill,true);assert.equal(initial.capabilities.kcWikiSkillActivate,true)
 stage='select-original';await d.getByLabel(/我已核对所选文件/).check()
 for(const [label,name,buffer] of files){
   const picker=page.waitForEvent('filechooser');await d.getByLabel(label,{exact:true}).click();await (await picker).setFiles({name,mimeType:'text/plain',buffer})
   await d.getByRole('button',{name:'确认纳入 '+label,exact:true}).click();await d.getByText('SHA-256 '+sha(buffer),{exact:false}).waitFor()
 }
 stage='diagnose';await d.getByLabel(/我已核对当前选择及摘要/).check();await d.getByRole('button',{name:'运行诊断'}).click();await d.getByText(/诊断结果共 [1-9]/).waitFor()
 stage='evaluate';await d.getByLabel(/我已核对当前选择及摘要/).check();await d.getByRole('button',{name:'运行评估'}).click();await d.getByRole('heading',{name:'评估：ACCEPTED'}).waitFor()
 const accepted=d.getByRole('button',{name:'记录接受候选版本'})
 assert.equal(await accepted.isEnabled(),false)
 await d.getByRole('button',{name:'读取完整报告'}).last().click();await d.getByRole('heading',{name:'完整报告'}).waitFor()
 await d.getByRole('button',{name:'阅读基准版本'}).click();await d.getByRole('heading',{name:'当前基准 Skill Markdown'}).waitFor()
 await d.getByRole('button',{name:'阅读候选版本'}).click();await d.getByRole('heading',{name:'待评估候选 Skill Markdown'}).waitFor()
 await d.getByText('SHA-256 '+sha(proposal),{exact:true}).waitFor()
 await d.getByLabel(/我已核对当前选择及摘要/).check();await accepted.click();await d.getByRole('heading',{name:'已记录接受候选版本'}).waitFor()
 assert.deepEqual(await readFile(skill),baseline);checks.push('actual five SHA-bound source files and original accepted evaluation with explicit retain review did not modify installed Skill')
 stage='activation-select';let panel=d.getByLabel('原生 Skill 启用与回退')
 await panel.getByRole('button',{name:'读取当前工作区可更新 Skill'}).click()
 const row=panel.locator('article').filter({hasText:'synthetic-calibration'});await row.getByRole('button',{name:'选择此 Skill'}).click()
 const prepare=panel.getByRole('button',{name:'准备原生 Skill 更新审阅'})
 assert.equal(await prepare.isEnabled(),false)
 await panel.getByLabel(/我确认该实际 Skill 与本次已接受评估/).check()
 await prepare.click();await panel.getByRole('heading',{name:'确切版本审阅 · synthetic-calibration'}).waitFor()
 assert.deepEqual(await readFile(skill),baseline)
 const verifyVersions=async (shaExpected,actionName)=>{
   await panel.getByText('实际安装 SHA-256：'+shaExpected,{exact:true}).waitFor()
   const b=panel.getByRole('button',{name:actionName});assert.equal(await b.isEnabled(),false)
   await panel.getByRole('button',{name:'读取完整基准 Skill'}).click();await panel.getByRole('heading',{name:'完整基准 Skill'}).waitFor()
   await panel.getByRole('button',{name:'读取完整候选 Skill'}).click();await panel.getByRole('heading',{name:'完整候选 Skill'}).waitFor()
   assert.equal(await b.isEnabled(),false)
   assert((await panel.getByRole('heading',{name:'完整候选 Skill'}).locator('xpath=..').locator('pre').innerText()).includes('Review the variant.'))
 }
 await verifyVersions(sha(baseline),'确认实际启用此 Skill')
 await page.screenshot({path:join(out,'native-wikiskill-activation-review.png')})
 stage='activate';await panel.getByLabel(/我已核对两版完整内容及 SHA，同意更新/).check()
 await panel.getByRole('button',{name:'确认实际启用此 Skill'}).click()
 await panel.getByText('实际原生 Skill 已更新并加载。',{exact:true}).waitFor({timeout:45000})
 assert.deepEqual(await readFile(skill),proposal)
 assert.equal((await facts()).vault.snapshotId,initial.vault.snapshotId)
 await page.screenshot({path:join(out,'native-wikiskill-activation-committed.png')});checks.push('actual native UI exact target selection, private full two-version review and second human consent changed real synthetic workspace Skill bytes without changing KB snapshot')
 await d.getByRole('button',{name:'返回知识库'}).click();await d.waitFor({state:'hidden'})
 stage='native-activated';await chat('ACTIVATED')
 stage='rollback-history';d=await openKb(false);panel=d.getByLabel('原生 Skill 启用与回退')
 await panel.getByRole('button',{name:'读取当前工作区可更新 Skill'}).click()
 await panel.locator('article').filter({hasText:'synthetic-calibration'}).getByRole('button',{name:'选择此 Skill'}).click()
 await panel.getByText('已启用',{exact:true}).waitFor();await panel.getByRole('button',{name:'核对该 Skill 版本记录'}).click()
 await verifyVersions(sha(proposal),'确认实际回退此 Skill')
 await panel.getByLabel(/我已核对两版完整内容及 SHA，同意恢复/).check()
 stage='rollback';await panel.getByRole('button',{name:'确认实际回退此 Skill'}).click()
 await panel.getByText('实际原生 Skill 已回退并加载。',{exact:true}).waitFor({timeout:45000})
 assert.deepEqual(await readFile(skill),baseline);assert.equal((await facts()).vault.snapshotId,initial.vault.snapshotId)
 await panel.getByText('已回退',{exact:true}).waitFor()
 await page.screenshot({path:join(out,'native-wikiskill-activation-rolled-back.png')})
 await d.getByRole('button',{name:'返回知识库'}).click();await d.waitFor({state:'hidden'})
 stage='native-rolled-back';await chat('ROLLED_BACK')
 const model=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))
 assert.deepEqual(model.nativeSourceReceipts.filter(x=>x.kind==='actual-local-native-skill-tool').map(x=>x.phase),['BASELINE','ACTIVATED','ROLLED_BACK'])
 checks.push('actual native skill tool verified activated body, persisted activation history reopened in actual UI independent of earlier evaluated candidate, separate exact human rollback, native skill tool verified reverted baseline')
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const receipt={runtime:'actual native PAIR 625d + original KC synthetic WikiSkill evaluation and genuine native file-backed Skill tool',checks,baselineSha256:sha(baseline),candidateSha256:sha(proposal),
  nativeSourceReceipts:model.nativeSourceReceipts.filter(x=>x.kind==='actual-local-native-skill-tool'),responses,errors,external}
 await writeFile(join(out,'native-kc-wikiskill-activation-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(e){if(page)await page.screenshot({path:join(out,'native-kc-wikiskill-activation-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
