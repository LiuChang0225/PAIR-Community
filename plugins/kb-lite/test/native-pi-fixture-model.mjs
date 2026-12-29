/** Explicit disposable e49 PAIR QA adapter. This is MODEL OUTPUT FIXTURE ONLY.
 * Actual native Agent/Pi factory/session/tool execution and knowledge publication
 * are real. Never register in production or send user/company material.
 */
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join,dirname,isAbsolute,relative,sep} from 'node:path'
import {writeFile,readFile,realpath} from 'node:fs/promises'
import {createHash} from 'node:crypto'
export const name='pair-kb-lite-deterministic-qa-model'
export const inject=['agents','llm','tools']
const provider='pair-kb-lite-local-qa',model='deterministic-synthetic'
const text=m=>(m?.content??[]).filter(x=>x.type==='text').map(x=>x.text).join('\n')
const result=(messages,id)=>{
 const m=[...messages].reverse().find(x=>x.role==='tool'&&x.toolCallId===id)
 if(!m)return undefined
 if(m.isError)throw Error('QA_TOOL_RETURNED_ERROR')
 try{return JSON.parse(text(m))}catch{throw Error('QA_TOOL_RESULT_NOT_JSON')}
}
const sha=b=>createHash('sha256').update(b).digest('hex')
const messageFor=(messages,id)=>[...messages].reverse().find(x=>x.role==='tool'&&x.toolCallId===id)
function successfulTool(messages,id){const m=messageFor(messages,id);if(!m)return null;if(m.isError)throw Error('QA_NATIVE_CHOSEN_TOOL_ERROR:'+id+':'+text(m).slice(0,220).replace(/\/[^ ]+/g,'[local]'));return m}
function metadataOf(message){const first=message?.content?.find(x=>x.type==='text');if(!first)throw Error('QA_NATIVE_META_MISSING');return JSON.parse(first.text)}
function actualHandle(message){const match=text(message).match(/verbatim read-only copy saved at ("(?:[^"\\]|\\.)*")/);if(!match)throw Error('QA_NATIVE_VERBATIM_HANDLE_MISSING');return JSON.parse(match[1])}
function fixturePage(title,body,refs){return ['---','title: "'+title+'"','type: concept','description: "Synthetic native Agent-directed ingestion only"','status: stable','generated:','  by: "native-local-deterministic-fixture"','  at: "2026-12-25T00:00:00Z"','x-pair-product:','  product: "Synthetic only"','  variant: "Fixture"','  topic: "Agent-directed ingestion"','  conditions: "QA only"','sources:',...refs.flatMap((ref,i)=>['  - id: source-'+(i+1),'    resource: "/raw/'+ref.docId+'/'+ref.versionId+'.md"']),'x-pair-evidence:',...refs.flatMap(ref=>['  - docId: "'+ref.docId+'"','    versionId: "'+ref.versionId+'"','    anchorId: "'+ref.anchorId+'"']),'---','','# '+title,'',body,''].join('\n')}
const tool=(id,name,args)=>[
 {type:'block-start',index:0,blockType:'tool-call'},
 {type:'tool-call-delta',index:0,id,name,argumentsDelta:JSON.stringify(args)},
 {type:'block-end',index:0,block:{type:'tool-call',id,name,arguments:JSON.stringify(args)}},
 {type:'usage',usage:{inputTokens:30,outputTokens:12}},
 {type:'finish',reason:{kind:'tool-calls'}}
]
const answer=x=>[{type:'block-start',index:0,blockType:'text'},{type:'text-delta',index:0,text:x},{type:'block-end',index:0,block:{type:'text',text:x}},{type:'usage',usage:{inputTokens:10,outputTokens:10}},{type:'finish',reason:{kind:'stop'}}]
export async function apply(ctx,config){
 if(config?.disposable!==true||!isAbsolute(config.nativeModuleRoot)||!isAbsolute(config.receiptPath))throw Error('DISPOSABLE_FIXTURE_ONLY')
 const req=createRequire(join(config.nativeModuleRoot,'package.json'))
 const {LlmAdapter}=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-llm')))
 const {defineTool}=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-tools')))
 const calls=[],nativeSourceReceipts=[]
 const record=async(label,proof)=>{calls.push(label);if(proof)nativeSourceReceipts.push(proof);await writeFile(config.receiptPath,JSON.stringify({provider,model,fixture:true,actualNativeTools:calls,nativeSourceReceipts},null,2),{mode:0o600})}
 async function modelImage(message,kind,request,strictBytes=false){
   const signal=request.signal
   const block=message?.content?.find(x=>x.type==='image');if(!block?.attachment)throw Error('QA_ACTUAL_MODEL_IMAGE_MISSING')
   const a=block.attachment,store=ctx.get('attachments');if(!store)throw Error('QA_NATIVE_ATTACHMENT_STORE_MISSING')
   const source=await store.readImage(a,signal),projected=await store.readImageRequest(a,{width:a.width,height:a.height,maxImageBytes:4*1024*1024,imageTargetBytes:4*1024*1024},signal)
   if(!source?.data?.byteLength||!projected?.data?.byteLength||!/^sha256:[a-f0-9]{64}$/.test(a.attachmentId)||sha(source.data)!==a.attachmentId.slice(7))throw Error('QA_IMAGE_BYTES_MISMATCH')
   const {toPiContext}=await import(pathToFileURL(join(config.nativeModuleRoot,'..','..','packages','llm','llm-pi-ai','lib','types','context.js')))
   const actualPi=await toPiContext(request,{attachments:store,resolveImageAccess:()=>undefined})
   const encoded=actualPi.messages.find(m=>m.role==='toolResult'&&m.toolCallId===message.toolCallId)?.content.find(c=>c.type==='image')
   if(!encoded?.data)throw Error('QA_ACTUAL_PI_PROVIDER_IMAGE_MISSING')
   const piBytes=Buffer.from(encoded.data,'base64');if(!piBytes.length)throw Error('QA_ACTUAL_PI_PROVIDER_IMAGE_EMPTY')
   if(strictBytes&&sha(piBytes)!==sha(source.data))throw Error('QA_SMALL_PROVIDER_IMAGE_SHA_MISMATCH')
   return {kind,actualCanonicalModelImage:true,actualPinnedPiSerializer:true,attachmentSha256:sha(source.data),requestImageSha256:sha(projected.data),piProviderImageSha256:sha(piBytes),piProviderImageBytes:piBytes.length,mediaType:projected.mediaType,width:projected.width,height:projected.height,bytes:projected.data.byteLength}
 }
 class Fixture extends LlmAdapter{
  providerInfo(p){if(p!==provider)throw Error('QA_MODEL_SCOPE');return {id:p,name:'QA local deterministic provider'}}
  async listModels(p){if(p!==provider)throw Error('QA_MODEL_SCOPE');await writeFile(join(dirname(config.receiptPath),'official-local-model-catalog.json'),JSON.stringify({provider:p,model,actualAdapter:true,listed:config.catalogMode!=='empty'}),{mode:0o600,flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e});return config.catalogMode==='empty'?[]:[{provider:p,id:model,name:'QA local deterministic',inputModalities:['text','image']}]}
  async resolveModel(p,m){if(p!==provider||m!==model)throw Error('QA_MODEL_SCOPE');return {provider:p,id:m,name:'QA local deterministic',contextWindow:64000,defaultMaxTokens:4096,inputModalities:['text','image']}}
  async *stream(request){
   if(request.provider!==provider||request.model!==model)throw Error('QA_MODEL_SCOPE')
   const messages=request.messages
   const last=[...messages].reverse().find(m=>m.role==='user'&&(/PAIR KB Lite: user requested a reviewed compile for draft |QA_ONLY_KB_TURN_|QA_ONLY_NATIVE_PANEL_READ|QA_ONLY_NATIVE_QUERY|QA_ONLY_DISTILL_INPUT|QA_ONLY_KC_NATIVE_ORIGINAL|QA_ONLY_KC_FEDERATED|QA_ONLY_KC_OVERSIZED|QA_ONLY_SHARED_DOCUMENT_SKILLS|QA_ONLY_SHARED_DOCUMENT_EXTRACT|QA_ONLY_SHARED_DEFAULT_PDF|QA_ONLY_SHARED_KC_QUERY|QA_ONLY_NATIVE_WIKISKILL_(BASELINE|ACTIVATED|ROLLED_BACK)/.test(text(m))))
   const prompt=text(last),draft=prompt.match(/PAIR KB Lite: user requested a reviewed compile for draft ([A-Za-z0-9_:-]+)/)?.[1]
   const schema=request.tools??[]
   const call=async(name,id,args)=>{
     if(!schema.some(t=>t.name===name))throw Error('QA_REQUIRED_TOOL_NOT_DECLARED:'+name)
     await record(name);return tool(id,name,args)
   }
   let chunks
   if(draft&&prompt.includes('pair_kb_lite_wikiskill_persist with requestId')){
    const suffix=draft.slice(-16),sk='qa-wk-skill-'+suffix,co='qa-wk-context-'+suffix,wr='qa-wk-persist-'+suffix
    if(!prompt.includes('selectionSha256')||!prompt.includes('proposal_id')||prompt.includes('trace.jsonl')||prompt.includes('proposed.md'))throw Error('QA_WIKISKILL_SELECTED_DISCLOSURE_BAD')
    if(!successfulTool(messages,sk))chunks=await call('skill',sk,{name:'kc-wikiskill'})
    else if(!result(messages,co))chunks=await call('pair_kb_lite_wikiskill_context',co,{requestId:draft})
    else if(!result(messages,wr)){
      const ctx=result(messages,co),index=ctx.files.find(f=>f.path==='index.md'),log=ctx.files.find(f=>f.path==='log.md')
      if(!index?.sha256||!log?.sha256)throw Error('QA_WIKISKILL_ROOT_SOURCE_MISSING')
      const path='wiki/patterns/synthetic-timeout.md',pattern='---\ntitle: "Pattern: Synthetic timeout"\ntype: concept\ntags: [skill-evolution/pattern]\nstatus: stable\n---\n\n# Observed Failure Trace\n\nSelected synthetic diagnostic suggestion.\n\n# Root Cause\n\nUncertain calibration timing.\n\n# Corrective Strategy\n\nRetain verified timing.\n'
      chunks=await call('pair_kb_lite_wikiskill_persist',wr,{requestId:draft,changes:[{path,markdown:pattern},{path:'index.md',markdown:index.markdown+'\n- [[wiki/patterns/synthetic-timeout]]\n'},{path:'log.md',markdown:log.markdown+'\n## 2026-12-26\n\n- **evolve** | Synthetic calibration reviewed proposal.\n'}]})
    }else {const completed=result(messages,wr);if(!completed.draftId||completed.mode!=='kc-native')throw Error('QA_WIKISKILL_PRIVATE_DRAFT_MISSING');chunks=answer('QA actual WikiSkill persistent candidate submitted; human review required.')}
   }else if(draft){
    const distill=prompt.includes('This is an explicitly chosen session excerpt'),suffix=draft.slice(-16),li='qa-list-'+suffix,rd='qa-read-'+suffix,wr='qa-write-'+suffix
    const listed=result(messages,li)
    if(!listed)chunks=await call('pair_kb_lite_list_draft_sources',li,{draftId:draft})
    else if(!distill&&listed.some(x=>x.displayName==='QA-KC-Shared-Document.pdf')){
     // The current native compile selects only this imported synthetic PDF.
     // Explicitly choose the new shared optional derivative AND the untouched
     // original KC extraction helper; neither is itself a publication.
     const v=listed[0],job=dirname(config.receiptPath),file=join(job,'workspaces/default-workspace/synthetic-documents/source.pdf')
     if(listed.length!==1||v.displayName!=='QA-KC-Shared-Document.pdf'||!job.includes('native-full-shell-')||await realpath(file)!==file||v.sourceSha256!==sha(await readFile(file)))throw Error('QA_KC_SHARED_SELECTED_SOURCE_MISMATCH')
     const ref={docId:v.docId,versionId:v.versionId},a=v.anchors?.find(x=>x.locatorType==='pdf-page'&&x.locator?.page===2&&x.locatorQuality==='exact')
     if(!a)throw Error('QA_KC_ORIGINAL_EVIDENCE_ANCHOR_MISSING')
     const processId=rd+'-shared',manifestId=rd+'-shared-manifest',markdownId=rd+'-shared-markdown',originalId=rd+'-stock-original'
     const processed=result(messages,processId)
     if(!processed)chunks=await call('pair_kb_lite_process_document',processId,{draftId:draft,...ref,expectedSourceSha256:v.sourceSha256,options:{pages:[2]}})
     else{
      const r=processed.outputReceipt,d=processed.documentArtifact,mf=r?.fields?.find(f=>f.field==='manifest'),md=r?.fields?.find(f=>f.field==='markdown')
      if(processed.committed!==false||processed.published!==false||!r||r.kind!=='document-artifact'||r.draftId!==draft||d?.docId!==v.docId||d?.versionId!==v.versionId||d?.sourceSha256!==v.sourceSha256||d?.coverageKind!=='partial'||d?.processor?.id!=='pair-document-v1'||!mf||!md)throw Error('QA_KC_SHARED_PROCESS_RECEIPT_MISMATCH')
      const args=f=>({draftId:draft,receiptId:r.receiptId,expectedSnapshotId:r.snapshotId,field:f.field,expectedSha256:f.sha256,offset:0,maxBytes:65536})
      const checked=(page,f)=>{
       const bytes=Buffer.from(page.data,'base64')
       if(page.sha256!==f.sha256||page.nextOffset!==null||bytes.length!==f.bytes||sha(bytes)!==f.sha256||page.text!==undefined&&page.text!==bytes.toString('utf8'))throw Error('QA_KC_SHARED_PAGE_MISMATCH')
       return bytes.toString('utf8')
      }
      const manifestPage=result(messages,manifestId),markdownPage=result(messages,markdownId)
      if(!manifestPage)chunks=await call('pair_kb_lite_document_output_page',manifestId,args(mf))
      else if(!markdownPage)chunks=await call('pair_kb_lite_document_output_page',markdownId,args(md))
      else{
       const manifest=JSON.parse(checked(manifestPage,mf)),markdown=checked(markdownPage,md)
       if(manifest.artifactId!==d.artifactId||manifest.source.sourceId!==v.docId||manifest.source.versionId!==v.versionId||manifest.source.sha256!==v.sourceSha256||
          manifest.processor?.id!=='pair-document-v1'||manifest.coverage?.kind!=='partial'||!manifest.anchors.some(x=>x.locatorType==='pdf-page'&&x.locator?.page===2)||
          manifest.anchors.some(x=>x.locatorType==='pdf-page'&&x.locator?.page!==2)||!markdown.includes('Exact page two clearance 1.20 mm')||/Synthetic page (one|three)/.test(markdown))throw Error('QA_KC_SHARED_DERIVATIVE_EXACT_COORDINATE_MISMATCH')
       const original=successfulTool(messages,originalId)
       if(!original)chunks=await call('pair_kb_lite_extract_draft_source',originalId,{draftId:draft,...ref})
       else if(!successfulTool(messages,wr)){
        const native=metadataOf(original)
        if(native.mode!=='invoked'||native.sourceSha256!==v.sourceSha256||!native.extractionSha256||!native.extractorRevision||!text(original).includes('Exact page two clearance 1.20 mm'))throw Error('QA_KC_ORIGINAL_EXTRACTION_MISSING')
        await record('verified actual native optional KC shared derivative and stock original',{kind:'actual-kc-shared-and-stock-extract',sourceSha256:v.sourceSha256,docId:v.docId,versionId:v.versionId,artifactId:d.artifactId,receiptId:r.receiptId,manifestSha256:mf.sha256,markdownSha256:md.sha256,stockExtractionSha256:native.extractionSha256,originalAnchorId:a.anchorId,coverageKind:'partial',committed:false,published:false})
        chunks=await call('pair_kb_lite_submit_draft',wr,{draftId:draft,pages:[{path:'wiki/concepts/native-shared-document-qa.md',markdown:fixturePage('Native shared document QA','Synthetic validation only. The exact selected PDF page two includes clearance 1.20 mm. Agent invoked the optional shared document processor and original KC source extraction separately. The approved source reference remains the original KC anchor, not the derivative locator.',[{...ref,anchorId:a.anchorId}])}]})
       }else chunks=answer('QA actual KC shared derivative and original extraction both verified; human review required.')
      }
     }
    }
    else if(!distill&&listed.some(x=>x.displayName?.startsWith('QA-KC-Vision-'))){
     if(listed.length!==2)throw Error('QA_NATIVE_SELECTION_NOT_EXACT')
     const deck=listed.find(x=>x.displayName==='QA-KC-Vision-deck.pptx'),pdf=listed.find(x=>x.displayName==='QA-KC-Vision-scan.pdf')
     const mediaTypes=['image/png','image/webp','image/gif'],assets=mediaTypes.map(mime=>deck?.anchors?.find(x=>x.asset?.mime===mime))
     const page=pdf?.anchors?.find(x=>x.locatorType==='pdf-page'&&x.locator?.page===2)
     if(!deck||!pdf||assets.some(x=>!x)||!page)throw Error('QA_NATIVE_VISIBLE_SOURCE_ANCHORS_REQUIRED')
     const ref=v=>({docId:v.docId,versionId:v.versionId}),imageRefs=assets.map(a=>({...ref(deck),anchorId:a.anchorId})),pageRef={...ref(pdf),anchorId:page.anchorId}
     const ex=rd+'-fresh',op=rd+'-original',ivs=assets.map((_a,i)=>rd+'-image-'+i),sk=rd+'-office-skill',pr=rd+'-office-render'
     const extracted=successfulTool(messages,ex)
     const verifiedEmbedded=async (index,m)=>{
       const asset=assets[index],vm=metadataOf(m)
       if(vm.evidence?.sourceSha256!==deck.sourceSha256||vm.visualDelivery?.submittedImageSha256!==asset.asset.sha256)throw Error('QA_NATIVE_EMBEDDED_SOURCE_SHA_MISMATCH')
       const framePolicy=vm.visualDelivery?.framePolicy??vm.evidence?.asset?.framePolicy
       if(asset.asset.animated===true&&(framePolicy!=='first-frame'||vm.visualDelivery?.frameCoverage!=='first-frame-only'))throw Error('QA_NATIVE_ANIMATED_FRAME_DISCLOSURE_MISSING')
       await record('verified actual model-facing '+asset.asset.mime,{...await modelImage(m,'embedded-image',request,asset.asset.mime==='image/png'),sourceSha256:deck.sourceSha256,sourceAssetSha256:asset.asset.sha256,sourceAssetMime:asset.asset.mime,animated:asset.asset.animated===true,framePolicy:framePolicy??null,frameCoverage:vm.visualDelivery?.frameCoverage??null,anchorId:asset.anchorId})
     }
     if(!extracted)chunks=await call('pair_kb_lite_extract_draft_source',ex,{draftId:draft,...ref(deck)})
     else {
       const ext=metadataOf(extracted)
       if(ext.mode!=='invoked'||ext.sourceSha256!==deck.sourceSha256||!ext.extractionSha256||!ext.extractorRevision)throw Error('QA_KC_INVOCATION_MISSING')
       const embeddings=ivs.map(id=>successfulTool(messages,id)),next=embeddings.findIndex(x=>!x)
       if(next>=0){
         if(next===0)await record('verified actual chosen KC extraction',{kind:'kc-invoked',sourceSha256:ext.sourceSha256,extractionSha256:ext.extractionSha256,extractorRevision:ext.extractorRevision})
         else await verifiedEmbedded(next-1,embeddings[next-1])
         chunks=await call('pair_kb_lite_read_draft_image',ivs[next],{draftId:draft,...imageRefs[next]})
       }else{
         const original=successfulTool(messages,op)
         if(!original){await verifiedEmbedded(assets.length-1,embeddings[embeddings.length-1]);chunks=await call('pair_kb_lite_open_draft_original',op,{draftId:draft,...ref(pdf)})}
         else {
           const fm=metadataOf(original),actualPath=actualHandle(original)
           if(fm.evidence?.sourceSha256!==pdf.sourceSha256||sha(await readFile(actualPath))!==pdf.sourceSha256)throw Error('QA_NATIVE_VERBATIM_ATTACHMENT_BAD_SHA')
           const skill=successfulTool(messages,sk)
           if(!skill){await record('verified actual model file-handle source bytes',{kind:'verbatim-original-native-handle',sourceSha256:pdf.sourceSha256,readOnly:true});chunks=await call('skill',sk,{name:'office'})}
           else {
             const rendered=successfulTool(messages,pr)
             if(!rendered)chunks=await call('document_render',pr,{input:actualPath,pages:[2]})
             else if(!successfulTool(messages,wr)){
               if(!text(rendered).includes('Page 2:'))throw Error('QA_STOCK_OFFICE_PAGE_MISSING')
               await record('verified actual native Office skill document_render result',{...await modelImage(rendered,'native-office-document-render',request),sourceSha256:pdf.sourceSha256,page:2})
               chunks=await call('pair_kb_lite_submit_draft',wr,{draftId:draft,pages:[{path:'wiki/concepts/native-agent-vision-qa.md',markdown:fixturePage('Native Agent vision QA','这是合成传输验收样例：Agent 选择真正的 KC 提取工具、嵌图查看及原生 Office 页渲染。确定性模型仅验证字节与来源位置，不作工程视觉结论。',[...imageRefs,pageRef])}]})
             }else chunks=answer('QA native selected-source ingestion tools completed; human review required.')
           }
         }
       }
     }
    }
    else if(!distill&&listed.length===1&&listed[0].displayName==='QA-KC-task-revision.md'){
     // Disposable native UI acceptance only: verify it was the exact selected
     // original and the new reviewer's instruction that reached this model.
     const v=listed[0],a=v.anchors.find(x=>x.locatorQuality==='exact'&&x.anchorId!=='file')
     if(!a)throw Error('QA_REVISION_ANCHOR_REQUIRED')
     const ref={docId:v.docId,versionId:v.versionId,anchorId:a.anchorId},r=result(messages,rd)
     if(!r)chunks=await call('pair_kb_lite_read_draft_source',rd,{draftId:draft,...ref})
     else if(!result(messages,wr)){
      if(!r.snippet?.includes('synthetic threshold is 12'))throw Error('QA_REVISION_SOURCE_MISMATCH')
      const updated=prompt.includes('Reviewer feedback for this new PRIVATE draft')&&prompt.includes('QA-REQUIRE-UNCERTAINTY')
      const suffix=updated?'REVIEWED: verification remains open.':'PROPOSED: threshold 12.'
      const rows=[['threshold','Synthetic threshold','The synthetic threshold is 12. '],['verification','Synthetic verification','Only the selected original was reviewed. ']]
      chunks=await call('pair_kb_lite_submit_draft',wr,{draftId:draft,pages:rows.map(([slug,title,body])=>({path:'wiki/concepts/qa-revision-'+slug+'.md',markdown:fixturePage(title,body+suffix,[ref])}))})
     }else chunks=answer('Synthetic two-page proposal is ready for human review, not published.')
    }
    else if(!distill&&listed.length===2&&listed.every(x=>x.docId===listed[0].docId)){
     const refs=listed.map(v=>{const a=v.anchors.find(x=>x.locatorQuality==='exact'&&x.anchorId!=='file');if(!a)throw Error('QA_EXACT_SOURCE_REQUIRED');return {docId:v.docId,versionId:v.versionId,anchorId:a.anchorId}})
     const ids=refs.map((_r,i)=>rd+'-family-'+i),reads=ids.map(id=>result(messages,id)),idx=reads.findIndex(x=>!x)
     if(idx>=0)chunks=await call('pair_kb_lite_read_draft_source',ids[idx],{draftId:draft,...refs[idx]})
     else if(!result(messages,wr)){
      if(reads.some(x=>typeof x.snippet!=='string'||!x.snippet.includes('2.35 mm')))throw Error('QA_SOURCE_MISMATCH')
      const header=(title)=>['---','title: "'+title+'"','type: concept','description: "Synthetic family presentation fixture"','status: stable','generated:','  by: "native-local-deterministic-fixture"','  at: "2026-12-25T00:00:00Z"','x-pair-product:','  product: "Synthetic only"','  variant: "Fixture"','  topic: "Calibration"','  conditions: "QA-only"','sources:',...refs.flatMap((r,i)=>['  - id: source-'+(i+1),'    resource: "/raw/'+r.docId+'/'+r.versionId+'.md"']),'x-pair-evidence:',...refs.flatMap(r=>['  - docId: "'+r.docId+'"','    versionId: "'+r.versionId+'"','    anchorId: "'+r.anchorId+'"']),'---','','# '+title,''].join('\n')
      const wideTable=(n,last)=>[Array.from({length:n},(_,i)=>'检查项 '+(i+1)),Array(n).fill('---'),[...Array(n-1).fill('合成通过'),last]].map(row=>'| '+row.join(' | ')+' |').join('\n')
      const rows=[['family-spec','样件校准要求（合成）','本演示仅核对两个明确选择的原始版本，均写明 2.35 mm。不是实际工程结论。\n\n## 参数与适用条件\n\n| 参数 | 示例值 | 来源 |\n| --- | --- | --- |\n| 校准间隙 | 2.35 mm | 两个批准原始版本 |\n\n参见 [[family-method]] 和 [[family-versions]]。'],['family-method','核查方法（合成）','原件按版本、定位核查 2.35 mm；请使用 [[family-spec]] 与 [[family-versions]]。\n\n以下矩阵为 UI 测试合成值，非工程结论。\n\n'+wideTable(33,'第33列：合成不通过')+'\n\n'+wideTable(65,'第65列：合成不准量产')],['family-versions','同名原件版本（合成）','两个不可变原始版本分别保留，不以文件名替代来源。参见 [[family-spec]] 与 [[family-method]]。']]
      chunks=await call('pair_kb_lite_submit_draft',wr,{draftId:draft,pages:rows.map(([id,title,body])=>({path:'wiki/concepts/'+id+'.md',markdown:header(title)+body+'\n'}))})
     }else chunks=answer('QA family fixture candidate submitted. A human must review and approve it.')
    }else {
     const v=listed[0]
     // Registry references to existing KC originals deliberately have no invented line/page.
     // Exercise that real contract only for the known short, immutable synthetic file.
     const fileEvidence=!distill&&listed.length===1&&v?.displayName==='qa-integration-source.md'
     const a=v?.anchors?.find(x=>fileEvidence?x.locatorQuality==='file-level'&&x.anchorId==='file':x.locatorQuality==='exact'&&x.anchorId!=='file')
     if(!v||!a)throw Error('QA_EXACT_SOURCE_REQUIRED')
     const ref={docId:v.docId,versionId:v.versionId,anchorId:a.anchorId}
     const read=result(messages,rd),fresh=fileEvidence?result(messages,rd+'-explicit-extraction'):null
     if(fileEvidence&&!fresh)chunks=await call('pair_kb_lite_extract_draft_source',rd+'-explicit-extraction',{draftId:draft,docId:v.docId,versionId:v.versionId})
     else if(!read){
      if(fileEvidence&&(fresh?.sourceSha256!==v.sourceSha256||!fresh.markdown?.includes('2.35 mm')||fresh.anchorScope!=='registered-file-only'||fresh.invokedAnchorsRegistered!==false||fresh.citationAnchorId!=='file'))throw Error('QA_RAW_EXTRACTION_NOT_EXACT')
      chunks=await call('pair_kb_lite_read_draft_source',rd,{draftId:draft,...ref})
     }
     else if(!result(messages,wr)){
      if(typeof read.snippet!=='string'||!read.snippet.includes('2.35 mm'))throw Error('QA_SOURCE_MISMATCH')
      const md=['---',distill?'title: "Synthetic selected session excerpt"':'title: "Native QA calibration"','type: concept','description: "Synthetic actual-Pi tool integration fixture"','status: stable','generated:','  by: "native-local-deterministic-fixture"','  at: "2026-12-25T00:00:00Z"','x-pair-product:','  product: "Synthetic only"','  variant: "Fixture"','  topic: "Calibration"','  conditions: "QA-only"','sources:','  - id: source-1','    resource: "/raw/'+ref.docId+'/'+ref.versionId+'.md"','x-pair-evidence:','  - docId: "'+ref.docId+'"','    versionId: "'+ref.versionId+'"','    anchorId: "'+ref.anchorId+'"','---','',distill?'# Synthetic selected session excerpt':'# Native QA calibration','',distill?'The selected user-role session excerpt mentions 2.35 mm. It is only a proposal, not a verified engineering conclusion.':'The explicitly selected synthetic fixture specifies 2.35 mm. This is only QA output.',''].join('\n')
      chunks=await call('pair_kb_lite_submit_draft',wr,{draftId:draft,pages:[{path:distill?'wiki/concepts/native-distill-'+suffix+'.md':'wiki/concepts/native-qa.md',markdown:md}]})
     }else chunks=answer('QA fixture candidate submitted. A human must review and approve it.')
    }
   }else if(/QA_ONLY_KB_TURN_(READ|WRITE)/.test(prompt)){
    const reading=prompt.includes('QA_ONLY_KB_TURN_READ'),suffix=String(last.id??'scope').replace(/[^A-Za-z0-9]/g,'').slice(-16)
    const list='qa-read-task-'+suffix,propose='qa-private-task-'+suffix
    if(reading&&!messageFor(messages,list))chunks=await call('kc_list_notes',list,{})
    else if(!messageFor(messages,propose)){
     if(reading)successfulTool(messages,list)
     chunks=await call('pair_kb_lite_skill_draft',propose,{changes:[{path:'wiki/concepts/synthetic-turn.md',markdown:'---\ntitle: Synthetic turn\ntype: concept\ndescription: Local disposable fixture.\n---\n# Synthetic turn\nLocally proposed for review.\n'}]})
    }else if(reading){
     const m=messageFor(messages,propose)
     if(!m.isError||!text(m).includes('KB_READ_TASK_ONLY'))throw Error('QA_ACTUAL_READ_GUARD_NOT_OBSERVED: '+JSON.stringify({isError:m.isError,text:text(m).slice(0,160)}))
     await record('one turn: real native read allowed, KB mutation refused');chunks=answer('Synthetic read complete; no knowledge changes.')
    }else{
     const r=result(messages,propose);if(!r?.draftId)throw Error('QA_FOLLOWUP_PRIVATE_DRAFT_MISSING')
     await record('next turn: explicitly requested private proposal',{kind:'writable-next-turn',draftId:r.draftId});chunks=answer('Synthetic follow-up proposed a private draft for human review.')
    }
   }else if(prompt.includes('QA_ONLY_SHARED_DOCUMENT_SKILLS')){
    // This branch executes ONLY the known approved synthetic fixture files
    // and genuine installed Skill resources in this disposable native job.
    const job=dirname(config.receiptPath),workspace=join(job,'workspaces','default-workspace'),source=join(workspace,'synthetic-documents')
    if(!job.includes('native-full-shell-')||await realpath(workspace)!==workspace||await realpath(source)!==source)throw Error('QA_DOCUMENT_SCOPE')
    const runtimeRoot=process.env.PAIR_RUNTIME_ROOT
    if(typeof runtimeRoot!=='string'||!isAbsolute(runtimeRoot))throw Error('QA_DOCUMENT_RUNTIME_MISSING')
    const expectedExe=join(runtimeRoot,'native/document-processing/dependencies/python/bin/python3.13'),expectedAlias=join(dirname(expectedExe),'python3')
    const defs=[
      {name:'pdf-processing',script:'pdf_extract.py',file:'source.pdf',args:['--pages','2'],marker:'Exact page two clearance 1.20 mm'},
      {name:'docx-processing',script:'docx_extract.py',file:'source.docx',args:['--tables'],marker:'After table'},
      {name:'pptx-processing',script:'pptx_extract.py',file:'source.pptx',args:['--notes'],marker:'Exact speaker note for slide two'},
      {name:'xlsx-processing',script:'xlsx_read.py',file:'source.xlsx',args:['--sheet','Main','--range','A1:B5','--format','md'],marker:'A-2'}
    ]
    const suffix=String(last.id??'shared-docs').replace(/[^A-Za-z0-9]/g,'').slice(-16),loader='qa-doc-runtime-'+suffix,office='qa-native-office-'+suffix,render='qa-native-office-render-'+suffix,pdfOps='qa-doc-pdf-ops-'+suffix,provenanceId='qa-doc-module-provenance-'+suffix
    const idFor=d=>'qa-doc-skill-'+d.name+'-'+suffix,bashFor=d=>'qa-doc-script-'+d.name+'-'+suffix
    const quote=x=>"'"+String(x).replaceAll("'",`'"'"'`)+"'"
    const runtime=result(messages,loader),proofs=[]
    async function skillBase(d,m){
     const body=text(m),base=body.match(/^Base directory for this skill: (.+)$/m)?.[1]
     if(!base||!body.includes('PAIR 共享文档运行时')||!body.includes('load_workspace_dependencies')||!body.includes('-E -s -B')||!body.includes(d.script))throw Error('QA_SHARED_DOCUMENT_NATIVE_SKILL_BODY_MISMATCH:'+d.name)
     const p=base.replaceAll('&gt;','>').replaceAll('&lt;','<').replaceAll('&amp;','&')
     const owner=join(job,'pair-profile','pair-skill-center','skills')
     const rel=relative(owner,p)
     if(!isAbsolute(p)||rel.startsWith('..'+sep)||isAbsolute(rel)||rel==='..'||!rel||await realpath(p)!==p||!rel.startsWith(d.name+'-'))throw Error('QA_SHARED_DOCUMENT_SKILL_RESOURCE_SCOPE')
     return p
    }
    function checkRuntime(r){
     const names=['pyyaml','pypdf','python-pptx','python-docx','openpyxl','pillow','lxml','xlsxwriter','typing-extensions','et-xmlfile'].sort().join(':')
     if(r.python!==expectedAlias||r.pythonPackages!==join(runtimeRoot,'native/document-processing/dependencies/python/lib/python3.13/site-packages')||
        Object.keys(r.pythonDistributions??{}).map(x=>x.toLowerCase().replace(/[-_.]+/g,'-')).sort().join(':')!==names||r.node!==undefined||r.pnpm!==undefined)
       throw Error('QA_SHARED_DOCUMENT_RUNTIME_CONTRACT')
    }
    let complete=true,pdfBase=null
    for(const d of defs){
     const loaded=successfulTool(messages,idFor(d))
     if(!loaded){chunks=await call('skill',idFor(d),{name:d.name});complete=false;break}
     const base=await skillBase(d,loaded)
     if(d.name==='pdf-processing')pdfBase=base
     if(!runtime){chunks=await call('load_workspace_dependencies',loader,{});complete=false;break}
     checkRuntime(runtime)
     if(await realpath(runtime.python)!==expectedExe)throw Error('QA_SHARED_DOCUMENT_RUNTIME_ALIAS_MISMATCH')
     const script=join(base,'scripts',d.script),file=join(source,d.file)
     if(await realpath(script)!==script||await realpath(file)!==file)throw Error('QA_SHARED_DOCUMENT_INPUT_SCOPE')
     const ran=successfulTool(messages,bashFor(d))
     if(!ran){
      chunks=await call('bash',bashFor(d),{description:'Run existing selected PAIR document Skill with the shared physical Python',command:[runtime.python,'-E','-s','-B',script,file,...d.args].map(quote).join(' '),workdir:workspace});complete=false;break
     }
     const out=text(ran)
     if(!out.includes(d.marker))throw Error('QA_SHARED_DOCUMENT_SCRIPT_OUTPUT_MISMATCH:'+d.name)
     proofs.push({kind:'actual-shared-document-skill-script',skill:d.name,sourceSha256:sha(await readFile(file)),scriptSha256:sha(await readFile(script)),outputSha256:sha(Buffer.from(out)),physicalPython:true})
    }
    if(complete){
     const ops=successfulTool(messages,pdfOps),moduleCall=successfulTool(messages,provenanceId),pdfOutput=join(source,'qa-extracted-page.pdf')
     if(!moduleCall){
      const code='import hashlib,importlib,json,os,sys; mods={name:importlib.import_module(name) for name in ("pypdf","docx","pptx","openpyxl")}; physical=os.path.realpath(sys.executable); print("QA_SHARED_MODULE_PROVENANCE="+json.dumps({"python":physical,"executableSha256":hashlib.sha256(open(physical,"rb").read()).hexdigest(),"modules":{n:{"path":os.path.realpath(m.__file__),"sha256":hashlib.sha256(open(os.path.realpath(m.__file__),"rb").read()).hexdigest()} for n,m in mods.items()}},sort_keys=True))'
      chunks=await call('bash',provenanceId,{description:'Verify actual shared interpreter and imported document module provenance',command:[runtime.python,'-E','-s','-B','-c',code].map(quote).join(' '),workdir:workspace})
     }else if(!ops){
      const script=join(pdfBase,'scripts/pdf_ops.py')
      if(await realpath(script)!==script)throw Error('QA_SHARED_PDF_OPS_SCOPE')
      chunks=await call('bash',pdfOps,{description:'Existing PDF Skill page extraction with sibling import on shared Python',command:[runtime.python,'-E','-s','-B',script,'extract',join(source,'source.pdf'),'--pages','2','--out',pdfOutput].map(quote).join(' '),workdir:workspace})
     }else if(!successfulTool(messages,office)){
      const pdf=await readFile(pdfOutput);if(pdf.subarray(0,4).toString()!=='%PDF')throw Error('QA_SHARED_EXISTING_PDF_OPS_OUTPUT')
      chunks=await call('skill',office,{name:'office'})
     }else{
      const originalOffice=text(successfulTool(messages,office))
      if(!originalOffice.includes('load_workspace_dependencies')||!originalOffice.includes('bundled libraries'))throw Error('QA_NATIVE_OFFICE_STOCK_ENVIRONMENT_MISSING')
      const rendered=successfulTool(messages,render)
      if(!rendered)chunks=await call('document_render',render,{input:join(source,'source.pdf'),pages:[2]})
      else{
       const proof=await modelImage(rendered,'actual-native-office-render-after-shared-document-skills',request)
       const line=text(moduleCall).match(/QA_SHARED_MODULE_PROVENANCE=(\{[^\r\n]*\})/)?.[1],prov=JSON.parse(line??'null'),pythonSha256=sha(await readFile(expectedExe))
       if(prov?.python!==expectedExe||prov?.executableSha256!==pythonSha256||Object.keys(prov.modules??{}).sort().join(':')!=='docx:openpyxl:pptx:pypdf')throw Error('QA_SHARED_MODULE_EXECUTABLE_PROVENANCE')
       const modules={}
       for(const name of ['pypdf','docx','pptx','openpyxl']){
         const row=prov.modules[name],rel=relative(runtime.pythonPackages,row.path)
         if(!isAbsolute(row.path)||!rel||rel.startsWith('..'+sep)||rel==='..'||isAbsolute(rel)||await realpath(row.path)!==row.path||sha(await readFile(row.path))!==row.sha256||!rel.startsWith(name+sep))throw Error('QA_SHARED_MODULE_OUTSIDE_SEALED_CLOSURE:'+name)
         modules[name]={relativePath:relative(runtimeRoot,row.path).split(sep).join('/'),sha256:row.sha256}
       }
       for(const row of proofs)await record('verified '+row.skill+' actual native script',row)
       await record('verified actual shared document runtime and PDF sibling script',{kind:'actual-shared-document-runtime',distributionCount:Object.keys(runtime.pythonDistributions).length,physicalPython:true,pythonSha256,modules,pdfOutputSha256:sha(await readFile(pdfOutput))})
       await record('verified original OfficeKit render after shared script Skills',{...proof,sourceSha256:sha(await readFile(join(source,'source.pdf'))),page:2})
       chunks=answer('QA actual shared document Skills and native Office rendering verified.')
      }
     }
    }
   }else if(prompt.includes('QA_ONLY_SHARED_DEFAULT_PDF')){
    const job=dirname(config.receiptPath),workspace=join(job,'workspaces/default-workspace'),source=join(workspace,'synthetic-documents/source.pdf'),root=process.env.PAIR_RUNTIME_ROOT
    if(!job.includes('native-full-shell-')||await realpath(source)!==source||!isAbsolute(root??''))throw Error('QA_DEFAULT_PDF_SCOPE')
    const exe=join(root,'native/document-processing/dependencies/python/bin/python3.13'),rawPath=join(root,'upstream/packages/bundle/web-app/pair-skill-baseline/pair-bundled-skills/pdf/SKILL.md')
    const raw=await readFile(rawPath,'utf8'),rawBody=raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/)?.[1].trim()
    if(!rawBody)throw Error('QA_DEFAULT_PDF_ORIGINAL_MISSING')
    const suffix=String(last.id??'default-pdf').replace(/[^A-Za-z0-9]/g,'').slice(-16),sk='qa-default-pdf-skill-'+suffix,lo='qa-default-pdf-runtime-'+suffix,run='qa-default-pdf-run-'+suffix
    const loaded=successfulTool(messages,sk),runtime=result(messages,lo),quote=x=>"'"+String(x).replaceAll("'",`'"'"'`)+"'"
    if(!loaded)chunks=await call('skill',sk,{name:'pdf'})
    else{
     const instructions=text(loaded).match(/<skill_instructions>\n([\s\S]*?)\n<\/skill_instructions>/)?.[1]
     if(instructions!==rawBody||!schema.some(t=>t.name==='pair_document_extract'))throw Error('QA_DEFAULT_PDF_ORIGINAL_OR_OPTIONAL_TOOL_MISSING')
     const actualPrompt=messages.filter(m=>m.role==='system'||m.role==='developer').map(text).join('\n')
     const guidanceSeen=actualPrompt.includes('existing bundled pdf Skill')&&actualPrompt.includes('does not promise any additional optional OCR')
     if(!runtime)chunks=await call('load_workspace_dependencies',lo,{})
     else{
      const deps=Object.keys(runtime.pythonDistributions??{}).map(x=>x.toLowerCase().replace(/[-_.]+/g,'-'))
      if(runtime.python!==join(dirname(exe),'python3')||await realpath(runtime.python)!==exe||deps.length!==10||!deps.includes('pypdf')||['pdfplumber','pandas','reportlab','pypdfium2','pdf2image','pytesseract','markitdown'].some(x=>deps.includes(x)))throw Error('QA_DEFAULT_PDF_RUNTIME_OR_OPTIONAL_DEPS_MISMATCH')
      const ran=successfulTool(messages,run)
      if(!ran){
       const code='import hashlib,json,os,sys,pypdf; r=pypdf.PdfReader(sys.argv[1]); exe=os.path.realpath(sys.executable); module=os.path.realpath(pypdf.__file__); print("QA_DEFAULT_PDF_PROVENANCE="+json.dumps({"text":r.pages[1].extract_text().strip(),"pages":len(r.pages),"python":exe,"pythonSha256":hashlib.sha256(open(exe,"rb").read()).hexdigest(),"module":module,"moduleSha256":hashlib.sha256(open(module,"rb").read()).hexdigest()},sort_keys=True))'
       chunks=await call('bash',run,{description:'Read exact second page using the original bundled PDF Skill and shared pypdf',command:[runtime.python,'-E','-s','-B','-c',code,source].map(quote).join(' '),workdir:workspace})
      }else{
       const p=JSON.parse(text(ran).match(/QA_DEFAULT_PDF_PROVENANCE=(\{[^\r\n]*\})/)?.[1]??'null'),modulePath=join(runtime.pythonPackages,'pypdf/__init__.py')
       if(p?.python!==exe||p.pythonSha256!==sha(await readFile(exe))||p.module!==modulePath||await realpath(modulePath)!==modulePath||p.moduleSha256!==sha(await readFile(modulePath))||p.pages!==3||p.text!=='Exact page two clearance 1.20 mm')throw Error('QA_DEFAULT_PDF_ACTUAL_SOURCE_MISMATCH')
       await record('verified actual original default pdf Skill native Bash and optional common tool',{kind:'actual-native-default-pdf',originalSkillSha256:sha(Buffer.from(raw)),originalBodySha256:sha(Buffer.from(rawBody)),sourceSha256:sha(await readFile(source)),pythonSha256:p.pythonSha256,moduleRelativePath:relative(root,modulePath).split(sep).join('/'),moduleSha256:p.moduleSha256,stockPypdfText:p.text,pages:p.pages,optionalCommonToolAvailable:true,optionalCommonToolCalled:false,missingOptionalLibrariesNotAdvertised:true,guidanceSeen})
       chunks=answer('QA actual original bundled PDF Skill and shared pypdf verified.')
      }
     }
    }
   }else if(prompt.includes('QA_ONLY_SHARED_KC_QUERY')){
    const suffix=String(last.id??'shared-kc-query').replace(/[^A-Za-z0-9]/g,'').slice(-16),sk='qa-shared-kc-query-skill-'+suffix,q='qa-shared-kc-query-'+suffix
    if(!successfulTool(messages,sk))chunks=await call('skill',sk,{name:'kc-vault-query'})
    else if(!result(messages,q))chunks=await call('pair_kb_lite_original_read',q,{command:'vault-query',options:{query:'Native shared document QA clearance 1.20 mm',expandHops:1}})
    else{
      const r=result(messages,q),hit=r.data?.results?.find(x=>x.rel_path==='wiki/concepts/native-shared-document-qa.md')
      if(r.ok!==true||!hit)throw Error('QA_KC_ORIGINAL_QUERY_MISSING')
      await record('verified stock KC query for the published shared-document Wiki',{kind:'actual-shared-kc-original-query',path:hit.rel_path,stockOriginalTool:true})
      chunks=answer('QA actual original KC query returned the approved shared-document Wiki.')
    }
   }else if(prompt.includes('QA_ONLY_SHARED_DOCUMENT_EXTRACT')){
    const job=dirname(config.receiptPath),source=join(job,'workspaces/default-workspace/synthetic-documents/source.pptx'),asset=join(dirname(source),'fixture-image.png')
    if(!job.includes('native-full-shell-')||await realpath(source)!==source||await realpath(asset)!==asset)throw Error('QA_GENERIC_DOCUMENT_SCOPE')
    const sourceSha256=sha(await readFile(source)),assetSha256=sha(await readFile(asset)),suffix=String(last.id??'generic-doc').replace(/[^A-Za-z0-9]/g,'').slice(-16)
    const skillId='qa-generic-office-'+suffix,extractId='qa-generic-extract-'+suffix,manifestId='qa-generic-manifest-'+suffix,markdownId='qa-generic-markdown-'+suffix,imageId='qa-generic-image-'+suffix,closeId='qa-generic-close-'+suffix
    const skill=successfulTool(messages,skillId),r=result(messages,extractId)
    if(!skill)chunks=await call('skill',skillId,{name:'office'})
    else if(!r)chunks=await call('pair_document_extract',extractId,{input:source,options:{slides:[2],notes:true}})
    else{
     if(r.source?.sha256!==sourceSha256||r.source?.format!=='pptx'||r.processor?.id!=='pair-document-v1'||r.coverageKind!=='partial'||r.assetCount!==1||typeof r.receiptId!=='string')throw Error('QA_GENERIC_DOCUMENT_RECEIPT_MISMATCH')
     const mf=r.fields?.find(f=>f.field==='manifest'),md=r.fields?.find(f=>f.field==='markdown')
     if(!mf||!md)throw Error('QA_GENERIC_DOCUMENT_FIELDS_MISSING')
     const args=f=>({receiptId:r.receiptId,field:f.field,expectedSha256:f.sha256,offset:0,maxBytes:65536})
     const verifyPage=(page,f)=>{
       const bytes=Buffer.from(page.data,'base64')
       if(page.artifactId!==r.artifactId||page.receiptId!==r.receiptId||page.field!==f.field||page.sha256!==f.sha256||page.totalBytes!==f.bytes||page.offset!==0||page.nextOffset!==null||bytes.length!==f.bytes||sha(bytes)!==f.sha256||page.text!==bytes.toString('utf8'))throw Error('QA_GENERIC_DOCUMENT_PAGE_MISMATCH')
       return bytes.toString('utf8')
     }
     const manifestPage=result(messages,manifestId),markdownPage=result(messages,markdownId)
     if(!manifestPage)chunks=await call('pair_document_result_page',manifestId,args(mf))
     else{
      const manifest=JSON.parse(verifyPage(manifestPage,mf)),im=manifest.assets?.[0],imageField=r.fields.find(f=>f.field===im?.assetId)
      if(manifest.source.sha256!==sourceSha256||manifest.artifactId!==r.artifactId||manifest.coverage.kind!=='partial'||manifest.coverage.omitted.slides!==1||
         !manifest.anchors.some(a=>a.locatorType==='pptx-notes'&&a.locator.slide===2)||!im||im.sha256!==assetSha256||im.locations?.[0]?.slide!==2||imageField?.sha256!==assetSha256)throw Error('QA_GENERIC_DOCUMENT_SOURCE_COORDINATE_MISMATCH')
      if(!markdownPage)chunks=await call('pair_document_result_page',markdownId,args(md))
      else{
       const markdown=verifyPage(markdownPage,md)
       if(!markdown.includes('Exact speaker note for slide two')||markdown.includes('Synthetic slide 1'))throw Error('QA_GENERIC_DOCUMENT_TEXT_COVERAGE_MISMATCH')
       const image=successfulTool(messages,imageId)
       if(!image)chunks=await call('pair_document_result_image',imageId,{receiptId:r.receiptId,field:imageField.field,expectedSha256:imageField.sha256})
       else if(!result(messages,closeId)){
        const meta=metadataOf(image)
        if(meta.source?.sha256!==sourceSha256||meta.artifactId!==r.artifactId||meta.sourceAssetSha256!==assetSha256||typeof meta.nativeImageNormalized!=='boolean'||meta.asset?.locations?.[0]?.slide!==2)throw Error('QA_GENERIC_DOCUMENT_IMAGE_SOURCE_MISMATCH')
        const proof=await modelImage(image,'actual-generic-shared-document-image',request,true)
        await record('verified actual generic shared document receipt, exact pages and native image',{...proof,sourceSha256,sourceAssetSha256:assetSha256,nativeImageNormalized:meta.nativeImageNormalized,artifactId:r.artifactId,receiptId:r.receiptId,manifestSha256:mf.sha256,markdownSha256:md.sha256,slide:2,coverageKind:r.coverageKind,sourceUnchanged:true})
        chunks=await call('pair_document_result_close',closeId,{receiptId:r.receiptId})
       }else{
        const closed=result(messages,closeId)
        if(closed.disposed!==true||sha(await readFile(source))!==sourceSha256)throw Error('QA_GENERIC_DOCUMENT_RELEASE_FAILED')
        await record('verified actual generic document receipt released',{kind:'actual-generic-shared-document-release',receiptId:r.receiptId,sourceSha256,disposed:true})
        chunks=answer('QA actual generic shared document extraction and visual evidence verified.')
       }
      }
     }
    }
   }else if(prompt.includes('QA_ONLY_KC_OVERSIZED')){
    const suffix=String(last.id??'oversized').replace(/[^A-Za-z0-9]/g,'').slice(-16),lintId='qa-oversized-lint-'+suffix,pageId='qa-oversized-page-'+suffix
    const lint=result(messages,lintId)
    if(!lint)chunks=await call('pair_kb_lite_original_read',lintId,{command:'vault-lint',options:{}})
    else{
     const r=lint.outputReceipt,f=r?.fields?.find(x=>x.field==='stdout'),digest=/^[a-f0-9]{64}$/
     if(lint.truncated!==true||r?.kind!=='original-cli'||typeof r.receiptId!=='string'||typeof r.snapshotId!=='string'||!Number.isSafeInteger(r.expiresAt)||
        !Number.isSafeInteger(f?.bytes)||f.bytes<=1048576||!digest.test(f.sha256)||f.originalBytes!==undefined&&(!digest.test(f.originalSha256)||f.originalBytes!==lint.stdoutBytes))
       throw Error('QA_OVERSIZED_ORIGINAL_RECEIPT_MISSING')
     const args={receiptId:r.receiptId,snapshotId:r.snapshotId,field:'stdout',sha256:f.sha256,offset:0,maxBytes:16384}
     const page=result(messages,pageId)
     if(!page)chunks=await call('pair_kb_lite_original_output_page',pageId,args)
     else{
      const bytes=Buffer.from(page.data??'','base64')
      if(page.receiptId!==r.receiptId||page.snapshotId!==r.snapshotId||page.field!=='stdout'||page.sha256!==f.sha256||page.totalBytes!==f.bytes||
         page.encoding!=='base64'||page.offset!==0||page.nextOffset!==bytes.length||bytes.length!==args.maxBytes||
         page.data!==bytes.toString('base64')||page.text!==new TextDecoder('utf-8',{fatal:true}).decode(bytes)||!page.text.includes('missing-synthetic-ref-'))
       throw Error('QA_OVERSIZED_NATIVE_PAGE_MISMATCH')
      await record('verified actual original native oversized output page',{kind:'actual-original-kc-output-page',field:'stdout',outputBytes:f.bytes,outputSha256:f.sha256,pageBytes:bytes.length,pageSha256:sha(bytes),markerPresent:true})
      chunks=answer('QA actual native original oversized lint output page verified.')
     }
    }
   }else if(/QA_ONLY_NATIVE_WIKISKILL_(BASELINE|ACTIVATED|ROLLED_BACK)/.test(prompt)){
    const phase=prompt.match(/QA_ONLY_NATIVE_WIKISKILL_(BASELINE|ACTIVATED|ROLLED_BACK)/)[1],id='qa-wk-native-'+phase.toLowerCase(),loaded=successfulTool(messages,id)
    if(!loaded)chunks=await call('skill',id,{name:'synthetic-calibration'})
    else{
     const content=text(loaded);if(!content.includes('Allow nominal timing.')||content.includes('Review the variant.')!==(phase==='ACTIVATED'))throw Error('QA_ACTUAL_NATIVE_SKILL_VERSION_MISMATCH:'+phase)
     await record('verified actual native filesystem skill version '+phase,{kind:'actual-local-native-skill-tool',phase,renderedSha256:sha(Buffer.from(content))})
     chunks=answer('QA actual native Skill '+phase+' body verified.')
    }
   }else if(prompt.includes('QA_ONLY_KC_FEDERATED')){
    const suffix=String(last.id??'federated').replace(/[^A-Za-z0-9]/g,'').slice(-16),q='qa-federated-'+suffix,rd='qa-federated-read-'+suffix
    if(!result(messages,q))chunks=await call('pair_kb_lite_federated_query',q,{query:'SYNTHETIC-BOTH calibration'})
    else if(!result(messages,rd)){const data=result(messages,q),local=data.results.find(x=>x.ref.origin==='local'),shared=data.results.find(x=>x.ref.origin==='shared');if(!local||!shared||local.ref.sha256===shared.ref.sha256)throw Error('QA_FEDERATION_TWO_PLANES_MISSING');chunks=await call('pair_kb_lite_federated_read',rd,{ref:shared.ref})}
    else{const read=result(messages,rd);if(read.ref.origin!=='shared'||!read.markdown.includes('shared fixture'))throw Error('QA_SHARED_NOTE_BYTES_MISSING');chunks=answer('QA actual native federated query and shared note read complete.')}
   }else if(prompt.includes('QA_ONLY_KC_NATIVE_ORIGINAL')){
    const marker=last.id??'original',suffix=String(marker).replace(/[^A-Za-z0-9]/g,'').slice(-16),sk='qa-original-skill-'+suffix,q='qa-original-query-'+suffix,ck='qa-original-correct-skill-'+suffix,plan='qa-original-plan-'+suffix,prepared='qa-original-prepare-'+suffix
    const skill=successfulTool(messages,sk)
    if(!skill)chunks=await call('skill',sk,{name:'kc-vault-query'})
    else if(!result(messages,q)){if(!text(skill).includes('Knowledge Compiler'))throw Error('QA_ORIGINAL_SKILL_BODY_MISSING');chunks=await call('pair_kb_lite_original_read',q,{command:'vault-query',options:{query:'Native QA calibration 2.35',expandHops:1}})}
    else if(!successfulTool(messages,ck)){
     if(!result(messages,q).data?.results?.some(x=>x.rel_path==='wiki/concepts/native-qa.md'))throw Error('QA_ORIGINAL_QUERY_MISSING')
     chunks=await call('skill',ck,{name:'kc-vault-correct'})
    }else if(!result(messages,plan)){
     const args={fact:'The explicitly selected synthetic fixture specifies 2.40 mm.',stale:'2.35 mm',target:'wiki/concepts/native-qa.md',mode:'plan'}
     chunks=await call('pair_kb_lite_original_read',plan,{command:'vault-correct',options:args})
    }else if(!result(messages,prepared)){
     if(result(messages,plan).ok!==true)throw Error('QA_ORIGINAL_PLAN_FAILED')
     chunks=await call('pair_kb_lite_original_prepare',prepared,{command:'vault-correct',options:{fact:'The explicitly selected synthetic fixture specifies 2.40 mm.',stale:'2.35 mm',target:'wiki/concepts/native-qa.md',mode:'apply'}})
    }else{
     if(!result(messages,prepared).draftId)throw Error('QA_ORIGINAL_PRIVATE_CANDIDATE_MISSING')
     chunks=answer('QA original KC query and correction candidate submitted. Human review is required.')
    }
   }else if(prompt.includes('QA_ONLY_NATIVE_PANEL_READ')){
    // Dedicated disposable panel test: a real, read-only native tool and then fixture text.
    const id='qa-native-panel-read-'+String(last.id??'').replace(/[^A-Za-z0-9]/g,'').slice(-16)
    if(!result(messages,id))chunks=await call('kc_query_vault',id,{query:'synthetic native panel evidence'})
    else{
      if(!Array.isArray(result(messages,id).structuredContent?.results))throw Error('QA_NATIVE_PANEL_TOOL_RESULT_MISSING')
      await record('QA actual native panel query completed: no write', {kind:'actual-native-panel-read',callId:id})
      chunks=answer('QA native panel: real scoped query completed without external model.')
    }
   }else if(prompt.includes('QA_ONLY_NATIVE_QUERY')){
    const marker=last.id??'query',suffix=String(marker).replace(/[^A-Za-z0-9]/g,'').slice(-16),qu='qa-query-'+suffix,rn='qa-note-'+suffix,ev='qa-evidence-'+suffix,fr='qa-foreign-'+suffix,ci='qa-cite-'+suffix
    const retrieved=result(messages,qu)
    if(retrieved&&prompt.includes('QA_NATIVE_SLOW')&&!result(messages,rn))await new Promise(resolve=>setTimeout(resolve,2400))
    if(!retrieved)chunks=await call('kc_query_vault',qu,{query:'Native QA calibration 2.35'})
    else{
     const n=retrieved.structuredContent?.results?.find(x=>x.rel_path==='wiki/concepts/native-qa.md')
     if(!n)throw Error('QA_QUERY_NO_EXACT_NOTE')
     const note=result(messages,rn)
     if(!note)chunks=await call('kc_read_note',rn,{path:n.rel_path})
     else{
      const ref=note.structuredContent?.frontmatter?.['x-pair-evidence']?.[0]
      if(!ref)throw Error('QA_QUERY_SOURCE_MISSING')
      if(!result(messages,ev))chunks=await call('pair_kb_lite_evidence',ev,ref)
      else if(!result(messages,fr))chunks=await call('qa_engineering_consult',fr,{})
      else if(prompt.includes('QA_NATIVE_CITE')&&!result(messages,ci)){const source=result(messages,ev);if(!source.citationCandidateId)throw Error('QA_NATIVE_CITATION_NOT_ADMITTED');chunks=await call('pair_kb_lite_attach_evidence',ci,{candidateIds:[source.citationCandidateId]})}
      else chunks=answer('QA ONLY: the approved synthetic calibration example is 2.35 mm, based on its selected immutable source. This is not an engineering conclusion.')
     }
    }
   }else chunks=answer('QA fixture: no external model call.')
   for(const chunk of chunks){request.signal?.throwIfAborted();yield chunk}
  }
 }
 ctx.llm.registerAdapter([provider],new Fixture())
 ctx.on('agent/created',({agent})=>{
  agent.model.select({provider,model})
  agent.ctx.on('agent/request',async(_request,next)=>{const selected=agent.model.current();if(selected?.provider!==provider||selected?.model!==model)throw Error('QA_ONLY_NO_EXTERNAL_MODEL');return next()})
  agent.ctx.tools.register(defineTool({name:'qa_engineering_consult',description:'Separately scoped synthetic engineering QA consumer',parameters:{},
    output:{schema:{type:'json'},render:(_args,x)=>[{type:'text',text:JSON.stringify(x)}]},
    async execute(_args,exec){
      if(exec.agent!==agent||exec.signal?.aborted)throw Error('QA_ACTOR_SCOPE')
      const batch=await ctx.tools.execute({agent,signal:exec.signal,calls:[{type:'tool-call',id:'qa-foreign-native-'+calls.length,name:'kc_read_note',arguments:JSON.stringify({path:'wiki/concepts/native-qa.md'})}]})
      await record('actual separate QA Engineering plugin -> native ToolsService.execute(kc_read_note)')
      return {completed:true}
    }
  }))
 })
}
