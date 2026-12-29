// Full native PAIR browser acceptance: real Skill Center install, native
// Skill and shared dependency tools, original scripts via native bash, and
// original OfficeKit rendering. Only isolated synthetic files and deterministic
// model output; never a real user profile or external model.
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
import {join,dirname,basename,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.env.PAIR_NATIVE_QA_SHARED_DOCUMENT_SKILLS!=='YES')throw Error('DISPOSABLE_SHARED_DOCUMENT_SKILLS_REQUIRED')
const lab=fileURLToPath(new URL('../../kb-lite/.lab/',import.meta.url)),job=await realpath(process.argv[2]??'')
assert(dirname(job)===await realpath(lab)&&basename(job).startsWith('native-full-shell-'))
const info=JSON.parse(await readFile(join(job,'qa-origin.private.json'),'utf8'));assert(info.job===job&&new URL(info.origin).hostname==='127.0.0.1')
const root=process.env.PAIR_TEST_SHARED_DOCUMENT_PRODUCT_ROOT,pin=process.env.PAIR_TEST_SHARED_DOCUMENT_MANIFEST_SHA256
assert(isAbsolute(root)&&await realpath(root)===root&&/^[a-f0-9]{64}$/.test(pin))
const sha=b=>createHash('sha256').update(b).digest('hex'),component=join(root,'native','document-processing'),nested=await readFile(join(component,'runtime-manifest.json'))
assert.equal(sha(nested),pin)
const manifest=JSON.parse(nested),python=join(component,manifest.python.relativeExecutable)
assert.equal(python,join(component,'dependencies/python/bin/python3.13'))
assert.equal(await realpath(python),python);assert.equal(sha(await readFile(python)),manifest.python.sha256)
const workspace=join(job,'workspaces','default-workspace'),sources=join(workspace,'synthetic-documents')
assert.equal(await realpath(join(job,'workspaces')),join(job,'workspaces'))
await mkdir(workspace,{recursive:true,mode:0o700});assert.equal(await realpath(workspace),workspace)
await mkdir(sources,{mode:0o700})
const fixture=fileURLToPath(new URL('../../document-processing/test/fixtures.py',import.meta.url))
const created=spawnSync(python,['-I','-B',fixture,sources],{cwd:workspace,encoding:'utf8',timeout:30000,maxBuffer:1024*1024,env:{HOME:join(job,'home'),PATH:dirname(python)+':/usr/bin:/bin',LANG:'C.UTF-8'}})
assert.equal(created.status,0,created.stderr)
const inputDigests=Object.fromEntries(await Promise.all(['source.pdf','source.docx','source.pptx','source.xlsx'].map(async name=>[name,sha(await readFile(join(sources,name)))])))
const out=join(job,'browser-proof');await mkdir(out,{recursive:true})
const pw=process.env.PAIR_TEST_PLAYWRIGHT_ENTRY,chrome=process.env.PAIR_TEST_CHROMIUM;assert(isAbsolute(pw)&&isAbsolute(chrome))
const {chromium}=await import(pathToFileURL(pw).href),browser=await chromium.launch({headless:true,executablePath:chrome,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const ids=['pdf-processing','docx-processing','pptx-processing','xlsx-processing'],checks=[],responses=[],errors=[],external=[]
const phase=process.env.PAIR_NATIVE_QA_DOCUMENT_PHASE??'all';assert(['all','skills','default','generic','kc','remainder'].includes(phase))
const selected=x=>phase==='all'||phase===x||phase==='remainder'&&x!=='skills'
const proof={runtime:'actual native PAIR shared document component, stock native skills/provider/tools, deterministic synthetic model',descriptorSha256:pin,inputDigests,phase,checks,responses,errors,external}
const savePartial=()=>writeFile(join(out,'native-shared-document-skills-'+phase+'-receipt.json'),JSON.stringify(proof,null,2))
let page,stage='open'
try{
 page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message))
 page.on('response',r=>{const u=new URL(r.url());if(u.pathname.includes('/api/pair-skills/'))responses.push([u.pathname,r.status()])})
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===info.origin||['blob:','data:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 await page.goto(info.url);await page.getByText('Default workspace',{exact:true}).first().waitFor()
 const composer=page.getByRole('textbox',{name:/Message or run a task|Describe what you want to build/})
 const send=async(marker,reply,{newSession=true,timeout=120000}={})=>{
   if(newSession)await page.getByText('New Session',{exact:true}).first().click()
   await composer.waitFor();await composer.click();await page.keyboard.insertText(marker);await composer.press('Enter')
   await page.getByText(reply,{exact:true}).last().waitFor({timeout})
 }
 if(selected('default')){
 stage='default-native-pdf';const prior=await page.evaluate(async()=>await(await fetch('/api/pair-skills/state')).json())
 for(const id of ids)assert.equal(prior.items.find(x=>x.id===id)?.installation,undefined,'default PDF test must not depend on R&D document Skill installation')
 await send('QA_ONLY_SHARED_DEFAULT_PDF','QA actual original bundled PDF Skill and shared pypdf verified.')
 const model=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8')),row=model.nativeSourceReceipts.find(x=>x.kind==='actual-native-default-pdf')
 assert(row);assert.equal(row.sourceSha256,inputDigests['source.pdf']);assert.equal(row.pythonSha256,manifest.python.sha256)
 assert.equal(row.originalSkillSha256,sha(await readFile(join(root,'upstream/packages/bundle/web-app/pair-skill-baseline/pair-bundled-skills/pdf/SKILL.md'))))
 assert.equal(row.moduleSha256,sha(await readFile(join(root,row.moduleRelativePath))))
 assert.equal(row.optionalCommonToolAvailable,true);assert.equal(row.optionalCommonToolCalled,false);assert.equal(row.missingOptionalLibrariesNotAdvertised,true)
 assert.equal(row.stockPypdfText,'Exact page two clearance 1.20 mm')
 checks.push('actual native original bundled pdf Skill body unchanged, correct shared interpreter/pypdf SHA and exact original PDF page2 text via native Bash; optional common extract tool becomes available without loading office or installing R&D Skill; optional libraries not claimed')
 proof.defaultPdfReceipt=row;await page.screenshot({path:join(out,'native-default-bundled-pdf.png')});await savePartial()
 }
 if(selected('skills')){
 stage='native-install';await page.getByText('Engineering skills',{exact:true}).click()
 const states=()=>page.evaluate(async()=>await(await fetch('/api/pair-skills/state')).json())
 for(const id of ids){
   const card=page.locator('button[data-content-id="'+id+'"]')
   await card.waitFor();await card.click()
   const detail=page.getByRole('dialog').filter({has:page.getByText(/PDF 处理|Word 文档处理|PPT 处理|Excel 处理/)}).last()
   await detail.waitFor()
   const install=detail.getByRole('button',{name:/^(Install|安装)$/})
   if(await install.isVisible())await install.click()
   await detail.getByRole('button',{name:/^(Uninstall|卸载)$/}).waitFor()
   const until=Date.now()+15000;let row
   do{row=(await states()).items.find(x=>x.id===id);if(row?.readiness==='ready')break;await page.waitForTimeout(250)}while(Date.now()<until)
   assert.equal(row?.readiness,'ready',id+': '+row?.problem)
   assert.equal(row.installation.skillName,id)
   await detail.getByRole('button',{name:/^(Close|关闭)$/}).click()
   await detail.waitFor({state:'hidden'})
 }
 await page.screenshot({path:join(out,'native-shared-document-skills-ready.png')})
 checks.push('actual native Skill Center explicit installation for all four authentic published document Skills; ready only through shared runtime')
 stage='actual-agent-native-tools';await send('QA_ONLY_SHARED_DOCUMENT_SKILLS','QA actual shared document Skills and native Office rendering verified.')
 await page.screenshot({path:join(out,'native-shared-document-skills-agent.png')})
 const model=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))
 const scripts=model.nativeSourceReceipts.filter(x=>x.kind==='actual-shared-document-skill-script')
 assert.deepEqual(scripts.map(x=>x.skill),ids)
 for(const row of scripts){assert.equal(row.physicalPython,true);assert.equal(row.sourceSha256,inputDigests[({ 'pdf-processing':'source.pdf','docx-processing':'source.docx','pptx-processing':'source.pptx','xlsx-processing':'source.xlsx'})[row.skill]])}
 const runtime=model.nativeSourceReceipts.find(x=>x.kind==='actual-shared-document-runtime')
 assert.equal(runtime.distributionCount,10);assert.equal(runtime.pythonSha256,manifest.python.sha256);assert.equal(runtime.physicalPython,true)
 assert.deepEqual(Object.keys(runtime.modules).sort(),['docx','openpyxl','pptx','pypdf'])
 for(const [name,row] of Object.entries(runtime.modules)){
   assert(row.relativePath.startsWith('native/document-processing/dependencies/python/lib/python3.13/site-packages/'+name+'/'))
   assert(!row.relativePath.split('/').includes('..'));const path=join(root,row.relativePath)
   assert.equal(await realpath(path),path);assert.equal(sha(await readFile(path)),row.sha256)
 }
 assert.equal(runtime.pdfOutputSha256,sha(await readFile(join(sources,'qa-extracted-page.pdf'))))
 const render=model.nativeSourceReceipts.find(x=>x.kind==='actual-native-office-render-after-shared-document-skills')
 assert.equal(render.actualCanonicalModelImage,true);assert.equal(render.actualPinnedPiSerializer,true);assert.equal(render.sourceSha256,inputDigests['source.pdf']);assert.equal(render.page,2)
 assert(model.actualNativeTools.includes('skill')&&model.actualNativeTools.includes('load_workspace_dependencies')&&model.actualNativeTools.includes('bash')&&model.actualNativeTools.includes('document_render'))
 for(const [name,digest] of Object.entries(inputDigests))assert.equal(sha(await readFile(join(sources,name))),digest)
 checks.push('actual loaded native Skill body for all four, real shared dependency tool exact physical interpreter + ten distribution metadata, ordinary native bash runs original selected scripts and PDF sibling import; original stock Office Skill loads shared runtime instruction and real OfficeKit PDF page image reaches model fixture; source SHA unchanged')
 Object.assign(proof,{nativeScriptReceipts:scripts,runtimeReceipt:runtime,officeRenderReceipt:render});await savePartial()
 }
 if(selected('generic')){
 stage='generic-shared-extraction';await send('QA_ONLY_SHARED_DOCUMENT_EXTRACT','QA actual generic shared document extraction and visual evidence verified.')
 await page.screenshot({path:join(out,'native-generic-document-extraction.png')})
 const genericModel=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8'))
 const generic=genericModel.nativeSourceReceipts.find(x=>x.kind==='actual-generic-shared-document-image'),released=genericModel.nativeSourceReceipts.find(x=>x.kind==='actual-generic-shared-document-release')
 assert(generic&&released);assert.equal(generic.sourceSha256,inputDigests['source.pptx']);assert.equal(generic.sourceAssetSha256,sha(await readFile(join(sources,'fixture-image.png'))))
 assert.equal(generic.slide,2);assert.equal(generic.coverageKind,'partial');assert.equal(generic.actualPinnedPiSerializer,true);assert.equal(generic.actualCanonicalModelImage,true)
 assert.equal(generic.piProviderImageSha256,generic.attachmentSha256);assert.equal(typeof generic.nativeImageNormalized,'boolean');if(!generic.nativeImageNormalized)assert.equal(generic.piProviderImageSha256,generic.sourceAssetSha256);assert.equal(released.receiptId,generic.receiptId);assert.equal(released.disposed,true)
 for(const tool of ['pair_document_extract','pair_document_result_page','pair_document_result_image','pair_document_result_close'])assert(genericModel.actualNativeTools.includes(tool),tool)
 checks.push('actual standalone native Agent loads stock Office Skill, explicitly invokes shared PPT slide2/notes extraction, verifies complete manifest and Markdown byte pages, exact embedded image and real native Pi provider image serializer; closes temporary receipt')
 Object.assign(proof,{genericReceipt:generic,genericReleased:released});await savePartial()
 }
 if(selected('kc')){
 stage='native-kc-compile'
 if(phase==='kc')await send('QA document isolated session setup.','QA fixture: no external model call.')

 const button=n=>page.getByRole('button',{name:n,exact:true}),facts=()=>page.evaluate(async()=>await(await fetch('/api/pair-kc/v1/state')).json())
 await page.getByText('Knowledge Lite',{exact:true}).click()
 await button('在当前会话启用知识库').waitFor();await button('在当前会话启用知识库').click()
 await button('创建第一个知识库').waitFor();await button('创建第一个知识库').click()
 await page.getByLabel('知识库名称').fill('共享文档解析合成验收');await page.getByRole('combobox',{name:'Wiki 模板'}).selectOption('product-v1')
 await button('创建').click();await page.getByText('从一份原始资料开始').waitFor()
 const importName='QA-KC-Shared-Document.pdf',sourceBytes=await readFile(join(sources,'source.pdf'))
 const chooser=page.waitForEvent('filechooser');await button('导入文档').first().click();await(await chooser).setFiles({name:importName,mimeType:'application/pdf',buffer:sourceBytes})
 await button('导入这 1 份原件').click()
 const checkbox=page.getByRole('checkbox',{name:'选择 '+importName,exact:true});await checkbox.waitFor({timeout:30000});await checkbox.check()
 const before=await facts(),doc=before.vault.documents.find(x=>x.title===importName),version=doc.versions.find(x=>x.versionId===doc.activeVersionId)
 assert.equal(version.sha256,inputDigests['source.pdf'])
 await page.getByRole('button',{name:/^编译所选 1 (份|个版本)$/}).click()
 await button('生成待审草稿').click();await page.getByRole('button',{name:'查看草稿',exact:false}).first().click()
 const review=page.getByRole('dialog',{name:'审阅草稿'}),approve=review.getByRole('button',{name:'批准这批改动'});await review.waitFor()
 const until=Date.now()+120000
 while(Date.now()<until){if(await approve.isVisible()&&await approve.isEnabled())break;const retry=review.getByRole('button',{name:/重试读取差异|刷新差异/}).first();if(await retry.isVisible()&&await retry.isEnabled())await retry.click();await page.waitForTimeout(650)}
 assert(await approve.isEnabled(),'actual KC optional shared extractor and unchanged original extractor must finish private proposal')
 const staged=await facts();assert.equal(staged.vault.snapshotId,before.vault.snapshotId)
 const afterModel=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8')),kc=afterModel.nativeSourceReceipts.find(x=>x.kind==='actual-kc-shared-and-stock-extract')
 assert(kc);assert.equal(kc.docId,doc.docId);assert.equal(kc.versionId,version.versionId);assert.equal(kc.sourceSha256,inputDigests['source.pdf']);assert.equal(kc.committed,false);assert.equal(kc.published,false)
 for(const tool of ['pair_kb_lite_list_draft_sources','pair_kb_lite_process_document','pair_kb_lite_document_output_page','pair_kb_lite_extract_draft_source','pair_kb_lite_submit_draft'])assert(afterModel.actualNativeTools.includes(tool),tool)
 await page.screenshot({path:join(out,'native-kc-shared-document-review.png')})
 await approve.click();await page.getByRole('status').filter({hasText:'本次审阅'}).waitFor()
 const published=await facts();assert.notEqual(published.vault.snapshotId,before.vault.snapshotId)
 await page.getByRole('tab',{name:'Wiki'}).click();await button('Native shared document QA').click();await page.getByRole('heading',{name:'Native shared document QA'}).first().waitFor()
 await page.getByRole('button',{name:/来源 1/}).first().click();await page.getByRole('dialog',{name:'查阅原文'}).waitFor();await button('打开此版本原件').click();const save=page.getByRole('link',{name:/^保存此版本 (PDF|原件)$/});await save.waitFor()
 const download=page.waitForEvent('download');await save.click();assert.equal(sha(await readFile(await(await download).path())),inputDigests['source.pdf'])
 await page.screenshot({path:join(out,'native-kc-shared-document-source.png')});await button('关闭').click()
 checks.push('actual native KC selected immutable PDF, separately invokes optional shared processing and original KC extraction, exact partial page2 manifest/Markdown receipts, unchanged published snapshot until human approval, approved Wiki still cites original KC anchor and actual downloaded exact source SHA')
 Object.assign(proof,{kcReceipt:kc,kcPublishedSnapshot:published.vault.snapshotId});await savePartial()
 stage='native-kc-original-query'
 await page.getByText(phase==='kc'?'QA document isolated session setup.':'QA_ONLY_SHARED_DOCUMENT_EXTRACT',{exact:true}).first().click();await send('QA_ONLY_SHARED_KC_QUERY','QA actual original KC query returned the approved shared-document Wiki.',{newSession:false})
 const queried=JSON.parse(await readFile(join(job,'deterministic-pi-model-receipt.json'),'utf8')).nativeSourceReceipts.find(x=>x.kind==='actual-shared-kc-original-query')
 assert.equal(queried?.stockOriginalTool,true);assert.equal(queried.path,'wiki/concepts/native-shared-document-qa.md');proof.originalKcQueryReceipt=queried
 checks.push('actual native pinned original KC vault-query against the human approved Wiki (no substitute wrapper search)')
 await page.screenshot({path:join(out,'native-kc-stock-original-query.png')});await savePartial()
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 for(const [name,digest] of Object.entries(inputDigests))assert.equal(sha(await readFile(join(sources,name))),digest)
 proof.completed=true;await savePartial()
 if(phase==='all')await writeFile(join(out,'native-shared-document-skills-receipt.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof))
}catch(e){if(page)await page.screenshot({path:join(out,'native-shared-document-skills-incomplete-'+stage+'.png')}).catch(()=>{});console.error(stage,e);throw e}finally{await browser.close()}
