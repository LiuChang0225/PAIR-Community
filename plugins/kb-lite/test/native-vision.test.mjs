import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,realpath,rm} from 'node:fs/promises'
import {installLiteAgentTools} from '../host/lite-cordis.mjs'
import {createLiteService} from '../host/lite-service.mjs'

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64')
const ref={draftId:'fixture-draft',docId:'fixture-doc',versionId:'fixture-version',anchorId:'slide-1-image-7'}
const sourceSha256='a'.repeat(64)
const imageEvidence={docId:ref.docId,versionId:ref.versionId,anchorId:ref.anchorId,displayName:'Synthetic slide.pptx',sourceSha256,locatorType:'pptx-image',locatorQuality:'exact',locator:{slide:1,shapeIdPath:'7',display:'Slide 1 image 7'},asset:{assetId:'asset-'+digest(png),sha256:digest(png),mime:'image/png',size:png.length,width:1,height:1},visual:{kind:'embedded-image'}}
const name='pair_kb_lite_read_draft_image'
const originalName='pair_kb_lite_open_draft_original',extractName='pair_kb_lite_extract_draft_source'
const rawBytes=Buffer.from('Synthetic exact immutable original for native attachment proof'), rawSha=digest(rawBytes)
const originalRef={draftId:ref.draftId,docId:ref.docId,versionId:ref.versionId}
const originalEvidence={docId:ref.docId,versionId:ref.versionId,anchorId:'file',displayName:'Synthetic source.txt',sourceSha256:rawSha,sourceSize:rawBytes.length,locatorType:'file',locatorQuality:'file-level',locator:{display:'Whole file'}}
const scopeBase={principal:'fixture-user',project:'fixture-project',session:'fixture-session',task:'fixture-task',turnId:'fixture-turn',grantGeneration:'fixture-grant'}

async function stage(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kb-vision-fixture-')));t.after(()=>rm(root,{recursive:true,force:true}))
 const human={},agent={},other={},stop=new AbortController(),scope={...scopeBase,signal:stop.signal},controls={reads:0,lists:0,granted:true,bytes:png,turn:scope.turnId,called:false}
 let vaultId
 const selected={docId:ref.docId,versionId:ref.versionId,displayName:imageEvidence.displayName,sourceSha256,sourceSize:150,anchors:[imageEvidence]}
 const view={getState:async()=>({id:vaultId,label:'Synthetic',generation:1,snapshotId:'fixture-snapshot',template:{templateId:'general-v1',version:1},documents:[],pendingDrafts:[]}),
  prepareDraft:async()=>({draftId:ref.draftId,agentInstruction:'synthetic'}),
  readDraftOriginal:async({guard})=>{await guard();return {evidence:originalEvidence,bytes:rawBytes,mime:'text/plain'}},
  extractDraftSource:async({guard,offset=0,limit=16000})=>{await guard();return {...originalRef,mode:'invoked',sourceSha256:rawSha,extractionSha256:digest(Buffer.from('synthetic exact text')),cachedExtractSha256:digest(Buffer.from('synthetic exact text')),verifiedAnchorCount:1,markdown:'synthetic exact text'.slice(offset,offset+limit),offset,nextOffset:null,truncated:false,coverage:{kind:'complete'}}},
  listDraftSources:async()=>{controls.lists++;return[selected]},
  readDraftVisual:async({guard})=>{await guard();controls.reads++;return {evidence:imageEvidence,bytes:controls.bytes,mime:'image/png'}}}
 const registry={listVaults:async()=>vaultId?[{id:vaultId,label:'Synthetic'}]:[],createVault:async x=>{vaultId=x.vaultId;return view},getVault:async()=>view}
 const service=createLiteService({registry,python:'/fixture/python',upstream:root,tempRoot:root,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
  resolveUiScope:x=>x===human?{...scope,turnId:controls.turn}:null,resolveAgentScope:x=>x===agent||x===other?{...scope,turnId:controls.turn}:null,
  humanApproval:async()=>false,humanCapabilities:()=>({}),authorizeSourceRead:async()=>controls.granted,requestAgentBuild:async x=>{await x.bindAgent(agent);controls.called=true}})
 t.after(()=>service.close());await service.create(human,{label:'Synthetic'});const draft=await service.prepare(human,{docVersions:[{docId:ref.docId,versionId:ref.versionId}]})
 const end=Date.now()+2000;while(!controls.called&&Date.now()<end)await new Promise(r=>setTimeout(r,3));assert.ok(controls.called);assert.equal(draft.draftId,ref.draftId)
 return {root,service,human,agent,other,controls,scope,stop}
}
test('Host stage: native-only selected anchor, preflight before source read, immutable verification and revoke during rendering',async t=>{
 const {service,agent,other,controls}=await stage(t)
 let preflights=0
 const visual={preflight:async()=>{preflights++},render:async ({evidence,load})=>{assert.deepEqual(evidence.asset,imageEvidence.asset);const x=await load();assert.deepEqual(x.bytes,png);return {sourceSha256:evidence.sourceSha256,ok:true}}}
 const nativeReceipt={visual}
 await assert.rejects(service.agentCall(agent,name,ref),{code:'NATIVE_VISION_REQUIRED'})
 await assert.rejects(service.agentCall(other,name,ref,undefined,nativeReceipt),{code:'DRAFT_AGENT_NOT_BOUND'})
 await assert.rejects(service.agentCall(agent,name,{...ref,versionId:'other-version'},undefined,nativeReceipt),{code:'SOURCE_SCOPE_REQUIRED'})
 await assert.rejects(service.agentCall(agent,name,{...ref,anchorId:'unknown'},undefined,nativeReceipt),{code:'VISUAL_SOURCE_NOT_AVAILABLE'})
 assert.equal(controls.reads,0)
 await assert.rejects(service.agentCall(agent,name,ref,undefined,{visual:{...visual,preflight(){throw Object.assign(Error('synthetic'),{code:'MODEL_DOES_NOT_SUPPORT_IMAGES'})}}}),{code:'MODEL_DOES_NOT_SUPPORT_IMAGES'})
 assert.equal(controls.reads,0)
 controls.bytes=Buffer.from('different')
 await assert.rejects(service.agentCall(agent,name,ref,undefined,nativeReceipt),{code:'VISUAL_SOURCE_CHANGED'})
 controls.bytes=png
 assert.deepEqual(await service.agentCall(agent,name,ref,undefined,nativeReceipt),{sourceSha256,ok:true})
 assert.equal(preflights,3)
 await assert.rejects(service.agentCall(agent,name,ref,undefined,{visual:{...visual,render:async ({load})=>{await load();controls.granted=false;return {ok:true}}}}),{code:'SOURCE_SCOPE_REQUIRED'})
})

test('native visual bridge derives the exact OfficeKit output and embedded raster admission budgets from the current attachment store',async t=>{
 const limits={maxImageBytes:12*1024*1024,maxMessageImageBytes:10*1024*1024,maxImagePixels:20_000_000,maxImageDimension:12000,maxImagesPerMessage:3,mediaTypes:['image/png','image/jpeg','image/webp','image/gif']}
 const defs=new Map(),seen=[]
 let evidence={...imageEvidence,locatorType:'pdf-page',locator:{page:2},visual:{kind:'document-page',page:2}}
 let page=2
 const attachments={imageLimits:limits,saveImage:async ({data,mediaType,name})=>{seen.push({mediaType,name});return {attachmentId:'sha256:'+digest(data),mediaType:'image/png',bytes:data.length,width:1,height:1}}}
 const officeKit={renderImages:async (request,signal)=>{
   assert.equal(request.maxBytes,limits.maxMessageImageBytes)
   assert.equal(request.maxPixels,Math.min(limits.maxImagePixels,16_777_216)) // actual LibreOffice Kit ceiling
   assert.equal(request.maxDimension,Math.min(limits.maxImageDimension,16_777_216))
   assert.equal(request.maxImages,1)
   const raw=await request.source.read(signal,1024);assert.equal(raw.version,sourceSha256)
   return {images:[{page:2,width:1,height:1,png}],renderer:'poppler',dpi:144}
 }}
 const llm={resolveModelInfo:async()=>({inputModalities:['text','image']})}
 const agent={session:{id:'synthetic',requestHeader:()=>({config:{provider:'fixture',model:'fixture'}})},ctx:{get:n=>({attachments,officeKit,llm})[n],tools:{register(def){defs.set(def.name,def);return()=>defs.delete(def.name)}}}}
 const signal=new AbortController().signal
 const service={agentCall:async (_a,_name,_args,_sig,receipt)=>receipt.visual.render({evidence,sourceSize:100,page,load:async()=>({bytes:png,mime:page===null?evidence.asset.mime:'application/pdf'}),revalidate:async()=>{},signal})}
 const off=installLiteAgentTools({agent,service,defineTool:x=>x});t.after(off)
 const exec=()=>defs.get(name).execute(ref,{agent,signal})
 const result=await exec();assert.equal(result.visualDelivery.page,2)
 // These are synthetic metadata cases; no 20MP/10MiB allocation, and the
 // separate real native attachment/Core test verifies raster bytes and decode.
 page=null;evidence={...imageEvidence,asset:{...imageEvidence.asset,mime:'image/webp',animated:true,framePolicy:'first-frame',size:5*1024*1024,width:4101,height:5}}
 const visual=await exec();assert.equal(visual.visualDelivery.frameCoverage,'first-frame-only');assert.equal(seen.at(-1).name,'selected-draft-image.webp')
 evidence.asset={...evidence.asset,mime:'image/gif'};await exec();assert.equal(seen.at(-1).name,'selected-draft-image.gif')
 evidence.asset={...evidence.asset,size:limits.maxMessageImageBytes+1};await assert.rejects(exec(),{code:'NATIVE_IMAGE_LIMIT'})
 evidence.asset={...evidence.asset,size:1,width:limits.maxImageDimension+1};await assert.rejects(exec(),{code:'NATIVE_IMAGE_LIMIT'})
})

const native=!!process.env.PAIR_LITE_NATIVE_PREFIX&&!!process.env.PAIR_KC_NATIVE_UPSTREAM
test('actual pinned Cordis ToolsService + AttachmentStore: single native image block, exact routed model, scoped fail-closed, policy remains authoritative',{skip:!native},async t=>{
 const {service,agent,scope,root,controls}=await stage(t),{PAIR_LITE_NATIVE_PREFIX:prefix,PAIR_KC_NATIVE_UPSTREAM:up}=process.env
 const r=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(r.resolve('@deepseek-ai/cordis')))
 const load=async(pkg,folder,sub='')=>import(pathToFileURL(createRequire(join(up,'packages',folder,'package.json')).resolve('@deepseek-ai/'+pkg+sub)))
 const {SessionDataService}=await load('dsh-session-data','core/session-data'),{default:SessionProjections}=await load('dsh-session-projection','session/session-projection'),{default:SystemPrompt}=await load('dsh-system-prompt','core/system-prompt'),{default:ToolsService,defineTool}=await load('dsh-tools','core/tools'),{NativeToolRegistry}=await load('dsh-tools','core/tools','/pipeline'),{createScope}=await load('dsh-scope','core/scope'),{default:LocalAttachmentStore}=await load('dsh-attachment-local','attachment/attachment-local')
 const host=new Context();t.after(()=>host.fiber.dispose())
 for(const plugin of [SessionDataService,SessionProjections,SystemPrompt,ToolsService])await host.plugin(plugin).await()
 await host.plugin(LocalAttachmentStore,{dshHome:root}).await()
 let routed='text',resolved=[]
 // Actual official tool/attachment execution, synthetic local model capability only.
 host.provide('fs',{processPathFromHostPath:path=>path})
 host.provide('llm',{resolveModelInfo:async (provider,model)=>{resolved.push([provider,model]);return {inputModalities:routed==='image'?['text','image']:['text']}}})
 agent.id=scope.session;agent.options={provider:'fixture-old-provider',model:'fixture-old-model'};agent.session={id:scope.session,requestHeader:()=>({config:{provider:'fixture-provider',model:'fixture-model'}})}
 await host.plugin({name:'vision-fixture-owner',inject:['tools'],apply(c){const world=createScope(c,agent);agent.ctx=world.ctx;world.ctx.tools.setRoot(new NativeToolRegistry());const stop=installLiteAgentTools({agent,service,defineTool});c.effect(()=>stop)}}).await()
 host.on('tools/post-execute',(e,_r,next)=>e.callId==='masked'?{kind:'accept',content:[{type:'text',text:'withheld'}]}:next())
 async function execute(id,toolName=name,args=ref){return (await host.tools.execute({agent,signal:scope.signal,calls:[{type:'tool-call',name:toolName,id,arguments:JSON.stringify(args)}]})).results[0].result}
 const denied=await execute('text-only');assert.equal(denied.isError,true);assert.equal(controls.reads,0)
 routed='image'
 const result=await execute('image');assert.equal(result.isError,false,JSON.stringify(result.content));assert.equal(result.content.length,2);assert.equal(result.content[1].type,'image');assert.equal(result.content[1].attachment.width,1);assert.equal(result.value.evidence.sourceSha256,sourceSha256);assert.ok(!JSON.stringify(result.value).includes(png.toString('base64')))
 const decoded=await host.get('attachments').readImage(result.content[1].attachment,scope.signal);assert.equal(decoded.ref.attachmentId,result.content[1].attachment.attachmentId);assert.ok(decoded.data.byteLength)
 assert.equal(resolved.length,2);assert.ok(resolved.every(x=>x[0]==='fixture-provider'&&x[1]==='fixture-model'))
 const masked=await execute('masked');assert.equal(masked.isError,false);assert.deepEqual(masked.content,[{type:'text',text:'withheld'}])
 // The exact raw original may be opened by a text-only model as a normal file,
 // not forced through image input or the cached text extraction.
 routed='text'
 const original=await execute('original',originalName,originalRef)
 assert.equal(original.isError,false,JSON.stringify(original.content));assert.equal(original.content[1]?.type,'file')
 assert.equal(original.content[1].attachment.attachmentId,'sha256:'+rawSha)
 assert.ok(!JSON.stringify(original.value).includes(rawBytes.toString()));assert.ok(!JSON.stringify(original.value).includes(root))
 const parts=[];for await(const b of host.get('attachments').readFileStream(original.content[1].attachment,scope.signal))parts.push(b);assert.deepEqual(Buffer.concat(parts),rawBytes)
 const extracted=await execute('extract',extractName,originalRef);assert.equal(extracted.isError,false,JSON.stringify(extracted.content));assert.equal(extracted.value.mode,'invoked');assert.equal(extracted.value.markdown,'synthetic exact text')
 await assert.rejects(service.agentCall(agent,originalName,originalRef),{code:'NATIVE_SOURCE_REQUIRED'})
 await assert.rejects(service.agentCall(agent,extractName,originalRef),{code:'NATIVE_SOURCE_REQUIRED'})
})

test('actual KC Core + native ToolsService + durable Attachments + native LlmRuntime projection admit selected textless original, fresh extract, image; reject foreign and revoked source',{skip:!native||!process.env.PAIR_KC_PYTHON||!process.env.PAIR_KC_UPSTREAM},async t=>{
 const {PAIR_LITE_NATIVE_PREFIX:prefix,PAIR_KC_NATIVE_UPSTREAM:up,PAIR_KC_PYTHON:python,PAIR_KC_UPSTREAM:upstream}=process.env
 const {createRegistry}=await import('../core/registry.mjs'),{mkdir,readFile}=await import('node:fs/promises'),{execFileSync}=await import('node:child_process'),{fileURLToPath}=await import('node:url')
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-kb-native-visual-core-')));t.after(()=>rm(root,{recursive:true,force:true}))
 const input=join(root,'fixtures'),dataRoot=join(root,'data'),jobs=join(root,'jobs'),attachmentHome=join(root,'host')
 await mkdir(dataRoot);await mkdir(jobs);await mkdir(attachmentHome)
 execFileSync(python,['-B',fileURLToPath(new URL('./core-vision-fixtures.py',import.meta.url)),input],{stdio:'pipe'})
 const r=createRequire(join(prefix,'package.json')),{Context}=await import(pathToFileURL(r.resolve('@deepseek-ai/cordis')))
 const load=async(pkg,folder,sub='')=>import(pathToFileURL(createRequire(join(up,'packages',folder,'package.json')).resolve('@deepseek-ai/'+pkg+sub)))
 const {SessionDataService}=await load('dsh-session-data','core/session-data'),{default:SessionProjections}=await load('dsh-session-projection','session/session-projection'),{default:SystemPrompt}=await load('dsh-system-prompt','core/system-prompt'),{default:ToolsService,defineTool}=await load('dsh-tools','core/tools'),{NativeToolRegistry}=await load('dsh-tools','core/tools','/pipeline'),{createScope}=await load('dsh-scope','core/scope'),{default:LocalAttachmentStore}=await load('dsh-attachment-local','attachment/attachment-local'),{default:LlmRuntime,LlmAdapter,createToolResultMessage}=await load('dsh-llm','llm/llm')
 const host=new Context();t.after(()=>host.fiber.dispose())
 for(const plugin of [SessionDataService,SessionProjections,SystemPrompt,ToolsService])await host.plugin(plugin).await()
 await host.plugin(LocalAttachmentStore,{dshHome:attachmentHome}).await()
 // Fixture execution-world mapping: only the authorized normal test attachment root.
 host.provide('fs',{processPathFromHostPath:path=>path.startsWith(attachmentHome+'/attachments/')?path:undefined})
 await host.plugin(LlmRuntime).await()
 let modalities=['text'],captured
 class FixtureModel extends LlmAdapter{
  async resolveModel(p,m){return {provider:p,id:m,name:'synthetic local fixture',contextWindow:64000,defaultMaxTokens:4096,inputModalities:modalities}}
  async *stream(options){captured=options;yield {type:'finish',reason:{kind:'stop'}}}
 }
 host.llm.registerAdapter(['vision-fixture'],new FixtureModel())
 const registry=await createRegistry({dataRoot,python,upstream}),stop=new AbortController(),scope={...scopeBase,signal:stop.signal},peer={},agent={id:scope.session,session:{id:scope.session,requestHeader:()=>({config:{provider:'vision-fixture',model:'local'}})},options:{provider:'vision-fixture',model:'local'}}
 let bound=false,nativeAdmission=false,allowed=true,admissionCalls=0
 const service=createLiteService({registry,python,upstream,tempRoot:jobs,platformCapabilities:{wikiRead:true,rawRead:true,ingest:true,review:true},
  resolveUiScope:p=>p===peer?scope:null,resolveAgentScope:p=>p===agent?scope:null,humanApproval:async()=>false,humanCapabilities:()=>({}),authorizeSourceRead:async()=>allowed,
  canUseNativeAgent:async()=>true,authorizeNativeSourceTools:async({authorityScope,docVersions})=>{assert.equal(authorityScope,scope);admissionCalls++;assert.ok(docVersions.every(d=>d.parseState==='failed'));return {original:nativeAdmission,images:false,documentPages:false}},
  requestAgentBuild:async x=>{assert.equal(x.mode,'compile');await x.bindAgent(agent);bound=true}})
 t.after(()=>service.close())
 await host.plugin({name:'vision-real-core-owner',inject:['tools'],apply(c){const world=createScope(c,agent);agent.ctx=world.ctx;world.ctx.tools.setRoot(new NativeToolRegistry());const stop=installLiteAgentTools({agent,service,defineTool});c.effect(()=>stop)}}).await()
 await service.create(peer,{label:'Synthetic vision'})
 const importFixture=async name=>service.importDocument(peer,{fileName:name,bytes:await readFile(join(input,name))})
 const p=await importFixture('visual-a.pptx'),foreign=await importFixture('visual-b.pptx'),pdf=await importFixture('scan-only.pdf')
 const doc=x=>({docId:x.docId,versionId:x.versionId}),selected=[doc(p),doc(pdf)]
 assert.equal(p.parseState,'failed');assert.equal(pdf.parseState,'failed')
 assert.equal(p.visualCoverage.understood,false);assert.equal((await service.state(peer)).capabilities.nativeSourceTools,false)
 await assert.rejects(service.prepare(peer,{docVersions:selected}),{code:'SOURCE_EXTRACTION_UNAVAILABLE'})
 nativeAdmission=true
 assert.equal((await service.state(peer)).capabilities.nativeSourceTools,true)
 const draft=await service.prepare(peer,{docVersions:selected});const did=draft.draftId
 const until=Date.now()+3000;while(!bound&&Date.now()<until)await new Promise(r=>setTimeout(r,10));assert.ok(bound);assert.ok(admissionCalls>=4)
 const execute=async (name,args,id=name)=>(await host.tools.execute({agent,signal:scope.signal,calls:[{type:'tool-call',id,name,arguments:JSON.stringify({draftId:did,...args})}]})).results[0].result
 const list=await execute('pair_kb_lite_list_draft_sources',{});assert.equal(list.isError,false)
 const chosen=list.value.find(x=>x.docId===p.docId);assert.equal(chosen.nativeRawRequired,true)
 const image=chosen.anchors.find(x=>x.asset?.mime==='image/png'),visualRef={...doc(p),anchorId:image.anchorId}
 // Current text model can choose exact ordinary original attachment.
 const original=await execute(originalName,doc(p));assert.equal(original.isError,false,JSON.stringify(original.content));assert.equal(original.content[1].type,'file')
 const chunks=[];for await(const chunk of host.get('attachments').readFileStream(original.content[1].attachment,scope.signal))chunks.push(chunk)
 assert.equal(Buffer.concat(chunks).equals(await readFile(join(input,'visual-a.pptx'))),true)
 async function nativeRequest(content){
   captured=null
   for await(const _ of host.llm.stream({provider:'vision-fixture',model:'local',messages:[createToolResultMessage({callId:'synthetic-receipt',content,isError:false})]})){}
   assert.ok(captured);return captured.messages[0].content
 }
 const projected=await nativeRequest(original.content);assert.equal(projected[1].type,'text')
 assert.match(projected[1].text,/verbatim read-only copy saved at/);assert.match(projected[1].text,/attachments\/v1\//)
 const extracted=await execute(extractName,doc(p));assert.equal(extracted.isError,false,JSON.stringify(extracted.content));assert.equal(extracted.value.mode,'invoked');assert.equal(extracted.value.coverage.kind,'unavailable')
 const noImage=await execute(name,visualRef,'text-image-denied');assert.equal(noImage.isError,true)
 modalities=['text','image']
 const delivered=await execute(name,visualRef,'vision-image');assert.equal(delivered.isError,false,JSON.stringify(delivered.content));assert.equal(delivered.content[1].type,'image')
 assert.equal(delivered.value.evidence.asset.sha256,image.asset.sha256)
 const rendered=await host.get('attachments').readImage(delivered.content[1].attachment,scope.signal);assert.equal(rendered.ref.width,480)
 const projectedImage=await nativeRequest(delivered.content);assert.equal(projectedImage[1].type,'image') // native request not a JSON base64 fallback
 // Execute pinned official Pi-AI serializer too: locally generated image
 // content becomes real model-facing toolResult image data, never prose JSON.
 const {toPiContext}=await import(pathToFileURL(join(up,'packages','llm','llm-pi-ai','lib','types','context.js')))
 const pi=await toPiContext(captured,{attachments:host.get('attachments'),resolveImageAccess:()=>undefined})
 const piImage=pi.messages.find(m=>m.role==='toolResult')?.content.find(c=>c.type==='image')
 assert.ok(piImage);assert.equal(piImage.mimeType,rendered.ref.mediaType);assert.equal(digest(Buffer.from(piImage.data,'base64')),digest(rendered.data))

 // Actual Core retained these original raster entries; native attachment
 // normalization inspects only the first frame of animation. The exact PPTX
 // original remains available separately, and source/asset SHA stays original.
 for(const mime of ['image/gif','image/webp']){
   const animated=chosen.anchors.find(x=>x.asset?.mime===mime&&x.asset.animated===true)
   assert.ok(animated,'real embedded animated '+mime+' anchor missing')
   const actual=await execute(name,{...doc(p),anchorId:animated.anchorId},'animated-'+mime.split('/')[1])
   assert.equal(actual.isError,false,JSON.stringify(actual.content))
   assert.equal(actual.content[1].type,'image')
   assert.equal(actual.value.evidence.sourceSha256,p.sha256)
   assert.equal(actual.value.evidence.asset.sha256,animated.asset.sha256)
   assert.equal(animated.asset.sha256,digest(await readFile(join(input,'animated.'+mime.split('/')[1]))))
   const publicVersion=(await service.state(peer)).vault.documents.find(x=>x.docId===p.docId).versions.find(x=>x.versionId===p.versionId)
   const publicAnchor=publicVersion.anchors.find(x=>x.anchorId===animated.anchorId)
   assert.equal(publicAnchor.asset.animated,true);assert.equal(publicAnchor.asset.framePolicy,'first-frame')
   assert.equal(actual.value.evidence.asset.framePolicy,'first-frame')
   assert.equal(actual.value.visualDelivery.submittedImageSha256,animated.asset.sha256)
   assert.equal(actual.value.visualDelivery.frameCoverage,'first-frame-only')
   assert.equal(actual.value.visualDelivery.nativeImageNormalized,true)
   const stored=await host.get('attachments').readImage(actual.content[1].attachment,scope.signal)
   assert.ok(stored.ref.width>0&&stored.ref.height>0)
   await nativeRequest(actual.content)
   const piNormalized=await toPiContext(captured,{attachments:host.get('attachments'),resolveImageAccess:()=>undefined})
   const normalized=piNormalized.messages.find(m=>m.role==='toolResult')?.content.find(c=>c.type==='image')
   assert.ok(normalized);assert.equal(normalized.mimeType,stored.ref.mediaType);assert.equal(digest(Buffer.from(normalized.data,'base64')),digest(stored.data))
 }
 const wider=chosen.anchors.find(x=>x.asset?.mime==='image/png'&&x.asset.width>4096)
 assert.ok(wider,'real embedded raster greater than former arbitrary side cap missing')
 const wide=await execute(name,{...doc(p),anchorId:wider.anchorId},'wide-image')
 assert.equal(wide.isError,false,JSON.stringify(wide.content))
 assert.equal(wide.content[1].type,'image')
 assert.equal(wide.value.evidence.asset.width,wider.asset.width)
 assert.equal(wide.value.visualDelivery.submittedImageSha256,wider.asset.sha256)
 const loadedWide=await host.get('attachments').readImage(wide.content[1].attachment,scope.signal)
 assert.ok(loadedWide.ref.width>4096)
 const prohibited=await execute(name,{...doc(foreign),anchorId:image.anchorId},'foreign-image');assert.equal(prohibited.isError,true)
 // Renderer optional on the exact native host. Missing capability explicitly
 // refuses an authorized PDF page without inventing OCR text.
 const pdfPageRef={...doc(pdf),anchorId:'page-2'}
 const noRenderer=await execute(name,pdfPageRef,'no-native-renderer');assert.equal(noRenderer.isError,true);assert.match(noRenderer.content[0].text,/NATIVE_PDF_RENDER_UNAVAILABLE/)
 // Actual existing OfficeKit service, default native provider selection, no
 // direct renderer binary invocation or change to running PAIR.
 const {OfficeKit}=await load('dsh-office-kit','document/office-kit')
 await host.plugin(OfficeKit,{outputDirectory:join(root,'office')}).await()
 const page=await execute(name,pdfPageRef,'native-render-page')
 assert.equal(page.isError,false,JSON.stringify(page.content))
 assert.equal(page.content[1].type,'image')
 assert.equal(page.value.visualDelivery.page,2)
 assert.equal(page.value.visualDelivery.dpi,144)
 assert.equal(page.value.evidence.sourceSha256,pdf.sha256)
 assert.ok(['poppler','libreoffice'].includes(page.value.visualDelivery.renderer))
 const renderedPage=await host.get('attachments').readImage(page.content[1].attachment,scope.signal)
 assert.ok(renderedPage.ref.width>1000&&renderedPage.ref.height>1000)
 allowed=false
 assert.equal((await execute(originalName,doc(p),'revoked-native-source')).isError,true)
})
