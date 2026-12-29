// Ordinary owner UI acceptance only, on the exact already installed and
// verified current product with synthetic documents. No test authority,
// model call, new launch path, global MCP config or live command in receipts.
import assert from 'node:assert/strict'
import {join,dirname,basename} from 'node:path'
import {access,lstat,realpath} from 'node:fs/promises'
import {loadPhysicalStockSdk} from '../windows-external-connector/stock-sdk.mjs'

const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase()
const expectedTools=['pair_kb_lite_scope','pair_kb_lite_evidence','kc_list_notes','kc_query_vault','kc_read_note','kc_lint_vault','kc_get_graph_summary',
 'pair_kb_lite_prepare_draft','pair_kb_lite_list_draft_sources','pair_kb_lite_read_draft_source','pair_kb_lite_submit_draft'].sort()
const fixtureText='PAIR Windows synthetic Office fixture.'
function deadline(p,ms,message){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer))}
function output(result){
 assert.equal(result.isError===true,false,'Authorized SDK tool did not complete')
 return result.structuredContent??JSON.parse(result.content[0].text)
}
async function state(page,route){
 return page.evaluate(async path=>{const r=await fetch('/api/pair-kc/v1/'+path);if(!r.ok)throw Error('Native product state is not available');return r.json()},route)
}
function hasSource(s,docName,sourceSha){
 const doc=s.vault?.documents?.find(row=>row.title===docName)
 const version=doc?.versions.find(v=>v.sha256===sourceSha)
 assert.ok(doc&&version,'Synthetic selected source is not present')
 return {docId:doc.docId,versionId:version.versionId}
}
async function selectScope(page,mode,docName){
 await page.getByRole('button',{name:'本任务资料',exact:true}).first().click()
 const scope=page.getByRole('dialog',{name:'设置本任务资料'})
 await scope.getByLabel('设置范围').selectOption('documents')
 await scope.getByLabel('知识范围').selectOption(mode)
 if(mode==='documents')await scope.getByRole('checkbox',{name:docName,exact:true}).check()
 await scope.getByRole('button',{name:'确认文档范围'}).click()
 await scope.waitFor({state:'hidden'})
}
function note(ref){
 return ['---','title: "External owner synthetic Office proposal"','type: concept','description: "Private synthetic native acceptance candidate"','status: stable',
  'generated:','  by: "synthetic-external-sdk"','  at: "2026-12-25T00:00:00Z"',
  'x-pair-product:','  product: "Synthetic only"','  variant: "Fixture"','  topic: "Office"','  conditions: "QA only"',
  'sources:','  - id: evidence-1','    resource: '+JSON.stringify('/raw/'+ref.docId+'/'+ref.versionId+'.md'),
  'x-pair-evidence:','  - docId: '+JSON.stringify(ref.docId),'    versionId: '+JSON.stringify(ref.versionId),'    anchorId: '+JSON.stringify(ref.anchorId),
  '---','','# External owner synthetic Office proposal','',fixtureText,'Private candidate for normal human review only.',''].join('\n')
}

export async function verifyWindowsOwnerExternalBuild({page,runtimeRoot,profileRoot,manifest,docName,docSha}){
 assert.equal(process.platform,'win32');assert.equal(manifest.platform,'win32')
 assert(/^[a-f0-9]{64}$/.test(docSha));assert.equal(docName,'PAIR-synthetic-Office.docx')
 // Official client/core from the just-installed verified runtime, never an
 // historical fixture, additional package install or arbitrary external SDK.
 const {Client,StdioClientTransport}=await loadPhysicalStockSdk(runtimeRoot,manifest)
 const before=await state(page,'state')
 assert.notEqual(before.scope?.surface,'library-manager','A real current native session is required')
 assert.ok(before.scope?.sessionId,'A bound task is required')
 const selected=hasSource(before,docName,docSha)
 await page.getByRole('tab',{name:'文档',exact:true}).click()
 await selectScope(page,'documents',docName)
 const pre=await state(page,'state')
 assert.deepEqual(pre.effectiveDocVersions,[selected]);assert.equal(pre.selectionMode,'documents');assert.equal(pre.capabilities.externalMcp,true)
 assert.equal(pre.vault.snapshotId,before.vault.snapshotId)
 const template={templateId:pre.vault.template.templateId,version:pre.vault.template.version}
 const nativeStatus=()=>state(page,'authority/external/status')
 const idle=await nativeStatus();assert.equal(idle.supported,true);assert.equal(idle.buildSupported,true);assert.equal(idle.taskBound,true);assert.equal(idle.active,null)
 await page.getByRole('button',{name:'连接外部 Agent',exact:true}).click()
 const dialog=page.getByRole('dialog',{name:'连接外部 Agent'}),consent=dialog.getByRole('button',{name:'确认生成连接配置'})
 await consent.waitFor();assert.equal((await nativeStatus()).active,null)
 await dialog.getByLabel('连接用途').selectOption('build')
 // Verify the actual confirmation explains separate build rights, exact
 // template and selected source. No invitation is accepted implicitly.
 const disclosure=await dialog.innerText()
 assert.ok(disclosure.includes('私有知识草稿')&&disclosure.includes('禁止导入、批准、发布'))
 assert.ok(disclosure.includes(template.templateId)&&disclosure.includes(selected.versionId)&&disclosure.includes(pre.vault.snapshotId))
 assert.equal((await nativeStatus()).active,null)
 let client,closed=false,granted=false,revoked=false
 const revoke=async()=>{
   const response=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/authority/external/revoke')&&r.status()===200)
   await dialog.getByRole('button',{name:'撤销连接',exact:true}).click()
   const result=await (await response).json()
   assert.equal(result.revoked,true);assert.equal(result.cleanupOk,true);revoked=true
   return result
 }
 try{
  await consent.click();granted=true
  const field=dialog.getByRole('textbox',{name:'一次性本机 MCP 连接配置'})
  await field.waitFor()
  const config=JSON.parse(await field.inputValue())
  // Only run the exact shipped launcher from this verified product and
  // check the ordinary one-use descriptor shape within the owned profile.
  assert.deepEqual(Object.keys(config).sort(),['args','command'])
  assert(Array.isArray(config.args)&&config.args.length===2)
  assert(same(config.command,join(runtimeRoot,'native','document-processing','dependencies','python','python.exe')))
  assert(same(config.args[0],join(runtimeRoot,'upstream','.pair-plugins','kb-lite','runtime','win_external_stdio.py')))
  assert(same(dirname(config.args[1]),join(profileRoot,'pair-kb-lite')))
  assert(/^pair-kb-invite-[a-f0-9]{32}\.json$/.test(basename(config.args[1])))
  assert((await lstat(config.args[1])).isFile());assert(same(await realpath(config.args[1]),config.args[1]))
  const offered=await nativeStatus();assert.equal(offered.active?.status,'offered');assert.equal(offered.active?.accepted,false);assert.equal(offered.active?.purpose,'build')
  client=new Client({name:'pair-native-product-synthetic-owner',version:'1.0.0'},{capabilities:{},supportedProtocolVersions:['2025-06-18'],versionNegotiation:{mode:'legacy'}})
  let closeObserved;const closeEvent=new Promise(r=>{closeObserved=r})
  client.onclose=()=>{closed=true;closeObserved()}
  const transport=new StdioClientTransport({command:config.command,args:config.args,stderr:'pipe'})
  transport.stderr?.resume()
  await client.connect(transport,{signal:AbortSignal.timeout(30000)})
  assert.equal(client.getNegotiatedProtocolVersion(),'2025-06-18');assert.equal(client.getServerVersion().name,'pair-kb-lite-scoped')
  const request=(method,params)=>client.request({method,...(params?{params}:{})},{signal:AbortSignal.timeout(30000)})
  const tool=async(name,args={})=>output(await request('tools/call',{name,arguments:args}))
  const list=await request('tools/list');assert.equal(list.nextCursor,undefined);assert.deepEqual(list.tools.map(x=>x.name).sort(),expectedTools)
  const scope=await tool('pair_kb_lite_scope');assert.deepEqual(scope.docVersions,[selected]);assert.deepEqual(scope.template,template);assert.equal(scope.snapshotId,pre.vault.snapshotId);assert.equal(scope.prepareAvailable,true)
  const prepared=await tool('pair_kb_lite_prepare_draft')
  assert.equal(prepared.draftCommitted,true);assert.equal(prepared.agentHandoff?.status,'external-agent-bound')
  const draftId=prepared.draftId;assert.equal(typeof draftId,'string');assert.ok(draftId)
  const sources=await tool('pair_kb_lite_list_draft_sources',{draftId})
  assert(Array.isArray(sources.items)&&sources.items.length===1)
  const [source]=sources.items
  assert.equal(source.docId,selected.docId);assert.equal(source.versionId,selected.versionId)
  assert.equal(source.sourceSha256,docSha)
  // Choose an actual exact evidence anchor returned by this one selected
  // synthetic document, not a guessed location or another file.
  let ref=null
  for(const anchor of source.anchors.filter(x=>x.locatorQuality==='exact').slice(0,16)){
   const candidate={...selected,anchorId:anchor.anchorId}
   const evidence=await tool('pair_kb_lite_read_draft_source',{draftId,...candidate})
   if(evidence.sourceSha256===docSha&&evidence.locatorQuality==='exact'&&evidence.snippet?.includes(fixtureText)){ref=candidate;break}
  }
  assert.ok(ref,'Could not identify the exact synthetic evidence')
  const submitted=await tool('pair_kb_lite_submit_draft',{draftId,pages:[{path:'wiki/concepts/external-owner-synthetic.md',markdown:note(ref)}]})
  assert.equal(submitted.draftCommitted,true);assert.notEqual(submitted.committed,true)
  const afterSubmit=await state(page,'state');assert.equal(afterSubmit.vault.snapshotId,pre.vault.snapshotId);assert.ok(afterSubmit.activeDrafts.some(x=>x.draftId===draftId))
  assert.equal((await tool('pair_kb_lite_scope')).prepareAvailable,false)
  await dialog.getByText(/已连接/).first().waitFor()
  assert.equal((await nativeStatus()).active?.accepted,true)
  const revocation=await revoke();assert.equal(revocation.accepted,true)
  await deadline(closeEvent,10000,'Actual SDK did not close after owner revocation')
  await assert.rejects(access(config.args[1]),{code:'ENOENT'})
  const retired=await nativeStatus();assert.equal(retired.active,null);assert.equal(retired.lastReceipt?.status,'revoked');assert.equal(retired.lastReceipt?.cleanupOk,true)
  const after=await state(page,'state')
  assert.equal(after.vault.snapshotId,pre.vault.snapshotId);assert.ok(after.activeDrafts.some(x=>x.draftId===draftId));assert.deepEqual(after.effectiveDocVersions,[selected])
  await dialog.getByRole('button',{name:'返回知识库'}).click();await dialog.waitFor({state:'hidden'})
  await selectScope(page,'library',docName)
  const final=await state(page,'state');assert.equal(final.vault.snapshotId,before.vault.snapshotId);assert.deepEqual(hasSource(final,docName,docSha),selected)
  assert.ok(final.activeDrafts.some(x=>x.draftId===draftId))
  return Object.freeze({ownerExternalBuildConsent:true,externalDraftOnlyNoAutoPublish:true,externalBuildRevocation:true,officialProductSdk:true,
   exactSourceEvidence:true,privateCandidateRetained:true,onePrepare:true,tools:expectedTools.length,localSyntheticAgent:true,cloudModelCalls:0})
 }finally{
  // If an ordinary fixture assertion stopped after offer, use only the
  // same owner UI to retire it; never repeat the invitation or publish.
  if(granted&&!revoked){
   try{const status=await nativeStatus();if(status.active)await revoke()}catch{}
  }
  if(client&&!closed)await client.close()
 }
}
