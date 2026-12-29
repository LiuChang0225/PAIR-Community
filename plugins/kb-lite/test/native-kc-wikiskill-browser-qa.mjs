// Native explicit redacted-file WikiSkill UI, actual stock analyzer/evaluator.
import {readFile,writeFile,realpath,mkdir,stat} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_KC_WIKISKILL!=='YES')throw Error('DISPOSABLE_WIKISKILL_REQUIRED')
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
const checks=[],responses=[],errors=[],external=[];let page,stage='init'
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('pair-kc'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor();await page.getByText('New Session',{exact:true}).first().click();await page.waitForTimeout(1000);await page.getByText('Knowledge Lite',{exact:true}).click();await page.getByRole('button',{name:'在当前会话启用知识库'}).click();const persistent=process.env.PAIR_NATIVE_QA_KC_WIKISKILL_PERSIST==='YES'
 if(persistent&&process.env.PAIR_NATIVE_QA_KC_WIKISKILL_BOUND_LABEL){await page.getByLabel('当前知识库').selectOption({label:process.env.PAIR_NATIVE_QA_KC_WIKISKILL_BOUND_LABEL})}
 else{if(await page.getByRole('button',{name:'创建第一个知识库'}).isVisible())await page.getByRole('button',{name:'创建第一个知识库'}).click();else{await page.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'新建库',exact:true}).click()}await page.getByLabel('知识库名称').fill('KC WikiSkill 合成验收库');await page.getByRole('button',{name:'创建',exact:true}).click();await page.getByText('还没有已登记的文档').waitFor()}
 const initial=await page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json());assert.equal(initial.capabilities.kcWikiSkill,true)
 await page.getByText('库管理',{exact:false}).first().click();await page.getByRole('button',{name:'更多工具',exact:true}).click();await page.getByRole('button',{name:'改进技能（WikiSkill）',exact:true}).click();const dialog=page.getByRole('dialog',{name:'改进技能 · WikiSkill'})
 stage='select';await dialog.getByLabel(/我已核对所选文件/).check()
 for(const [label,name,buffer] of files){
   const picker=page.waitForEvent('filechooser');await dialog.getByLabel(label,{exact:true}).click();await (await picker).setFiles({name,mimeType:'text/plain',buffer})
   await dialog.getByRole('button',{name:'确认纳入 '+label,exact:true}).click();await dialog.getByText('SHA-256 '+sha(buffer),{exact:false}).waitFor()
 }
 checks.push('actual filechooser selects exact explicit redacted inputs, all five safe SHA-bound role receipts')
 stage='diagnose';await dialog.getByLabel(/我已核对当前选择及摘要/).check();await dialog.getByRole('button',{name:'运行诊断'}).click();await dialog.getByText(/诊断结果共 [1-9]/).waitFor();await dialog.getByRole('button',{name:'读取完整报告'}).first().click();await dialog.getByRole('heading',{name:'完整报告'}).waitFor();await page.screenshot({path:join(out,'native-wikiskill-diagnosis.png')});checks.push('actual original analyzer proposals and complete verified result, no activation')
 stage='evaluation';await dialog.getByLabel(/生成私有 Skill 影响记录建议/).check();await dialog.getByLabel(/我已核对当前选择及摘要/).check();await dialog.getByRole('button',{name:'运行评估'}).click();await dialog.getByRole('heading',{name:'评估：ACCEPTED'}).waitFor()
 const accepted=dialog.getByRole('button',{name:'记录接受候选版本'});assert.equal(await accepted.isEnabled(),false)
 await dialog.getByRole('button',{name:'读取完整报告'}).last().click();await dialog.getByRole('heading',{name:'完整报告'}).waitFor();await dialog.getByRole('button',{name:'阅读基准版本'}).click();await dialog.getByRole('heading',{name:'当前基准 Skill Markdown'}).waitFor();await dialog.getByRole('button',{name:'阅读候选版本'}).click();await dialog.getByRole('heading',{name:'待评估候选 Skill Markdown'}).waitFor();await dialog.getByText('SHA-256 '+sha(proposal),{exact:true}).waitFor()
 await dialog.getByRole('button',{name:'阅读私有影响记录候选'}).click();await dialog.getByRole('heading',{name:'私有影响记录候选'}).waitFor();await page.screenshot({path:join(out,'native-wikiskill-evaluation.png')})
 await dialog.getByLabel(/我已核对当前选择及摘要/).check();await accepted.click();await dialog.getByRole('heading',{name:'已记录接受候选版本'}).waitFor();await dialog.getByText('未安装、未启用。',{exact:true}).waitFor();await dialog.getByLabel(/我已核对当前选择及摘要/).check();await dialog.getByRole('button',{name:'记录回到基准版本'}).click();await dialog.getByRole('heading',{name:'已记录保留基准版本'}).waitFor()
 const after=await page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json());assert.equal(after.vault.snapshotId,initial.vault.snapshotId);checks.push('actual original evaluator, read full original report and both versions, explicit human accept and rollback-review only; vault unchanged')
 await page.screenshot({path:join(out,'native-wikiskill-reviewed.png')})
 if(persistent){
   stage='persistence-agent';assert.equal(initial.capabilities.kcWikiSkillPersist,true)
   const persistence=dialog.locator('section.kb-source').filter({has:page.getByRole('heading',{name:'3 · 保存经验模式与评估记录'})})
   const proposalBox=persistence.locator('label.kb-source').first().getByRole('checkbox');await proposalBox.check()
   await persistence.getByLabel(/我明确允许当前选定模型接收以上建议/).check();await dialog.getByLabel(/我已核对当前选择及摘要/).check()
   const physical=join(job,'fixture-kc-original'),onPhysical=initial.vault.kcBound===true
   const notePath='wiki/patterns/synthetic-timeout.md'
   const originalLedger=onPhysical?await readFile(join(physical,'wiki/skill-impact.md')).catch(e=>{if(e.code==='ENOENT')return null;throw e}):null
   await persistence.getByRole('button',{name:'让当前 Agent 起草经验模式'}).click()
   await persistence.getByRole('button',{name:'打开完整持久化变更审阅'}).waitFor({timeout:60000})
   const model=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'));assert(model.actualNativeTools.includes('pair_kb_lite_wikiskill_context'));assert(model.actualNativeTools.includes('pair_kb_lite_wikiskill_persist'))
   if(onPhysical)assert.equal(await stat(join(physical,notePath)).then(()=>true,()=>false),false)
   const response=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/draft/preview'));await persistence.getByRole('button',{name:'打开完整持久化变更审阅'}).click();const preview=await (await response).json()
   assert.equal(preview.kcOperation.kind,'wikiskill-persistence');assert(preview.kcOperation.provenance.dossier.selectedProposalIds.length===1);assert(preview.changes.some(c=>c.path===notePath));assert(preview.changes.some(c=>c.path==='wiki/skill-impact.md'))
   const reviewDialog=page.getByRole('dialog',{name:'审阅草稿'});await reviewDialog.getByRole('button',{name:'批准这批改动'}).waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='批准这批改动'&&!b.disabled))
   await page.screenshot({path:join(out,'native-wikiskill-persistence-review.png')});await reviewDialog.getByRole('button',{name:'批准这批改动'}).click();await reviewDialog.waitFor({state:'hidden'});await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
   if(onPhysical){
     assert.match(await readFile(join(physical,notePath),'utf8'),/Selected synthetic diagnostic suggestion/)
     const ledger=await readFile(join(physical,'wiki/skill-impact.md'),'utf8');assert.match(ledger,/Accepted/);if(originalLedger)assert(ledger.includes(originalLedger.toString().trim()))
     assert.match(await readFile(join(physical,'index.md'),'utf8'),/synthetic-timeout/);assert.match(await readFile(join(physical,'log.md'),'utf8'),/evolve/)
   }
   const latest=await page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json());assert.notEqual(latest.vault.snapshotId,initial.vault.snapshotId)
   checks.push('actual current native Pi authoring uses selected redacted original diagnosis and exact index/log; original evaluator ledger plus pattern/index/log reviewed and actual canonical publication')
 }else await dialog.getByRole('button',{name:'返回知识库'}).click()
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 const receipt={runtime:'actual native PAIR + pinned original WikiSkill, explicit synthetic files',checks,sourceDigests:files.map(([label,name,bytes])=>({label,sha256:sha(bytes)})),responses,errors,external};await writeFile(join(out,'native-kc-wikiskill-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt))
}catch(e){if(page)await page.screenshot({path:join(out,'native-kc-wikiskill-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
