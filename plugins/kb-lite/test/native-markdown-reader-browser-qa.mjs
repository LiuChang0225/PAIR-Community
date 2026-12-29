// A real Cordis entry with a fresh local profile and synthetic KC vault only.
// The opener is a QA fixture; importing, Wiki navigation and source checks
// use the actual native manager, HTTP service and host Markdown component.
import assert from 'node:assert/strict'
import {basename,dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {readFile,writeFile,realpath,mkdir} from 'node:fs/promises'
const job=await realpath(process.argv[2]),base=await realpath(fileURLToPath(new URL('../.lab',import.meta.url)))
assert.equal(process.env.PAIR_NATIVE_QA_DISPOSABLE,'YES');assert.equal(dirname(job),base);assert.match(basename(job),/^native-full-shell-/)
const {origin,url}=JSON.parse(await readFile(join(job,'qa-origin.private.json')))
assert.equal(new URL(url).origin,origin);assert.equal(new URL(url).hostname,'127.0.0.1')
const vault=join(job,'fixture-kc-original'),proof=join(job,'browser-proof')
assert.equal(await realpath(vault),vault);await mkdir(proof,{recursive:true})
const row=c=>'| '+c.join(' | ')+' |'
const eng=(n)=>[row(Array.from({length:n},(_,i)=>'列'+(i+1))),row(Array(n).fill('---')),row([...Array(n-1).fill('通过'),'第'+n+'列：不通过'])].join('\n')
await writeFile(join(vault,'raw','fixture.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAUCAIAAABj86gYAAAEtElEQVR42g3NMee0cADA8edFfF9OQ0NDQ0NDQ0NDQ0NDQ0PDj8vp+FEiIiKOIyLiiIg4Io6IiP/7ee7zBj7/UATKDeWO8kCRKClKjlKglCgVSo3SoDxRXigtSofSowwob5QRZUKZURaUD8qKsqF8UXaUA+VEuVD+/qEK1BvqHfWBKlFT1By1QC1RK9QatUF9or5QW9QOtUcdUN+oI+qEOqMuqB/UFXVD/aLuqAfqiXqh/gJNoN3Q7mgPNImWouVoBVqJVqHVaA3aE+2F1qJ1aD3agPZGG9EmtBltQfugrWgb2hdtRzvQTrQL7RfoAv2Gfkd/oEv0FD1HL9BL9Aq9Rm/Qn+gv9Ba9Q+/RB/Q3+og+oc/oC/oHfUXf0L/oO/qBfqJf6L/AEBg3jDvGA0NipBg5RoFRYlQYNUaD8cR4YbQYHUaPMWC8MUaMCWPGWDA+GCvGhvHF2DEOjBPjwvgFpsC8Yd4xH5gSM8XMMQvMErPCrDEbzCfmC7PF7DB7zAHzjTliTpgz5oL5wVwxN8wv5o55YJ6YF+YvsATWDeuO9cCSWClWjlVglVgVVo3VYD2xXlgtVofVYw1Yb6wRa8KasRasD9aKtWF9sXasA+vEurB+gS2wb9h37Ae2xE6xc+wCu8SusGvsBvuJ/cJusTvsHnvAfmOP2BP2jL1gf7BX7A37i71jH9gn9oX9CxyBc8O54zxwJE6Kk+MUOCVOhVPjNDhPnBdOi9Ph9DgDzhtnxJlwZpwF54Oz4mw4X5wd58A5cS6cX+AK3BvuHfeBK3FT3By3wC1xK9wat8F94r5wW9wOt8cdcN+4I+6EO+MuuB/cFXfD/eLuuAfuiXvh/gJP4N3w7ngPPImX4uV4BV6JV+HVeA3eE++F1+J1eD3egPfGG/EmvBlvwfvgrXgb3hdvxzvwTrwL7xf4Av+Gf8d/4Ev8FD/HL/BL/Aq/xm/wn/gv/Ba/w+/xB/w3/og/4c/4C/4Hf8Xf8L/4O/6Bf+Jf+L8gEAQ3gjvBg0ASpAQ5QUFQElQENUFD8CR4EbQEHUFPMBC8CUaCiWAmWAg+BCvBRvAl2AkOgpPgIvgFoSC8Ed4JH4SSMCXMCQvCkrAirAkbwifhi7Al7Ah7woHwTTgSToQz4UL4IVwJN8Iv4U54EJ6EF+EviATRjehO9CCSRClRTlQQlUQVUU3UED2JXkQtUUfUEw1Eb6KRaCKaiRaiD9FKtBF9iXaig+gkuoh+gRCIG+KOeCAkIkXkiAJRIipEjWgQT8QL0SI6RI8YEG/EiJgQM2JBfBArYkN8ETviQJyIC/ELYkF8I74TP4glcUqcExfEJXFFXBM3xE/iF3FL3BH3xAPxm3gknohn4oX4Q7wSb8Rf4p34ID6JL+JfkAiSG8md5EEiSVKSnKQgKUkqkpqkIXmSvEhako6kJxlI3iQjyUQykywkH5KVZCP5kuwkB8lJcpH8AimQN+Qd+UBKZIrMkQWyRFbIGtkgn8gXskV2yB45IN/IETkhZ+SC/CBX5Ib8InfkgTyRF/IXZILsRnYne5BJspQsJyvISrKKrCZryJ5kL7KWrCPryQayN9lINpHNZAvZh2wl28i+ZDvZQXaSXWR//wGtNMdfSU4KOgAAAABJRU5ErkJggg==','base64'),{flag:'wx'})
await writeFile(join(vault,'raw','mismatch.png'),'<p>not a raster image</p>',{flag:'wx'})
const title='电驱校准验证手册',table65=eng(65),uneven='| 项目 | 结论 |\n| --- | --- |\n| A | NG | 不可省略的补充条件 |'
const body=['# '+title,'## 校准流程','> 测试窗口由温度与采样频率共同决定。','1. 记录采样条件\n   - [x] 校验零位\n   - [ ] 记录温漂','结论：**有条件通过**；~~旧阈值~~ 已作废。','$$\nE = m c^2\n$$','[设计依据](../sources/Design%20Brief.md)，参见 [[calibrator]]；[[same-name]]；\\[[calibrator]]。','`[[calibrator]]`','```javascript\nconst note = "[[calibrator]]";\n```','| 测试项 | 来源 |\n| --- | --- |\n| 1 \\| 2 | [[wiki/concepts/calibrator.md|校准规范]] |','![示意图](/raw/fixture.png) 与 ![文件类型错误](/raw/mismatch.png) 与 ![远程图][img]\n\n[img]: https://example.invalid/fixture.png','<span data-fixture="literal">原始 HTML</span>','公式需核对现场条件。[^n]\n\n[^n]: 此为合成示例。',eng(33),table65,uneven].join('\n\n')
const note=(title,body)=>'---\ntitle: '+title+'\ndescription: Synthetic QA.\ntype: concept\ntags: [qa]\nsources: [{id: qa, resource: /raw/fixture.png}, {id: invalid-qa, resource: /raw/mismatch.png}]\nupdated: 2026-12-26\n---\n'+body+'\n'
for(const [dir,file,name,content] of [['concepts','reader-qa',title,body],['concepts','same-name','规则甲','# 规则甲'],['entities','same-name','规则乙','# 规则乙'],['sources','Design Brief','设计依据合成样本','# 设计依据合成样本\n\n[核对设计图](../../raw/fixture.png)'],['concepts','Design Brief','旧版设计依据','# 旧版设计依据']]){
 const path=join(vault,'wiki',dir);await mkdir(path,{recursive:true});await writeFile(join(path,file+'.md'),note(name,content),{flag:'wx'})
}
const {chromium}=await import(pathToFileURL(process.env.PAIR_TEST_PLAYWRIGHT_ENTRY))
const browser=await chromium.launch({executablePath:process.env.PAIR_TEST_CHROMIUM,headless:true,args:['--disable-background-networking','--disable-sync','--no-first-run']})
const page=await browser.newPage({viewport:{width:1440,height:960},locale:'en-US'}),external=[],errors=[]
page.setDefaultTimeout(17000)
try{
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['about:','data:','blob:'].includes(u.protocol))return r.continue();external.push(u.hostname);return r.abort()})
 page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.getByText('Default workspace',{exact:true}).first().waitFor()
 await page.locator('button.pairKbLiteFooter').click()
 const choose=page.getByLabel('可管理的 PAIR 工作区'),bind=page.getByRole('button',{name:'在当前会话启用知识库'}),fresh=page.getByRole('button',{name:'创建第一个知识库'})
 await choose.or(bind).or(fresh).first().waitFor()
 if(await choose.isVisible()){await choose.selectOption({index:1});await page.getByRole('button',{name:'在此工作区管理知识库'}).click()}else if(await bind.isVisible())await bind.click()
 await fresh.waitFor();await page.getByRole('button',{name:'导入已有知识库'}).click();const d=page.getByRole('dialog',{name:'导入已有知识库'})
 await d.getByRole('button',{name:'选择本机文件夹'}).click();await d.getByLabel('知识库名称').fill('合成工程资料');await d.getByLabel('允许读取所选目录，生成预览').check()
 await d.getByRole('button',{name:'预览知识库'}).click();await d.getByText('查看目录与文件变更').waitFor();await d.getByLabel('我已核对目录、变更和使用方式').check()
 await d.getByRole('button',{name:'确认导入副本'}).click();await page.getByRole('button',{name:'导入文件夹'}).waitFor();await page.getByRole('tab',{name:'Wiki',exact:true}).click()
 const article=page.locator('article.fm-article'),reader=article.locator('.kb-native-reading')
 const select=async()=>{await page.getByRole('button',{name:new RegExp(title+'|reader-qa')}).first().click();await reader.getByRole('heading',{name:'校准流程'}).waitFor()}
 await select();assert.equal(await article.getByRole('heading',{name:title,exact:true}).count(),1)
 // Evidence declarations remain explicit, distinct from anchored sources, and
 // never load a file or full graph just because the article was opened.
 const refs=article.locator('details').filter({has:page.locator('summary').filter({hasText:/^来源与关联$/})});
 assert.equal(await refs.evaluate(el=>el.open),false);
 assert.equal(await refs.getByRole('button',{name:'核对来源',exact:true}).count(),0)
 await refs.locator(':scope > summary').click();assert.equal(await refs.getByRole('button',{name:'核对来源',exact:true}).count(),2);
 await refs.getByRole('button',{name:'在图谱中查看关联',exact:true}).waitFor();assert.equal(await page.locator('iframe.kb-frame').count(),0)
 await refs.locator(':scope > summary').click()

 assert.equal(await reader.locator('ol ul input[type=checkbox]').count(),2)
 assert.equal(await reader.getByText('此为合成示例。',{exact:false}).count()>0,true);assert.equal(await reader.locator('del').innerText(),'旧阈值');assert.equal(await reader.locator('.katex').count(),1)
 assert.equal(await reader.locator('code').filter({hasText:'[[calibrator]]'}).count()>=1,true);assert.equal(await reader.locator('code button.kb-inline, pre button.kb-inline').count(),0)
 assert.equal(await reader.getByRole('button',{name:'calibrator',exact:true}).count(),1)
 assert.match(await reader.locator('.fm-ambiguous-link').innerText(),/存在同名页面/)
 const alias=reader.getByRole('button',{name:'校准规范',exact:true});await alias.waitFor();assert.equal(await alias.locator('xpath=ancestor::tr').locator('td').count(),2)
 assert.equal(await reader.locator('[data-fixture=literal]').count(),0);assert.equal(await reader.locator('img').count(),0)
 assert.equal(await reader.locator('table').nth(1).locator('th').count(),33);assert.equal(await reader.locator('table').nth(1).locator('td').last().innerText(),'第33列：不通过')
 assert.equal((await reader.locator('.fm-raw-reading pre').allTextContents()).includes(table65),true)
 assert.equal((await reader.locator('.fm-raw-reading pre').allTextContents()).includes(uneven),true)
 for(const theme of ['light','dark']){
  await page.emulateMedia({colorScheme:theme});await page.waitForTimeout(250)
  await article.scrollIntoViewIfNeeded();await page.screenshot({path:join(proof,'native-markdown-manager-'+theme+'.png')})
 }
 await reader.getByRole('button',{name:'设计依据',exact:true}).click();await article.getByRole('heading',{name:'设计依据合成样本',exact:true}).waitFor();await reader.getByRole('button',{name:'核对设计图 · 核对原件',exact:true}).click();const original=page.getByRole('dialog',{name:'核对来源文件'});await original.getByRole('heading',{name:'raw/fixture.png'}).waitFor();await original.getByRole('button',{name:'关闭',exact:true}).first().click();await select()
 await alias.click();await article.getByRole('heading',{name:'QA Calibrator',exact:true}).waitFor();await select()
 await reader.getByRole('button',{name:/示意图.*核对原件/}).click();const modal=page.getByRole('dialog');await modal.waitFor();await modal.getByRole('button',{name:'预览已核对图片'}).click()
 const picture=modal.getByRole('img',{name:'已核对的来源图片 fixture.png'});await picture.waitFor();await picture.evaluate(img=>img.decode())
 assert.deepEqual(await picture.evaluate(img=>[img.naturalWidth,img.naturalHeight]),[32,20]);const blob=await picture.getAttribute('src');assert.match(blob,/^blob:/)
 await modal.getByRole('button',{name:'关闭',exact:true}).first().click();await modal.waitFor({state:'hidden'})
 assert.equal(await page.evaluate(async url=>{try{await fetch(url);return true}catch{return false}},blob),false)
 await reader.getByRole('button',{name:/文件类型错误.*核对原件/}).click();await modal.getByRole('button',{name:'预览已核对图片'}).click()
 await modal.getByText(/不是可预览的图片格式/).waitFor();assert.equal(await modal.locator('img').count(),0);await modal.getByRole('button',{name:'关闭',exact:true}).first().click()
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);console.log('PASS native Wiki import/read, source, actual host GFM, KaTeX, code, links, 33/65 and uneven tables, footnotes, external/image policy; light/dark browser captures')
}catch(e){await page.screenshot({path:join(proof,'native-markdown-incomplete.png')});console.error('UI', (await page.locator('body').innerText()).slice(-2200));throw e}finally{await browser.close()}
