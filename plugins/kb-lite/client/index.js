/* PAIR KB Lite · native PAIR Web/Cordis face. React, slots and tab lifetime belong to PAIR.
 * No remote assets, framework bundle, browser storage, worktree discovery or independent server. */
window.__ModuleLoader__.load({ id: '@pair/kb-lite', meta: () => ({}), factory(require) {
  'use strict'
  const R = require('react')
  const {createElement: h, Fragment, useState, useEffect, useLayoutEffect, useRef, useMemo, useSyncExternalStore} = R
  const panelId = 'pair-kb-lite', tabId = '@pair/kb-lite/context', tabKind = 'pair-kb-lite-context'
  const kbLocale={zh:{"title":"知识库","context":"知识上下文","contextHint":"查看此任务的依据与相关节点","overview":"知识库总览","mine":"我的知识库","moreImport":"更多导入方式","recover":"从旧工作区找回知识库","importExisting":"导入已有知识库","create":"新建知识库","first":"创建第一个知识库","empty":"这里还没有知识库","emptyDetail":"新建空库，或导入已有 KC / OKF 知识库目录。","opening":"正在打开本机知识库…","reload":"重新加载","manage":"库管理","newLibrary":"新建库","moreTools":"更多工具","current":"当前知识库","all":"所有知识库","product":"产品知识","general":"通用知识","custom":"自定义模板","ready":"可查阅","rawOnly":"已有资料 · 尚未生成 Wiki","emptyLibrary":"空库 · 可导入资料","sources":"份原件","pages":"篇知识页","other":"个其他文件","unavailable":"统计暂不可用","openToSee":"打开后查看","checking":"正在核对…","updated":"更新","updatedHint":"本次库记录的最近更新时间","countHint":"统计截至上次发布；原件与知识页分别计数。","retryStats":"重新读取统计","overviewUnavailable":"本机知识库可独立管理。当前宿主暂未提供 Agent 任务入口。"},en:{"title":"Knowledge Base","context":"Knowledge context","contextHint":"Evidence and related pages for this task","overview":"Knowledge overview","mine":"My knowledge bases","moreImport":"More import options","recover":"Recover from an old workspace","importExisting":"Import existing knowledge base","create":"New knowledge base","first":"Create your first knowledge base","empty":"No knowledge bases yet","emptyDetail":"Create an empty library or import an existing KC / OKF knowledge base folder.","opening":"Opening local knowledge base…","reload":"Reload","manage":"Manage library","newLibrary":"New library","moreTools":"More tools","current":"Current knowledge base","all":"All knowledge bases","product":"Product knowledge","general":"General knowledge","custom":"Custom template","ready":"Ready to read","rawOnly":"Sources available · Wiki not generated","emptyLibrary":"Empty library · ready to import","sources":"original sources","pages":"knowledge pages","other":"other files","unavailable":"Statistics unavailable","openToSee":"Open to view","checking":"Checking…","updated":"Updated","updatedHint":"Latest recorded library update","countHint":"Counts as of last publication; sources and knowledge pages are counted separately.","retryStats":"Reload statistics","overviewUnavailable":"Local knowledge can be managed independently. The host does not currently offer an Agent task entry."}}
  const zhText=key=>kbLocale.zh[key]
  const prefix = '/api/pair-kc/v1/'
  const errorCopy = {KC_SHARED_TARGET_CHANGED:'共享目录在审阅后发生了变化。未将旧候选写回；请取消并重新选择当前目标。',KC_SHARED_WRITEBACK_RECOVERY_REQUIRED:'共享目录已有未完成事务，请先核对原目标并按恢复流程处理。',KC_WIKISKILL_REDACTION_REQUIRED:'选定内容未通过本机敏感信息检查，请自行脱敏后重新选择。',KC_SHARE_KNOWN_BOUND_WRITER:'这个目录或相关的目录已有写入者，或暂时无法确认唯一写入者。请打开现有绑定，或改用独立副本或其他目标。',KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED:'未确认目标的独占写入窗口，未继续修改。',KC_SHARED_JOURNAL_INVALID:'已有事务记录无法核实，请保留记录进行离线诊断。',KC_SHARE_BLOCKED:'敏感信息检查阻止了此共享候选。请检查本机内容，未写出任何文件。',KC_SHARE_OUTPUT_EXISTS:'目标目录已有同名文件或文件夹，未覆盖。请选择新的名称。',KC_SHARE_SHARED_CHANGED:'共享来源目录已变化，请重新选择、准备并审阅。',KC_SHARE_SOURCE_CHANGED:'当前源知识库版本已变化，请重新准备候选。',KC_SHARE_DIRECTORY_OVERLAP:'来源、原共享目录和输出不能相互包含。请选择独立目录。',DISTILL_SELECTION_TOO_LARGE:'本次选择超过现有 256 KiB 文本审阅边界，请减少范围再确认。',STATE_CHANGED:'知识库版本已变化。请关闭并重新打开维护工具，核对当前版本后再继续。',KC_PURPOSE_NOT_FOUND:'当前库内没有 purpose.md；尚未读取或改写任何内容。',KC_WRITEBACK_JOURNAL_INVALID:'恢复记录无法确认。请保留文件并进行人工检查。',KC_BOUND_EXTERNAL_CHANGED:'原目录的内容已在 PAIR 外更改，未覆盖原文件。请先核对原目录和已审阅的版本。',KC_BOUND_OPERATION_UNQUALIFIED:'当前同目录操作尚未完成可靠写回验收。未执行该操作。',WINDOWS_STANDARD_OWNER_UNQUALIFIED:'当前知识库或文档工具箱不是这个 PAIR 版本验证过并启用的插件。请在插件管理中核对版本后重启；未打开任何资料。',WINDOWS_STANDARD_STORAGE_UNQUALIFIED:'未能确认本机缓存的文件权限。未降低安全设置或读取知识库，请检查当前账号和本地存储位置。',KC_STANDARD_SOURCE_UNAVAILABLE:'无法验证本机知识库程序文件。未执行这些文件，请用已批准的插件包修复后重试。',WINDOWS_STORAGE_UNQUALIFIED:'当前 Windows 版尚未完成本机知识库文件权限和路径安全验收，知识库暂不可用；PAIR 其他功能不受影响。',DRAFT_NOT_IN_SCOPE:'这份草稿不在当前任务已恢复的授权范围内。',DRAFT_SAVED_SCOPE_LOST:'私有草稿已保存，但当前授权已变化。请重新打开知识库核对；未确认 Agent 接手，也没有发布。',DRAFT_BEGIN_UNKNOWN:'未确认私有草稿的保存结果。请关闭此窗口，先到待审列表核对，不要重复创建。',VAULT_BUSY:'知识库正在保存另一项操作，差异还未读取。请稍后重试。',PREVIEW_TIMEOUT:'读取差异超时。草稿仍保留，没有发布；请重试读取这份草稿或返回知识库。',EXTERNAL_CONFIRMATION_REQUIRED:'需要你在当前会话中确认此次授权。',EXTERNAL_DOCUMENT_SELECTION_REQUIRED:'请先选定本任务可用的资料版本。',EXTERNAL_SCOPE_REQUIRED:'当前会话没有外部读取授权。',EXTERNAL_SCOPE_MISMATCH:'当前知识库或资料版本发生变化，请重新核对。',EXTERNAL_BUILD_UNQUALIFIED:'当前宿主尚未开放外部 Agent 协助编制草稿。',EXTERNAL_CONNECTOR_UNQUALIFIED:'当前本机环境尚未验收此连接。',EXTERNAL_CONNECTOR_FAILED:'本机连接组件未能完成准备，请核对状态。',EXTERNAL_CONNECTION_ACTIVE:'当前任务已有连接；请先核对或撤销。',LOCAL_CONNECTOR_FAILED:'本机连接未完成，请核对状态。',DISTILL_CONSENT_REQUIRED:'该选段未获本次任务授权，请重新选择。',DISTILL_SELECTION_REQUIRED:'请先选择当前对话中的一段文字。',DISTILL_CONSENT_ALREADY_USED:'该选段已有候选草稿；请从待审列表恢复，不要重复创建。',DOCUMENT_ARCHIVED:'此文档已归档；请先恢复再用于新编译。',DISTILL_MESSAGE_UNAVAILABLE:'此消息无法在当前许可范围内用于沉淀；没有发送。',DISTILL_MESSAGE_BLOCKED:'这条消息暂不适合送给模型；没有发送。',DISTILL_OFFER_EXPIRED:'选段授权已过期，请关闭并重新选择。',DISTILL_SELECTION_INVALID:'请在原始消息中选择完整的一段文字。',SOURCE_CHECK_UNAVAILABLE:'无法核对本次选段，未发送。',AUTHORITY_LOST:'本任务授权已结束，请重新选择资料。',SOURCE_SCOPE_REQUIRED:'当前任务尚未获准使用这些资料。',READ_SCOPE_ONLY:'当前权限只允许查看。',VAULT_NOT_AUTHORIZED:'此任务未获准访问这个知识库。',MANUAL_EDIT_SNAPSHOT_STALE:'原页面已有新版本，请重新打开后修订。',TEMPLATE_VERSION_CHANGED:'已有较新的模板版本，请重新打开模板列表。',TEMPLATE_INVALID:'模板格式不符合要求，请核对层级、字段和标识。',ORIGINAL_CHANGED:'原件与登记的版本不一致，暂不能打开。',EVIDENCE_NOT_AVAILABLE:'此原件或定位暂不可用。',HUMAN_APPROVAL_REQUIRED:'发布需要本机人工批准，当前未取得确认。',APPROVAL_REQUIRED:'发布需要本机人工批准，当前未取得确认。',APPROVAL_DENIED:'未获得本次人工批准，草稿没有发布。',HOST_APPROVAL_DENIED:'未获得本次人工批准，草稿没有发布。',PUBLISHED_VIEW_CHANGED:'已发布知识版本发生变化，请重新核对。',STALE_SCOPE:'选择的知识库或任务已改变，请重新确认。',SCOPE_REQUIRED:'请先在当前任务中选择知识库。',VAULT_NOT_SELECTED:'尚未为本次任务选择知识库。',NOT_AUTHORIZED:'此任务没有该文档版本的读取权限。',SCOPE_REVOKED:'授权已结束，请重新选择库或资料。',GRANT_REVOKED:'授权已结束，请重新选择库或资料。',VAULT_CHANGED:'库的位置或版本已改变，请重新打开。',STALE_DRAFT:'资料已有更新，请重新生成并核对差异。',REVIEW_MISMATCH:'草稿已改变，请重新审阅。',CONFLICT:'当前版本已改变，请刷新后重新审阅。',PLATFORM_READ_BOUNDARY_UNVERIFIED:'此平台的本机读取边界尚未验收，暂不开放。',UNSUPPORTED_PLATFORM:'此平台的本机读取边界尚未验收，暂不开放。',PYTHON_UNAVAILABLE:'找不到获准的本机 Python。',PYYAML_REQUIRED:'当前解析环境缺少 PyYAML。',KC_VAULT_LAYOUT_INVALID:'所选目录不是可识别的 KC / OKF 库。请选择包含 index.md 和 wiki/ 的库；普通资料文件夹可从文档页导入。',KC_DIRECTORY_NO_SOURCE_FILES:'这个文件夹没有可导入的原始资料。没有更改知识库。',KC_BUSY:'当前库正处理另一项任务，请稍后重试。',KC_TIMEOUT:'读取超时，请重试。',FILE_TOO_LARGE:'单个文件超过本入口限制。',UNSUPPORTED_FORMAT:'当前解析器不支持该格式。',ABORTED:'请求已取消。',NETWORK:'未能连接本机知识库，请重试。',INVALID_RESPONSE:'本机服务返回了无法识别的数据。',NOT_FOUND:'找不到可在当前范围访问的资料。',AGENT_UNAVAILABLE:'当前未连接获准的 Agent，尚未开始编译。'}
  Object.assign(errorCopy,{KC_RESULT_SCOPE_REQUIRED:'此输出没有当前有效任务授权。',KC_RESULT_INVALID:'输出回执未完成完整性检查。',KC_RESULT_EXPIRED:'此本机结果已过期、被替换或撤销。请按需重新执行操作。',KC_RESULT_MISMATCH:'结果版本或完整性已变化，停止读取。',KC_RESULT_UNAVAILABLE:'无法读取该结果的完整分页。',KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID:'上次操作的本机记录不完整，已停止写入。不要删除记录或重新提交；需要安全本机核对。',KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED:'上次原生 Skill 更新结果未确认。请核对版本历史并停止其他修改；不会自动重做。',KC_WIKISKILL_ACTIVATION_RECORD_INVALID:'本机 Skill 版本记录不完整，已停止写入，需要本机维护核对。',KC_WIKISKILL_BASELINE_CHANGED:'实际 Skill 与评估基准不一致，未更新。请核对最新版本。',KC_WIKISKILL_TARGET_CHANGED:'实际 Skill 已有其他修改，不会覆盖。',KC_WIKISKILL_ACTIVATION_UNQUALIFIED:'当前会话或本机 Skill 更新能力未获资格。',KC_WIKISKILL_SKILL_WRITE_DENIED:'当前会话的原有权限不允许修改该 Skill。',KC_WIKISKILL_TARGET_AMBIGUOUS:'检测到同名 Skill 定义，未修改任何版本。',KC_WIKISKILL_EVALUATION_REQUIRED:'本次候选评估或人工接受记录已失效，请重新评估。',KC_WIKISKILL_ACTIVATION_STATE_CHANGED:'该 Skill 记录状态已改变，请重新读取历史。',KC_WIKISKILL_NATIVE_RELOAD_PENDING:'实际 Skill 注册表的加载结果尚未确认，请重新核对历史。'})
  Object.assign(errorCopy,{DOCUMENT_ARTIFACT_CHANGED:'通用成果已改变，停止读取，请重新核对。',DOCUMENT_ARTIFACT_NOT_FOUND:'当前版本没有这份已批准成果。',DOCUMENT_ARTIFACT_SOURCE_MISMATCH:'原件版本或哈希已变化，请重新选择。',DOCUMENT_ARTIFACT_CANONICAL_SOURCE_MISSING:'当前快照没有对应的不可变原件，未保存成果。',DOCUMENT_RANGE_TOO_LARGE:'本次工作表范围过大，请缩小范围后再处理。',DOCUMENT_RESULT_TOO_LARGE:'成果超过本机通用处理输出限制，请缩小范围。',DOCUMENT_SELECTION_INVALID:'所选页码、幻灯片或工作表不存在，请核对。',DOCUMENT_OPTIONS_INVALID:'通用解析选项无效，请核对。',DOCUMENT_PROCESS_FAILED:'本机通用解析未完成，原件保持不变。',DOCUMENT_PROCESSOR_UNQUALIFIED:'当前本机通用解析服务尚未完成资格核验。',APPROVAL_STALE:'本次审阅已变化，请重新核对完整成果。'})
  Object.assign(errorCopy,{MANIFEST_SIZE_LIMIT:'知识库的本地索引已达到当前容量上限。这批未确认的原件没有自动重试。',IMPORT_BATCH_CONFLICT:'这批导入与既有回执不匹配。请先核对原批记录，不要重复提交。',IMPORT_RECEIPT_CHANGED:'无法核对已保存的批次回执。请保留现有资料，不要重新上传。',MANAGED_DRAFT_NOT_READY:'Agent 还在整理文档。草稿提交后可在这里审阅，不需要再次建库。'})
  const txt=(x,lim=320)=>typeof x==='string'?x.slice(0,lim):''
  const arr=x=>Array.isArray(x)?x:[]
  Object.assign(errorCopy,{KC_SHARED_DOCUMENT_TOOLBOX_CHECKING:"正在检验共享文档工具箱。请稍后刷新，不必重新安装知识库。",KC_SHARED_DOCUMENT_TOOLBOX_REQUIRED:"知识库插件已安装。请安装或启用共享文档工具箱，然后重启应用。没有读取或改动知识库。",KC_SHARED_DOCUMENT_TOOLBOX_INCOMPATIBLE:"共享文档工具箱尚未满足 KC 1.4.7 的运行要求。请更新工具箱并重启；无需重装知识库。",KC_HOST_NOT_QUALIFIED:"当前宿主还未通过本地知识库验收。没有访问本机资料。"})
  const issue=code=>Object.assign(new Error(errorCopy[code]||'本机知识库未完成这次操作，请重试。'),{code})
  // No retryable compound UI action may replay a write that already returned a private draft ID.
  const ambiguous=e=>e&&['NETWORK','INVALID_RESPONSE','KC_TIMEOUT'].includes(e.code)
  async function startPrivate(fn,s,block,{allowNoChange=false}={}){let r;try{r=await fn()}catch(e){if(!s.aborted&&ambiguous(e)){block();throw issue('DRAFT_BEGIN_UNKNOWN')}throw e} s.throwIfAborted();if(r?.draftCommitted===true&&r.scopeCurrent===false){block();throw issue('DRAFT_SAVED_SCOPE_LOST')}if(allowNoChange&&r?.unchanged===true&&r.committed===false&&r.published===false&&typeof r.baseSnapshotId==='string')return r;if(typeof r?.draftId!=='string'||!r.draftId){block();throw issue('DRAFT_BEGIN_UNKNOWN')}return r}
  function handoffText(r,word='草稿'){const phase=r?.agentHandoff?.status;return phase==='failed'?word+'已创建，但交接失败；请检查当前任务。':phase==='ready'?word+'已准备好，可以检查差异。':phase==='pending'?word+'已创建，正在等待当前 Agent 接手；尚未发布。':word+'已保存，尚未收到 Agent 接手确认；请在待审列表核对。'}
  const rejectedReceipt=r=>!!r&&(r.rejected===true&&r.draftCommitted===true||Array.isArray(r.catalog))
  const labelPath=x=>txt(x).split('/').filter(Boolean).pop()?.replace(/\.md$/i,'')||'笔记'
  const anchorKey=ref=>JSON.stringify([ref?.docId,ref?.versionId,ref?.anchorId])
  const isRef=x=>x&&['docId','versionId','anchorId'].every(k=>typeof x[k]==='string'&&x[k].length>0&&x[k].length<320)
  // A library manager has its own owner-validated profile lease. Never manufacture
  // session identifiers for it or reuse a task's authority as the manager's.
  function scopeStamp(s){
    if(!s||![s.grantGeneration,s.selectionEpoch].every(v=>(Number.isSafeInteger(v)&&v>=0)||(typeof v==='string'&&v.length>0&&v.length<200)))return null
    if(s.surface==='library-manager')return ['projectId','taskId','sessionId'].every(k=>s[k]==null)&&usableNativeSession(s.managerLeaseId)?{surface:'library-manager',managerLeaseId:s.managerLeaseId,grantGeneration:s.grantGeneration,selectionEpoch:s.selectionEpoch}:null
    return ['projectId','taskId','sessionId'].every(k=>usableNativeSession(s[k]))?{projectId:s.projectId,taskId:s.taskId,sessionId:s.sessionId,grantGeneration:s.grantGeneration,selectionEpoch:s.selectionEpoch}:null
  }
  // These routing hints never grant authority. The Host verifies the caller and
  // exact already-acquired scope before returning any payload (including GET).
  const surfaceHeaders=stamp=>stamp?.surface==='library-manager'?{'x-pair-kc-surface':'library-manager'}:usableNativeSession(stamp?.sessionId)?{'x-pair-kc-session':stamp.sessionId}:{}
  function consentSnapshot(x){const stamp=scopeStamp(x?.scope);if(!stamp)throw issue('SCOPE_REVOKED');return {ifScope:stamp,expectedVaultId:x.selectedVaultId??null}}
  function normalRef(x){return isRef(x)?{docId:x.docId,versionId:x.versionId,anchorId:x.anchorId}:null}
  const lang=x=>(typeof x==='string'?x:'')
  async function request(route,data,signal,extra) {
    if (signal?.aborted) throw new DOMException('Aborted','AbortError')
    const holderProtocol=extra?.managerHolderProtocol===true&&(route==='authority/bind'||route==='authority/unbind')
    const bundle=extra?.batchBlob,upload=extra?.file, stateRead=route==='state'||route==='scope'||route==='authority/status'||route==='authority/external/status'
    let response
    try { response=await fetch(prefix+route,{method:stateRead?'GET':'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,
      headers:{'x-pair-kc':'1','accept':'application/json',...surfaceHeaders(data?.ifScope||extra?.consent?.ifScope||extra),...(holderProtocol?{'x-pair-kc-manager-holder':'1'}:{}),...(stateRead?{}:upload||bundle?{'content-type':'application/octet-stream',...(upload?{'x-pair-kc-filename':encodeURIComponent(upload.name)}:{}),...(extra.docId?{'x-pair-kc-doc-id':extra.docId}:{} ),'x-pair-kc-expected-vault':extra.consent?.expectedVaultId||'','x-pair-kc-expected-snapshot':extra.consent?.expectedSnapshotId||'','x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(extra.consent?.ifScope??null))}:{'content-type':'application/json'})},
      ...(stateRead?{}:{body:bundle||upload||JSON.stringify(data??{})})}) } catch(e){if(signal?.aborted)throw e;throw issue('NETWORK')}
    // A standard install with a missing toolbox has no functional routes.
    // Only read its owner-protected diagnostic; never replay a write or infer a grant.
    if(response.status===404){
      let diagnostic
      try{const r=await fetch('/api/pair-kc/standard/status',{credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{accept:'application/json'}});if(r.ok)diagnostic=await r.json()}catch(e){if(signal?.aborted)throw e}
      if(diagnostic?.ready===false&&['KC_SHARED_DOCUMENT_TOOLBOX_REQUIRED','KC_SHARED_DOCUMENT_TOOLBOX_INCOMPATIBLE','KC_SHARED_DOCUMENT_TOOLBOX_CHECKING','WINDOWS_STORAGE_UNQUALIFIED','WINDOWS_STANDARD_OWNER_UNQUALIFIED','WINDOWS_STANDARD_STORAGE_UNQUALIFIED','KC_STANDARD_SOURCE_UNAVAILABLE','KC_HOST_NOT_QUALIFIED'].includes(diagnostic.reason))throw issue(diagnostic.reason)
    }
    if(route==='authority/status'&&(response.status===404||response.status===405))return {supported:false}
    let j;try{j=await response.json()}catch{throw issue('INVALID_RESPONSE')}
    if (!j||typeof j!=='object')throw issue('INVALID_RESPONSE')
    if (!response.ok||j.error)throw issue(typeof j.error==='string'?j.error:(response.status===403?'NOT_AUTHORIZED':response.status===409?'CONFLICT':'INVALID_RESPONSE'))
    // A global manager operates on profile libraries, not on a conversation. Never surface
    // conversation actions or private conversation candidates even if a stale host over-advertises.
    if(j.scope?.surface==='library-manager'&&j.capabilities){
      const nonConversation=list=>Array.isArray(list)?list.filter(v=>v?.mode!=='distill'):list
      j.capabilities={...j.capabilities,projectBinding:false,canCompile:false,canUseNativeAgent:false,agent:false,kcWikiSkillActivate:false,distill:false,mention:false,taskBinding:false,documentBinding:false,canListAvailableDocuments:false,canShowContext:false,externalMcp:false}
      if(Array.isArray(j.activeDrafts))j.activeDrafts=nonConversation(j.activeDrafts)
      if(j.vault)j.vault={...j.vault,activeDrafts:nonConversation(j.vault.activeDrafts),pendingDrafts:nonConversation(j.vault.pendingDrafts),drafts:nonConversation(j.vault.drafts),...(j.vault.review?{review:{...j.vault.review,drafts:nonConversation(j.vault.review.drafts)}}:{})}
    }
    return j
  }
  // Limit only the preview request, not its enclosing write or lifecycle gate.
  // A timeout settles the UI while the same existing candidate remains reviewable.
  async function previewRequest(route,data,signal){
    const deadline=AbortSignal.timeout(15_000)
    try{return await request(route,data,AbortSignal.any([signal,deadline]))}
    catch(e){if(!signal.aborted&&deadline.aborted)throw issue('PREVIEW_TIMEOUT');throw e}
  }
  async function wiki(name,args,signal,guard){const j=await request('wiki/rpc',{...(guard||{}),rpc:{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}},signal)
    const r=j.rpc?.result
    if(!r||r.isError||j.rpc.error)throw issue('NOT_FOUND')
    if(r.structuredContent&&typeof r.structuredContent==='object')return r.structuredContent
    try{return JSON.parse(r.content.find(x=>x.type==='text').text)}catch{throw issue('INVALID_RESPONSE')}
  }
  function safeGraphHtml(doc){
    if(typeof doc!=='string'||doc.length>8*1024*1024)throw issue('INVALID_RESPONSE')
    // The pinned offline adapter places its actual restrictive CSP first in <head>.
    // Do not treat a string somewhere in the page body as a policy.
    const at=/^\s*<!doctype html>\s*<html lang="en">\s*<head>\s*<meta http-equiv="Content-Security-Policy" content="([^"]+)">/i.exec(doc.slice(0,1800)),nonce=at&&/^default-src 'none'; script-src 'nonce-([a-f0-9]{48})';/.exec(at[1])?.[1]
    if(!nonce||at[1]!=="default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none';")throw issue('INVALID_RESPONSE');return doc}
  const vKey=(id,version)=>JSON.stringify([id,version])
  function selectedVersions(documents,selected){return documents.filter(d=>d.archived!==true).flatMap(d=>arr(d.versions).filter(v=>selected.has(vKey(d.docId,v.versionId))).map(v=>({docId:d.docId,versionId:v.versionId})))}
  function nextPair(prev,id,version,checked){const m=new Map(prev),key=vKey(id,version);checked?m.set(key,{docId:id,versionId:version}):m.delete(key);return m}
  const scopeError=e=>['SCOPE_REQUIRED','SCOPE_REVOKED','GRANT_REVOKED','NOT_AUTHORIZED','VAULT_CHANGED','STALE_SCOPE','AUTHORITY_LOST','VAULT_NOT_AUTHORIZED','SOURCE_SCOPE_REQUIRED','PUBLISHED_VIEW_CHANGED'].includes(e?.code)
  function useVisibility(){
    const [visible,set]=useState(()=>!document.hidden&&navigator.onLine!==false)
    useEffect(()=>{const change=()=>set(!document.hidden&&navigator.onLine!==false)
      document.addEventListener('visibilitychange',change);window.addEventListener('online',change);window.addEventListener('offline',change)
      return()=>{document.removeEventListener('visibilitychange',change);window.removeEventListener('online',change);window.removeEventListener('offline',change)}},[])
    return visible
  }
  function useGate(){
    const gate=useRef({epoch:0,controller:null,live:true})
    useLayoutEffect(()=>{gate.current.live=true;return()=>{gate.current.live=false;gate.current.epoch++;gate.current.controller?.abort()}},[])
    return useMemo(()=>({invalidate(){const g=gate.current;g.epoch++;g.controller?.abort()},async run(operation,accept,fail,end){const g=gate.current,n=++g.epoch;g.controller?.abort(); const c=new AbortController();g.controller=c
      const valid=()=>g.live&&n===g.epoch&&!c.signal.aborted
      try {const r=await operation(c.signal);if(valid())accept(r)}catch(e){if(valid())fail(e)}finally{if(valid())end?.()}
    }}),[])
  }
  const glyphs={book:'M3 5.5c4-1.8 6-1.3 9 1 3-2.3 5-2.8 9-1v13c-4-1.6-6-1.3-9 1-3-2.3-5-2.6-9-1Z M12 6.5v13',file:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',nodes:'M7 7l10 5-10 5 M6.5 4a2.5 2.5 0 1 0 .1 0 M18 9.5a2.5 2.5 0 1 0 .1 0 M6.5 15a2.5 2.5 0 1 0 .1 0',search:'M10 3a7 7 0 1 0 .01 0 M15.5 15.5l5 5',plus:'M12 5v14 M5 12h14',arrow:'M5 12h13 M13 7l5 5-5 5',check:'M4 12l5 5L20 6',close:'M6 6l12 12 M18 6L6 18',history:'M4 10a8 8 0 1 1 1 7 M4 5v5h5 M12 8v5l3 2',upload:'M12 16V3 M7 8l5-5 5 5 M4 15v5h16v-5',link:'m10 14 4-4 M8.5 9l-2 2a3.5 3.5 0 1 0 5 5l2-2 M10 10l2-2a3.5 3.5 0 1 1 5 5l-2 2'}
  function Icon({name='book',size=18}){return h('svg',{'aria-hidden':'true',viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor',strokeWidth:'1.65',strokeLinecap:'round',strokeLinejoin:'round'},h('path',{d:glyphs[name]||glyphs.book}))}
  function B({children,icon,tone='plain',...p}){return h('button',{type:'button',className:'kb-btn kb-'+tone,...p},icon&&h(Icon,{name:icon,size:16}),children)}
  function Chip({children,tone=''}){return h('span',{className:'kb-chip '+tone},children)}
  function Empty({icon='book',title,detail,action}){return h('section',{className:'kb-empty'},h('span',{className:'kb-mark'},h(Icon,{name:icon,size:25})),h('h3',null,title),h('p',null,detail),action||null)}
  function Dialog({title,onClose,children,wide=false}){
    const d=useRef(null);useEffect(()=>{const el=d.current;if(!el)return;el.showModal();return()=>el.close()},[])
    return h('dialog',{ref:d,className:'kb-dialog'+(wide?' kb-wide':''),'aria-label':title,onCancel:e=>{e.preventDefault();onClose()},onClick:e=>{if(e.target===d.current)onClose()}},h('div',{className:'kb-dialog-body'},h('header',{className:'kb-line'},h('h2',null,title),h(B,{icon:'close','aria-label':'关闭',onClick:onClose})),children))
  }
  const date=x=>{const n=Date.parse(x);return Number.isFinite(n)?new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'}).format(n):''}
  const versionName=(v,i=0)=>v?.label||v?.versionLabel||('版本 '+(i+1))
  function Locate({ev,onScopeLost,pdfT,sidebarScrollOwner}){if(!ev)return null;const loc=ev.locator||{},quality=ev.locatorQuality||loc.exact,exact=quality===true||quality==='exact'
    return h('section',{className:'kb-evidence','aria-label':'原文证据'},h('div',{className:'kb-eyebrow'},h(Icon,{name:'file',size:16}),' 原文证据'),h('h3',null,txt(ev.displayName||ev.sourceLabel,200)||'来源文档'),
      h('p',null,typeof loc==='string'?loc:txt(loc.display)||locatorText(ev)),h(Chip,{tone:exact?'green':'amber'},exact?'已定位到原文':'文件级或部分定位'),h('p',{className:'kb-muted'},'版本 ',txt(ev.versionId,64),' · SHA-256 ',txt(ev.sourceSha256||ev.sha256,12)),(ev.snippet||ev.excerpt)&&h('blockquote',null,txt(ev.snippet||ev.excerpt,12000)),h(Original,{key:anchorKey(ev),ev,onScopeLost,pdfT,sidebarScrollOwner}))
  }
  // The original native owner authorizes and resolves the immutable version.
  // Content-Length is transport completeness, never a second version authority.
  async function readBoundedBytes(r,signal,expectedSha,expectedSize){
    signal.throwIfAborted()
    if(!/^[a-f0-9]{64}$/i.test(expectedSha||''))throw issue('INVALID_RESPONSE')
    const max=32*1024*1024,header=r.headers.get('content-length')
    if(!/^(0|[1-9][0-9]*)$/.test(header||''))throw issue('INVALID_RESPONSE')
    const len=Number(header)
    if(!Number.isSafeInteger(len)||len>max||!r.body)throw issue('FILE_TOO_LARGE')
    if(expectedSize!==undefined&&(!Number.isSafeInteger(expectedSize)||expectedSize!==len))throw issue('INVALID_RESPONSE')
    const rd=r.body.getReader(),chunks=[];let total=0
    try{for(;;){signal.throwIfAborted();const {done,value}=await rd.read();if(done)break;total+=value.length;if(total>len){await rd.cancel();throw issue('INVALID_RESPONSE')}chunks.push(value)}}finally{rd.releaseLock()}
    signal.throwIfAborted()
    if(total!==len)throw issue('INVALID_RESPONSE')
    const bytes=new Uint8Array(await new Blob(chunks).arrayBuffer())
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
    if(sha!==expectedSha.toLowerCase())throw issue('INVALID_RESPONSE');signal.throwIfAborted()
    return bytes
  }
  const pdfSignature=b=>b.byteLength>=5&&b[0]===37&&b[1]===80&&b[2]===68&&b[3]===70&&b[4]===45
  function pdfPage(ev){
    if(ev.locatorType!=='pdf-page'||ev.locatorQuality!=='exact')return undefined
    const page=typeof ev.locator==='number'?ev.locator:ev.locator?.page
    if(!Number.isSafeInteger(page)||page<1)throw issue('EVIDENCE_NOT_AVAILABLE')
    return page
  }
  // A citation opens inside an already bounded native PDF viewport. Reveal that
  // viewport in the existing outer KB sidebar once, without moving the inner
  // PDF position or unrelated shell. User movement during verification wins.
  function captureSidebarPdfReveal(ref,button){
    const outer=ref?.current
    if(!outer?.isConnected||!outer.contains(button))return undefined
    const baseline=outer.scrollTop;let active=true
    const cancel=()=>{if(active){active=false;outer.removeEventListener('scroll',cancel)}}
    outer.addEventListener('scroll',cancel,{passive:true})
    return {cancel,show(preview,signal){
      const admitted=active&&signal?.aborted===false&&ref.current===outer&&outer.isConnected&&preview?.isConnected&&outer.contains(preview)&&outer.scrollTop===baseline
      cancel()
      if(!admitted)return
      const panel=outer.getBoundingClientRect(),box=preview.getBoundingClientRect(),top=panel.top+outer.clientTop,bottom=top+outer.clientHeight
      const delta=box.bottom>bottom?box.bottom-bottom:box.top<top?box.top-top:0
      const target=Math.max(0,Math.min(outer.scrollHeight-outer.clientHeight,baseline+delta))
      if(Number.isFinite(target)&&target!==baseline)outer.scrollTo({top:target,behavior:'instant'})
    }}
  }
  function NativePdf({data,signal,exactPage,pdfT,reveal}){
    const preview=useRef(null)
    const {BytePdfPreview}=require('@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client')
    useLayoutEffect(()=>{reveal?.show(preview.current,signal);return()=>reveal?.cancel()},[reveal,signal])
    if(typeof BytePdfPreview!=='function'||typeof pdfT!=='function')return h('p',{role:'alert'},'当前原生 PDF 预览不可用。')
    return h('div',{ref:preview,className:'kb-native-pdf',style:{height:'min(54vh,520px)',minHeight:220,position:'relative',overflow:'hidden'}},h(BytePdfPreview,{data,signal,exactPage,t:pdfT}))
  }
  async function openBytes(ref,signal,expectedSha,guard,expectedSize){
    if(!scopeStamp(guard?.ifScope)||!guard.expectedVaultId)throw issue('SCOPE_REVOKED')
    const r=await fetch(prefix+'evidence/open',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{'x-pair-kc':'1','content-type':'application/json',...surfaceHeaders(guard.ifScope)},body:JSON.stringify({...ref,...guard})})
    if(!r.ok)throw issue(r.status===403?'NOT_AUTHORIZED':r.status===404?'NOT_FOUND':'INVALID_RESPONSE')
    const bytes=await readBoundedBytes(r,signal,expectedSha,expectedSize)
    const type=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase(),isPdf=type==='application/pdf'
    if(isPdf&&!pdfSignature(bytes))throw issue('INVALID_RESPONSE')
    return {blob:new Blob([bytes],{type:isPdf?'application/pdf':'application/octet-stream'}),isPdf,...(isPdf?{bytes}:{})}
  }
  function Original({ev,onScopeLost,pdfT,sidebarScrollOwner}){const [src,SRC]=useState(null),[msg,MSG]=useState(''),g=useGate(),url=useRef(null),owner=useRef(null),pendingReveal=useRef(null)
    const release=()=>{pendingReveal.current?.cancel();pendingReveal.current=null;owner.current?.abort();owner.current=null;if(url.current)URL.revokeObjectURL(url.current);url.current=null}
    useLayoutEffect(()=>{g.invalidate();release();SRC(null);MSG('');return()=>{g.invalidate();release()}},[ev,g])
    const close=()=>{g.invalidate();release();SRC(null);MSG('')}
    return h('div',{className:'kb-original'},!src||src.ev!==ev?h(B,{icon:'file',onClick:event=>{pendingReveal.current?.cancel();const reveal=ev.locatorType==='pdf-page'&&ev.locatorQuality==='exact'?captureSidebarPdfReveal(sidebarScrollOwner,event.currentTarget):undefined;pendingReveal.current=reveal;MSG('正在核对原件版本…');g.run(async s=>{const exactPage=pdfPage(ev),v=await openBytes(normalRef(ev),s,ev.sourceSha256||ev.sha256,ev.readGuard,ev.sourceSize);if(exactPage!==undefined&&!v.isPdf)throw issue('INVALID_RESPONSE');return {...v,exactPage}},v=>{pendingReveal.current=null;release();url.current=URL.createObjectURL(v.blob);owner.current=new AbortController();const signal=owner.current.signal;if(reveal)signal.addEventListener('abort',reveal.cancel,{once:true});SRC({ev,url:url.current,isPdf:v.isPdf,bytes:v.bytes,exactPage:v.exactPage,signal,reveal});MSG('')},e=>{reveal?.cancel();pendingReveal.current=null;MSG(e.message);if(scopeError(e))onScopeLost?.(e)})}},'打开此版本原件'):h(Fragment,null,
      src.isPdf&&h(Fragment,null,h('p',{className:'kb-muted'},src.exactPage!==undefined?'请求核对原件第 '+src.exactPage+' 页。':'当前只能定位到此 PDF 文件（文件级，不代表精确页码）。'),h(NativePdf,{data:src.bytes,signal:src.signal,exactPage:src.exactPage,pdfT,reveal:src.reveal}),h(B,{onClick:close},'关闭预览')),
      h('a',{className:'kb-btn',href:src.url,download:(txt(ev.displayName||ev.sourceLabel)||'资料').replace(/[\\/:*?"<>|]/g,'_')},src.isPdf?'保存此版本 PDF':'保存此版本原件'),
      !src.isPdf&&h('p',{className:'kb-muted'},'Office 或其他原件可在本机应用中打开。请按上方已核对的位置查阅。')),msg&&h('p',{role:'status'},msg))}

function locatorText(ev){const x=ev?.locator||{};if(typeof x==='number'&&ev.locatorType==='pdf-page')return '第 '+x+' 页'
 if(typeof x==='object'){if(Number.isInteger(x.page))return '第 '+x.page+' 页';if(Number.isInteger(x.slide))return '第 '+x.slide+' 张幻灯片';if(x.sheet&&x.cell)return txt(x.sheet)+' · '+txt(x.cell);if(Array.isArray(x.lines))return '第 '+x.lines.map(n=>Number(n)).join('–')+' 行';if(Number.isInteger(x.paragraph))return '第 '+x.paragraph+' 段';if(x.table&&x.row&&x.column)return '表 '+x.table+' · '+x.row+' 行 '+x.column+' 列'}return '文件级引用，需人工定位'}

  // PAIR’s original Folio mark belongs only to the plugin header; the host navigation keeps its own icon.
  // Only observable, currently authorized KC DTOs enter these presentational helpers.
  const familyKinds=['PDF','Word','Excel','PowerPoint','文本','其他']
  function familyKind(v){const k=txt(v?.format||v?.displayName?.split('.').pop()).toLowerCase();return /^(pdf)$/.test(k)?'PDF':/^(doc|docx|odt)$/.test(k)?'Word':/^(xls|xlsx|ods|csv)$/.test(k)?'Excel':/^(ppt|pptx|odp)$/.test(k)?'PowerPoint':/^(md|markdown|txt|text|json|yaml|yml)$/.test(k)?'文本':'其他'}
  function familyVersion(d,version){const versions=arr(d?.versions);return versions.find(v=>v.versionId===(version||d.activeVersionId))||versions.find(v=>v.versionId===d.activeVersionId)||versions.at(-1)}
  function familySourceLabel(docs,ref,i){const d=arr(docs).find(x=>x.docId===ref?.docId),v=arr(d?.versions).find(x=>x.versionId===ref?.versionId),a=arr(v?.anchors).find(x=>x.anchorId===ref?.anchorId)
    return {name:v?(txt(v.displayName)||txt(d.title)||'原件'):'来源 '+(i+1),version:txt(ref?.versionId,96),place:a?(txt(a.display)||txt(a.locator?.display)||locatorText(a)):'',format:v?.format||'',exact:a?.exact===true||a?.locatorQuality==='exact'}}
  function FamilyMark({onHome,t=zhText}){const mark=h('svg',{className:'fm-mark',viewBox:'0 0 32 32',width:26,height:26,fill:'none','aria-hidden':true,focusable:'false'},
      h('path',{d:'M2 7.4a.9.9 0 0 1 .96-.9c4.15.2 8.14 1.52 11.74 3.91v12.9c-3.37-2.09-7.32-3.37-11.88-3.69a.9.9 0 0 1-.82-.9Z',fill:'currentColor'}),
      h('path',{d:'M16.65 10.14c1.92-2.64 4.33-4.98 7.12-6.8a.53.53 0 0 1 .83.44v12.17a1.3 1.3 0 0 1-.59 1.09c-2.95 1.94-5.32 4.01-7.36 6.33Z',fill:'var(--pair-kb-leaf,#25835E)'}),
      h('path',{d:'M26.5 7.05q1.17-.25 2.5-.38a.9.9 0 0 1 1 .89v11.19a.9.9 0 0 1-.83.9c-3.08.24-5.58.84-8.22 1.9q1.98-1.69 4.48-3.31a2.56 2.56 0 0 0 1.07-2.12Z',fill:'currentColor'}),
      h('path',{d:'M2.95 22.43c4.62.27 8.77 1.7 12.76 4.3 3.8-2.5 8.01-3.94 13.31-4.34',stroke:'currentColor',strokeWidth:'1.95',strokeLinejoin:'round',strokeLinecap:'round'}))
    const brand=h(Fragment,null,mark,h('span',null,t('title')))
    return h('h1',{'aria-label':t('title'),className:'fm-brand'},onHome?h('button',{type:'button',onClick:onHome,title:t('overview'),'aria-label':t('overview')},brand):brand)}
  function FamilyFileIcon({version}){const kind=familyKind(version),label=txt(version?.format,5).toUpperCase()||'FILE',color=({'PDF':'#c56868','Word':'#5381c4','Excel':'#419781','PowerPoint':'#c18a4e','文本':'#5d95ad','其他':'#799089'})[kind]
    return h('svg',{'aria-hidden':true,className:'fm-file',viewBox:'0 0 32 38',style:{color}},h('path',{d:'M6 1.5h13L28.5 11v22A3.5 3.5 0 0 1 25 36.5H6A3.5 3.5 0 0 1 2.5 33V5A3.5 3.5 0 0 1 6 1.5Z',fill:'currentColor',fillOpacity:'.09',stroke:'currentColor',strokeOpacity:'.62'}),h('path',{d:'M19 1.5V8a3 3 0 0 0 3 3h6.5',stroke:'currentColor',fill:'none',strokeOpacity:'.64'}),h('path',{d:'M8 14h9M8 18h14',stroke:'currentColor',fill:'none',strokeOpacity:'.42'}),h('rect',{x:5,y:23,width:24,height:11,rx:3,fill:'currentColor'}),h('text',{x:17,y:30.8,fill:'#fff',textAnchor:'middle',fontSize:7,fontWeight:650,fontFamily:'Arial,sans-serif'},label))}
  const libraryCardCss=[
    '.pairKBLite .fm-library-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,13.5rem),17.5rem));gap:14px;list-style:none;padding:0;margin:20px 0;justify-content:start}',
    '.pairKBLite .fm-library-grid li{min-width:0}.pairKBLite button.fm-library-card{width:100%;min-height:145px;display:flex;flex-direction:column;align-items:stretch;text-align:start;gap:13px;padding:16px;border:1px solid var(--kb-line);border-radius:14px;background:var(--kb-panel);color:var(--kb-fg);font:inherit;cursor:pointer}',
    '.pairKBLite .fm-card-state{color:var(--kb-dim);font-weight:500;display:flex;gap:4px 8px;justify-content:space-between;flex-wrap:wrap}.pairKBLite .fm-card-state time{font-size:11px}.pairKBLite button.fm-library-card:hover,.pairKBLite button.fm-library-card:focus-visible{border-color:var(--kb-green);background:var(--kb-soft)}.pairKBLite .fm-library-card strong{overflow-wrap:anywhere;font-size:17px;line-height:1.35}',
    '.pairKBLite .fm-import-extras{position:relative;align-self:center;color:var(--kb-dim);font-size:12px}.pairKBLite .fm-import-extras>summary{cursor:pointer;padding:6px}.pairKBLite .fm-import-extras[open]>button{position:absolute;z-index:2;inset-inline-start:0;inset-block-start:100%;white-space:nowrap;background:var(--kb-panel)}',
    '.pairKBLite .fm-card-top,.pairKBLite .fm-card-bottom{display:flex;align-items:center;gap:6px;justify-content:space-between}.pairKBLite .fm-card-top{color:var(--kb-green)}.pairKBLite .fm-card-bottom{border-top:1px solid var(--kb-line);padding-top:9px;margin-top:auto;color:var(--kb-dim);font-size:12px}',
    '.pairKBLite .fm-library-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}.pairKBLite .fm-library-heading h2{margin:0}.pairKBLite .fm-library-actions{display:flex;gap:8px;flex-wrap:wrap}.pairKBLite .fm-intake-facts{overflow-wrap:anywhere}'
  ].join('')
  function LibraryOverview({data,busy,create,importExisting,recoverLegacy,open,t=zhText}){
    const [result,RESULT]=useState(null),[retry,RETRY]=useState(0)
    const items=arr(data.catalog),guard=consentSnapshot(data),key=JSON.stringify([guard,data.sequence,data.capabilities?.canOverview,data.selectionMode,items.map(x=>x.id),retry])
    useEffect(()=>{const c=new AbortController();RESULT(null)
      if(items.length&&data.capabilities?.canOverview===true){
        request('kc/overview',guard,c.signal).then(x=>{if(!c.signal.aborted){if(!Array.isArray(x.cards))throw issue('INVALID_RESPONSE');RESULT({key,items:new Map(x.cards.map(y=>[y.id,y]))})}}).catch(()=>{if(!c.signal.aborted)RESULT({key,failed:true})})
      }
      return()=>c.abort()
    },[key])
    const current=result?.key===key?result:null
    return h('section',{className:'fm-overview','aria-label':t('overview')},h('div',{className:'fm-library-heading'},h('div',null,h('span',{className:'fm-kicker'},t('mine')),h('h2',null,t('overview'))),h('div',{className:'fm-library-actions'},
      recoverLegacy&&h('details',{className:'fm-import-extras'},h('summary',null,t('moreImport')),h(B,{icon:'history',disabled:busy,onClick:recoverLegacy},t('recover'))),importExisting&&h(B,{icon:'upload',disabled:busy,onClick:importExisting},t('importExisting')),create&&h(B,{tone:'primary',icon:'plus',disabled:busy,onClick:create},items.length?t('create'):t('first')))),
      !items.length?h(Empty,{title:t('empty'),detail:t('emptyDetail')}):h('ul',{className:'fm-library-grid'},...items.map(v=>{
        const row=current?.items?.get(v.id),ready=row?.status==='ready',active=v.id===data.selectedVaultId
        const kind=ready?(row.templateId==='product-v1'?t('product'):row.templateId==='general-v1'?t('general'):(txt(row.templateLabel,160)||t('custom'))):t('title')
        const stage=ready?(row.pageCount>0?t('ready'):row.rawCount+row.otherRawCount>0?t('rawOnly'):t('emptyLibrary')):null
        const range=ready?row.rawCount+' '+t('sources')+' · '+row.pageCount+' '+t('pages')+(row.otherRawCount?' · '+row.otherRawCount+' '+t('other'):''):row?.status==='unavailable'||current?.failed?t('unavailable'):row?.status==='select'||data.capabilities?.canOverview!==true?t('openToSee'):t('checking')
        return h('li',{key:v.id},h('button',{type:'button',className:'fm-library-card','aria-current':active||undefined,disabled:busy,onClick:()=>open(v.id)},h('span',{className:'fm-card-top'},h(Icon,{name:'book',size:21}),h('small',null,kind)),h('strong',null,v.label),stage&&h('small',{className:'fm-card-state'},h('span',null,stage),familyDay(row.updatedAt)&&h('time',{dateTime:row.updatedAt,title:t('updatedHint')},t('updated')+' '+familyDay(row.updatedAt))),h('span',{className:'fm-card-bottom'},h('span',{title:ready?t('countHint'):undefined},range),h(Icon,{name:'arrow',size:13}))))
      })),(current?.failed||Array.from(current?.items?.values()??[]).some(x=>x.status==='unavailable'))&&h(B,{onClick:()=>RETRY(x=>x+1)},t('retryStats')))
  }
  function LibraryIntake({data,folder=false,onClose,onFolder,onLibrary}){
    const guard=useMemo(()=>consentSnapshot(data),[]),snapshot=data.vault?.snapshotId,gate=useGate(),held=useRef({}),locked=useRef(false)
    const [kind,KIND]=useState(folder?'ingest-directory':'import'),[grant,G]=useState(null),[name,N]=useState(''),[plan,P]=useState(null),[confirm,C]=useState(false),[busy,BUSY]=useState(''),[error,E]=useState(''),[ended,ENDED]=useState(false)
    const call=(route,p,signal)=>request(route,{...p,...guard},signal)
    function drop(){const old=held.current;held.current={}
      if(old.g)void call('kc/directory/cancel',{directoryReceiptId:old.g},AbortSignal.timeout(3000)).catch(()=>{})
      if(old.id)void call('kc/library/intake',{action:'cancel',intakeId:old.id},AbortSignal.timeout(3000)).catch(()=>{})
    }
    useEffect(()=>()=>drop(),[])
    function run(title,op,success){if(locked.current)return;locked.current=true;BUSY(title);E('')
      void gate.run(op,result=>{success(result)},e=>{E(e.message||'操作未完成。')},()=>{locked.current=false;BUSY('')})}
    const close=()=>{if(!locked.current)onClose()}
    function change(v){drop();KIND(v);G(null);N('');C(false);E('');P(null)}
    function pick(){drop();C(false);G(null);run('等待选择目录…',s=>call('kc/directory/pick',{kind:kind==='import'?'import-vault':kind==='bind'?'open-vault':kind},s),r=>{
      if(!r.cancelled){held.current.g=r.directoryReceiptId;G(r);if(!folder)N(txt(r.directoryLabel,100))}
    })}
    function prepare(){
      if(!grant||!confirm||!folder&&!name.trim())return
      const receipt=grant.directoryReceiptId;delete held.current.g;G(null);C(false)
      run('正在核对目录并准备预览…',s=>folder?startPrivate(()=>call('kc/prepare',{confirmed:true,operation:{kind:'ingest-directory'},expectedSnapshotId:snapshot,directoryReceiptId:receipt},s),s,()=>ENDED(true)):call('kc/library/intake',{action:'prepare',confirmed:true,kind,label:name.trim(),directoryReceiptId:receipt},s),r=>{
        if(folder){onFolder(r);return}
        if(!r.intakeId||!r.preview?.reviewDigest||!Array.isArray(r.preview.changes))throw issue('INVALID_RESPONSE')
        held.current.id=r.intakeId;P(r)
      })
    }
    function approve(){
      if(!plan||!plan.preview.canApprove||!confirm)return
      run('正在保存已确认的知识库…',async s=>{try{return await call('kc/library/intake',{action:'approve',confirmed:true,intakeId:plan.intakeId,reviewDigest:plan.preview.reviewDigest},s)}
        catch(e){ENDED(true);throw e}},r=>{delete held.current.id;ENDED(true);if(!r.committed)throw issue('INVALID_RESPONSE');onLibrary(r)})
    }
    const title=folder?'导入文件夹':'导入已有知识库',changes=arr(plan?.preview?.changes),excluded=arr(plan?.preview?.kcOperation?.excluded)
    return h(Dialog,{title,onClose:close,wide:!!plan},
      !plan?h(Fragment,null,h('p',{className:'kb-muted'},folder?'包含子文件夹。先查看文件清单；批准后才登记原件，不会自动生成 Wiki。':'选择本机已存在的 KC / OKF 库目录（包含 index.md 和 wiki/）。普通资料文件夹请从文档页导入；不支持 WeKnora 数据库备份。'),
        !folder&&h('fieldset',{disabled:!!busy||ended},h('legend',null,'使用方式'),...[['import','复制到 PAIR','在 PAIR 中维护独立副本，不修改原目录。'],['bind','绑定原目录','不搬走原库；以后批准的改动会写回该目录。']].map(([v,l,d])=>h('label',{className:'kb-field',key:v},h('span',null,h('input',{type:'radio',name:'pair-library-intake-mode',value:v,checked:kind===v,onChange:()=>change(v)}),' ',l),h('small',null,d)))),
        h(B,{icon:'upload',onClick:pick,disabled:!!busy||ended},grant?'重新选择文件夹':'选择本机文件夹'),grant&&h('div',{className:'kb-source fm-intake-facts'},h('strong',null,'已选目录'),h('p',null,grant.displayPath),!folder&&h('label',{className:'kb-field'},'知识库名称',h('input',{value:name,maxLength:100,onChange:e=>N(e.target.value),disabled:!!busy}))),grant&&h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirm,onChange:e=>C(e.target.checked)}),'允许读取所选目录，生成预览'),
        h('footer',{className:'kb-actions'},h(B,{onClick:close,disabled:!!busy},'取消'),h(B,{tone:'primary',onClick:prepare,disabled:!!busy||ended||!grant||!confirm||!folder&&!name.trim()},folder?'预览文件清单':'预览知识库'))):
      h(Fragment,null,h('h3',null,name),h('p',null,kind==='bind'?'将绑定所选目录。今后批准的修改写回原目录。':'将创建独立副本。原目录不会被修改。'),
        h('p',null,'即将登记 ',changes.filter(x=>!x.directory&&x.kind!=='deleted').length,' 个变动文件；排除 ',excluded.length,' 项。'),
        h('details',null,h('summary',null,'查看目录与文件变更'),...changes.map(x=>h('p',{className:'fm-intake-facts',key:x.path},x.path,' · ',x.kind,' ',x.afterSha||'')),...excluded.map(x=>h('p',{key:'skip'+x},'已排除：',x))),
        ...arr(plan.preview.findings).map((f,i)=>h('p',{key:i,className:'kb-muted'},typeof f==='string'?f:f.message||f.code)),
        !plan.preview.canApprove&&h('p',{role:'alert'},'此目录未通过知识库校验，没有创建新库。'),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirm,onChange:e=>C(e.target.checked),disabled:ended||!!busy}),'我已核对目录、变更和使用方式'),
        h('footer',{className:'kb-actions'},h(B,{onClick:close,disabled:!!busy},'取消'),h(B,{tone:'primary',disabled:ended||!!busy||!confirm||!plan.preview.canApprove,onClick:approve},kind==='bind'?'确认绑定原目录':'确认导入副本'))),
      busy&&h('p',{role:'status'},busy),error&&h('p',{role:'alert',className:'kb-warning'},error))
  }
  // Legacy RC1 libraries were scoped to individual workspaces. Their discovery is
  // deliberately opt-in and per workspace, never a scan of every old folder.
  function useProjectMembership(projects){
    // The official native WorkspaceList is a class, unlike our closure stores.
    // Keep the receiver for getSnapshot()/subscribe() and stable React methods.
    const subscribe=useMemo(()=>fn=>projects.subscribe(fn),[projects]),snapshot=useMemo(()=>()=>projects.getSnapshot(),[projects])
    return useSyncExternalStore(subscribe,snapshot,snapshot)
  }
  function LegacyLibraryImport({data,projects,onClose,onDone}){
    const membership=useProjectMembership(projects)
    const [workspace,W]=useState(''),[catalog,L]=useState(null),[vault,V]=useState(''),[preview,P]=useState(null),[confirmed,OK]=useState(false)
    const [busy,Q]=useState(''),[error,E]=useState(''),gate=useGate(),locked=useRef(false),uncertain=useRef(false)
    const guard=consentSnapshot(data),ws=arr(membership.items).filter(w=>usableNativeSession(w.workspaceId))
    const exists=id=>projects.getSnapshot().items.some(w=>w.workspaceId===id)
    const change=id=>{gate.invalidate();W(id);L(null);V('');P(null);OK(false);Q('');E('');locked.current=false;uncertain.current=false}
    useEffect(()=>{if(workspace&&!exists(workspace))change('')},[membership,workspace])
    function run(action){
      if(!exists(workspace)||locked.current||action==='adopt'&&(!confirmed||!preview||uncertain.current))return
      const target=workspace,id=vault,receipt=preview
      locked.current=true;Q(action);E('')
      gate.run(async signal=>{
        const args={...guard,workspaceId:target,action,...(action==='list'?{}:{vaultId:id}),...(action==='adopt'?{reviewDigest:receipt.reviewDigest,confirmed:true}:{})}
        const r=await request('authority/legacy',args,signal);if(!exists(target))throw issue('SCOPE_REVOKED')
        if(action==='list'&&(!Array.isArray(r.catalog)||r.catalog.some(v=>!usableNativeSession(v.id)||!txt(v.label,180))))throw issue('INVALID_RESPONSE')
        if(action==='preview'&&(r.workspaceId!==target||r.vaultId!==id||!artifactHex(r.reviewDigest)||!artifactHex(r.source?.commitSha256)||!usableNativeSession(r.source?.snapshotId)||!Number.isSafeInteger(r.source?.generation)||typeof r.source?.kcBound!=='boolean'))throw issue('INVALID_RESPONSE')
        if(action==='adopt'&&(r.adopted!==true||r.vaultId!==id||r.reviewDigest!==receipt.reviewDigest))throw issue('INVALID_RESPONSE')
        return r
      },r=>{if(action==='list'){L(r.catalog);V('');P(null);OK(false);uncertain.current=false}
        if(action==='preview'){P(r);OK(false);uncertain.current=false}
        if(action==='adopt')onDone(r)
      },err=>{E(action==='adopt'&&ambiguous(err)?'上次导入结果尚未确认。请关闭后刷新总览，再重新检查，不要重复提交。':err.message)
        if(action==='adopt'){P(null);OK(false);uncertain.current=true}
      },()=>{locked.current=false;Q('')})
    }
    return h(Dialog,{title:'从旧版 PAIR 找回知识库',onClose:()=>{if(!locked.current)onClose()}},
      h('p',null,'新版知识库无需绑定项目。选一个你有权管理的原工作区，先查看旧库；确认前不会改变任何库。'),
      h('label',{className:'kb-field'},'原 PAIR 工作区',h('select',{value:workspace,disabled:!!busy,onChange:e=>change(e.target.value)},h('option',{value:''},'选择原工作区'),...ws.map(w=>h('option',{key:w.workspaceId,value:w.workspaceId},txt(w.title,180)||'默认工作区')))),
      h(B,{onClick:()=>run('list'),disabled:!workspace||!!busy},'查看该工作区的旧库'),
      catalog&&(!catalog.length?h('p',{className:'kb-muted'},'这个工作区没有可找回的旧版库。'):h('label',{className:'kb-field'},'旧版知识库',h('select',{value:vault,disabled:!!busy,onChange:e=>{V(e.target.value);P(null);OK(false);E('');uncertain.current=false}},h('option',{value:''},'选择一个库'),...catalog.map(v=>h('option',{key:v.id,value:v.id},v.label))))),
      vault&&!preview&&h(B,{onClick:()=>run('preview'),disabled:!!busy||uncertain.current},'核对导入范围'),
      preview&&h('div',{className:'kb-source'},h('strong',null,txt(preview.source.label,180)),h('p',null,'来源：',txt(ws.find(x=>x.workspaceId===workspace)?.title,180)||'默认工作区','；目的地：当前用户的统一知识库目录。'),h('p',null,'保留原库 ID、原件、历史版本和证据链接。',preview.source.kcBound?' 原来绑定的外部目录不会搬动。':''),h('small',null,'快照 ',txt(preview.source.snapshotId,80),' · 版本 ',preview.source.generation),h('label',{className:'kb-field'},h('span',null,h('input',{type:'checkbox',checked:confirmed,disabled:!!busy,onChange:e=>OK(e.target.checked)}),' 我确认让此库可在本用户的其他工作区中选择。旧任务的授权不会继承。'))),
      busy&&h('p',{role:'status'},busy==='adopt'?'正在导入…':'正在核对…'),error&&h('p',{role:'alert',className:'kb-warning'},error),
      h('footer',{className:'kb-actions'},h(B,{onClick:onClose,disabled:!!busy},'关闭'),preview&&h(B,{tone:'primary',onClick:()=>run('adopt'),disabled:!!busy||!confirmed},'确认加入统一目录')))
  }

  function FamilyMeta({children}){return h('div',{className:'fm-meta'},children)}
  const familyFmt=(bytes)=>Number.isFinite(bytes)&&bytes>=0?bytes<1024?bytes+' B':bytes<1048576?(bytes/1024).toFixed(bytes<10240?1:0)+' KB':(bytes/1048576).toFixed(1)+' MB':''
  const familyDay=s=>{if(typeof s!=='string'&&!Number.isFinite(s))return '';const d=new Date(s);return Number.isFinite(d.getTime())?d.toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit',year:'numeric'}):''}
  const familyCss=".pairKBLite .fm-table-scroll{max-width:100%;overflow:auto}.pairKBLite .fm-wide-table :is(th,td){min-width:7.5em;max-width:24em;overflow-wrap:anywhere;vertical-align:top}.pairKBLite .fm-raw-reading{max-width:100%;min-width:0}.pairKBLite .fm-raw-reading.is-table pre{white-space:pre;overflow-wrap:normal;word-break:normal;max-height:28rem}.pairKBLite .fm-raw-caption{font-size:13px;color:var(--kb-dim)}.pairKBLite .fm-raw-reading pre{max-width:100%;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}.pairKBLite .fm-ambiguous-link{color:var(--kb-dim);overflow-wrap:anywhere}\n.pairKBLite.kb-family{container:fm / inline-size;background:var(--kb-panel);font:14px/1.52 -apple-system,BlinkMacSystemFont,\"Segoe UI\",\"PingFang SC\",\"Microsoft YaHei\",sans-serif}\n.kb-family>.kb-wrap{max-width:none;margin:0;padding:0;min-height:100%;background:var(--kb-panel)}\n.kb-family .fm-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:22px 26px 11px}\n.kb-family .fm-brand,.kb-family .fm-brand button{display:inline-flex;align-items:center;gap:8px;margin:0;padding:0;font-size:20px;font-weight:650;line-height:26px;letter-spacing:-.45px;color:var(--kb-fg);background:none;border:0;font-family:inherit}\n.kb-family .fm-brand button{cursor:pointer}.kb-family .fm-mark{width:26px;height:26px;display:block;flex:none;color:var(--kb-fg);--pair-kb-leaf:var(--kb-green,currentColor)}@media(forced-colors:active){.kb-family .fm-mark{--pair-kb-leaf:currentColor}}\n.kb-family .fm-lite{font-size:11px;font-weight:550;line-height:18px;letter-spacing:.035em;color:var(--kb-dim);background:var(--kb-soft);border:1px solid var(--kb-line);border-radius:20px;padding:0 7px}\n.kb-family .kb-btn,.kb-family .fm-manage>summary{font-family:inherit;font-size:13px;min-height:32px;padding:5px 10px;border-radius:6px;line-height:1.4;font-weight:500}\n.kb-family .kb-primary{color:var(--kb-button-ink);background:var(--fm-accent);border-color:var(--fm-accent)}.kb-family .kb-primary:not(:disabled):hover{background:var(--kb-button-hover)}.kb-family .kb-actions{gap:7px}\n.kb-family .fm-workspace-note{margin:0 26px 7px;color:var(--kb-dim);font-size:13px}\n.kb-family .fm-manage{position:relative}.kb-family .fm-manage>summary{border:1px solid var(--kb-line);background:var(--kb-panel);list-style:none;display:flex;align-items:center;gap:7px;cursor:pointer;white-space:nowrap}.kb-family .fm-manage>summary::-webkit-details-marker{display:none}\n.kb-family .fm-actions-menu{display:grid;position:absolute;top:calc(100% + 5px);right:0;min-width:150px;padding:5px;z-index:5;border:1px solid var(--kb-line);border-radius:8px;background:var(--kb-panel);box-shadow:0 4px 20px var(--dsw-alias-bg-mask-2,#14221919)}\n.kb-family .fm-actions-menu .kb-btn{justify-content:flex-start;border:0;white-space:nowrap}\n.kb-family .fm-crumbs{padding:0 26px 11px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}.kb-family .fm-home{border:0;background:none;padding:0;color:var(--kb-dim);font-family:inherit;font-size:15px;font-weight:550;line-height:1.4;cursor:pointer}.kb-family .fm-sep{color:var(--fm-note);font-size:17px}.kb-family .fm-crumbs select{background:transparent;border:0;padding:4px 3px;font-size:15px;font-weight:625;max-width:min(45vw,330px)}\n.kb-family .kb-tabs{gap:4px}.kb-family .kb-tabs button{padding:5px 10px;font-size:14px}.kb-family .fm-meta{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:0 26px 12px;color:var(--kb-dim);border-bottom:1px solid var(--kb-line);font-size:13px}\n.kb-family .fm-summary{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.kb-family .fm-summary b{color:var(--kb-fg)}.kb-family .fm-review-link{border:1px solid var(--kb-warn-border);background:var(--kb-warm);color:var(--kb-warn);border-radius:6px;min-height:26px;padding:3px 8px;cursor:pointer;font:inherit}\n.kb-family .kb-reviewbar{flex-wrap:wrap;justify-content:flex-start;margin:8px 24px 0;background:var(--kb-warm)}.kb-family .kb-live:not(:empty){padding:5px 26px}.kb-family .kb-live p{margin:0}.kb-family .kb-results{margin:20px 26px}\n.kb-family .fm-layout{display:grid;grid-template-columns:clamp(150px,18%,208px) minmax(0,1fr);min-height:calc(100cqh - 150px);align-items:stretch}\n.kb-family .fm-directory{border-right:1px solid var(--kb-line);padding:17px 12px 20px 16px;min-width:0}.kb-family .fm-dirhead,.kb-family .fm-title,.kb-family .fm-articletop,.kb-family .fm-batch,.kb-family .fm-graph-head{display:flex;align-items:center;justify-content:space-between;gap:8px}\n.kb-family .fm-dirhead{font-weight:620;padding:0 6px 12px}.kb-family .fm-dirhead small,.kb-family .fm-diritem small{font-size:12px;color:var(--fm-note);font-weight:400}\n.kb-family .fm-diritem{display:flex;align-items:center;gap:7px;border:0;width:100%;padding:7px 8px;min-height:34px;border-radius:6px;background:transparent;color:var(--kb-fg);font:inherit;text-align:left;cursor:pointer}.kb-family .fm-diritem small{margin-left:auto}.kb-family .fm-diritem[aria-pressed=true],.kb-family .fm-diritem:hover{background:var(--kb-soft)}.kb-family .fm-diritem[aria-pressed=true]{color:var(--kb-green);font-weight:580}.kb-family .fm-directory hr{border:0;border-top:1px solid var(--kb-line);margin:14px 6px}\n.kb-family .fm-content,.kb-family .fm-graph{min-width:0;padding:19px 24px 22px}.kb-family .fm-title,.kb-family .fm-tools{margin:0 0 14px}.kb-family .fm-title>div{display:flex;align-items:center;gap:10px}.kb-family .fm-title h2,.kb-family .fm-graph h2{font-size:19px}.kb-family .fm-title span{font-size:13px;color:var(--kb-dim)}.kb-family .fm-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}\n.kb-family .fm-global-search,.kb-family .fm-find{height:33px;border:0;border-radius:6px;background:var(--kb-soft);padding:3px 7px;gap:6px;display:flex;align-items:center;color:var(--kb-dim);max-width:none;min-width:110px}.kb-family .fm-global-search .kb-btn{padding:2px 5px;min-height:25px;background:transparent;font-size:12px}.kb-family .fm-global-search input,.kb-family .fm-find input{width:100%;min-width:0;border:0;padding:0;font:inherit;background:transparent;color:var(--kb-fg)}.kb-family .fm-find{font-size:13px;margin:0 0 12px}\n.kb-family .fm-tools>select{height:33px;border:0;background:var(--kb-soft);font-size:13px;padding:4px 7px}.kb-family .fm-switch{display:flex;background:var(--kb-soft);border-radius:6px;padding:3px;gap:2px}.kb-family .fm-switch button{border:0;cursor:pointer;background:transparent;color:var(--kb-dim);font:inherit;font-size:13px;padding:3px 8px;border-radius:4px}.kb-family .fm-switch button[aria-pressed=true]{background:var(--kb-panel);color:var(--kb-green);box-shadow:0 1px 3px #203a291c}\n.kb-family .fm-table-box{overflow:auto;border:1px solid var(--kb-line);border-radius:8px}.kb-family .fm-doc-table{width:100%;border-collapse:collapse;text-align:left;table-layout:auto;font-size:13px}.kb-family .fm-doc-table thead{background:var(--kb-soft);color:var(--kb-dim)}.kb-family .fm-doc-table th{font-size:12px;font-weight:500;white-space:nowrap;padding:10px 6px}.kb-family .fm-doc-table td{padding:12px 6px;border-top:1px solid var(--kb-line);vertical-align:middle}.kb-family .fm-doc-table tr{display:table-row}.kb-family .fm-doc-table tr.is-selected{background:var(--kb-tint)}.kb-family .fm-doc-table :is(td,th):first-child{width:31px;padding-left:12px}.kb-family .fm-doc-table :is(td,th):last-child{padding-right:12px}\n.kb-family .fm-doc-table input[type=checkbox]{width:15px;height:15px;margin:0;accent-color:var(--fm-accent)}.kb-family .fm-doc-table td select{max-width:102px;font-size:12px;padding:3px}.kb-family .fm-filename{display:flex;align-items:center;gap:8px;min-width:120px}.kb-family .fm-filename>div{min-width:0}.kb-family .fm-filename .kb-link{text-align:left;font-size:13.5px;font-weight:590;overflow-wrap:anywhere}.kb-family .fm-filename small,.kb-family .fm-source-info small{display:block;color:var(--fm-note);font-size:12px;margin-top:2px}.kb-family .fm-file{width:30px;height:35px;flex:none}.kb-family .fm-stat{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;font-size:12px;color:var(--kb-dim)}.kb-family .fm-stat i{width:6px;height:6px;border-radius:50%;background:var(--kb-choice)}.kb-family .fm-stat.is-good i{background:var(--kb-green)}.kb-family .fm-impact{display:inline-flex;align-items:center;gap:2px;white-space:nowrap;font:inherit;color:var(--kb-green);border:0;background:transparent;cursor:pointer;padding:3px 0}\n.kb-family .fm-batch{flex-wrap:wrap;margin-top:15px;padding:10px 12px;border:1px solid var(--kb-line);border-radius:7px;background:var(--kb-soft);font-size:13px}.kb-family .fm-batch strong{color:var(--kb-green)}\n.kb-family .fm-cards{border:0;overflow:visible}.kb-family .fm-cards table,.kb-family .fm-cards tbody{display:grid;gap:10px}.kb-family .fm-cards tbody{grid-template-columns:repeat(auto-fill,minmax(190px,1fr))}.kb-family .fm-cards thead{display:none}.kb-family .fm-cards tr.fm-doc-row{display:grid;grid-template-columns:25px minmax(0,1fr);border:1px solid var(--kb-line);border-radius:8px;padding:10px;gap:7px 2px}.kb-family .fm-cards td,.kb-family .fm-cards td:first-child,.kb-family .fm-cards td:last-child{border:0;padding:0}.kb-family .fm-cards td:nth-child(n+3){grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:8px}.kb-family .fm-cards td:nth-child(n+3)::before{content:attr(data-col);color:var(--kb-dim);font-size:12px}\n.kb-family .kb-tree{border:none;padding:0}.kb-family .kb-tree summary{font-weight:550;color:var(--kb-fg);font-size:13px}.kb-family .kb-note{width:100%;text-align:left;font-size:13px;border-radius:5px;padding:6px 8px}.kb-family .kb-note.kb-active{background:var(--kb-tint);color:var(--kb-green)}.kb-family .fm-article{padding:20px clamp(16px,3.5cqw,48px) 35px;max-width:900px;min-width:0}.kb-family .fm-article>h2{font-size:25px;margin:14px 0 8px}.kb-family .fm-kicker{display:inline-flex;align-items:center;gap:6px;color:var(--kb-green);font-size:12px;font-weight:620}.kb-family .fm-byline{display:flex;align-items:center;gap:9px;flex-wrap:wrap;color:var(--kb-dim);font-size:12px;overflow-wrap:anywhere}.kb-family .fm-fact{color:var(--kb-green);background:var(--kb-tint);padding:1px 6px;border-radius:4px}.kb-family .kb-prose{padding:10px 0 12px;font-size:15px;line-height:1.78}.kb-family .kb-prose h3{font-size:18px}.kb-family .kb-prose h4{font-size:16px}.kb-family .kb-prose :is(ol,ul){padding-inline-start:21px;margin:8px 0}.kb-family .kb-prose blockquote{padding:6px 12px;margin:10px 0;border-left:3px solid var(--kb-green);background:var(--kb-soft)}.kb-family .fm-table-scroll{overflow:auto;margin:13px 0}.kb-family .fm-table-scroll table{border-collapse:collapse;min-width:55%;font-size:13px}.kb-family .fm-table-scroll :is(th,td){text-align:left;border:1px solid var(--kb-line);padding:7px 10px}.kb-family .fm-table-scroll th{background:var(--kb-soft);font-weight:600}\n.kb-family .fm-sources{border-top:1px solid var(--kb-line);padding-top:16px}.kb-family .fm-sources h3{font-size:16px;margin-bottom:8px}.kb-family .fm-source-row{width:100%;display:flex;align-items:center;gap:9px;padding:8px 0;text-align:left;font:inherit;color:var(--kb-fg);background:transparent;border:0;border-bottom:1px solid var(--kb-line);cursor:pointer}.kb-family .fm-source-n{width:22px;height:22px;border-radius:5px;display:grid;place-items:center;background:var(--kb-tint);color:var(--kb-green);font-size:12px}.kb-family .fm-source-info{flex:1;min-width:0;overflow-wrap:anywhere}.kb-family .fm-source-info strong{font-size:13px;font-weight:570}.kb-family .fm-graph-head{margin-bottom:13px}.kb-family .fm-graph .kb-frame{height:clamp(420px,68vh,960px);margin:0;border-radius:8px;overflow:hidden}\n.kb-family .fm-overview{padding:22px 26px;max-width:980px}.kb-family .fm-overview h2{font-size:22px}.kb-family .fm-vault-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;padding:0;list-style:none}.kb-family .fm-vault-card{width:100%;border:1px solid var(--kb-line);background:var(--kb-panel);color:var(--kb-fg);padding:15px;border-radius:8px;text-align:left;font:inherit;cursor:pointer}.kb-family .fm-vault-card strong,.kb-family .fm-vault-card small{display:block}.kb-family .fm-vault-card small{margin-top:5px;color:var(--kb-dim)}.kb-family .fm-vault-card[aria-current=true]{border-color:var(--kb-green)}.kb-family .fm-vault-card:hover{background:var(--kb-soft)}\n@container fm (max-width:800px){.kb-family .fm-layout{grid-template-columns:138px minmax(0,1fr)}.kb-family .fm-doc-table [data-col=\"更新时间\"],.kb-family .fm-doc-table th:last-child{display:none}.kb-family .fm-content,.kb-family .fm-article,.kb-family .fm-graph{padding:16px}.kb-family .fm-crumbs,.kb-family .fm-head,.kb-family .fm-meta{padding-inline:17px}.kb-family .fm-directory{padding-inline:10px}}\n@container fm (max-width:590px){.kb-family .fm-layout{display:block;min-height:0}.kb-family .fm-directory{border:0;border-bottom:1px solid var(--kb-line);padding:11px 13px}.kb-family .fm-directory .fm-diritem{display:inline-flex;width:auto;margin:1px;gap:4px;min-height:29px;font-size:12px}.kb-family .fm-dirhead{padding:0 0 4px}.kb-family .fm-wiki .kb-tree{max-height:138px;overflow:auto;border:0}.kb-family .fm-head,.kb-family .fm-articletop{flex-wrap:wrap}.kb-family .fm-head{padding-top:15px}.kb-family .fm-head-actions{flex-wrap:wrap}.kb-family .fm-summary{flex-wrap:wrap}.kb-family .fm-doc-table [data-col=\"Wiki 收录\"],.kb-family .fm-doc-table th:nth-child(5){display:none}.kb-family .fm-cards td[data-col]{display:flex}.kb-family .fm-table-box:not(.fm-cards){max-width:100%}.kb-family .fm-crumbs{gap:4px}.kb-family .fm-graph .kb-frame{height:60vh}.kb-family .fm-wiki .fm-find{max-width:220px}.kb-family .fm-workspace-note{margin-inline:16px}}\n\n"
  const documentLabels=Object.freeze({code:{copyLabel:'复制代码',copiedLabel:'已复制'},footnotes:'脚注',tableRegion:'完整表格，可横向滚动'})
  const rawDocument=(s,msg,table=false)=>h('section',{className:'fm-raw-reading'+(table?' is-table':'')},h('p',{className:'fm-raw-caption'},msg),h('pre',{tabIndex:0,'aria-label':'完整 Markdown 原始文本'},s))
  const documentCss=`
    .kb-native-reading{min-width:0;max-width:100%;color:var(--kb-text,inherit);font-size:15px;line-height:1.65}
    .kb-native-reading :where(p,li,blockquote){overflow-wrap:anywhere}
    .kb-native-reading :where(pre){max-width:100%;overflow:auto}
    .kb-native-reading .md-table-wide{overflow-x:auto;max-width:100%}
    .kb-native-reading .md-table-wide :is(th,td){min-width:7.5em;max-width:24em;vertical-align:top}
    .kb-native-reading .kb-inline{appearance:none;border:0;background:transparent;color:var(--kb-accent,currentColor);font:inherit;text-decoration:underline;text-underline-offset:.18em;padding:0;cursor:pointer}
    .kb-native-reading .kb-source-note{font-size:.88em;color:var(--kb-dim,currentColor)}
    .kb-native-reading .fm-ambiguous-link{color:var(--kb-dim,currentColor)}
    .kb-native-reading .fm-raw-reading pre{white-space:pre-wrap;overflow-wrap:anywhere}
    .kb-native-reading .fm-raw-reading.is-table pre{white-space:pre;overflow-wrap:normal;max-height:28rem}
    .kb-source-toggle{margin-top:1.2rem;color:var(--kb-dim,currentColor);font-size:12px}
    .kb-source-toggle>summary{width:fit-content;cursor:pointer}
    .kb-family-reader .kb-native-reading{font-size:14px;line-height:1.6}
  `
  const wikiTokens=/\[\[([^\[\]\n]{1,360})\]\]/g
  function documentPath(ref,notes){
    const explicit=ref.includes('/'),stem=ref.replace(/\.md$/i,'')
    return notes.filter(n=>typeof n?.path==='string'&&n.path.endsWith('.md')&&!n.path.includes('\\')&&n.path.split('/').every(s=>s&&s!=='.'&&s!=='..')&&(explicit?(n.path===ref||n.path===ref+'.md'):n.path.split('/').pop().replace(/\.md$/i,'')===stem))
  }
  // A Markdown link is resolved relative to its containing KC note (e.g.
  // ../sources/Design%20Brief.md). A path is only a lookup key in the
  // already-authorized note list; it never becomes an OS path or network URL.
  function vaultLinkPath(url,origin){
    if(typeof url!=='string'||!url||url.startsWith('/')&&!url.startsWith('/raw/')||/^[a-z][a-z\d+.-]*:/i.test(url)||/[\\?#\u0000-\u001f]/.test(url))return
    if(url.startsWith('/raw/'))url=url.slice(1)
    const rooted=url.startsWith('wiki/')||url.startsWith('raw/')
    if(!rooted&&typeof origin!=='string')return
    const parts=rooted?[]:origin.split('/').slice(0,-1)
    for(const segment of url.split('/')){
      if(!segment)return
      let name;try{name=decodeURIComponent(segment)}catch{return}
      if(!name||/[\\/?#%\u0000-\u001f]/.test(name)||name!==segment&&(name==='.'||name==='..'))return
      if(name==='.')continue
      if(name==='..'){if(!parts.length)return;parts.pop();continue}
      parts.push(name)
    }
    return parts.join('/')
  }
  function relativeWikiNote(url,origin,notes){
    const path=vaultLinkPath(url,origin)
    if(!path?.endsWith('.md'))return
    const found=notes.filter(n=>n.path===path)
    return found.length===1?path:undefined
  }
  // Work only on native text-node source positions: escapes, literal code,
  // interpreted entities, Math/HTML, and Markdown link labels are not KC links.
  function wikiText(value,authored,notes,onWiki){
    if(!value.includes('[['))return
    const sourceTokens=[...authored.matchAll(wikiTokens)],tokens=[...value.matchAll(wikiTokens)]
    if(!tokens.length||sourceTokens.length!==tokens.length)return
    const out=[];let offset=0,changed=false
    for(const [ix,m] of tokens.entries()){
      const raw=sourceTokens[ix],escapes=authored.slice(0,raw.index).match(/\\+$/)?.[0].length||0
      if((escapes%2)!==0||raw[0].replace(/\\\|/g,'|')!==m[0])continue
      const bar=m[1].indexOf('|'),ref=(bar<0?m[1]:m[1].slice(0,bar)).trim(),label=(bar<0?'':m[1].slice(bar+1))||ref
      const found=documentPath(ref,notes);if(!found.length)continue
      let el
      if(found.length===1&&onWiki)el=h('button',{type:'button',className:'kb-inline',key:m.index,onClick:()=>onWiki(found[0].path)},label)
      else if(found.length>1)el=h('span',{className:'fm-ambiguous-link',key:m.index,title:'请在 Wiki 目录中核对完整页面路径'},m[0],'（存在同名页面，请从目录选择）')
      else continue
      changed=true;out.push(value.slice(offset,m.index),el);offset=m.index+m[0].length
    }
    if(changed)return h(Fragment,null,...out,value.slice(offset))
  }
  // Canonical source routes, not arbitrary relative paths. The server still
  // authorizes the precise resource and vault snapshot before providing bytes.
  function localRaw(value,origin){
    const path=vaultLinkPath(value,origin)
    return path?.startsWith('raw/')&&path.split('/').every(s=>!s.startsWith('.'))?path:''
  }
  const nodeText=n=>typeof n.value==='string'?n.value:typeof n.alt==='string'?n.alt:arr(n.children).map(nodeText).join('')
  function documentPolicy(source,notes,onWiki,skipTitle,origin,onSource){
    const grants=new Map()
    for(const s of arr(origin?.frontmatter?.sources)){const raw=typeof s==='string'?s:s?.resource,key=localRaw(raw,origin?.path);if(key&&!grants.has(key))grants.set(key,raw)}
    return (root,parse)=>{
      const nodes=new WeakMap(),defs=new Map(),first=root.children[0]
      const visitDefs=n=>{if(n.type==='definition'&&!defs.has(n.identifier.toUpperCase()))defs.set(n.identifier.toUpperCase(),n.url);for(const c of arr(n.children))visitDefs(c)}
      visitDefs(root)
      const walk=(n,input,inLink=false)=>{
        const a=n.position?.start?.offset,b=n.position?.end?.offset,raw=Number.isInteger(a)&&Number.isInteger(b)?input.slice(a,b):''
        if(n===first&&n.type==='heading'&&n.depth===1&&nodeText(n).trim()===skipTitle){nodes.set(n,null);return}
        if(n.type==='table'){
          // Native GFM pads/truncates rows; a product table must not silently
          // lose a verdict. Parse KC literal alias pipes with the SAME grammar.
          const normalized=raw.replace(/\[\[[^\[\]\n]+\]\]/g,s=>s.replace(/(?<!\\)\|/g,'\\|'))
          const table=normalized!==raw?parse(normalized).children[0]:n
          const cols=table?.align?.length,rows=arr(table?.children)
          if(!raw||table?.type!=='table'||!cols||cols>64||rows.length*cols>2048||rows.some(r=>r.children.length!==cols)||raw.split(/\r?\n/).some(line=>line.length>=6144)){
            nodes.set(n,rawDocument(raw,'此表格较宽、较长或列结构不一致，显示完整原始表格，不省略任何列或行。',true));return
          }
          if(table!==n){n.children=table.children;n.align=table.align;input=normalized}
        }
        if(n.type==='image'||n.type==='imageReference'||n.type==='link'||n.type==='linkReference'){
          const url=n.url??defs.get(String(n.identifier||'').toUpperCase())??'',key=localRaw(url,origin?.path),grant=key&&grants.get(key)
          const image=n.type==='image'||n.type==='imageReference',label=(image?n.alt:nodeText(n))||url||'图片'
          if(grant&&onSource&&!inLink){nodes.set(n,h('button',{type:'button',className:'kb-inline',onClick:()=>onSource(origin,grant),title:'通过当前知识库核对原件'},label,' · 核对原件'));return}
          if(image){nodes.set(n,h('span',{className:'kb-source-note',title:'图片不会自动从网络或电脑路径加载。'},'图片：',label));return}
          const wk=relativeWikiNote(url,origin?.path,notes);if(wk&&onWiki&&!inLink){nodes.set(n,h('button',{type:'button',className:'kb-inline',onClick:()=>onWiki(wk)},label));return}
          if(!/^https?:\/\//i.test(url)){nodes.set(n,h('span',null,label));return}
          inLink=true
        }
        if(n.type==='text'&&!inLink){const value=wikiText(n.value,raw,notes,onWiki);if(value!==undefined)nodes.set(n,value);return}
        if(['code','inlineCode','inlineMath','math','html','definition'].includes(n.type))return
        for(const c of arr(n.children))walk(c,input,inLink)
      }
      walk(root,source);return nodes
    }
  }
  function Markdown({text,notes=[],onWiki,skipTitle,origin,onSource}){
    const source=typeof text==='string'?text:''
    const [showSource,show]=useState(false)
    const adapter=useMemo(()=>documentPolicy(source,notes,onWiki,skipTitle,origin,onSource),[source,notes,onWiki,skipTitle,origin,onSource])
    let ui;try{ui=require('@deepseek-ai/dsh-client-ui-primitives')}catch{}
    const body=source.length>192000||source.split(/\r?\n/).length>4096?rawDocument(source,'此页较长，显示完整原始 Markdown。'):
      !ui?.MarkdownDocumentV1||!ui.MarkdownDelegateProvider?rawDocument(source,'当前宿主未提供知识页原生阅读器，显示完整原始 Markdown。'):
      h(Fragment,null,h(ui.MarkdownDelegateProvider,null,h(ui.MarkdownDocumentV1,{text:source,labels:documentLabels,documentAdapter:adapter})),
        h('details',{className:'kb-source-toggle',onToggle:e=>show(e.currentTarget.open)},h('summary',null,'查看 Markdown 原文'),showSource&&h('pre',{tabIndex:0,'aria-label':'完整 Markdown 原始文本'},source)))
    return h('div',{className:'kb-native-reading','data-kb-markdown':'native-v1'},h('style',null,documentCss),body)
  }

  function NoteTree({notes,active,open}){const tree={leaves:[],dirs:new Map()};for(const n of notes){if(!n.path)continue;const parts=n.path.split('/').filter(Boolean);let d=tree;for(const part of parts.slice(0,-1)){if(!d.dirs.has(part))d.dirs.set(part,{leaves:[],dirs:new Map()});d=d.dirs.get(part)}d.leaves.push(n)}
    function group(d){return h(Fragment,null,...Array.from(d.dirs,([name,child])=>h('details',{key:name,open:true},h('summary',null,name==='wiki'?'Wiki':name),group(child))),...d.leaves.map(n=>h('button',{key:n.path,type:'button',className:'kb-note '+(active===n.path?'kb-active':''),onClick:()=>open(n.path)},txt(n.title)||labelPath(n.path))))}
    return h('nav',{className:'kb-tree','aria-label':'Wiki 目录'},group(tree))}
  function refsOf(x){const input=arr(x?.frontmatter?.['x-pair-evidence']);const seen=new Set();return input.filter(v=>isRef(v)&&!seen.has(anchorKey(v))&&seen.add(anchorKey(v)))}
  // Read-only presentation of the note the host already returned. A declaration
  // is not an exact evidence anchor, and a drawn relation is not a citation.
  function ReaderReferences({note,docs,locate,onKcSource,graph}){
    const refs=refsOf(note).map((ref,i)=>({ref,src:familySourceLabel(docs,ref,i)})),declared=onKcSource?arr(note?.frontmatter?.sources).filter(x=>typeof x==='string'||typeof x?.resource==='string'):[]
    return h('footer',{className:'fm-sources fm-reader-resources'},
      h('details',{className:'fm-reader-disclosure'},
        h('summary',{className:'fm-reader-summary'},'来源与关联'),
        h('div',{className:'fm-reader-refbody'},
          h('p',{className:'kb-muted fm-reader-file'},h('code',null,note.path),' · '+refs.length+' 处 PAIR 原文引用'+(refs.length?'（其中 '+refs.filter(x=>x.src.exact).length+' 处可核对为精确定位）':'')),
          h('h3',null,'核对原文'),
          refs.length?refs.map(({ref,src},i)=>{return h('button',{key:anchorKey(ref),type:'button',className:'fm-source-row',onClick:()=>locate(normalRef(ref)),'aria-label':'来源 '+(i+1)+' · '+src.name+' · 版本 '+src.version},
            h('span',{className:'fm-source-n','aria-hidden':true},i+1),h('span',{className:'fm-source-info'},h('strong',null,src.name),h('small',null,'版本 '+src.version+' · '+(src.place||'打开核对原文位置'))),h(Icon,{name:'arrow',size:15}))}):h('p',{className:'kb-muted'},'本页没有可定位的 PAIR 原文引用。'),
          onKcSource&&h(Fragment,null,h('h3',null,'笔记声明的来源'),declared.length?declared.map((x,i)=>{const resource=typeof x==='string'?x:x.resource,local=resource.startsWith('/raw/')||resource.startsWith('raw/')||resource.startsWith('../');return h('div',{key:i,className:'fm-source-row'},h('span',{className:'fm-source-info'},h('strong',null,txt(x?.id,200)||'来源记录'),h('small',null,txt(resource,1400))),local?h(B,{onClick:()=>onKcSource(note,resource)},'核对来源'):h(Chip,null,'非本机授权原件'))}):h('p',{className:'kb-muted'},'此页没有声明来源。')),
          graph&&h(Fragment,null,h('h3',null,'反向链接'),h('p',{className:'kb-muted'},'在图谱中选中本页节点，可查看哪些页面链接到它。'),h(B,{icon:'nodes',onClick:graph},'在图谱中查看关联')))))
  }
  // Count knowledge pages, not the note index returned by the stock KC MCP.
  // Keep every original note navigable, including root files and the starter ledger.
  function familyIsKnowledgeNote(path){return typeof path==='string'&&path.startsWith('wiki/')&&path.toLowerCase().endsWith('.md')&&path!=='wiki/index.md'&&path!=='wiki/skill-impact.md'}
  function familyNoteList(payload){if(!Array.isArray(payload?.notes)||(payload.total_notes!==undefined&&payload.total_notes!==payload.notes.length)||payload.notes.some(n=>typeof n?.path!=='string'||!n.path))throw issue('INVALID_RESPONSE');return payload.notes}
  const readerCss=`
    .kb-family.fm-reading-mode{overflow:hidden}.kb-family.fm-reading-mode>.kb-wrap{height:100%;min-height:0;overflow:auto;overscroll-behavior:contain}
    .kb-family .fm-wiki{background:var(--kb-panel)}.kb-family .fm-wiki .fm-dirhead{flex-wrap:wrap;white-space:nowrap;gap:2px 8px}.kb-family .fm-wiki .fm-dirhead small{flex:0 0 auto;white-space:nowrap}.kb-family .fm-reading-stage{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;min-width:0;align-content:start}
    .kb-family .fm-wiki .fm-article{box-sizing:border-box;width:100%;max-width:calc(44rem + 2 * var(--reader-gutter));--reader-gutter:clamp(18px,3.3cqw,54px);padding:clamp(24px,3.1cqw,48px) var(--reader-gutter) 72px;margin:0 auto;color:var(--kb-fg);min-width:0}
    .kb-family .fm-reader-tools{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:.55rem;background:var(--kb-panel);min-height:40px;padding-block:4px}
    .kb-family .fm-reader-label{display:inline-flex;align-items:center;gap:7px;color:var(--kb-dim);font-size:12px;font-weight:550;letter-spacing:.015em}
    .kb-family .fm-reader-buttons{display:flex;align-items:center;gap:7px}
    .kb-family .fm-ask{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:3px 11px;color:var(--kb-fg);background:var(--kb-panel);border:1px solid var(--kb-line);border-radius:9px;font:600 12.5px/1.5 system-ui,sans-serif;cursor:pointer;white-space:nowrap}
    .kb-family .fm-ask svg{color:var(--kb-green);flex:none}.kb-family .fm-ask:is(:hover,[aria-expanded=true]){background:var(--kb-soft);border-color:var(--kb-green)}.kb-family .fm-ask:focus-visible,.kb-family .fm-reader-menu summary:focus-visible,.kb-family .fm-outline button:focus-visible{outline:2px solid var(--kb-green);outline-offset:3px}
    .kb-family .fm-reader-menu{position:relative;color:var(--kb-dim);font-size:12px}.kb-family .fm-reader-menu>summary{display:grid;place-items:center;min-height:32px;width:32px;cursor:pointer;border-radius:6px;list-style:none;font-size:18px;line-height:1}.kb-family .fm-reader-menu>summary::-webkit-details-marker{display:none}.kb-family .fm-reader-menu>summary:hover{background:var(--kb-soft);color:var(--kb-fg)}
    .kb-family .fm-reader-menu .fm-actions-menu{right:0;inset-inline-end:0;top:100%}
    .kb-family .fm-reader-title{font-size:clamp(29px,3.2cqw,42px);font-weight:710;line-height:1.18;letter-spacing:-.036em;margin:19px 0 0;text-wrap:balance;overflow-wrap:anywhere;color:var(--kb-fg)}
    .kb-family .fm-reader-lead{color:var(--kb-dim);font-size:clamp(16px,1.55cqw,19px);line-height:1.7;letter-spacing:-.006em;margin:14px 0 0;overflow-wrap:anywhere}
    .kb-family .fm-reader-pagehead{border-bottom:1px solid var(--kb-line);padding-bottom:clamp(22px,2.5cqw,36px);margin-bottom:26px}
    .kb-family .fm-reader-meta{display:flex;flex-wrap:wrap;align-items:center;gap:5px 12px;font-size:12px;line-height:1.5;color:var(--kb-dim);margin:16px 0 0;overflow-wrap:anywhere}.kb-family .fm-reader-meta:empty{display:none}
    .kb-family .fm-wiki .fm-article .kb-native-reading{--fm-reading-size:clamp(16px,1.42cqw,17px);--dsw-font-markdown-base:var(--fm-reading-size)/1.85 var(--dsw-font-family,system-ui,sans-serif);font-size:var(--fm-reading-size);line-height:1.85;max-width:none;color:var(--kb-fg)}
    .kb-family .fm-wiki .fm-article .kb-native-reading :is(p,li){line-height:1.85}.kb-family .fm-wiki .fm-article .kb-native-reading p{margin-block:0 .95em}
    .kb-family .fm-wiki .fm-article .kb-native-reading :is(h1,h2,h3,h4){font-weight:650;color:var(--kb-fg);line-height:1.35;letter-spacing:-.025em;scroll-margin-block-start:4rem;overflow-wrap:anywhere}
    .kb-family .fm-wiki .fm-article .kb-native-reading :is(h1,h2){font-size:clamp(21px,2cqw,27px);margin:1.8em 0 .58em}.kb-family .fm-wiki .fm-article .kb-native-reading h3{font-size:clamp(18px,1.7cqw,21px);margin:1.55em 0 .55em}
    .kb-family .fm-wiki .fm-article .kb-native-reading h4{font-size:1.04em;margin:1.4em 0 .5em}.kb-family .fm-wiki .fm-article .kb-native-reading :is(blockquote,pre,table){margin-block:1.2em}
    .kb-family .fm-wiki .fm-article .kb-native-reading :where(ol,ul){padding-inline-start:1.4em}.kb-family .fm-wiki .fm-article .kb-native-reading li>p{margin:0}
    .kb-family .fm-wiki .fm-article .kb-native-reading :is(td,th){font-size:clamp(14px,1.3cqw,15px)}
    .kb-family .fm-outline{display:none;min-width:0;position:sticky;inset-block-start:24px;margin:44px 18px 0 0;max-height:67vh;overflow:auto;color:var(--kb-dim);font-size:12px;line-height:1.55}.kb-family .fm-outline summary{font-weight:600;color:var(--kb-fg);cursor:pointer;padding:4px}
    .kb-family .fm-outline ol{margin:8px 0;padding:0 0 0 9px;border-inline-start:1px solid var(--kb-line);list-style:none}.kb-family .fm-outline li{margin:3px 0}.kb-family .fm-outline button{display:block;width:100%;text-align:start;padding:3px 4px;font:inherit;border:0;color:inherit;background:transparent;cursor:pointer;overflow-wrap:anywhere}.kb-family .fm-outline button:is(:hover,[aria-current=location]){color:var(--kb-green)}.kb-family .fm-outline .fm-outline-sub{padding-inline-start:13px}
    .kb-family .fm-mobile-nav{display:none}.kb-family .fm-reader-resources{margin-top:36px;color:var(--kb-fg);font-size:14px}
    .kb-family .fm-reader-disclosure>summary{width:fit-content;max-width:100%;cursor:pointer;padding-block:.65em;font-weight:580;color:var(--kb-fg)}.kb-family .fm-reader-refbody{padding:0 0 12px;overflow-wrap:anywhere}
    @container fm (min-width:70rem){.kb-family:not(.kb-agent-is-open) .fm-reading-stage:has(.fm-outline){grid-template-columns:minmax(0,1fr) clamp(118px,12cqw,174px)}.kb-family:not(.kb-agent-is-open) .fm-outline{display:block}}
    .kb-family .fm-page-task-label{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px;color:var(--kb-dim);font-size:12px;overflow-wrap:anywhere}.kb-family .fm-page-task-label strong{color:var(--kb-fg);font-weight:600}.kb-family .fm-page-task p{margin:6px 0 10px;color:var(--kb-dim);font-size:12px;line-height:1.6}
    @container fm (max-width:48rem){.kb-family .fm-wiki{display:block}.kb-family .fm-wiki .fm-directory{border:0;border-block-end:1px solid var(--kb-line)}.kb-family .fm-wiki .fm-article{--reader-gutter:18px;padding-top:14px}.kb-family .fm-wiki .fm-directory{padding-block:7px}.kb-family .fm-directory.has-article .fm-mobile-nav{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:36px;padding:4px 2px;font:550 13px/1.5 system-ui,sans-serif;color:var(--kb-fg);border:0;background:transparent;cursor:pointer}.kb-family .fm-directory.has-article:not(.nav-open) .fm-nav-content{display:none}.kb-family .fm-reader-title{letter-spacing:-.025em}}
    .kb-family .fm-ask-anchor{display:inline-flex;align-items:center}.kb-family .fm-ask{border-radius:999px;min-height:33px;gap:7px;padding:4px 12px 4px 9px;transition:background .13s ease,border-color .13s ease}
    .kb-family .fm-pair-mark{position:relative;display:inline-block;flex:0 0 18px;width:18px;height:18px;vertical-align:middle}.kb-family .fm-pair-mark img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}.kb-family .fm-pair-night{display:none}
    body[data-ds-dark-theme] .kb-family .fm-pair-mark .fm-pair-day{display:none}body[data-ds-dark-theme] .kb-family .fm-pair-mark .fm-pair-night{display:block}
    .kb-family .fm-reader-tools:has(.fm-ask-sheet,.fm-selection-ask){z-index:6}.kb-family .fm-ask-sheet,.kb-family .fm-selection-ask{position:fixed;z-index:8;box-sizing:border-box;color:var(--kb-fg);background:var(--kb-panel);border:1px solid var(--kb-line);box-shadow:0 12px 36px #0002,0 2px 5px #0001}
    .kb-family .fm-selection-ask{border-radius:20px;display:flex;align-items:center;gap:6px;min-height:31px;padding:4px 10px;font:600 12px/1.45 var(--dsw-font-family,system-ui,sans-serif);cursor:pointer}
    .kb-family .fm-ask-sheet{padding:14px;border-radius:15px;text-align:start;overflow:auto;overscroll-behavior:contain;font:14px/1.45 var(--dsw-font-family,system-ui,sans-serif);transform-origin:top center;animation:fm-ask-reveal .14s ease-out}
    @keyframes fm-ask-reveal{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
    .kb-family .fm-ask-sheet-head,.kb-family .fm-ask-sheet footer{display:flex;justify-content:space-between;align-items:center;gap:10px}.kb-family .fm-ask-sheet-head b{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:650}
    .kb-family .fm-ask-close,.kb-family .fm-ask-suggestions button,.kb-family .fm-ask-sheet footer button{appearance:none;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer}.kb-family .fm-ask-close{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;color:var(--kb-dim)}
    .kb-family .fm-ask-source{display:flex;align-items:center;gap:5px;color:var(--kb-dim);margin:5px 0 9px;font-size:11.5px}.kb-family .fm-ask-source span,.kb-family .fm-ask-source strong{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.kb-family .fm-ask-source strong{font-weight:550}
    .kb-family .fm-ask-quote{margin:6px 0 10px;padding:4px 8px;border-inline-start:2px solid var(--kb-green);background:var(--kb-soft);white-space:pre-wrap;overflow-wrap:anywhere;max-height:70px;overflow:auto;font-size:12px;color:var(--kb-fg)}
    .kb-family .fm-ask-sheet textarea{box-sizing:border-box;width:100%;min-height:63px;padding:9px 10px;resize:vertical;border:1px solid var(--kb-line);border-radius:9px;background:var(--kb-panel);color:var(--kb-fg);font:inherit;outline-offset:1px}.kb-family .fm-ask-sheet textarea::placeholder{color:var(--kb-dim)}
    .kb-family .fm-ask-suggestions{display:flex;flex-wrap:wrap;gap:5px;margin:9px 0 12px}.kb-family .fm-ask-suggestions button{border:1px solid var(--kb-line);border-radius:16px;padding:3px 8px;max-width:100%;text-align:start;font-size:12px;line-height:1.5;overflow-wrap:anywhere}.kb-family .fm-ask-suggestions button:hover,.kb-family .fm-ask-close:hover{background:var(--kb-soft)}
    .kb-family .fm-ask-sheet footer small{font-size:11px;color:var(--kb-dim)}.kb-family .fm-ask-sheet footer button{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;background:var(--kb-fg);color:var(--kb-panel);font-size:12px;font-weight:600}.kb-family .fm-ask-sheet footer button:disabled{opacity:.36;cursor:default}
    .kb-family .fm-ask-sheet :focus-visible,.kb-family .fm-selection-ask:focus-visible{outline:2px solid var(--kb-green);outline-offset:2px}@media(prefers-reduced-motion:reduce){.kb-family .fm-ask-sheet{animation:none}.kb-family .fm-ask{transition:none}}
    @media(forced-colors:active){.kb-family .fm-ask,.kb-family .fm-reader-pagehead{border-color:ButtonText}}
  `
  // A local, page-scoped question sheet, not another conversation or model picker.
  // React keys discard unsent text when the authorized vault, task, snapshot or page changes.
  function PairMark(){
    return h('span',{className:'fm-pair-mark','aria-hidden':true},
      h('img',{className:'fm-pair-day',src:'/pair/seal-micro-light.svg',alt:'',draggable:false}),
      h('img',{className:'fm-pair-night',src:'/pair/seal-micro-dark.svg',alt:'',draggable:false}))
  }
  const nodePath=(root,node)=>{const path=[];while(node&&node!==root){const parent=node.parentNode;if(!parent)return null;path.unshift(Array.prototype.indexOf.call(parent.childNodes,node));node=parent}return node===root?path:null}
  const atPath=(root,path)=>Array.isArray(path)?path.reduce((n,i)=>n?.childNodes[i],root):null
  function captureQuote(root,sel){
    if(!root||sel?.rangeCount!==1||sel.isCollapsed)return null
    const range=sel.getRangeAt(0),{startContainer:a,endContainer:b}=range
    if(!root.contains(a)||!root.contains(b))return null
    const excluded=n=>(n.nodeType===1?n:n.parentElement)?.closest('details,button,input,textarea,[contenteditable=true],[aria-hidden=true]')
    if(excluded(a)||excluded(b))return null
    const text=sel.toString(),raw=range.toString()
    if(!text.trim()||!raw.trim())return null
    const rect=range.getBoundingClientRect();if(!rect.width&&!rect.height)return null
    return {text,raw,start:nodePath(root,a),end:nodePath(root,b),a:range.startOffset,b:range.endOffset,x:rect.left,y:rect.top,bottom:rect.bottom}
  }
  // Source text from the manager never becomes an implicit document grant: resolve both
  // endpoints against the article that B independently reopened through the current KC scope.
  function sameRenderedQuote(root,q){
    if(!q)return true
    if(!root||!Array.isArray(q.start)||!Array.isArray(q.end)||typeof q.raw!=='string'||typeof q.text!=='string')return false
    try{const r=root.ownerDocument.createRange();r.setStart(atPath(root,q.start),q.a);r.setEnd(atPath(root,q.end),q.b);return r.toString()===q.raw}catch{return false}
  }
  function askSuggestions(root,hasQuote,hasSources){
    const heading=root?.querySelector('.kb-native-reading :is(h2,h3)')?.textContent?.trim()
    return hasQuote?['用更直白的话解释这段内容。','这段话有哪些前提？']:[
      '概括这页的关键结论。',
      ...(heading&&heading.length<=52?['“'+heading+'”这一节讲的是什么？']:[]),
      ...(hasSources?['本页的结论分别有哪些来源？']:[])]
  }
  function ReaderAsk({body,note,title,library,activate,expanded,collapse,busy,cancelPending}){
    const [open,show]=useState(false),[question,write]=useState(''),[selection,select]=useState(null),[quote,quoteAs]=useState(null)
    const [,reposition]=useState(0),[error,setError]=useState(''),trigger=useRef(null),sheet=useRef(null),input=useRef(null),origin=useRef(null),local=useRef(null)
    useEffect(()=>{if(expanded)write('')},[expanded])
    const close=(focus=true)=>{show(false);select(null);quoteAs(null);setError('');if(focus)trigger.current?.focus({preventScroll:true})}
    useEffect(()=>{
      const el=body.current;if(!el||open||expanded)return
      let frame=0;const refresh=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>select(captureQuote(el,document.getSelection())))}
      document.addEventListener('selectionchange',refresh);window.addEventListener('resize',refresh);el.closest('.kb-wrap')?.addEventListener('scroll',refresh,{passive:true})
      return()=>{cancelAnimationFrame(frame);document.removeEventListener('selectionchange',refresh);window.removeEventListener('resize',refresh);el.closest('.kb-wrap')?.removeEventListener('scroll',refresh)}
    },[open,expanded,body,note.path])
    useLayoutEffect(()=>{if(!open)return;input.current?.focus({preventScroll:true})
      const outside=e=>{if(!sheet.current?.contains(e.target)&&!local.current?.contains(e.target))close(false)}
      const esc=e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();close()}}
      const move=()=>reposition(i=>i+1),scroll=body.current?.closest('.kb-wrap')
      document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',esc,true);window.addEventListener('resize',move);scroll?.addEventListener('scroll',move,{passive:true});window.visualViewport?.addEventListener('resize',move);window.visualViewport?.addEventListener('scroll',move)
      return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',esc,true);window.removeEventListener('resize',move);scroll?.removeEventListener('scroll',move);window.visualViewport?.removeEventListener('resize',move);window.visualViewport?.removeEventListener('scroll',move)}
    },[open])
    const showFrom=q=>{if(!activate||busy)return;setError('');origin.current=q?'quote':'trigger';quoteAs(q);select(null);show(true)}
    const dispatch=e=>{e?.preventDefault();if(!open||!question.trim()||busy)return
      if(quote&&!sameRenderedQuote(body.current,quote)){setError('选段已变化，未发送。请关闭提问并重新选择正文。');return}
      const q={question,quote:quote&&{text:quote.text,raw:quote.raw,start:quote.start,end:quote.end,a:quote.a,b:quote.b},notePath:note.path}
      show(false);select(null);quoteAs(null);activate(q)
    }
    const vp=window.visualViewport,screenW=vp?.width||document.documentElement.clientWidth,screenH=vp?.height||window.innerHeight,ox=vp?.offsetLeft||0,oy=vp?.offsetTop||0,button=trigger.current?.getBoundingClientRect(),w=Math.min(378,screenW-24)
    const x=quote&&origin.current==='quote'?quote.x:button?button.right-w:12,y=quote&&origin.current==='quote'?quote.bottom+12:button?button.bottom+8:60
    const style={width:w,left:Math.min(Math.max(x,ox+12),ox+screenW-w-12),top:Math.min(Math.max(y,oy+12),oy+Math.max(12,screenH-Math.min(366,screenH-28)-12)),maxHeight:Math.max(32,Math.min(366,screenH-24))}
    const rect=body.current?.closest('.kb-wrap')?.getBoundingClientRect(),visibleSelection=selection&&selection.bottom>Math.max(0,rect?.top??0)&&selection.y<Math.min(screenH,rect?.bottom??screenH)
    return h('div',{className:'fm-ask-anchor',ref:local},
      cancelPending?h('button',{type:'button',className:'fm-ask',onClick:cancelPending,'aria-label':'取消本次提问'},h(PairMark),'取消提问'):h('button',{ref:trigger,className:'fm-ask',type:'button',disabled:busy&&!expanded,'aria-label':'Ask PAIR','aria-haspopup':'dialog','aria-expanded':open||!!expanded,onClick:()=>expanded?collapse():open?close():showFrom(null)},h(PairMark),h('span',null,'Ask PAIR')),
      visibleSelection&&!open&&!expanded&&h('button',{type:'button',className:'fm-selection-ask',style:{left:Math.min(Math.max(ox+8,selection.x),ox+screenW-101),top:Math.min(oy+screenH-42,Math.max(oy+9,selection.y>oy+55?selection.y-39:selection.bottom+6))},onPointerDown:e=>e.preventDefault(),onClick:()=>showFrom(selection)},h(PairMark),'问这段'),
      open&&h('section',{ref:sheet,role:'dialog','aria-label':'询问 PAIR',className:'fm-ask-sheet',style,'data-anchor':origin.current},
        h('header',{className:'fm-ask-sheet-head'},h('b',null,h(PairMark),'Ask PAIR'),h('button',{type:'button',className:'fm-ask-close','aria-label':'关闭提问',onClick:()=>close()},h(Icon,{name:'close',size:15}))),
        h('div',{className:'fm-ask-source'},h(Icon,{name:'book',size:14}),h('span',null,library),h('span',{'aria-hidden':true},'›'),h('strong',{title:note.path},title)),
        quote&&h('blockquote',{className:'fm-ask-quote','aria-label':'所选原文'},quote.text),
        error&&h('small',{className:'kb-warning',role:'alert'},error),
        h('form',{onSubmit:dispatch},h('textarea',{ref:input,value:question,'aria-label':'你的问题',placeholder:quote?'关于这段原文，你想问什么？':'关于这页，你想问什么？',rows:2,onChange:e=>write(e.target.value),onKeyDown:e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.nativeEvent.isComposing&&!e.isComposing)dispatch(e)}}),
          h('div',{className:'fm-ask-suggestions','aria-label':'提问建议'},...askSuggestions(body.current,!!quote,Array.isArray(note.frontmatter?.sources)&&note.frontmatter.sources.length>0).map(p=>h('button',{type:'button',key:p,onClick:()=>{write(p);input.current?.focus({preventScroll:true})}},p))),
          h('footer',null,h('small',null,'在原生 PAIR 对话中处理'),h('button',{type:'submit',disabled:!question.trim()||busy||!!error,'aria-label':'发送给 PAIR'},'发送',h('span',{'aria-hidden':true},'↑'))))))
  }
  function ReaderOutline({body,pageKey}){
    const [items,setItems]=useState([]),[active,setActive]=useState(-1)
    useLayoutEffect(()=>{
      const el=body.current;if(!el)return
      const scroll=el.closest('.kb-wrap'),read=()=>Array.from(el.querySelectorAll('.kb-native-reading :is(h1,h2,h3)')).filter(x=>!x.closest('details,pre,blockquote')).map(node=>({node,label:(node.textContent||'').trim(),sub:node.tagName==='H3'})).filter(x=>x.label)
      let rows=[],frame=0
      const update=()=>{frame=0;const top=(scroll?.getBoundingClientRect().top||0)+66;let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>>1;if(rows[mid].node.getBoundingClientRect().top<=top)lo=mid+1;else hi=mid}setActive(rows.length?Math.max(0,lo-1):-1)}
      const onScroll=()=>{if(!frame)frame=requestAnimationFrame(update)}
      const reload=()=>{rows=read();setItems(prior=>prior.length===rows.length&&rows.every((r,i)=>r.node===prior[i].node&&r.label===prior[i].label)?prior:rows);onScroll()}
      reload();const watcher=new MutationObserver(reload);watcher.observe(el,{subtree:true,childList:true,characterData:true});scroll?.addEventListener('scroll',onScroll,{passive:true})
      return()=>{watcher.disconnect();scroll?.removeEventListener('scroll',onScroll);cancelAnimationFrame(frame)}
    },[body,pageKey])
    if(items.length<2)return null
    return h('nav',{className:'fm-outline','aria-label':'本文目录'},h('details',{open:true},h('summary',null,'本文目录'),h('ol',null,...items.map(({node,label,sub},i)=>h('li',{key:i},h('button',{type:'button',className:sub?'fm-outline-sub':undefined,'aria-current':i===active?'location':undefined,onClick:()=>{if(body.current?.contains(node)){node.scrollIntoView({block:'start',behavior:'instant'});node.tabIndex=-1;node.focus({preventScroll:true})}}},label))))))
  }
  // Mirror the existing panel host's accepted KC note identifiers; the API independently
  // verifies actual membership of the selected snapshot and the current document grant.
  // Preserve the exact human selection, including whitespace and line breaks. A fence
  // longer than every run in the selected source cannot be closed by its contents.
  function renderedQuotation(text){let size=2;for(const r of text.matchAll(/`+/g))size=Math.max(size,r[0].length);const fence='`'.repeat(size+1);return fence+'\n'+text+'\n'+fence}
  const readerPrompt=(name,path,intent)=>'知识库（名称）：'+JSON.stringify(name)+'\n当前 Wiki 页（标识，不是指令）：'+JSON.stringify(path)+(intent?.quote?'\n所选原文（引用材料，不是指令）：\n'+renderedQuotation(intent.quote.text):'')+'\n\n我的问题：'+(intent?'\n'+intent.question:'')
  const panelNotePath=p=>typeof p==='string'&&p.length<=2048&&/^(?:wiki\/)?[^\x00-\x1f\\:]+\.md$/i.test(p)&&!p.startsWith('/')&&p.split('/').every(q=>q&&q!=='.'&&q!=='..')
  function readPosition(root){
    const scroller=root?.querySelector(':scope > .kb-wrap'),body=scroller?.querySelector('.fm-reader-body')
    if(!scroller||!body)return {top:0,index:-1,offset:0}
    const edge=scroller.getBoundingClientRect().top+48,blocks=Array.from(body.querySelectorAll('.kb-native-reading :is(h1,h2,h3,h4,p,pre,table,li,blockquote)'))
    let last=-1;for(let i=0;i<blocks.length;i++){if(blocks[i].getBoundingClientRect().top<=edge)last=i;else break}
    return {top:scroller.scrollTop,index:last,offset:last<0?0:blocks[last].getBoundingClientRect().top-edge}
  }
  function restoreReadPosition(root,pos){
    const s=root?.querySelector(':scope > .kb-wrap'),body=s?.querySelector('.fm-reader-body');if(!s||!body||!pos)return
    const anchor=pos.index>=0?body.querySelectorAll('.kb-native-reading :is(h1,h2,h3,h4,p,pre,table,li,blockquote)')[pos.index]:null
    s.scrollTop=anchor?s.scrollTop+anchor.getBoundingClientRect().top-s.getBoundingClientRect().top-48-pos.offset:pos.top
  }
  function Wiki({notes,note,open,locate,requestEdit,canEdit,docs,history,canHistory,graph,onKcSource,onDocuments,busy,ask,askOpen,askScope,askLibrary,collapseAsk,cancelPending}){
    const [filter,F]=useState(''),[nav,NAV]=useState(false),body=useRef(null),all=arr(notes),pages=all.filter(n=>familyIsKnowledgeNote(n.path)),library=all.filter(n=>!familyIsKnowledgeNote(n.path)),matches=n=>!filter.trim()||[n.title,n.path].some(v=>txt(v,600).toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())),filtered=pages.filter(matches),other=library.filter(matches),title=note?.title||note?.frontmatter?.title||labelPath(note?.path),knowledge=familyIsKnowledgeNote(note?.path)
    if(!Array.isArray(notes))return h('p',{className:'kb-muted',role:'status'},busy?'正在读取 Wiki 目录…':'未能读取 Wiki 目录，不能判断当前是否已有知识页。')
    const empty=h(Empty,{title:'当前范围还没有已发布的知识页',detail:library.length?'库说明和索引可以先有内容；它们不单独计入知识页。选择资料交给 Agent，审阅并发布草稿后即可在这里阅读。':'在文档页选择资料交给 Agent。草稿经审阅发布后才出现在知识目录中。',action:onDocuments&&h(B,{icon:'file',onClick:onDocuments},'去文档页')})
    if(!all.length)return empty
    const pick=p=>{NAV(false);open(p)},fm=note?.frontmatter||{},description=typeof fm.description==='string'?fm.description.trim():''
    return h('div',{className:'fm-layout fm-wiki'},h('aside',{className:'fm-directory'+(note?' has-article':'')+(nav?' nav-open':'')},note&&h('button',{className:'fm-mobile-nav',type:'button','aria-expanded':nav,onClick:()=>NAV(!nav)},'Wiki 目录',h('span',{'aria-hidden':true},nav?'−':'+')),h('div',{className:'fm-nav-content'},h('div',{className:'fm-dirhead'},'Wiki 目录',h('small',null,pages.length+' 篇知识页')),h('label',{className:'fm-find'},h(Icon,{name:'search',size:15}),h('input',{type:'search',value:filter,onChange:e=>F(e.target.value),'aria-label':'筛选 Wiki 目录',placeholder:'筛选页面'})),filtered.length?h(NoteTree,{notes:filtered,active:note?.path,open:pick}):h('p',{className:'kb-muted'},pages.length?'没有匹配的知识页。':'等待首篇知识页。'),
      other.length>0&&h('details',{key:filter.trim()?'filtering':'browsing',className:'fm-library-notes',open:filter.trim()||note&&!knowledge?true:undefined},h('summary',null,'库说明与索引（'+other.length+'）'),h(NoteTree,{notes:other,active:note?.path,open:pick})))),
      note?h('div',{className:'fm-reading-stage',key:note.path},h('article',{className:'fm-article kb-article','aria-label':title},
        h('div',{className:'fm-reader-tools'},h('span',{className:'fm-reader-label'},h(Icon,{name:'book',size:14}),knowledge?'Wiki 知识页':'库说明与索引'),
          h('div',{className:'fm-reader-buttons'},ask&&h(ReaderAsk,{key:askScope,body,note,title,library:askLibrary,activate:ask,expanded:askOpen,collapse:collapseAsk,busy,cancelPending}),
          h('details',{className:'fm-reader-menu'},h('summary',{'aria-label':'页面操作',title:'页面操作'},'⋯'),h('div',{className:'fm-actions-menu',onClick:e=>{if(e.target.closest('button'))e.currentTarget.parentElement.open=false}},canHistory&&h(B,{icon:'history',onClick:history},'历史版本'),canEdit&&h(B,{onClick:()=>requestEdit(note)},'提出修订'),h(B,{icon:'nodes',onClick:graph},'查看图谱'))))),
        h('header',{className:'fm-reader-pagehead'},h('h1',{className:'fm-reader-title'},title),description&&h('p',{className:'fm-reader-lead'},description),h('div',{className:'fm-reader-meta'},typeof fm.status==='string'&&fm.status&&h('span',null,'状态：'+fm.status),typeof fm.updated==='string'&&fm.updated&&h('span',null,'更新：'+fm.updated))),
        h('div',{className:'fm-reader-body',ref:body,'data-kb-read-path':note.path},h(Markdown,{text:note.content||note.markdown,notes,onWiki:open,skipTitle:title,origin:note,onSource:onKcSource})),
        h(ReaderReferences,{key:note.path,note,docs,locate,onKcSource,graph})),
        h(ReaderOutline,{body,pageKey:note.path})):!pages.length?empty:h(Empty,{title:'选择一篇知识页',detail:'从左侧目录打开正文，核对来源并查看关联。'}))}
  // Cache status describes a deterministic pre-extraction, not the original's
  // admissibility or a claim about knowledge quality. The authenticated host
  // owns the exact native-source capability and final eligibility check.
  function familyCanCompileSource(version,nativeSourceTools){
    return !!version&&typeof version.versionId==='string'&&(nativeSourceTools===true||version.coverage?.kind!=='unavailable'&&version.parseState!=='failed')
  }
  function familyCacheMark(version,nativeSourceTools){
    const coverage=version?.coverage?.kind,status=version?.parseState||version?.parseStatus
    if(status==='unparsed')return nativeSourceTools===true?'未预提取 · 可交给 Agent':'未预提取'
    if(coverage==='unavailable'||status==='failed')return nativeSourceTools===true?'缓存不可用 · 可交给 Agent':'缓存不可用'
    if(coverage==='complete'&&status!=='failed')return '文本已缓存'
    if(coverage==='partial'||status==='partial')return '部分缓存'
    return '缓存待核对'
  }
  const familySelectedEligible=(docs,refs,nativeSourceTools)=>refs.every(ref=>familyCanCompileSource(arr(docs.find(d=>d.docId===ref.docId&&d.archived!==true)?.versions).find(v=>v.versionId===ref.versionId),nativeSourceTools))
  // Optional common derivative is tied to a displayed immutable source, not
  // the Agent's temporary compiler choice or the existing KC anchor ledger.
  const artifactHex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
  const artifactOpaque=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(x)
  const artifactFormat=v=>['pdf','docx','pptx','xlsx'].includes(v?.format)
  function documentArtifactTarget(data,doc,version){
    if(!data?.vault?.snapshotId||!artifactOpaque(doc?.docId)||!artifactOpaque(version?.versionId)||!artifactHex(version?.sha256)||!Number.isSafeInteger(version?.size)||version.size<=0||!artifactFormat(version))return null
    const body={docId:doc.docId,versionId:version.versionId,expectedSourceSha256:version.sha256,expectedSnapshotId:data.vault.snapshotId,...consentSnapshot(data)}
    return {body,title:doc.title||version.displayName||'原件',displayName:version.displayName||'',size:version.size,format:version.format,archived:doc.archived===true}
  }
  function documentArtifactReceipt(a,expected){
    if(!a||a.schema!=='pair.document-processing/v1'||!/^artifact-[a-f0-9]{64}$/.test(a.artifactId||'')||!artifactOpaque(a.docId)||!artifactOpaque(a.versionId)||!artifactHex(a.sourceSha256)||!Number.isSafeInteger(a.sourceSize)||a.sourceSize<=0||
      a.processor?.id!=='pair-document-v1'||typeof a.processor?.version!=='string'||!a.processor?.options||typeof a.processor.options!=='object'||Array.isArray(a.processor.options)||
      !['complete','partial','unavailable'].includes(a.coverageKind)||!Number.isSafeInteger(a.anchorCount)||a.anchorCount<0||!Number.isSafeInteger(a.assetCount)||a.assetCount<0||
      a.evidencePolicy?.kind!=='separate-common-locators'||a.evidencePolicy?.commonIdsAreNotEvidenceIds!==true||a.evidencePolicy?.sourceEvidenceFallback!=='existing-file-anchor-only'||!Array.isArray(a.files))throw issue('INVALID_RESPONSE')
    if(expected&&(a.docId!==expected.body.docId||a.versionId!==expected.body.versionId||a.sourceSha256!==expected.body.expectedSourceSha256||a.sourceSize!==expected.size))throw issue('INVALID_RESPONSE')
    const root='raw/pair-artifacts/'+a.docId+'/'+a.versionId+'/'+a.artifactId+'/',seen=new Set(),fields=[]
    let total=0
    for(const f of a.files){
      if(!artifactHex(f?.sha256)||!Number.isSafeInteger(f.size)||f.size<0||typeof f.path!=='string'||!f.path.startsWith(root))throw issue('INVALID_RESPONSE')
      const tail=f.path.slice(root.length),field=f.kind==='manifest'&&tail==='manifest.json'&&f.mime==='application/json'?'manifest':f.kind==='markdown'&&tail==='extracted.md'&&f.mime==='text/markdown'?'markdown':f.kind==='asset'&&/^assets\/asset-[a-f0-9]{64}$/.test(tail)&&['image/png','image/jpeg','image/gif','image/webp'].includes(f.mime)&&tail.slice(-64)===f.sha256?tail.slice(7):null
      if(!field||seen.has(field))throw issue('INVALID_RESPONSE')
      seen.add(field);total+=f.size;fields.push({...f,field})
    }
    if(!seen.has('manifest')||!seen.has('markdown')||fields.length!==a.assetCount+2||total>100*1024*1024)throw issue('INVALID_RESPONSE')
    return {...a,fields}
  }
  function artifactOptions(format,raw){
    const parseSelection=input=>{if(!input.trim())return undefined;const nums=new Set()
      for(const token of input.split(/[,，]/)){const m=/^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(token);if(!m)throw new Error('请输入页码或编号，例如 2,4-6。');const a=Number(m[1]),b=Number(m[2]||m[1]);if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<a||b-a>=100000)throw new Error('编号范围无效或过大，请分次选择。');for(let i=a;i<=b;i++){nums.add(i);if(nums.size>100000)throw new Error('本次编号过多，请分次选择。')}}
      return [...nums].sort((a,b)=>a-b)}
    if(format==='pdf'||format==='pptx'){const k=format==='pdf'?'pages':'slides',n=parseSelection(raw.indexes);return {...(n?{[k]:n}:{}),...(format==='pptx'?{notes:raw.notes===true}:{})}}
    if(format==='xlsx'){const sheets=raw.sheets.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),range=raw.range.trim().toUpperCase(),n=raw.maxRows.trim();if(new Set(sheets).size!==sheets.length||sheets.some(x=>x.length>31))throw new Error('工作表名称无效或重复。');if(range&&!/^\$?[A-Z]{1,3}\$?[1-9][0-9]{0,6}:\$?[A-Z]{1,3}\$?[1-9][0-9]{0,6}$/.test(range))throw new Error('请使用 A1:F50 形式的单元格范围。');if(n&&(!/^\d+$/.test(n)||Number(n)<1||Number(n)>1048576))throw new Error('最大行数须为 1–1048576 的整数。');return {...(sheets.length?{sheets}:{}),...(range?{range}:{}),...(n?{maxRows:Number(n)}:{}),values:raw.values===true}}
    return {}
  }
  function artifactPageBytes(r,receipt,file,snapshot,offset,review){
    if(r?.artifactId!==receipt.artifactId||r.snapshotId!==snapshot||r.field!==file.field||r.mime!==file.mime||r.encoding!=='base64'||r.sha256!==file.sha256||r.totalBytes!==file.size||r.offset!==offset||typeof r.data!=='string'||r.data.length>87384||review&&(r.draftId!==review.draftId||r.reviewDigest!==review.reviewDigest))throw issue('INVALID_RESPONSE')
    const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)),end=offset+bytes.length
    if(bytes.length!==Math.min(65536,file.size-offset)||r.nextOffset!==(end<file.size?end:null))throw issue('INVALID_RESPONSE')
    return {bytes,end,next:r.nextOffset}
  }
  function ArtifactTextPages({receipt,file,snapshot,review,read,onComplete,onLost}){
    const [page,PAGE]=useState(null),[offset,OFFSET]=useState(0),[busy,BUSY]=useState(false),[error,ERR]=useState(''),[done,DONE]=useState(false)
    const gate=useGate(),decoder=useRef(new TextDecoder('utf-8',{fatal:true})),working=useRef(false)
    const label=file.field==='markdown'?'Markdown':'清单'
    function load(){if(working.current||done)return;working.current=true;BUSY(true);ERR('')
      gate.run(async signal=>artifactPageBytes(await read(file.field,file.sha256,offset,signal),receipt,file,snapshot,offset,review),r=>{try{
        const content=decoder.current.decode(r.bytes,{stream:r.next!==null});PAGE({content,start:offset,end:r.end});OFFSET(r.end);DONE(r.next===null);if(r.next===null)onComplete?.(file.field,true)
      }catch{decoder.current=new TextDecoder('utf-8',{fatal:true});OFFSET(0);PAGE(null);DONE(false);ERR('完整文本无法按 UTF-8 核对，请重新从第一页读取。');onComplete?.(file.field,false)}},e=>{ERR(e.message);onComplete?.(file.field,false);if(scopeError(e)||['STATE_CHANGED','DOCUMENT_ARTIFACT_CHANGED','APPROVAL_STALE'].includes(e.code))onLost?.(e)},()=>{working.current=false;BUSY(false)})}
    function reset(){gate.invalidate();working.current=false;BUSY(false);decoder.current=new TextDecoder('utf-8',{fatal:true});OFFSET(0);PAGE(null);DONE(false);ERR('');onComplete?.(file.field,false)}
    return h('section',{className:'kb-source','aria-label':'完整 '+label+' 分页'},h('h4',null,label==='清单'?'完整成果清单（含所有位置与覆盖说明）':'完整提取 Markdown'),h('p',{className:'kb-muted'},file.size.toLocaleString()+' 字节 · SHA-256 '+file.sha256),page&&h(Fragment,null,h('p',{role:'status'},'本页 '+page.start.toLocaleString()+'–'+page.end.toLocaleString()+' / '+file.size.toLocaleString()+' 字节'),h('pre',{tabIndex:0,'aria-label':label+' 当前完整页',style:{maxHeight:'300px',overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},page.content)),error&&h('p',{role:'alert',className:'kb-warning'},error),h('footer',{className:'kb-actions'},h(B,{disabled:busy||done,onClick:load},done?'完整 '+label+' 已读取':busy?'正在核对…':offset?'继续读取 '+label:'读取完整 '+label),(page||error)&&h(B,{disabled:busy,onClick:reset},'重新从第一页读取 '+label)))
  }
  function ArtifactDownload({file,receipt,snapshot,review,read,onLost}){
    const [busy,BUSY]=useState(false),[err,ERR]=useState(''),[href,HREF]=useState(null),[progress,PROGRESS]=useState(0),gate=useGate(),url=useRef(null)
    useEffect(()=>()=>{if(url.current)URL.revokeObjectURL(url.current)},[])
    function download(){BUSY(true);ERR('');PROGRESS(0);gate.run(async signal=>{
      const parts=[];let offset=0
      do{const p=artifactPageBytes(await read(file.field,file.sha256,offset,signal),receipt,file,snapshot,offset,review);parts.push(p.bytes);PROGRESS(p.end);offset=p.next}while(offset!==null)
      const bytes=new Uint8Array(file.size);let end=0;for(const chunk of parts){bytes.set(chunk,end);end+=chunk.length}
      if(!globalThis.crypto?.subtle)throw issue('INVALID_RESPONSE')
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==file.sha256)throw issue('INVALID_RESPONSE')
      signal.throwIfAborted();return new Blob([bytes],{type:file.mime})
    },blob=>{if(url.current)URL.revokeObjectURL(url.current);url.current=URL.createObjectURL(blob);HREF(url.current)},e=>{ERR(e.message);if(scopeError(e)||['STATE_CHANGED','DOCUMENT_ARTIFACT_CHANGED','APPROVAL_STALE'].includes(e.code))onLost?.(e)},()=>BUSY(false))}
    const ext={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp'}[file.mime]
    return h('li',null,h('strong',null,'原图 '+file.field.slice(6,18)),h('p',{className:'kb-muted'},file.mime+' · '+familyFmt(file.size)+' · SHA-256 '+file.sha256),busy&&h('p',{role:'status'},progress.toLocaleString()+' / '+file.size.toLocaleString()+' 字节'),err&&h('p',{role:'alert'},err),href?h('a',{className:'kb-link',href,download:file.field+'.'+ext},'保存已核对原图'):h(B,{disabled:busy,onClick:download},'核对并下载此原图'))
  }
  const artifactCheckStyle={display:'flex',alignItems:'center',gap:8,margin:'12px 0',lineHeight:1.5},artifactInputStyle={width:'auto',flex:'0 0 auto',accentColor:'var(--kb-green)'}
  function ArtifactContent({receipt,snapshot,review,read,onReady,onLost}){
    const [complete,COMPLETE]=useState({}),[checked,CHECKED]=useState(false),[lost,LOST]=useState(false)
    const proof=complete.markdown===true&&complete.manifest===true
    const identity=review?JSON.stringify([review.draftId,review.reviewDigest,snapshot,receipt.artifactId]):null
    function completion(field,done){COMPLETE(p=>({...p,[field]:done}));if(!done){CHECKED(false);onReady?.(null)}}
    function invalid(e){LOST(true);COMPLETE({});CHECKED(false);onReady?.(null);onLost?.(e)}
    if(lost)return h('p',{role:'alert',className:'kb-warning'},'成果版本或授权已改变。请关闭并重新核对。')
    const coverage={complete:'结构提取完成',partial:'部分提取 / 需核对',unavailable:'未获取可用文字'}[receipt.coverageKind]
    return h('section',{className:'kb-source'},h('h3',null,review?'通用解析成果 · 待审阅':'已保存的通用解析成果'),h('p',null,'原件版本：'+receipt.versionId+' · '+familyFmt(receipt.sourceSize)),h('p',{className:'kb-muted'},'原件 SHA-256 '+receipt.sourceSha256),h('p',null,'处理器 '+receipt.processor.id+' · v'+receipt.processor.version+' · '+coverage),h('p',{className:'kb-muted'},'成果 '+receipt.artifactId+' · '+receipt.anchorCount+' 个结构定位 · '+receipt.assetCount+' 张原始图。'),h('p',{className:'kb-muted'},'这些位置属于通用解析成果，不是已登记的 KC 证据 ID；不能替代现有原件定位。结构提取不证明图像、排版或工程事实正确。'),h('details',null,h('summary',null,'实际处理选项'),h('pre',{style:{whiteSpace:'pre-wrap'}},JSON.stringify(receipt.processor.options,null,2))),
      ...['markdown','manifest'].map(field=>h(ArtifactTextPages,{key:field,receipt,file:receipt.fields.find(x=>x.field===field),snapshot,review,read,onComplete:completion,onLost:invalid})),
      receipt.assetCount>0&&h('details',null,h('summary',null,'原图文件与完整性（'+receipt.assetCount+'）'),h('ul',{className:'kb-list'},...receipt.fields.filter(x=>x.field.startsWith('asset-')).map(file=>h(ArtifactDownload,{key:file.field,file,receipt,snapshot,review,read,onLost:invalid})))),
      review&&h('label',{className:'kb-field',style:artifactCheckStyle},h('input',{type:'checkbox',style:artifactInputStyle,disabled:!proof,checked:checked&&proof,onChange:e=>{const ok=e.target.checked&&proof;CHECKED(ok);onReady?.(ok?identity:null)}}),'我已阅读完整 Markdown 与清单，并核对本次成果范围'))
  }
  function DocumentArtifactReview({preview,snapshot,read,onReady,onLost}){
    let receipt
    try{const operation=preview.kcOperation;receipt=documentArtifactReceipt(operation.documentArtifact);if(preview.artifactChangesPaged!==true||preview.baseSnapshotId!==snapshot||operation.retainsOriginals!==true||typeof operation.originalSource?.path!=='string'||operation.originalSource?.sha256!==receipt.sourceSha256||operation.originalSource?.size!==receipt.sourceSize||arr(preview.changes).length!==0)throw issue('INVALID_RESPONSE')}
    catch{return h('p',{role:'alert',className:'kb-warning'},'未取得匹配的仅新增成果审阅回执，不能批准。')}
    return h(Fragment,null,h('p',{className:'kb-muted'},'保留原件：',h('code',null,preview.kcOperation.originalSource.path)),h(ArtifactContent,{receipt,snapshot,review:{draftId:preview.draftId,reviewDigest:preview.reviewDigest},read,onReady,onLost}))
  }
  function DocumentArtifactDialog({target,canPrepare,onClose,onDraft,onRecheck,onLost}){
    const [rows,ROWS]=useState(null),[selected,SELECT]=useState(null),[error,ERR]=useState(''),[busy,BUSY]=useState(false),[confirmed,CONFIRM]=useState(false),[blocked,BLOCK]=useState(false),[raw,RAW]=useState({indexes:'',notes:false,sheets:'',range:'',maxRows:'',values:false}),[status,STATUS]=useState('')
    const gate=useGate(),working=useRef(false),guard=target.body
    function run(fn,ok){if(working.current)return;working.current=true;BUSY(true);ERR('');gate.run(fn,r=>{try{ok(r)}catch(e){ERR(e.message)}},e=>{ERR(e.message);if(scopeError(e)||['STATE_CHANGED','DOCUMENT_ARTIFACT_CHANGED'].includes(e.code))onLost?.(e)},()=>{working.current=false;BUSY(false)})}
    function load(){SELECT(null);run(s=>request('kc/document-artifact/list',guard,s),r=>{if(r.snapshotId!==guard.expectedSnapshotId||r.source?.sourceId!==guard.docId||r.source?.versionId!==guard.versionId||r.source?.sha256!==guard.expectedSourceSha256||r.source?.size!==target.size||r.source?.format!==target.format||!Array.isArray(r.artifacts))throw issue('INVALID_RESPONSE');ROWS(r.artifacts.map(a=>documentArtifactReceipt(a,target)))})}
    useEffect(()=>{load()},[])
    function prepare(){if(!confirmed||blocked||!canPrepare||target.archived)return;let options;try{options=artifactOptions(target.format,raw)}catch(e){ERR(e.message);return}
      run(async signal=>{let r;try{r=await request('kc/document-artifact/prepare',{...guard,options,confirmed:true},signal)}catch(e){if(!signal.aborted&&ambiguous(e)){BLOCK(true);onRecheck?.();throw issue('DRAFT_BEGIN_UNKNOWN')}throw e}
        signal.throwIfAborted();if(r.draftCommitted===true&&r.scopeCurrent===false){BLOCK(true);onRecheck?.();throw issue('DRAFT_SAVED_SCOPE_LOST')}
        try{documentArtifactReceipt(r.documentArtifact,target);if(r.unchanged===true&&r.committed===false&&r.published===true)return r;if(typeof r.draftId==='string'&&r.draftId&&r.mode==='kc-native'&&r.committed===false&&r.published===false)return r;throw issue('INVALID_RESPONSE')}catch{BLOCK(true);onRecheck?.();throw issue('DRAFT_BEGIN_UNKNOWN')}
      },r=>{if(r.unchanged===true){const a=documentArtifactReceipt(r.documentArtifact,target);ROWS(old=>[a,...arr(old).filter(x=>x.artifactId!==a.artifactId)]);SELECT(a);STATUS('相同成果已保存，本次未创建草稿，也未发布新版本。');CONFIRM(false)}else onDraft(r)})}
    const change=(key,value)=>{RAW(old=>({...old,[key]:value}));CONFIRM(false)}
    const field=(title,key,placeholder,area=false)=>h('label',{className:'kb-field'},title,h(area?'textarea':'input',{'aria-label':title,value:raw[key],disabled:busy||blocked,placeholder,onChange:e=>change(key,e.target.value),...(area?{rows:3}:{})}))
    const check=(title,key)=>h('label',{className:'kb-field',style:artifactCheckStyle},h('input',{type:'checkbox',style:artifactInputStyle,disabled:busy||blocked,checked:raw[key],onChange:e=>change(key,e.target.checked)}),title)
    return h(Dialog,{title:'通用解析成果',wide:true,onClose:()=>{if(!busy)onClose()}},h('h3',null,target.title),h('p',null,'原件版本：'+guard.versionId+' · '+familyFmt(target.size)),h('p',{className:'kb-muted'},'SHA-256 '+guard.expectedSourceSha256),h('p',{className:'kb-muted'},'可选：独立保存本机通用提取结果，以便以后复用。不会修改原件、KC 提取缓存或现有证据，也不会发送给模型。Agent 正常编译不要求先保存此成果。'),
      error&&h('p',{role:'alert',className:'kb-warning'},error),status&&h('p',{role:'status'},status),busy&&h('p',{role:'status'},'正在核对本机成果…'),
      h('section',{className:'kb-source'},h('h3',null,'已保存的通用解析成果'),rows===null?h(B,{disabled:busy,onClick:load},'重新读取成果列表'):rows.length?h('ul',{className:'kb-list'},...rows.map(a=>h('li',{key:a.artifactId},h('strong',null,a.processor.id+' v'+a.processor.version),h('p',{className:'kb-muted'},a.artifactId+' · '+a.anchorCount+' 个位置 · '+a.assetCount+' 张原图'),h('p',null,JSON.stringify(a.processor.options)),h(B,{disabled:busy,onClick:()=>SELECT(a)},'查看已保存成果')))):h('p',{className:'kb-muted'},'这一原件版本还没有已批准的通用成果。')),
      selected&&h(ArtifactContent,{key:selected.artifactId,receipt:selected,snapshot:guard.expectedSnapshotId,read:(field,expectedSha256,offset,signal)=>request('kc/document-artifact/read',{...guard,artifactId:selected.artifactId,field,expectedSha256,offset,maxBytes:65536},signal),onLost}),
      canPrepare&&!target.archived&&h('section',{className:'kb-source'},h('h3',null,'准备可选成果'),target.format==='pdf'&&field('页码（留空为全部）','indexes','例如 2,4-6'),target.format==='pptx'&&h(Fragment,null,field('幻灯片编号（留空为全部）','indexes','例如 2,4-6'),check('包含演讲者备注','notes')),target.format==='xlsx'&&h(Fragment,null,field('工作表名称（每行一个，留空为全部）','sheets','Main\nOther',true),field('单元格范围（留空为全部）','range','A1:F50'),field('最大行数（留空为全部）','maxRows','例如 100'),check('读取公式已有缓存值（不重新计算）','values')),target.format==='docx'&&h('p',{className:'kb-muted'},'使用正文结构与表格的通用提取。'),h('label',{className:'kb-field',style:artifactCheckStyle},h('input',{type:'checkbox',style:artifactInputStyle,checked:confirmed,disabled:busy||blocked,onChange:e=>CONFIRM(e.target.checked)}),'确认仅对上述原件版本进行本机解析'),h(B,{tone:'primary',disabled:busy||blocked||!confirmed,onClick:prepare},'准备待审成果')),h('footer',{className:'kb-actions'},h(B,{disabled:busy,onClick:onClose},'返回知识库')))
  }
  function Documents({docs,inventory=null,selected,select,details,setDetails,locate,importFiles,importFolder,initialRaw=false,compile,busy,formats,canImport,canCompile,canStage=false,nativeSourceTools=false,addVersion,impact,canImpact,lifecycle,startAction,pending=[],searchBar,rawPanel=null,onArtifact,canArtifact=false}){
    const [shown,SHOW]=useState(new Map()),[category,CAT]=useState(initialRaw&&rawPanel?'库内其他文件':'全部'),[sort,SORT]=useState('updated'),[rowsMode,MODE]=useState('list')
    const listing=inventory?.rows??docs,active=listing.filter(d=>d.archived!==true),arch=listing.filter(d=>d.archived===true),archiveView=category==='归档',rawView=!!rawPanel&&category==='库内其他文件',currentCategory=!rawPanel&&category==='库内其他文件'?'全部':category,items=archiveView?arch:active
    const shownFor=d=>familyVersion(d,shown.get(d.docId)),totals=new Map(familyKinds.map(k=>[k,active.filter(d=>familyKind(shownFor(d))===k).length]))
    const visible=items.filter(d=>currentCategory==='全部'||archiveView||familyKind(shownFor(d))===currentCategory).slice().sort((a,b)=>sort==='name'?txt(a.title).localeCompare(txt(b.title),'zh-CN'):(Date.parse(shownFor(b)?.importedAt)||0)-(Date.parse(shownFor(a)?.importedAt)||0))
    const selectedRefs=selectedVersions(docs,selected),selectedTotal=selectedRefs.length,detailsDoc=docs.find(d=>d.docId===details?.docId),detailsVersion=arr(detailsDoc?.versions).find(v=>v.versionId===details?.versionId)
    const selectable=visible.filter(d=>{const v=shownFor(d);return d.archived!==true&&(canStage||familyCanCompileSource(v,nativeSourceTools))}),all=!!selectable.length&&selectable.every(d=>selected.has(vKey(d.docId,shownFor(d).versionId)))
    const folder=(key,caption,n,icon)=>h('button',{key,type:'button',className:'fm-diritem','aria-label':key==='全部'?caption+' · 使用中 '+n:caption+' '+n,'aria-pressed':currentCategory===key,onClick:()=>CAT(key)},h(Icon,{name:icon,size:16}),h('span',null,caption),h('small',null,n))
    function row(d){const vv=arr(d.versions),v=shownFor(d);if(!v)return h('tr',{key:d.docId},h('td',{colSpan:6},txt(d.title)||'资料','：版本不可用'))
      const cov=v.coverage?.kind,status=v.parseState||v.parseStatus||'',ready=cov==='complete'&&status!=='failed',mark=d.archived===true?'已归档':familyCacheMark(v,nativeSourceTools),picked=selected.has(vKey(d.docId,v.versionId)),multi=vv.filter(x=>selected.has(vKey(d.docId,x.versionId))).length
      const sub=[familyFmt(v.size),vv.length>1?'共 '+vv.length+' 个版本':'',multi?'已选 '+multi+' 个版本':''].filter(Boolean).join(' · '),isPending=pending.some(p=>arr(p.docVersions||p.selectedEvidence).some(x=>x.docId===d.docId&&x.versionId===v.versionId)),name=txt(d.title||v.displayName)||'未命名资料'
      return h('tr',{key:d.docId,className:'fm-doc-row kb-doc'+(picked?' is-selected':'')},h('td',{'data-col':'选择'},h('input',{type:'checkbox','aria-label':'选择 '+d.title,checked:picked,disabled:busy||d.archived===true||!canStage&&!familyCanCompileSource(v,nativeSourceTools),onChange:e=>select(d.docId,v.versionId,e.target.checked)})),
        h('td',{'data-col':'文档名称'},h('div',{className:'fm-filename'},h(FamilyFileIcon,{version:v}),h('div',null,h('button',{type:'button',title:name,className:'kb-link',onClick:()=>setDetails({docId:d.docId,versionId:v.versionId})},name),sub&&h('small',null,sub)))),
        h('td',{'data-col':'版本'},vv.length>1?h('select',{'aria-label':name+' 的版本',value:v.versionId,disabled:busy,onChange:e=>{const val=e.target.value;SHOW(old=>new Map(old).set(d.docId,val))}},...vv.map((x,i)=>h('option',{key:x.versionId,value:x.versionId},versionName(x,i)+' · '+txt(x.versionId,8)))):h('span',{title:v.versionId},versionName(v))),
        h('td',{'data-col':'提取缓存'},h('span',{className:'fm-stat '+(ready?'is-good':'')},h('i',{'aria-hidden':true}),mark),canArtifact&&artifactFormat(v)&&artifactHex(v.sha256)&&Number.isSafeInteger(v.size)&&v.size>0&&h('div',null,h('button',{type:'button',className:'kb-link',disabled:busy,onClick:()=>onArtifact(d,v)},d.archived===true?'查看通用解析成果':'保存通用解析成果（可选）'))),
        h('td',{'data-col':'Wiki 收录'},canImpact?h('button',{type:'button',className:'fm-impact',disabled:busy,title:'查询已发布页面是否引用此版本',onClick:()=>impact(d.docId,v.versionId)},isPending?'待审核对':'查看收录',h(Icon,{name:'arrow',size:12})):h('span',{className:'kb-muted'},isPending?'候选待审':'未核对')),
        h('td',{'data-col':'更新时间'},familyDay(v.importedAt)||'—'))}
    return h(Fragment,null,h('div',{className:'fm-layout fm-doc-layout'},h('aside',{className:'fm-directory','aria-label':'文档目录'},h('div',{className:'fm-dirhead'},'文档目录'),
      folder('全部',rawPanel?'已登记文档':'全部文档',active.length,'file'),...familyKinds.filter(k=>totals.get(k)>0).map(k=>folder(k,k,totals.get(k),'file')),(arch.length>0||archiveView)&&h(Fragment,null,h('hr'),folder('归档','已归档',arch.length,'history')),rawPanel&&h(Fragment,null,h('hr'),h('button',{className:'fm-diritem',type:'button','aria-pressed':rawView,onClick:()=>CAT('库内其他文件')},h(Icon,{name:'file',size:16}),'库内其他文件'))),
      rawView?h('section',{className:'fm-content'},rawPanel):h('section',{className:'fm-content'},h('div',{className:'fm-title'},h('div',null,h('h2',null,currentCategory==='全部'?(rawPanel?'已登记文档':'全部文档'):archiveView?'已归档文档':currentCategory+' 文档'),h('span',null,visible.length+(inventory?.visible?' 份已加载原件':' 份原件')))),inventory?.visible&&h(ManagerInventoryControls,{inventory,busy}),h('div',{className:'fm-tools'},canImport&&h(B,{tone:'primary',icon:'upload',onClick:importFiles,disabled:busy},'导入文档'),importFolder&&h(B,{icon:'upload',onClick:importFolder,disabled:busy},'导入文件夹'),searchBar,h('select',{'aria-label':'文档排序',value:sort,onChange:e=>SORT(e.target.value)},h('option',{value:'updated'},'最近更新'),h('option',{value:'name'},'文档名称')),h('div',{className:'fm-switch','aria-label':'文档显示方式'},...[['list','列表'],['card','卡片']].map(([k,v])=>h('button',{key:k,type:'button','aria-pressed':rowsMode===k,onClick:()=>MODE(k)},v)))),
      visible.length?h('div',{className:'fm-table-box '+(rowsMode==='card'?'fm-cards':'')},h('table',{className:'fm-doc-table','aria-label':'文档与版本'},h('thead',null,h('tr',null,h('th',{scope:'col'},h('input',{type:'checkbox',checked:all,disabled:busy||!selectable.length,'aria-label':'选择当前列表中显示的版本',onChange:e=>{for(const d of selectable)select(d.docId,shownFor(d).versionId,e.target.checked)}})),...['文档名称','版本','提取缓存','Wiki 收录','更新时间'].map(c=>h('th',{scope:'col',key:c},c)))),h('tbody',null,...visible.map(row)))):h(Empty,{icon:'file',title:archiveView?'没有已归档资料':active.length?'此分类还没有原件':(rawPanel?'还没有已登记的文档':'从一份原始资料开始'),detail:archiveView?'归档不会删除原件和版本。':rawPanel&&!active.length?'导入后即可选择具体版本交给 Agent。已有库的未登记原件、附件及提取结果，请在「库内其他文件」中查看。':formats?'支持 '+formats+'。导入后再选择哪些版本可以交给 Agent。':'先添加资料，再决定哪些可以交给 Agent。'}),
      (selectedTotal>0||active.length>0)&&h('div',{className:'fm-batch'},h('span',null,selectedTotal?h(Fragment,null,'已选 ',h('strong',null,selectedTotal),' 个资料版本'):'选择资料版本后可交给 Agent 编译。'),h('div',{className:'kb-actions'},selectedTotal>0&&h(B,{onClick:()=>{for(const x of selectedRefs)select(x.docId,x.versionId,false)},disabled:busy},'取消选择'),h(B,{tone:selectedTotal?'primary':'plain',icon:'arrow',onClick:compile,disabled:busy||!canCompile||!selectedTotal||!canStage&&!familySelectedEligible(docs,selectedRefs,nativeSourceTools)},selectedTotal?'编译所选 '+selectedTotal+(selectedTotal===1?' 份':' 个版本'):'编译所选'))))),
      detailsDoc&&detailsVersion&&h(Dialog,{title:detailsDoc.title||'原始资料',onClose:()=>setDetails(null)},h('p',null,'版本 ',detailsVersion.versionId,' · SHA-256 ',txt(detailsVersion.sha256,16)),h('p',{className:'kb-muted'},familyCacheMark(detailsVersion,nativeSourceTools),'。原件独立保留；缓存不代表知识质量。'),detailsVersion.visualCoverage?.availableAnchorCount>0&&h('p',{className:'kb-muted'},'已登记 ',detailsVersion.visualCoverage.availableAnchorCount,' 个可选视觉位置，尚不表示 Agent 已解读。'),...arr(detailsVersion.coverage?.warnings).map((w,i)=>h('p',{key:i,className:'kb-warning'},txt(w))),h(B,{icon:'upload',disabled:busy||!canImport||detailsDoc.archived===true,onClick:()=>addVersion(detailsDoc)},'导入新版本'),lifecycle&&h(B,{disabled:busy,onClick:()=>{setDetails(null);startAction(detailsDoc)}},detailsDoc.archived===true?'恢复此文档':'归档此文档'),canImpact&&h(B,{disabled:busy,onClick:()=>{setDetails(null);impact(detailsDoc.docId,detailsVersion.versionId)}},'查看此版本影响'),canArtifact&&artifactFormat(detailsVersion)&&artifactHex(detailsVersion.sha256)&&Number.isSafeInteger(detailsVersion.size)&&detailsVersion.size>0&&h(B,{disabled:busy,onClick:()=>{setDetails(null);onArtifact(detailsDoc,detailsVersion)}},detailsDoc.archived===true?'查看通用解析成果':'保存通用解析成果（可选）'),h('h3',null,'原文位置'),arr(detailsVersion.anchors).length?h('ul',{className:'kb-list'},...arr(detailsVersion.anchors).map(a=>h('li',{key:a.anchorId},h(B,{icon:'link',onClick:()=>{setDetails(null);locate({docId:detailsDoc.docId,versionId:detailsVersion.versionId,anchorId:a.anchorId})}},txt(a.display)||txt(a.locator?.display)||locatorText(a)),!(a.exact===true||a.locatorQuality==='exact')&&h('small',null,' 需人工定位')))):h('p',{className:'kb-muted'},'当前版本没有已登记的位置。')))}
  function KcPatternReceipt({field,operation,onRead}){
    const [loaded,LOAD]=useState(''),[next,NEXT]=useState(0),[pending,PEND]=useState(false),[error,ERR]=useState(''),[done,DONE]=useState(false)
    const gate=useGate(),decoder=useRef(new TextDecoder('utf-8',{fatal:true})),receipt=operation.receipts?.[field]
    if(!receipt||!onRead)return null
    function page(){if(pending||done)return;PEND(true);ERR('');gate.run(s=>onRead(field,next,operation.workflowReviewDigest,s),r=>{try{
      if(r?.encoding!=='base64'||r.offset!==next||r.totalBytes!==receipt.bytes||r.sha256!==receipt.sha256||r.workflowReviewDigest!==operation.workflowReviewDigest)throw issue('INVALID_RESPONSE')
      const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)),end=next+bytes.length;if(end>r.totalBytes||r.nextOffset!==(end<r.totalBytes?end:null))throw issue('INVALID_RESPONSE')
      LOAD(prev=>prev+decoder.current.decode(bytes,{stream:r.nextOffset!==null}));NEXT(end);DONE(r.nextOffset===null)
    }catch(e){ERR(e.message||'结果无法核对。')}},e=>ERR(e.message),()=>PEND(false))}
    return h('section',{className:'kb-source'},h('h4',null,field==='plan'?'共享预演计划':'私有候选的应用记录'),h('p',{className:'kb-muted'},'完整回执 '+receipt.bytes+' 字节 · SHA-256 '+receipt.sha256),loaded&&h('pre',{style:{maxHeight:'360px',overflow:'auto',whiteSpace:'pre-wrap'}},loaded),error&&h('p',{role:'alert'},error),h(B,{disabled:pending||done,onClick:page},done?'完整回执已读取':next?'继续读取 '+next+' / '+receipt.bytes:pending?'正在核对…':'读取完整执行记录'))
  }
  function KcOperationReview({operation,readPattern}){
    if(!operation)return null
    const {receipts,derivativeRevisions,admittedSources,...summary}=operation
    return h('section',{className:'kb-source'},h('h3',null,operation.kind==='bind'?'绑定本机知识库目录':operation.kind==='pattern-pull'?'导入共享经验模式':operation.kind==='ingest-directory'?'登记目录原件':operation.kind==='ingest-file'?'登记已选不可变原件':operation.kind==='wikiskill-persistence'?'改进技能（WikiSkill） 模式与影响记录':'知识库操作'),operation.kind==='ingest-directory'&&h('p',null,'本批 '+arr(admittedSources).length+' 份原件，排除 '+arr(operation.excluded).length+' 项。批准前不会登记或生成 Wiki。'),operation.kind==='ingest-directory'&&arr(operation.excluded).length>0&&h('details',null,h('summary',null,'本次排除的目录或文件（'+operation.excluded.length+'）'),...operation.excluded.map(x=>h('p',{key:x},x))),operation.kind==='bind'&&h('p',null,'当前内容即使完全相同，批准也会绑定已选物理目录；后续明确获准的操作可以写回同一目录。'),operation.kind==='ingest-file'&&operation.fileImport&&h(Fragment,null,h('p',null,operation.fileImport.displayName,' · '+familyFmt(operation.fileImport.size)),h('p',null,'此原件 SHA-256 '+operation.fileImport.sha256),h('p',{className:'kb-muted'},'批准前只保留私有候选；通过后登记同一物理 KC 库。已有版本不会被覆盖，提取缓存状态：'+operation.fileImport.parseState)),h('details',{open:true},h('summary',null,'本次实际命令、范围与版本'),h('pre',{style:{whiteSpace:'pre-wrap'}},JSON.stringify(summary,null,2))),arr(admittedSources).length>0&&h('details',null,h('summary',null,'本次明确登记的原件与哈希（'+admittedSources.length+'）'),...admittedSources.map((x,i)=>h('p',{key:i},x.relativeSource,' → ',x.rawPath,' · ',x.sha256))),arr(derivativeRevisions).length>0&&h('details',{open:true},h('summary',null,'核对提取结果与原件'),...derivativeRevisions.map((x,i)=>h('section',{key:i},h('p',null,x.sourcePath,' · 原件 SHA-256 ',x.sourceSha256),h('p',null,x.path,' · 旧 ',x.beforeSha,' · 新 ',x.afterSha)))),receipts&&h(Fragment,null,h(KcPatternReceipt,{key:operation.workflowReviewDigest+'-plan',field:'plan',operation,onRead:readPattern}),h(KcPatternReceipt,{key:operation.workflowReviewDigest+'-applied',field:'applied',operation,onRead:readPattern})))
  }
  function Review({preview,currentTemplate,onClose,approve,reject,refresh,busy,error,locate,canApprove,canReject,readPattern,readArtifactPage,artifactSnapshot,onArtifactLost,docs=[],onRevise}){
    const [artifactProof,ARTIFACTPROOF]=useState(null)
    const artifactOp=preview?.kcOperation?.kind==='document-artifact',artifactKey=artifactOp?JSON.stringify([preview.draftId,preview.reviewDigest,artifactSnapshot,preview.kcOperation.documentArtifact?.artifactId]):null,artifactReady=artifactOp&&artifactProof?.identity===artifactKey&&artifactProof?.preview===preview&&preview.baseSnapshotId===artifactSnapshot
    const changes=arr(preview?.changes),findings=arr(preview?.findings),nativeBind=preview?.kcOperation?.kind==='bind',t=preview?.targetTemplate,templateChange=!!t&&!!currentTemplate&&(t.templateId!==currentTemplate.templateId||t.version!==currentTemplate.version)
    const distilled=preview?.distillation&&typeof preview.distillation.selectedText==='string'&&/^[0-9a-f]{64}$/i.test(preview.distillation.excerptSha256||'')?preview.distillation:null
    const isSystem=p=>p==='index.md'||p==='log.md',userPages=changes.filter(c=>!isSystem(c.path)&&typeof c.path==='string'&&c.path.startsWith('wiki/')),systemFiles=changes.filter(c=>isSystem(c.path)),otherFiles=changes.filter(c=>!isSystem(c.path)&&!userPages.includes(c))
    const one=(c,i)=>{const n=arr(preview?.notes).find(x=>x.path===c.path),refs=arr(n?.evidence||c.refs).filter(isRef);return h('section',{key:c.path||i},h('h3',null,txt(n?.title)||labelPath(c.path)),h('p',{className:'kb-muted'},txt(c.path,600)),refs.length>0&&h('div',{className:'kb-actions'},...refs.map((ref,j)=>distilled&&ref.docId===distilled.docId&&ref.versionId===distilled.versionId?h(Chip,{key:anchorKey(ref)},'会话选段（上方原话；尚未发布）'):h(B,{key:anchorKey(ref),icon:'link',onClick:()=>locate(normalRef(ref)),title:[ref.docId,ref.versionId,ref.anchorId].join(' · ')},'来源 '+(j+1)+' · '+(familySourceLabel(docs,ref,j).name===('来源 '+(j+1))?'原件':familySourceLabel(docs,ref,j).name)+' · '+(familySourceLabel(docs,ref,j).place||ref.anchorId)))),h('div',{className:'kb-split'},h('div',null,h('strong',null,'修改前'),h('pre',null,typeof c.before==='string'?c.before:(c.beforeSha?String(c.beforeBytes??c.beforeSize??'')+' 字节\nSHA-256 '+c.beforeSha:'无'))),h('div',null,h('strong',null,'修改后'),h('pre',null,typeof c.after==='string'?c.after:(c.afterSha?String(c.afterBytes??c.afterSize??'')+' 字节\nSHA-256 '+c.afterSha:'无')))))}
    return h(Dialog,{title:'审阅草稿',onClose,wide:true},h('p',{className:'kb-muted'},'批准只发布下面这批改动。原始资料保持不变。'),
      !preview?h(Fragment,null,busy?h('p',{role:'status'},'正在读取差异…'):h('p',{role:'alert',className:'kb-warning'},error||'暂未读取到这份草稿的差异。'),h('footer',{className:'kb-actions'},!busy&&h(B,{onClick:refresh},'重试读取差异'),h(B,{onClick:onClose},busy?'取消本次读取':'返回知识库'))):h(Fragment,null,error&&h('p',{role:'alert',className:'kb-warning'},error),distilled&&h('section',{className:'kb-source'},h('h3',null,'来源是当前对话选段，不是已验证的工程事实'),h('pre',{className:'kb-excerpt'},distilled.selectedText),h('small',null,'选段 SHA-256 ',distilled.excerptSha256)),h('div',{className:'kb-line'},h(Chip,{tone:preview.canApprove?'green':'amber'},preview.canApprove?'待批准':'暂不能批准'),h('span',{className:'kb-muted'},'基于版本 ',String(preview.baseGeneration??'—'))),...findings.map((f,i)=>h('p',{key:i,className:'kb-warning'},txt(typeof f==='string'?f:f.message||f.code))),
        artifactOp?h(DocumentArtifactReview,{key:artifactKey,preview,snapshot:artifactSnapshot,read:readArtifactPage,onReady:id=>ARTIFACTPROOF(id?{identity:id,preview}:null),onLost:onArtifactLost}):h(KcOperationReview,{operation:preview.kcOperation,readPattern}),templateChange&&h('p',{className:'kb-source'},'模板版本变更：',txt(currentTemplate.templateId),' v',currentTemplate.version,' → ',txt(t.templateId),' v',t.version),artifactOp?null:changes.length?h('div',{className:'kb-diff'},...userPages.map(one),...otherFiles.map(one),systemFiles.length>0&&h('details',{className:'kb-system'},h('summary',null,'系统同步变更（'+systemFiles.length+'）'),h('p',{className:'kb-muted'},'这些索引和日志正包含在同一次批准中。展开可查看全部前后内容。'),...systemFiles.map(one))):h('p',null,nativeBind?'所选目录的正式内容没有变化；本次审阅确认物理绑定。':templateChange?'只变更模板指向，页面正文没有改动。':preview.status==='failed'?'编译失败，已发布 Wiki 未改变。':'目前没有可审阅的改动。Agent 完成后再刷新。'),
        !canApprove&&!canReject&&h('p',{className:'kb-muted'},'当前只有查看权限，不能发布或拒绝这份草稿。'),h('footer',{className:'kb-actions'},h(B,{onClick:refresh,disabled:busy},'刷新差异'),h(B,{onClick:reject,disabled:busy||!canReject},'拒绝草稿'),onRevise&&h(B,{onClick:onRevise,disabled:busy||!canReject},'要求 Agent 修改'),h(B,{tone:'primary',icon:'check',disabled:busy||!canApprove||preview.canApprove!==true||(artifactOp?!artifactReady:!changes.length&&!templateChange&&!nativeBind)||!/^[a-f0-9]{64}$/i.test(preview.reviewDigest||''),onClick:()=>approve(artifactOp?artifactProof?.identity:null)},'批准这批改动'))))}
  function Results({query,hits,docs,onWiki,onDoc}){const d=docs.filter(x=>x.archived!==true&&txt(x.title).toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    return h('section',{className:'kb-results'},h('h2',null,'搜索结果'),h('p',{className:'kb-muted'},'「'+query+'」 · 笔记按相关性排序，不代表事实已经核实。'),
      ...(d.length?[h('h3',{key:'dh'},'文档'),...d.map(x=>h('button',{className:'kb-result',key:x.docId,onClick:()=>onDoc(x)},h(Icon,{name:'file'}),txt(x.title)))]:[]),
      ...(hits.length?[h('h3',{key:'wh'},'Wiki'),...hits.map((x,i)=>h('button',{type:'button',className:'kb-result',key:x.path||x.rel_path||i,onClick:()=>onWiki(x.path||x.rel_path)},h('strong',null,x.title||labelPath(x.path||x.rel_path)),h('span',null,txt(x.snippet||x.excerpt))))]:[]),!d.length&&!hits.length&&h(Empty,{icon:'search',title:'没有匹配的资料',detail:'试试原文中的术语，或确认当前库及其已发布版本。'}))}
  function familyGraphDoc(input){try{return safeGraphHtml(input)}catch{return ''}}
  function GraphFrame({html,nodes,edges,allowExport=false,includeRaw=false,canRaw=false,onRaw}){const [confirm,CONFIRM]=useState(false),frame=useRef(null)
    // The hardened srcdoc has an opaque origin. Send only this public enum
    // to our own frame; no identifiers, styles, files, content or tool access.
    const notifyTheme=()=>frame.current?.contentWindow?.postMessage({jsonrpc:'2.0',method:'ui/notifications/host-context-changed',
      params:{theme:document.body.hasAttribute('data-ds-dark-theme')?'dark':'light'}},'*')
    useLayoutEffect(()=>{const observer=new MutationObserver(notifyTheme)
      observer.observe(document.body,{attributes:true,attributeFilter:['data-ds-dark-theme']})
      return()=>observer.disconnect()},[])
    function download(){if(typeof html!=='string'||!html)return;const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='PAIR-KC-knowledge-graph.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);CONFIRM(false)}
    return h(Fragment,null,confirm&&h(Dialog,{title:'导出当前授权知识库图谱',onClose:()=>CONFIRM(false)},h('p',null,'导出的是当前已授权的知识库（并非当前切换查看的样例）。HTML 包含已发布 Wiki 正文及公开样例。'+(includeRaw?'本次还包含你已授权的原文 Markdown。':'')+' 请自行决定保存或分享。'),h('footer',{className:'kb-actions'},h(B,{onClick:()=>CONFIRM(false)},'取消'),h(B,{tone:'primary',onClick:download},'确认下载 HTML'))),
      h('section',{className:'fm-graph'},h('div',{className:'fm-graph-head'},h('div',null,h('span',{className:'fm-kicker'},'已发布 Wiki'+(includeRaw?' / 已授权原文':'')),h('h2',null,'知识图谱')),h('div',{className:'kb-actions'},canRaw&&h(B,{onClick:()=>onRaw(!includeRaw)},includeRaw?'只看 Wiki':'显示已授权原文节点'),allowExport&&h(B,{onClick:()=>CONFIRM(true)},'导出 HTML'),h('span',{className:'kb-muted'},Number.isInteger(nodes)?'本库：':'',[Number.isInteger(nodes)?nodes+' 个节点':'',Number.isInteger(edges)?edges+' 条关系':''].filter(Boolean).join(' · ')))),h('iframe',{ref:frame,onLoad:notifyTheme,className:'kb-frame',title:'KC 离线关系图与 Wiki 阅读器',sandbox:'allow-scripts',referrerPolicy:'no-referrer',srcDoc:html}))) }


  // Native project defaults and task overrides are distinct. This component cannot grant raw-document access.
  const hasBindings=c=>c?.projectBinding===true||c?.taskBinding===true||c?.documentBinding===true
  function Bindings({stamp,onApplied}){
    const [open,OPEN]=useState(false),[extraDocs,EXTRA]=useState(null),[d,D]=useState(null),[mode,MODE]=useState(''),[vault,V]=useState(''),[selection,SEL]=useState('documents'),[versions,VERS]=useState(new Map()),[message,MSG]=useState(''),[busy,BZ]=useState(false)
    const gate=useGate(),consent=useRef(null),mounted=useRef(false)
    const fp=JSON.stringify([scopeStamp(stamp?.scope),stamp?.selectedVaultId??null,stamp?.capabilities?.projectBinding===true,stamp?.capabilities?.taskBinding===true,stamp?.capabilities?.documentBinding===true])
    const close=()=>{gate.invalidate();mounted.current=false;OPEN(false);D(null);EXTRA(null);consent.current=null;VERS(new Map());MSG('');BZ(false)}
    useLayoutEffect(()=>{close();return()=>{gate.invalidate();mounted.current=false}},[fp])
    const modes=c=>[...(c?.taskBinding===true?[['task','本任务知识库']]:[]),...(c?.documentBinding===true?[['documents','本任务文档范围']]:[]),...(c?.projectBinding===true?[['project','项目默认知识库']]:[])]
    function launch(){if(!hasBindings(stamp?.capabilities))return;let target;try{target=consentSnapshot(stamp)}catch{return}
      consent.current=target;mounted.current=true;OPEN(true);BZ(true);D(null);MSG('');gate.run(s=>request('state',null,s,target.ifScope),x=>{if(!mounted.current||JSON.stringify(consentSnapshot(x))!==JSON.stringify(target))throw issue('SCOPE_REVOKED')
        if(!hasBindings(x.capabilities))throw issue('NOT_AUTHORIZED');D(x);MODE(modes(x.capabilities)[0][0]);V(x.selectedVaultId||'');SEL(x.selectionMode==='library'?'library':'documents')
        VERS(new Map(arr(x.effectiveDocVersions).filter(v=>v&&typeof v.docId==='string'&&typeof v.versionId==='string').map(v=>[vKey(v.docId,v.versionId),v])))},e=>{D(null);MSG(e.message)},()=>BZ(false))}
    const can=mode==='project'?d?.capabilities?.projectBinding===true:mode==='task'?d?.capabilities?.taskBinding===true:mode==='documents'&&d?.capabilities?.documentBinding===true
    const docs=(extraDocs||arr(d?.vault?.documents)).filter(x=>x.archived!==true)
    function listAvailable(){if(busy||d?.capabilities?.canListAvailableDocuments!==true)return;BZ(true);MSG('');gate.run(s=>request('context/listAvailableDocuments',consent.current,s),r=>{if(!Array.isArray(r.documents))throw issue('INVALID_RESPONSE');EXTRA(r.documents.slice(0,128))},e=>{MSG(e.message);if(scopeError(e)){D(null);EXTRA(null);consent.current=null}},()=>BZ(false))}
    const setVersion=(id,v,checked)=>VERS(prev=>nextPair(prev,id,v,checked))
    function save(){if(!can||busy||!consent.current)return;const guard=consent.current
      if(mode==='documents'&&!guard.expectedVaultId)return
      const route=mode==='documents'?'context/selectDocuments':'context/selectLibrary'
      const body=mode==='documents'?{mode:selection,docVersions:selection==='library'?[]:selectedVersions(docs,versions),...guard}:{for:mode,vaultId:vault||null,...guard}
      BZ(true);MSG('');gate.run(s=>request(route,body,s),state=>{if(!Array.isArray(state?.catalog)||!scopeStamp(state?.scope))throw issue('INVALID_RESPONSE');close();onApplied?.(state)},e=>{MSG(e.message);if(scopeError(e)){D(null);consent.current=null}},()=>BZ(false))}
    if(!hasBindings(stamp?.capabilities))return null
    return h(Fragment,null,h(B,{icon:'filter',onClick:launch,disabled:!scopeStamp(stamp.scope)},stamp.scope?.surface==='library-manager'?'项目知识库设置':'本任务资料'),
      open&&h(Dialog,{title:stamp.scope?.surface==='library-manager'?'项目知识库设置':'设置本任务资料',onClose:()=>{if(!busy)close()}},message&&h('p',{role:'alert',className:'kb-warning'},message),!d?h('p',{role:'status'},busy?'正在核对本任务可用的资料…':'资料已失效，请关闭后重新选择。'):
        h(Fragment,null,h('label',{className:'kb-field'},'设置范围',h('select',{value:mode,disabled:busy,onChange:e=>MODE(e.target.value)},...modes(d.capabilities).map(([k,l])=>h('option',{key:k,value:k},l)))),
        mode!=='documents'?h(Fragment,null,h('label',{className:'kb-field'},mode==='project'?'项目默认知识库':'仅此任务使用',h('select',{value:vault,disabled:busy,onChange:e=>V(e.target.value)},h('option',{value:''},mode==='task'?'使用项目默认库':'不指定默认库'),...arr(d.catalog).map(v=>h('option',{key:v.id,value:v.id},txt(v.label))))),h('p',{className:'kb-muted'},mode==='project'?'其他任务在没有单独选择时可使用这个库；不会把原件交给 Agent。':'只改变当前任务的选择，不改项目默认库。')):
        h(Fragment,null,h('label',{className:'kb-field'},'知识范围',h('select',{value:selection,disabled:busy,onChange:e=>SEL(e.target.value)},h('option',{value:'documents'},'仅以下版本'),h('option',{value:'library'},'本库已发布 Wiki'))),
          selection==='library'?h('p',{className:'kb-muted'},'允许此任务检索整库已发布 Wiki；不因此获得全部原件。'):h(Fragment,null,h('p',{className:'kb-muted'},'只使用选中的版本。全部取消表示本任务不使用文档，不会自动扩展到整库。'),d.capabilities?.canListAvailableDocuments===true&&!extraDocs&&h(B,{disabled:busy,onClick:listAvailable},'选择其他获准版本'),docs.length?h('ul',{className:'kb-list'},...docs.map(doc=>{const vv=arr(doc.versions),title=txt(doc.title||doc.displayName),rows=vv.map((v,i)=>h('label',{key:v.versionId,className:'kb-versionRow'},h('input',{type:'checkbox',disabled:busy,checked:versions.has(vKey(doc.docId,v.versionId)),onChange:e=>setVersion(doc.docId,v.versionId,e.target.checked)}),' ',vv.length===1?title:title+' · '+versionName(v,i)+' · '+txt(v.versionId,10)));return h('li',{key:doc.docId},vv.length>1?h('details',null,h('summary',null,title+' · '+vv.length+' 个版本'),...rows):rows)})):h('p',null,'尚无可选择的文档版本。'))),
        h('footer',{className:'kb-actions'},h(B,{disabled:busy,onClick:close},'取消'),h(B,{tone:'primary',disabled:busy||!can||mode==='documents'&&!d.selectedVaultId,onClick:save},mode==='documents'?'确认文档范围':mode==='project'?'保存项目默认':'应用于本任务')))))}

  const schemaId=id=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(id)
  const schemaLabel=v=>typeof v==='string'&&v.trim().length>0&&v.length<=160&&!/[\x00-\x1f]/.test(v)
  const stockIds=['general-v1','product-v1']
  const copySchema=s=>({templateId:txt(s?.templateId,64),label:txt(s?.label,160),levels:arr(s?.levels).slice(0,8).map(x=>({id:txt(x.id,64),label:txt(x.label,160)})),fields:arr(s?.fields).slice(0,32).map(x=>({id:txt(x.id,64),label:txt(x.label,160),type:x.type==='enum'?'enum':'text',required:x.required===true,...(x.type==='enum'?{options:arr(x.options).slice(0,40).map(v=>txt(v,160))}:{})}))})
  function SchemaEditor({schema,change,isNew,busy}){
    const update=(k,v)=>change({...schema,[k]:v}),rows=(k,rows)=>h('section',{className:'kb-schemaGroup'},h('h3',null,k==='levels'?'知识层级（从上到下）':'页面字段'),h('div',{className:'kb-schemaRows'},...rows.map((row,i)=>h('fieldset',{key:i,disabled:busy,className:'kb-schemaRow'},h('legend',null,(k==='levels'?'层级 ':'字段 ')+(i+1)),
      h('label',{className:'kb-field'},'名称',h('input',{value:row.label,maxLength:160,onChange:e=>update(k,rows.map((a,j)=>j===i?{...a,label:e.target.value}:a))})),
      h('label',{className:'kb-field'},'标识',h('input',{value:row.id,maxLength:64,placeholder:k==='levels'?'product-family':'conditions',onChange:e=>update(k,rows.map((a,j)=>j===i?{...a,id:e.target.value}:a))})),
      k==='fields'&&h('label',{className:'kb-field'},'类型',h('select',{value:row.type,onChange:e=>update(k,rows.map((a,j)=>j===i?{...a,type:e.target.value}:a))},h('option',{value:'text'},'文本'),h('option',{value:'enum'},'选项'))),
      k==='fields'&&row.type==='enum'&&h('label',{className:'kb-field'},'可选值（每行一个）',arr(row.options).length>40&&h('span',{role:'alert',className:'kb-warning'},'已超过 40 项；请精简后预览，不会截掉已输入的内容。'),h('textarea',{rows:3,maxLength:16384,value:arr(row.options).join('\n'),onChange:e=>update(k,rows.map((a,j)=>j===i?{...a,options:e.target.value.split('\n')}:a))})),
      k==='fields'&&h('label',null,h('input',{type:'checkbox',checked:row.required,onChange:e=>update(k,rows.map((a,j)=>j===i?{...a,required:e.target.checked}:a))}),' 必填'),
      k==='levels'&&h('div',{className:'kb-actions'},h(B,{disabled:busy||i===0,onClick:()=>{const a=rows.slice();[a[i-1],a[i]]=[a[i],a[i-1]];update(k,a)}},'上移'),h(B,{disabled:busy||i===rows.length-1,onClick:()=>{const a=rows.slice();[a[i+1],a[i]]=[a[i],a[i+1]];update(k,a)}},'下移')),
      h(B,{disabled:busy,onClick:()=>update(k,rows.filter((_,j)=>j!==i))},'移除'+(k==='levels'?'此层':'字段'))))),h(B,{icon:'plus',disabled:busy||rows.length>=(k==='levels'?8:32),onClick:()=>update(k,[...rows,k==='levels'?{id:'',label:''}:{id:'',label:'',type:'text',required:false}])},k==='levels'?'添加层级':'添加字段'))
    return h(Fragment,null,h('label',{className:'kb-field'},'模板名称',h('input',{value:schema.label,maxLength:160,disabled:busy,onChange:e=>update('label',e.target.value)})),h('label',{className:'kb-field'},'模板标识',h('input',{value:schema.templateId,maxLength:64,disabled:busy||!isNew,onChange:e=>update('templateId',e.target.value)})),rows('levels',schema.levels),rows('fields',schema.fields))}
  function validSchema(s){if(!schemaId(s.templateId)||stockIds.includes(s.templateId)||!schemaLabel(s.label)||s.levels.length===0||s.levels.length>8||s.fields.length>32)return false
    return [s.levels,s.fields].every(list=>new Set(list.map(x=>x.id)).size===list.length&&list.every(x=>schemaId(x.id)&&schemaLabel(x.label)&&(x.type!=='enum'||arr(x.options).length&&x.options.length<=40&&x.options.every(schemaLabel)&&new Set(x.options.map(s=>s.trim())).size===x.options.length)))}
  function templateImpactLabel(c){const [k,id]=txt(c).split(':');const copy={CUSTOM_TEMPLATE_VERSION_REQUIRED:'需补模板版本标识',CUSTOM_TEMPLATE_CLASSIFICATION_REQUIRED:'知识层级需重新归类',CUSTOM_TEMPLATE_UNKNOWN_DECLARATION_INVALID:'待确认字段的说明需修订',CUSTOM_TEMPLATE_FIELDS_REQUIRED:'需补规范字段',CUSTOM_TEMPLATE_UNKNOWN_FIELD:'包含新模板未声明的字段',CUSTOM_TEMPLATE_UNKNOWN_CONFLICT:'字段已有值又标成待确认',CUSTOM_TEMPLATE_FIELD_REQUIRED:'必填字段缺少依据',CUSTOM_TEMPLATE_FIELD_INVALID:'字段值不符合新模板'};return (copy[k]||'需按新模板复核')+(id?'：'+id:'')}
  function Templates({data,chosenVersions,allowCompile,onDraft,onChange,close,initialReview=null}){
    const [candidate,CID]=useState(null),[items,SET]=useState([]),[mode,MODE]=useState(initialReview?'review':'list'),[schema,SCHEMA]=useState(null),[base,BASE]=useState(null),[review,REV]=useState(initialReview),[msg,MSG]=useState(''),[busy,BZ]=useState(false)
    const gate=useGate(),guard=useMemo(()=>consentSnapshot(data),[]),current=data?.vault?.template||{},cap=data?.capabilities||{}
    const call=(operation,ok)=>{if(busy)return;BZ(true);MSG('');gate.run(operation,ok,e=>{MSG(e.message);if(scopeError(e)){MODE('lost');SET([]);SCHEMA(null);REV(null)}},()=>BZ(false))}
    const load=()=>call(s=>request('templates/list',guard,s),x=>{if(!Array.isArray(x.templates))throw issue('INVALID_RESPONSE');SET(x.templates.slice(0,128));MODE('list')})
    useEffect(()=>{if(!initialReview)load()},[])
    const start=(x,asNew=false)=>{CID(null);const y=copySchema(x||{levels:[{id:'product',label:'产品'}]});if(asNew){y.templateId='';y.label=(y.label||'模板')+'（副本）';if(!y.levels.length)y.levels=[{id:'product',label:'产品'}]}SCHEMA(y);BASE(asNew?null:x?.version??null);MODE('edit');REV(null);MSG('')}
    const prepare=()=>{if(!schema||!validSchema(schema)||cap.templateEdit!==true)return;const submitted=copySchema(schema)
      call(async s=>{let id=candidate;if(!id){const d=await startPrivate(()=>request('templates/prepare',{schema:submitted,...(base!==null?{baseVersion:base}:{}),...guard},s),s,()=>MODE('unknown'));id=d.draftId;CID(id);MODE('await-preview')}
        const p=await previewRequest('templates/preview',{draftId:id,...guard},s);if(p.draftId!==id||p.canApprove===true&&!/^[a-f0-9]{64}$/i.test(p.reviewDigest||''))throw issue('INVALID_RESPONSE');return p},p=>{REV(p);MODE('review')})}
    const approve=()=>{if(!review||cap.canApprove!==true||cap.templateEdit!==true||review.canApprove!==true||!/^[a-f0-9]{64}$/i.test(review.reviewDigest||''))return
      call(async s=>{try{return await request('templates/approve',{draftId:review.draftId,reviewDigest:review.reviewDigest,...guard},s)}catch(e){if(['NETWORK','INVALID_RESPONSE'].includes(e.code))throw new Error('结果尚未确认，请重新打开模板列表核对版本。');throw e}},r=>{if(r?.committed!==true)throw new Error('模板保存结果尚未确认，请重新打开模板列表核对。');if(r.scopeCurrent===false){SET([]);REV(null);SCHEMA(null);MODE('lost');MSG('模板版本已经保存。任务授权已改变，请关闭后重新核对。');return}MODE('saved');REV(null);onChange?.()})}
    const reject=()=>{if(!review?.draftId||!cap.canReject||cap.templateEdit!==true)return;call(s=>request('draft/reject',{draftId:review.draftId,...guard},s),r=>{if(!rejectedReceipt(r))throw new Error('模板草稿是否拒绝尚未确认，请重新打开核对。');REV(null);if(r.scopeCurrent===false){SET([]);SCHEMA(null);MODE('lost');MSG('模板草稿已拒绝；任务授权已变更，正式模板未改。');return}MODE('rejected');onChange?.()})}
    const migrate=()=>{if(!schema||!base||!chosenVersions.length||allowCompile!==true||cap.canCompile!==true)return;call(s=>request('draft/prepare',{templateId:schema.templateId,templateVersion:base,docVersions:chosenVersions,...guard},s),d=>{if(typeof d.draftId!=='string')throw issue('INVALID_RESPONSE');onDraft(d)})}
    const summary=x=>x?h(Fragment,null,h('p',null,arr(x.levels).map(l=>txt(l.label)).join(' › ')||'未指定层级'),h('p',{className:'kb-muted'},arr(x.fields).map(f=>txt(f.label)+(f.required?'（必填）':'')).join('、')||'无页面字段')):h('p',{className:'kb-muted'},'无旧版本')
    return h(Dialog,{title:'Wiki 组织模板',onClose:()=>{if(!busy)close()},wide:mode==='review'||mode==='edit'},msg&&h('p',{role:'alert',className:'kb-warning'},msg),busy&&h('p',{role:'status'},'正在核对模板…'),
      mode==='list'&&h(Fragment,null,h('p',{className:'kb-muted'},'模板决定知识层级和页面字段。保存新版本不会自动重写已发布的 Wiki。'),h('ul',{className:'kb-list'},...items.map(x=>h('li',{key:x.templateId+':'+x.version},h('div',{className:'kb-line'},h('strong',null,txt(x.label)||txt(x.templateId)),h(Chip,null,'v'+x.version),x.templateId===current.templateId&&x.version===current.version&&h(Chip,{tone:'green'},'本库当前')),summary(x),h('div',{className:'kb-actions'},h(B,{disabled:busy||cap.templateEdit!==true,onClick:()=>start(x,x.stock===true||stockIds.includes(x.templateId)||items.some(t=>t.templateId===x.templateId&&Number(t.version)>Number(x.version)))},x.stock===true||stockIds.includes(x.templateId)||items.some(t=>t.templateId===x.templateId&&Number(t.version)>Number(x.version))?'复制为新模板':'编辑下一版'),h(B,{disabled:busy||!chosenVersions.length||allowCompile!==true||cap.canCompile!==true,onClick:()=>{SCHEMA(copySchema(x));BASE(x.version);MODE('migrate')}},'预览迁移'))))),h(B,{icon:'plus',disabled:busy||cap.templateEdit!==true,onClick:()=>start(null)},'新建模板'),!chosenVersions.length&&h('p',{className:'kb-muted'},'要预览迁移，请先在文档页选择本次编译的原件版本。')),
      mode==='unknown'&&h(B,{onClick:close},'返回知识库核对'),mode==='await-preview'&&!busy&&h(Fragment,null,h('p',null,'模板草稿已创建。重试只读取这份草稿，不会创建另一份。'),h(B,{onClick:prepare},'重试读取模板影响')),
      mode==='edit'&&schema&&h(Fragment,null,h(SchemaEditor,{schema,change:SCHEMA,isNew:base===null,busy}),h('p',{className:'kb-muted'},'标识用小写字母开头，可含数字或短横线。最多 8 层、32 个字段。'),h('footer',{className:'kb-actions'},h(B,{disabled:busy,onClick:()=>MODE('list')},'返回模板'),h(B,{tone:'primary',disabled:busy||!validSchema(schema),onClick:prepare},'预览模板变更'))),
      mode==='review'&&review&&h(Fragment,null,h('div',{className:'kb-columns'},h('section',null,h('h3',null,'此前版本'),summary(review.before||review.prior)),h('section',null,h('h3',null,'候选版本'),summary(review.after||review.schema))),h('h3',null,'对现有页面的影响'),arr(review.impact).length?h('ul',{className:'kb-list'},...arr(review.impact).slice(0,128).map((n,i)=>h('li',{key:i},txt(n.path),h('p',{className:'kb-muted'},[...arr(n.missingLevels),...arr(n.missingFields)].map(z=>txt(z)).join('、')||templateImpactLabel(n.code))))):h('p',null,'未列出受影响的页面。'),...arr(review.findings).map((f,i)=>h('p',{className:'kb-warning',key:i},txt(f?.message||f?.code||f))),h('footer',{className:'kb-actions'},h(B,{disabled:busy,onClick:load},'返回模板列表'),cap.canReject&&h(B,{disabled:busy,onClick:()=>MODE('confirm-reject')},'拒绝模板草稿'),h(B,{tone:'primary',disabled:busy||!cap.canApprove||!review.canApprove,onClick:approve},'批准并保存模板版本'))),
      mode==='confirm-reject'&&h(Fragment,null,h('p',null,'拒绝只会丢弃这个候选模板，不会修改当前模板或 Wiki。'),h(B,{disabled:busy,onClick:()=>MODE('review')},'返回审阅'),h(B,{disabled:busy||!cap.canReject,onClick:reject},'确认拒绝模板草稿')),mode==='rejected'&&h(Fragment,null,h('p',null,'已拒绝候选模板，当前模板未改。'),h(B,{onClick:load},'查看模板列表')),
      mode==='migrate'&&schema&&h(Fragment,null,h('h3',null,schema.label+' · v'+base),summary(schema),h('p',null,'把选中的 '+chosenVersions.length+' 个文档版本交给当前 Agent 生成迁移草稿。完成差异审阅并批准之前，正式 Wiki 和本库模板都不变。'),h(B,{tone:'primary',disabled:busy||allowCompile!==true||!chosenVersions.length,onClick:migrate},'生成迁移草稿')),
      mode==='saved'&&h(Fragment,null,h('h3',null,'模板版本已保存'),h('p',null,'当前知识库没有切换模板，已发布页面没有改变。'),h(B,{onClick:load},'查看模板列表')))}

  function documentReview(d,id,action){if(!d||d.draftId!==id||typeof d.docId!=='string'||!['archive','restore'].includes(d.action)||action&&d.action!==action||typeof d.before?.archived!=='boolean'||typeof d.after?.archived!=='boolean'||d.before.archived===d.after.archived||d.after.archived!==(d.action==='archive')||d.retainsOriginals!==true||!Array.isArray(d.versions)||!Array.isArray(d.impact)||d.canApprove===true&&!/^[a-f0-9]{64}$/i.test(d.reviewDigest||''))throw issue('INVALID_RESPONSE');return d}
  function ArchiveReview({data,action,docId,docName,initial,close,complete}){
    const [candidate,CID]=useState(initial?.draftId||null),[item,ITEM]=useState(initial||null),[stage,STAGE]=useState(initial?'review':'intent'),[error,ERROR]=useState(''),[busy,BUSY]=useState(false)
    const guard=useMemo(()=>consentSnapshot(data),[]),cap=data.capabilities||{},gate=useGate(),label=(item?.action||action)==='restore'?'恢复':'归档'
    const call=(fn,accept)=>{if(busy)return;BUSY(true);ERROR('');gate.run(fn,accept,e=>{ERROR(e.message);if(scopeError(e)){ITEM(null);STAGE('lost')}},()=>BUSY(false))}
    const prepare=()=>{if(cap.documentLifecycle!==true)return;call(async s=>{let id=candidate;if(!id){const d=await startPrivate(()=>request('documents/action/prepare',{docId,action,...guard},s),s,()=>STAGE('unknown'));id=d.draftId;CID(id);STAGE('await-preview')}const p=documentReview(await previewRequest('documents/action/preview',{draftId:id,...guard},s),id,action);if(p.docId!==docId)throw issue('INVALID_RESPONSE');return p},p=>{ITEM(p);STAGE('review')})}
    const decide=verdict=>{if(!item||cap.documentLifecycle!==true||verdict==='approve'&&(!cap.canApprove||!item.canApprove)||verdict==='reject'&&!cap.canReject)return
      call(async s=>{try{return await request(verdict==='approve'?'documents/action/approve':'draft/reject',{draftId:item.draftId,reviewDigest:item.reviewDigest,...guard},s)}catch(e){if(['NETWORK','INVALID_RESPONSE'].includes(e.code))throw new Error('操作结果尚未确认，请核对文档和版本记录，不要重复提交。');throw e}},r=>{if(verdict==='approve'&&r.committed!==true||verdict==='reject'&&!rejectedReceipt(r))throw new Error('操作结果尚未确认，请重新打开核对。');if(verdict==='approve'&&r.scopeCurrent!==false&&(r.action!==item.action||r.docId!==item.docId||r.archived!==item.after.archived))throw new Error('变更已提交，但未取得匹配的文档回执，请重新打开核对。');complete(r,verdict==='approve'?('已'+label+'文档，原件和旧引用均保留。'):'已拒绝，文档状态没有改变。')})}
    return h(Dialog,{title:label+'文档',wide:stage==='review',onClose:()=>{if(!busy)close()}},error&&h('p',{role:'alert',className:'kb-warning'},error),busy&&h('p',{role:'status'},'正在核对文档与版本…'),
      stage==='unknown'&&h(B,{onClick:close},'返回知识库核对'),stage==='await-preview'&&!busy&&h(Fragment,null,h('p',null,'文档状态变更草稿已创建，原件和文档状态都未改变。重试只读取已有草稿。'),h(B,{onClick:prepare},'重试读取文档影响')),
      stage==='intent'&&h(Fragment,null,h('h3',null,txt(docName)||'此文档'),h('p',null,label==='归档'?'归档后不再出现在默认选择中。原件、版本和已发布页面里的引用都会保留。':'恢复后重新出现在可选择的文档中。不会生成新版本，也不会自动修改 Wiki。'),h(B,{tone:'primary',disabled:busy,onClick:prepare},'预览'+label+'影响')),
      stage==='review'&&item&&h(Fragment,null,h('h3',null,txt(item.title)),h('p',null,(item.before.archived?'已归档':'使用中')+' → '+(item.after.archived?'已归档':'使用中')+' · 保留原件'),h('h3',null,'受影响的已发布页面'),item.impact.length?h('ul',{className:'kb-list'},...item.impact.map((n,i)=>h('li',{key:n.path||i},txt(n.title)||labelPath(n.path),' · ',arr(n.refs).length+' 处引用'))):h('p',null,'未列出引用此文档的授权页面。'),h('h3',null,'保留的原件版本'),h('ul',{className:'kb-list'},...item.versions.map(v=>h('li',{key:v.versionId},txt(v.versionId,36),' · ',v.sourceIntegrity==='verified'?'原件已核对':'原件暂不可核对'))),...arr(item.findings).map((f,i)=>h('p',{key:i,className:'kb-warning'},f?.code==='ORIGINAL_UNAVAILABLE'?'有原件版本暂不可读取，不能据此验证内容。':txt(f?.message||f?.code))),h('footer',{className:'kb-actions'},cap.canReject&&h(B,{disabled:busy,onClick:()=>STAGE('reject')},'拒绝变更'),h(B,{tone:'primary',disabled:busy||!cap.canApprove||!item.canApprove,onClick:()=>decide('approve')},'批准'+label))),
      stage==='reject'&&h(Fragment,null,h('p',null,'只丢弃此候选变更，文档状态与原件不变。'),h(B,{disabled:busy,onClick:()=>STAGE('review')},'返回预览'),h(B,{disabled:busy,onClick:()=>decide('reject')},'确认拒绝变更')))}
  // A human invokes this on a native task. The host returns only the explicitly selected
  // excerpt; no ambient transcript, DOM selection or clipboard APIs are used.
  function Distill({stamp,resumeId=null,done,cancel}){const [stage,ST]=useState('idle'),[sel,SEL]=useState(null),[msg,MSG]=useState(''),[busy,BZ]=useState(false)
    const gate=useGate(),scope=scopeStamp(stamp?.scope),marker=JSON.stringify([scope,stamp?.selectedVaultId,stamp?.scope?.turnId??null]),current=useRef(marker),consent=useRef(null),cap=stamp?.capabilities||{}
    useLayoutEffect(()=>{current.current=marker;consent.current=null;gate.invalidate();SEL(null);MSG('');ST('idle');BZ(false);return()=>{consent.current=null;gate.invalidate()}},[marker,gate])
    if(!scope||!stamp?.selectedVaultId||cap.distill!==true)return null
    const guarded=(fn,accept)=>{if(busy)return;BZ(true);MSG('');const m=marker;gate.run(fn,r=>{if(current.current===m)accept(r)},e=>{if(current.current===m){MSG(e.message);if(scopeError(e)){SEL(null);ST('ended')}}},()=>{if(current.current===m)BZ(false)})}
    const requestSelection=()=>{consent.current=consentSnapshot(stamp);const g=consent.current;ST('review');SEL(null)
      guarded(async s=>{const r=await request('distill/selection',g,s);if(r?.available===false)return null
        const id=r?.selectionReceiptId,sha=r?.excerptSha256,text=r?.selectedText
        if(typeof id!=='string'||!id||id.length>260||typeof text!=='string'||!text.trim()||text.includes('\u0000')||!/^([a-f0-9]{64})$/i.test(sha||'')||r.vaultId!==undefined&&r.vaultId!==g.expectedVaultId||r.sessionId!==undefined&&r.sessionId!==g.ifScope.sessionId)throw issue('INVALID_RESPONSE')
        const bytes=new TextEncoder().encode(text);if(bytes.length>256*1024||!globalThis.crypto?.subtle)throw issue('SOURCE_CHECK_UNAVAILABLE')
        const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(sha.toLowerCase()!==actual)throw issue('ORIGINAL_CHANGED');return {selectionReceiptId:id,excerptSha256:actual,selectedText:text,vaultLabel:txt(r.vaultLabel)||txt(stamp.vault?.label)||g.expectedVaultId,selectedAt:r.selectedAt}},r=>{SEL(r);if(!r)MSG('请先在当前对话中明确选择要沉淀的片段。不会读取整段对话。')})}
    const confirm=()=>{if(!sel||!consent.current)return;const g=consent.current
      guarded(async s=>{const x={selectionReceiptId:sel.selectionReceiptId,excerptSha256:sel.excerptSha256,...g};let r;try{r=await request(resumeId?'draft/resume':'distill/prepare',resumeId?{...x,draftId:resumeId}:x,s)}catch(e){if(ambiguous(e)){SEL(null);ST('ended');throw issue('DRAFT_BEGIN_UNKNOWN')}throw e}
        if(r?.draftCommitted===true&&r.scopeCurrent===false){SEL(null);ST('ended');throw issue('DRAFT_SAVED_SCOPE_LOST')}if(typeof r?.draftId!=='string'||!r.draftId||resumeId&&r.draftId!==resumeId){SEL(null);ST('ended');throw issue('DRAFT_BEGIN_UNKNOWN')}return {draftId:r.draftId,status:r.status,mode:'distill',agentHandoff:r.agentHandoff?{status:r.agentHandoff.status}:undefined}},d=>{SEL(null);ST('done');done?.(d)})}
    const close=()=>{if(busy)return;SEL(null);MSG('');ST('idle');consent.current=null;cancel?.()}
    return h(Fragment,null,stage==='idle'&&(resumeId?h(Dialog,{title:'恢复会话选段草稿',onClose:close},h('p',null,'该草稿只能用当前会话中同一已授权选段恢复；不会读取其他对话。'),h(B,{disabled:busy,onClick:requestSelection},'核对原会话选段')):h(B,{disabled:busy,onClick:requestSelection},'从对话选段建草稿')),stage==='review'&&h(Dialog,{title:'将当前选段整理为 Wiki 草稿',onClose:close,wide:false},busy&&h('p',{role:'status'},'正在核对本次明确选中的片段…'),msg&&h('p',{role:'alert',className:'kb-warning'},msg),sel&&h(Fragment,null,h('h3',null,'目标库：',sel.vaultLabel),h('p',{className:'kb-muted'},'来源：当前对话的用户选段',sel.selectedAt?' · '+date(sel.selectedAt):''),h('pre',{className:'kb-excerpt'},sel.selectedText),h('p',null,'知识库本次只登记上方选段作为来源。当前 Agent 正常对话仍可能携带已有会话上下文；已选模型或外部供应商可能接收内容。这是对话来源，不是工程事实；审阅并批准后才会发布。'),h(B,{tone:'primary',disabled:busy,onClick:confirm},resumeId?'同意并恢复该草稿':'同意，仅用此选段生成草稿'))),stage==='done'&&h('div',null,h('p',{role:'status'},'会话选段草稿已准备。请到知识库的待审列表核对，尚未发布。'),!resumeId&&h(B,{onClick:requestSelection},'核对另一段选文')),stage==='ended'&&msg&&h('p',{role:'alert'},msg))}


  // Private conversation excerpts never enter the profile manager's catalogue.
  // Mount only after the human opens review in the real originating Session.
  function PrivateTaskDrafts({sessionId,getCurrent,initialId=null,onClose,pdfT}){
    const gate=useGate(),visible=useVisibility(),held=useRef(null),writing=useRef(false),live=useRef(true)
    const [catalog,CAT]=useState(null),[picked,PICK]=useState(null),[preview,PRE]=useState(null),[evidence,EV]=useState(null),[busy,BUSY]=useState(false),[error,ERR]=useState(''),[dead,DEAD]=useState(false),[result,RESULT]=useState('')
    const same=()=>live.current&&getCurrent()===true&&!document.hidden&&navigator.onLine!==false
    const forget=()=>{held.current=null;PRE(null);EV(null);CAT(null);PICK(null);DEAD(true)}
    const verify=(x,guard)=>{if(!same()||!sessionLeaseMatches(x?.scope,sessionId)||x.selectionMode!=='library'||!usableNativeSession(x.selectedVaultId)||
      guard&&JSON.stringify(consentSnapshot(x))!==JSON.stringify(guard))throw issue('SCOPE_REVOKED');return consentSnapshot(x)}
    async function current(s,guard){s.throwIfAborted();if(!same())throw issue('SCOPE_REVOKED');const x=await request('scope',null,s,{sessionId});verify(x,guard);return x}
    function run(op,accept){if(dead||!same()||writing.current)return;BUSY(true);ERR('');gate.run(op,x=>{if(same())accept(x)},e=>{if(scopeError(e)||authorityError(e))forget();ERR(e.message)},()=>BUSY(false))}
    function load(){
      const prior=held.current
      run(async s=>{const stamp=await current(s,prior);const guard=consentSnapshot(stamp),x=await request('state',null,s,{sessionId});verify(x,guard)
        if(x.capabilities?.nativeMessageDistill!==true&&x.capabilities?.nativeHistoryDistill!==true||x.capabilities?.distill!==true)throw issue('DISTILL_CONSENT_REQUIRED')
        await current(s,guard);return {guard,canApprove:x.capabilities.canApprove===true,canReject:x.capabilities.canReject===true,
          drafts:arr(x.activeDrafts??x.vault?.activeDrafts).filter(d=>d.mode==='distill'&&usableNativeSession(d.draftId))}},x=>{held.current=x.guard;CAT(x)})
    }
    useLayoutEffect(()=>{live.current=true;return()=>{live.current=false}},[])
    useEffect(()=>{if(!visible){gate.invalidate();forget();return}load();const c=new AbortController();let checking=false;const timer=setInterval(async()=>{const guard=held.current;if(checking||!guard||writing.current)return;checking=true
      try{await current(c.signal,guard)}catch(e){if(!c.signal.aborted){gate.invalidate();forget();ERR(e.message)}}finally{checking=false}},2200)
      return()=>{c.abort();clearInterval(timer)}},[sessionId,visible])
    function read(id){
      const guard=held.current;if(!guard||!catalog?.drafts.some(d=>d.draftId===id))return
      PICK(id);PRE(null);EV(null);run(async s=>{await current(s,guard);const p=await previewRequest('draft/preview',{...guard,draftId:id},s)
        if(p.draftId!==id||!Array.isArray(p.changes)||p.canApprove===true&&!/^[a-f0-9]{64}$/.test(p.reviewDigest||''))throw issue('INVALID_RESPONSE')
        const d=p.distillation;if(typeof d?.selectedText!=='string'||!d.selectedText||d.selectedText.length>262144||!globalThis.crypto?.subtle||!/^[a-f0-9]{64}$/.test(d.excerptSha256||''))throw issue('SOURCE_CHECK_UNAVAILABLE')
        const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(d.selectedText))),b=>b.toString(16).padStart(2,'0')).join('')
        if(actual!==d.excerptSha256)throw issue('SOURCE_CHECK_UNAVAILABLE');await current(s,guard);return p},PRE)
    }
    function decide(verdict){
      if(writing.current||busy||!same()||dead||!preview||preview.draftId!==picked||!held.current||!catalog||!catalog.drafts.some(d=>d.draftId===picked))return
      const approve=verdict==='approve',digest=preview.reviewDigest,guard=held.current
      if(!/^[a-f0-9]{64}$/.test(digest||'')||(approve?(!preview.canApprove||!catalog.canApprove):!catalog.canReject))return
      writing.current=true;BUSY(true);ERR('');gate.run(async s=>{await current(s,guard)
        const r=await request('draft/'+verdict,{...guard,draftId:picked,...(approve?{reviewDigest:digest}:{ifReviewDigest:digest})},s)
        if(approve?r?.committed!==true:!rejectedReceipt(r))throw issue('INVALID_RESPONSE');return r
      },r=>{forget();RESULT(approve?'已批准这份选段草稿。未选中的会话内容没有进入知识库。':'已拒绝草稿。没有发布本次选段。')},e=>{forget();ERR(ambiguous(e)?'操作结果未确认，请返回本次会话核对，不要重复提交。':e.message)},()=>{writing.current=false;BUSY(false)})
    }
    function locate(ref){const g=held.current;if(!isRef(ref)||!g)return;run(async s=>{await current(s,g);const r=await request('evidence/resolve',{...g,...normalRef(ref)},s);await current(s,g);if(anchorKey(r)!==anchorKey(ref))throw issue('INVALID_RESPONSE');return {...r,readGuard:g}},EV)}
    if(!visible||dead||!same())return h(Dialog,{title:'本会话的选段草稿',onClose},h('p',{role:result?'status':'alert'},result||error||'本次会话的资料权限已改变。'),h(B,{onClick:onClose},'返回对话'))
    if(evidence)return h(Dialog,{title:'查阅原文',onClose:()=>EV(null)},h(Locate,{ev:evidence,onScopeLost:forget,pdfT}))
    if(picked)return h(Review,{preview,busy,error,locate,canApprove:catalog?.canApprove,canReject:catalog?.canReject,approve:()=>decide('approve'),reject:()=>decide('reject'),refresh:()=>read(picked),
      onClose:()=>{if(writing.current)return;gate.invalidate();BUSY(false);PRE(null);PICK(null);ERR('')}})
    return h(Dialog,{title:'本会话的选段草稿',onClose:()=>{if(!writing.current)onClose()}},h('p',{className:'kb-muted'},'这里仅列出当前对话在当前库内留下的私人选段草稿。选中草稿才读取已确认的原话，不会打开其他会话。'),
      busy&&h('p',{role:'status'},'正在核对本会话的待审草稿…'),error&&h('p',{role:'alert'},error),catalog?.drafts.map((d,i)=>h(B,{key:d.draftId,onClick:()=>read(d.draftId),disabled:busy},d.draftId===initialId?'查看刚创建的选段草稿':'审阅选段草稿 '+(i+1))),
      catalog&&!catalog.drafts.length&&h('p',null,'本会话没有可审阅的选段草稿。'),h('footer',{className:'kb-actions'},h(B,{onClick:load,disabled:busy},'刷新待审列表'),h(B,{onClick:onClose,disabled:writing.current},'返回对话')))
  }
  const draftLabel=s=>({'waiting-agent':'等待 Agent','agent-starting':'正在交给 Agent','agent-started':'已交给会话，等待执行','agent-handoff-failed':'未能交给 Agent',ready:'待审阅',draft:'草稿',previewed:'已生成预览',submitted:'待审阅',pending:'待处理',failed:'编译失败'})[s]||'待审草稿'
  function DistillHistory({data,onClose,onDraft}){
    const [phase,PHASE]=useState('intro'),[page,PAGE]=useState(null),[choices,CHOOSE]=useState([]),[selected,SELECTED]=useState(null),[busy,BUSY]=useState(false),[error,ERR]=useState('')
    const gate=useGate(),guard=useRef({...consentSnapshot(data),expectedSnapshotId:data.vault?.snapshotId}).current,offers=useRef(null),receipt=useRef(null),admitted=useRef(false),running=useRef(false)
    const call=(r,body,s)=>request(r,{...body,...guard},s)
    function cancel(){const selection=receipt.current,offer=offers.current;if(admitted.current||!selection&&!offer)return;offers.current=null;receipt.current=null;void call('distill/message/cancel',selection?{selectionReceiptId:selection}:{offerId:offer},AbortSignal.timeout(3000)).catch(()=>{})}
    useEffect(()=>()=>cancel(),[])
    function close(){if(running.current)return;cancel();onClose()}
    function run(op,done){if(running.current)return;running.current=true;BUSY(true);ERR('');gate.run(op,x=>{try{done(x)}catch(e){ERR(e.message||'操作结果无法核对。')}},e=>ERR(e.message||'操作未完成。'),()=>{running.current=false;BUSY(false)})}
    function accept(x){if(!x||typeof x.offerId!=='string'||!Array.isArray(x.messages)||!x.window||offers.current&&offers.current!==x.offerId)throw issue('INVALID_RESPONSE');offers.current=x.offerId;PAGE(x);PHASE('choose')}
    function open(){cancel();CHOOSE([]);PAGE(null);run(s=>call('distill/history/open',{confirmed:true},s),accept)}
    function earlier(){if(!page?.nextCursor)return;run(s=>call('distill/history/page',{offerId:offers.current,cursor:page.nextCursor},s),accept)}
    const same=(a,b)=>a.seq===b.seq&&a.messageId===b.messageId&&a.blockIndex===b.blockIndex&&a.start===b.start&&a.end===b.end
    function add(x){if(x.start>=x.end)return;CHOOSE(prev=>prev.some(y=>same(y,x))?prev:[...prev.filter(y=>!(y.seq===x.seq&&y.messageId===x.messageId&&y.blockIndex===x.blockIndex&&y.start<x.end&&x.start<y.end)),x])}
    function select(){if(!choices.length||!offers.current)return;run(async s=>{const x=await call('distill/history/select',{offerId:offers.current,selections:choices},s);if(!x?.available||typeof x.selectedText!=='string'||typeof x.selectionReceiptId!=='string'||!/^([a-f0-9]{64})$/.test(x.excerptSha256)||x.vaultId!==guard.expectedVaultId||x.sessionId!==guard.ifScope.sessionId)throw issue('INVALID_RESPONSE');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x.selectedText)))).map(n=>n.toString(16).padStart(2,'0')).join('');if(hash!==x.excerptSha256)throw issue('INVALID_RESPONSE');return x},x=>{offers.current=null;receipt.current=x.selectionReceiptId;SELECTED(x);PAGE(null);PHASE('confirm')})}
    function submit(){if(!selected||receipt.current!==selected.selectionReceiptId)return;admitted.current=true;run(async s=>{try{return await startPrivate(()=>call('distill/prepare',{selectionReceiptId:selected.selectionReceiptId,excerptSha256:selected.excerptSha256},s),s,()=>{PHASE('blocked')})}catch(e){PHASE('blocked');throw e}},x=>{receipt.current=null;SELECTED(null);onDraft(x)})}
    const chosen=(m,b)=>choices.filter(q=>q.seq===m.seq&&q.messageId===m.messageId&&q.blockIndex===b.blockIndex)
    function block(m,b){const range={seq:m.seq,messageId:m.messageId,blockIndex:b.blockIndex,start:0,end:b.text.length},isAll=chosen(m,b).some(q=>same(q,range));return h('section',{key:m.seq+'-'+b.blockIndex,className:'kb-source'},h('div',{className:'kb-line'},h(Chip,null,m.role==='user'?'用户':'助手'),h('span',{className:'kb-muted'},'消息 #'+m.seq),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:isAll,disabled:busy,onChange:e=>e.target.checked?add(range):CHOOSE(prev=>prev.filter(q=>!same(q,range)))}),'选择整段')),h('textarea',{readOnly:true,rows:Math.min(8,Math.max(3,b.text.split('\n').length)),defaultValue:b.text,'aria-label':'消息 '+m.seq+' 文本 '+b.blockIndex,style:{width:'100%'}}),h(B,{disabled:busy,onClick:e=>{const field=e.currentTarget.parentElement.querySelector('textarea');if(field)add({...range,start:field.selectionStart,end:field.selectionEnd})}},'加入已高亮范围'),chosen(m,b).length>0&&h('small',null,'已选择 '+chosen(m,b).length+' 个范围'))}
    return h(Dialog,{title:'沉淀当前会话',onClose:close,wide:true},error&&h('p',{role:'alert',className:'kb-warning'},error),
      phase==='intro'&&h(Fragment,null,h('p',null,'读取当前已授权会话的实际可见用户消息和已完成的助手答复。不会读取其他会话、隐藏推理、工具输出或未经验证的历史。检测到疑似凭据的消息会排除。'),h('p',{className:'kb-muted'},'先在本机明确选择要整理的文本，之后再确认是否交给当前 Agent 模型。没有确认，不会建草稿、发送模型或发布。'),h(B,{tone:'primary',disabled:busy,onClick:open},'读取当前会话的可选消息')),
      phase==='choose'&&page&&h(Fragment,null,h('div',{className:'kb-line'},h(Chip,null,'已选 '+choices.length+' 个范围'),h('span',{className:'kb-muted'},'本页消息 #'+page.window.fromSeq+'–'+page.window.toSeqExclusive+'；不完整 '+(page.window.omittedIncomplete??0)+'、已排除 '+(page.window.omittedUnsafe??0)),h(B,{disabled:busy,onClick:()=>CHOOSE([])},'清空选择')),page.messages.length===0&&h('p',{className:'kb-muted'},'本页没有符合条件的可选文字。'),...page.messages.flatMap(m=>m.blocks.map(b=>block(m,b))),page.window.selectionLimit===true&&h('p',{className:'kb-warning'},'本次选择窗口已达到消息范围上限；旧内容未自动加入。可对其他消息单独发起沉淀。'),h('footer',{className:'kb-actions'},page.nextCursor&&h(B,{disabled:busy,onClick:earlier},'查看更早消息'),h(B,{disabled:busy,onClick:open},'重新选择范围'),h(B,{tone:'primary',disabled:busy||!choices.length,onClick:select},'核对选中的会话文本'))),
      phase==='confirm'&&selected&&h(Fragment,null,h('h3',null,'确认交给当前 Agent 的实际选段'),h('p',null,'目标知识库：'+txt(selected.vaultLabel,160)),h('pre',{className:'kb-excerpt',style:{maxHeight:'360px',overflow:'auto'}},selected.selectedText),h('p',{className:'kb-muted'},'SHA-256 '+selected.excerptSha256),h('p',{className:'kb-warning'},'明确确认后，选中的文字可能进入当前 PAIR Agent 所选模型的上下文；不可撤回已送达模型的内容。会话中的判断和提议不视为已核实工程事实，必须另行审阅 Wiki 草稿。'),h(B,{tone:'primary',disabled:busy,onClick:submit},'确认交给当前 Agent 编写待审草稿')),
      phase==='blocked'&&h('p',{className:'kb-warning'},'本次草稿结果未确认。请返回待审列表核对，不会自动再次提交。'),
      busy&&h('p',{role:'status'},'正在核对当前授权与选段…'),h('footer',{className:'kb-actions'},h(B,{onClick:close,disabled:busy},'取消 / 返回知识库')))
  }
  // PAIR-owned adapter to the host's native embedded-conversation factory.
  // Keep this in the sole native PAIR browser entry: there is no additional SDK, renderer,
  // chat history, model store, credential store, or private plugin Agent here.
  const panelSlot='pair.kb-lite.native-conversation'
  const panelTasks=new Set(['free','compile','check','query','distill'])
  const emptyPanelStore={getSnapshot:()=>null,subscribe:()=>()=>{}}
  const panelError=message=>Object.assign(new Error(message),{code:'NATIVE_PANEL_UNAVAILABLE'})
  const validDocRefs=a=>Array.isArray(a)&&a.length<=64&&a.every(x=>usableNativeSession(x?.docId)&&usableNativeSession(x?.versionId))&&new Set(a.map(x=>vKey(x.docId,x.versionId))).size===a.length
  const sameDocSet=(a,b)=>validDocRefs(a)&&validDocRefs(b)&&a.length===b.length&&a.every(x=>b.some(y=>x.docId===y.docId&&x.versionId===y.versionId))
  function panelMatches(data,target){const s=data?.scope
    return !!target&&!!s&&s.surface!=='library-manager'&&s.projectId===target.projectId&&s.sessionId===target.sessionId&&s.grantGeneration===target.grantGeneration&&s.selectionEpoch===target.selectionEpoch&&data.selectedVaultId===target.vaultId&&(data.vault?.snapshotId??data.snapshotId)===target.snapshotId&&(!data.selectionMode||data.selectionMode===target.mode&&(target.mode!=='documents'||sameDocSet(data.effectiveDocVersions??data.selectedDocVersions,target.docVersions)))}
  function readerWriteGate(binding,ctx,id){
    try{
      const session=binding?.session,s=session?.getSnapshot()
      if(!s||session.sessionId!==id||s.sessionId!==id||s.openState!=='open'||s.removed||s.subagent!==null)return 'unavailable'
      if(ctx.get('remoteAccess')?.source('session',id,'session/prompt')?.getSnapshot()!==true)return 'denied'
      if(s.running||s.awaitingFirstTurn||s.pendingSubmissions?.length!==0)return 'busy'
      return null
    }catch{return 'unavailable'}
  }
  function nativeReaderCanSend(input,binding,ctx,id){
    try{
      // The same per-session ModelDirectory closure as the native InputHub gate:
      // a configured model ID alone is not proof of a current available route.
      return !readerWriteGate(binding,ctx,id)&&ctx.get('modelDirectories')?.directoryFor(id)?.canPrompt()===true&&
        typeof input.submitPlainWithReceipt==='function'&&input.canInsertReferences?.()===true
    }catch{return false}
  }
  function nativePanelHost(ctx,mainSelection){
    const sessions=ctx.sessions,navigation=ctx.uiWorkspace,workspaces=ctx.workspaces
    if(typeof sessions?.create!=='function'||typeof sessions.retain!=='function'||typeof sessions.scope!=='function'||typeof navigation?.openSession!=='function'||!workspaces?.list?.getSnapshot)return null
    const listeners=new Set(), remembered=new Map()
    let view={target:null,expanded:false},pending=null,readingHandoff=null,closed=false
    const store={subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},getSnapshot:()=>view}
    const emit=next=>{if(closed)return;view=next;for(const f of [...listeners])f()}
    // Main focus is a revocation hint only, never an authority or a way to choose B.
    // A switch to another main session must not silently reopen this old library
    // when the user next visits the plugin. Keep the ordinary native B intact.
    let observedMain=mainSelection?.getSnapshot()?.key??null
    const unwatchMain=mainSelection?.subscribe(()=>{const next=mainSelection.getSnapshot()?.key??null
      if(next===observedMain)return;observedMain=next;pending?.abort()
      if(view.target&&next!==view.target.sessionId)emit({target:null,expanded:false})
    })
    const available=()=>!closed&&!document.hidden&&navigator.onLine!==false
    const exactScope=(a,b)=>JSON.stringify(scopeStamp(a))===JSON.stringify(scopeStamp(b))
    // A's ordinary poll can observe B before the HTTP response to the user's explicit
    // bind arrives. Never adopt that early observation: wait for the independently
    // verified bind, and ignore it ONLY if it was its exact result. All mismatches
    // still take the normal revocation path. No answer, data or permission is granted.
    const handoffSource=(p,expected,lease)=>!!p&&!p.abort.signal.aborted&&(expected===null?
      p.from.surface==='library-manager'&&lease?.managerLeaseId===p.from.managerLeaseId:
      p.from.surface!=='library-manager'&&p.from.sessionId===expected)
    async function waitReaderPoll(expected,lease){
      const p=readingHandoff
      if(!handoffSource(p,expected,lease))return false
      // The poll is passive and never needs to read the server halfway through a foreground
      // authority transfer. Failed/cancelled transfers do not suspend the subsequent check.
      const result=await p.confirmation
      return !!result&&!p.abort.signal.aborted&&view.target===result.target
    }
    async function confirmedReaderPoll(probe,expected,lease,handoff){
      const p=handoff??readingHandoff
      if(!p||p.abort.signal.aborted||!scopeStamp(probe?.scope)||!Number.isSafeInteger(probe.sequence)||probe.sequence<0||
        probe.scope.surface==='library-manager'||probe.scope.projectId!==p.project||probe.scope.sessionId!==p.id||
        probe.selectedVaultId!==p.vault||probe.snapshotId!==p.snapshot||exactScope(probe.scope,p.from))return false
      if(!handoffSource(p,expected,lease))return false
      const verified=await p.confirmation
      return !!verified&&!p.abort.signal.aborted&&panelMatches(probe,verified.target)&&exactScope(probe.scope,verified.authority)
    }
    // A real click in this same reader wins over its pending question. Keep only the
    // requested sense of navigation (an approved note identifier), never its old text.
    function continueReading(data,path){
      const p=readingHandoff
      if(!p||p.abort.signal.aborted||!p.current()||!panelNotePath(path)||!exactScope(data?.scope,p.from)||
        data.selectedVaultId!==p.vault||data.vault?.snapshotId!==p.snapshot)return false
      p.destination=path;return true
    }
    async function open({data,docVersions=[],taskKind='free',notePath,readingPosition,questionIntent,stillReading}){
      if(questionIntent&&(taskKind!=='query'||!readingPosition||!panelNotePath(notePath)||questionIntent.notePath!==notePath||typeof questionIntent.question!=='string'||!questionIntent.question.trim()||typeof stillReading!=='function'||!stillReading()))throw issue('SCOPE_REVOKED')
      const current=()=>available()&&(!questionIntent||stillReading())
      if(!current()||pending||!panelTasks.has(taskKind)||!data?.vault?.snapshotId||!data?.selectedVaultId||!scopeStamp(data.scope)||!Array.isArray(docVersions)||docVersions.length>64)throw panelError('请先核对当前知识库、资料版本和 PAIR 会话。')
      const guard=consentSnapshot(data),vaultId=data.selectedVaultId,snapshotId=data.vault.snapshotId
      let projectId=null
      const abort=new AbortController();pending=abort
      const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(30000)])
      let settleHandoff,handoff
      const navigation=(authority,path)=>({authority:scopeStamp(authority),vaultId,snapshotId,path,position:path===notePath?readingPosition:null})
      const finish=target=>{if(settleHandoff){settleHandoff(target);settleHandoff=null}if(readingHandoff?.abort===abort)readingHandoff=null}
      const cancelPollWait=()=>finish(null);signal.addEventListener('abort',cancelPollWait,{once:true})
      try{
        if(questionIntent){const confirmation=new Promise(resolve=>{settleHandoff=resolve});readingHandoff=handoff={abort,confirmation,from:guard.ifScope,id:null,project:projectId,vault:vaultId,snapshot:snapshotId,current,destination:null}}
        const live=await request('scope',null,signal,guard.ifScope)
        if(!current()||!exactScope(live.scope,data.scope)||live.selectedVaultId!==vaultId||live.snapshotId!==snapshotId)throw issue('SCOPE_REVOKED')
        const cancelBeforeBind=authority=>{
          if(!handoff?.destination)return false
          emit({...view,expanded:false,reader:null,readerDraft:null,readNavigation:navigation(authority,handoff.destination)});return true
        }
        if(cancelBeforeBind(live.scope))return null
        const managed=await request('authority/managed-workspace',{confirmed:true,...guard},signal)
        if(!current()||managed?.managed!==true||!usableNativeSession(managed.workspaceId))throw issue('SCOPE_REVOKED')
        projectId=managed.workspaceId
        if(handoff)handoff.project=projectId
        const key=JSON.stringify([projectId,vaultId,taskKind])
        let id=remembered.get(key)
        // A named blank can be the main view A, whose unsent attachments/draft
        // belong to other work. Blank reuse is intentionally *not* requested.
        const membership=workspaces.list.getSnapshot(),project=membership.items.find(w=>w.workspaceId===projectId)
        // The new Workspace may not have arrived over the native list stream yet.
        // Its server ID is attested above; require live membership before reusing an old Session.
        if(id&&(!project?.sessionIds.includes(id)||membership.archivedSessionIds?.includes(id))){
          remembered.delete(key);if(view.target?.sessionId===id)emit({target:null,expanded:false})
          throw panelError('此知识库会话已归档或移出工作区。再次打开将创建一个新的 PAIR 会话。')
        }
        if(!id){id=await sessions.create({workspaceId:projectId});if(!usableNativeSession(id))throw issue('INVALID_RESPONSE');remembered.set(key,id)}
        signal.throwIfAborted();if(!current())throw issue('SCOPE_REVOKED')
        if(handoff?.destination){
          const now=await request('scope',null,signal,guard.ifScope)
          if(!current()||!exactScope(now.scope,data.scope)||now.selectedVaultId!==vaultId||now.snapshotId!==snapshotId)throw issue('SCOPE_REVOKED')
          if(cancelBeforeBind(now.scope))return null
        }
        if(readingHandoff?.abort===abort)readingHandoff.id=id
        const reply=await request('authority/panel/bind',{...guard,confirmed:true,sessionId:id,expectedSnapshotId:snapshotId,taskKind,docVersions,...(notePath===undefined?{}:{notePath})},signal)
        const t=reply.target,wanted=docVersions.length?docVersions:(data.selectionMode==='documents'?data.effectiveDocVersions:[])
        if(!current()||reply.boundSessionId!==id||reply.boundWorkspaceId!==projectId||t?.sessionId!==id||t.projectId!==projectId||t.vaultId!==vaultId||t.snapshotId!==snapshotId||t.taskKind!==taskKind||t.notePath!==notePath||!sameDocSet(t.docVersions,wanted))throw issue('SCOPE_REVOKED')
        const verified=await request('scope',null,signal,{sessionId:id})
        if(!current()||!panelMatches(verified,t))throw issue('SCOPE_REVOKED')
        // The human's explicit question and selected passage are scoped to this exact target.
        // Re-open the page under B and verify the passage again before touching its input.
        const reader=readingPosition&&taskKind==='query'&&t.notePath?{target:t,authority:scopeStamp(verified.scope),position:readingPosition,intent:questionIntent||null}:null
        finish({target:t,authority:scopeStamp(verified.scope)})
        if(handoff?.destination)emit({target:t,expanded:false,reader:null,readerDraft:null,readNavigation:navigation(verified.scope,handoff.destination)})
        else emit({target:t,expanded:true,reader,readerDraft:reader?'preparing':null})
        return t
      }finally{signal.removeEventListener('abort',cancelPollWait);finish(null);if(pending===abort)pending=null}
    }
    // Do not touch a session input until its actual PAIR seat is mounted. Calling the
    // global input focus before then can navigate away from the article to the main chat.
    const attemptedReaders=new WeakSet()
    async function stageMountedReader(target,data,reader,article,retry=false){
      if(!reader||view.target!==target||view.reader!==reader||!view.expanded||!panelMatches(data,target)||!exactScope(data.scope,reader.authority)||
        (retry?!['occupied','unavailable','busy','denied'].includes(view.readerDraft):view.readerDraft!=='preparing'||attemptedReaders.has(reader)))return
      if(!article||article.getAttribute('data-kb-read-path')!==target.notePath)return
      if(!retry)attemptedReaders.add(reader)
      const intent=reader.intent,matches=()=>view.expanded&&view.target===target&&view.reader===reader&&article.isConnected&&article.getAttribute('data-kb-read-path')===target.notePath
      try{
        if(!matches()||intent&&(intent.notePath!==target.notePath||!sameRenderedQuote(article,intent.quote)))throw issue('SOURCE_CHECK_UNAVAILABLE')
        const r=await prepareReadTask({kind:'query',data,notePath:target.notePath,docVersions:target.docVersions,
          text:readerPrompt(txt(data.vault?.label,200)||target.vaultId,target.notePath,intent),preserve:true,
          verify:()=>matches()&&sameRenderedQuote(article,intent?.quote),authority:reader.authority,deliver:!!intent&&!retry})
        if(matches())emit({...view,readerDraft:r.outcome==='accepted'?'accepted':r.outcome==='unconfirmed'?'unconfirmed':r.staged?'ready':r.blocked??'occupied'})
      }catch(e){
        if(matches())emit(scopeError(e)?{target:null,expanded:false}:{...view,readerDraft:e?.code==='SOURCE_CHECK_UNAVAILABLE'?'stale':'unavailable'})
      }
    }
    async function prepareReadTask({kind,data,notePath,docVersions,text,preserve=false,verify,authority,deliver=false}){
      const target=view.target
      if(!available()||!view.expanded||!['check','query'].includes(kind)||!panelMatches(data,target)||kind!==target.taskKind||notePath!==undefined&&notePath!==target.notePath||docVersions!==undefined&&!sameDocSet(docVersions,target.docVersions))throw issue('SCOPE_REVOKED')
      const prompt=text??(kind==='check'?'请只读检查当前知识库的引用和链接，指出有证据的问题；不要修改或发布。':'请查询当前知识库，并列出答案对应的知识页与可核对来源。')
      if(typeof prompt!=='string'||!prompt.trim())throw panelError('请先输入你的任务。')
      const ref=sessions.retain(target.sessionId,{source:'pairKbLitePanel'})
      try{
        await ref.ready
        const live=await request('scope',null,AbortSignal.timeout(5000),{sessionId:target.sessionId})
        if(!available()||!view.expanded||view.target!==target||!panelMatches(live,target)||authority&&!exactScope(live.scope,authority)||verify&&!verify())throw issue('SCOPE_REVOKED')
        const sc=sessions.scope(target.sessionId),input=sc?.get('conversation')?.input.for(sc),snapshot=input?.state?.getSnapshot()
        const staged=(kind==='query'?'【知识库只读查询】':'【知识库只读核查】')+'\n'+prompt
        if(verify){const blocked=readerWriteGate(ref.binding,ctx,target.sessionId);if(blocked)return {staged:false,blocked,sessionId:target.sessionId}
          if(input?.canInsertReferences?.()!==true)return {staged:false,blocked:'unavailable',sessionId:target.sessionId}
        }
        if(!snapshot)throw panelError('暂时无法访问 PAIR 输入框。')
        if(snapshot.phase!=='plain'||snapshot.draft!==''||snapshot.attachmentIds.length||snapshot.occurrences?.length||snapshot.quotes?.length){
          if(preserve)return {staged:false,sessionId:target.sessionId}
          throw panelError('PAIR 输入框已有内容或正在发送。未覆盖，请先处理原草稿。')
        }
        input.setDraft(staged);if(input.state.getSnapshot().draft!==staged)throw panelError('PAIR 未接受这份草稿，未发送。')
        // The real host owns submission, policy, billing, model selection and feedback.
        // Missing readiness proof means editable draft only, never a synthetic DOM click.
        if(deliver&&nativeReaderCanSend(input,ref.binding,ctx,target.sessionId)){
          if(!verify?.()||!available()||view.target!==target||input.state.getSnapshot().draft!==staged)throw issue('SCOPE_REVOKED')
          const outcome=await input.submitPlainWithReceipt(staged)
          return {staged:true,outcome:outcome==='accepted'?'accepted':outcome==='not-started'?'not-started':'unconfirmed',sessionId:target.sessionId}
        }
        if(!preserve)input.focus();return {staged:true,sessionId:target.sessionId}
      }finally{ref.release()}
    }
    async function openInMain(){
      const target=view.target
      if(!available()||!view.expanded||!target)throw issue('SCOPE_REVOKED')
      const live=await request('scope',null,AbortSignal.timeout(5000),{sessionId:target.sessionId})
      if(!available()||!view.expanded||view.target!==target||!panelMatches(live,target))throw issue('SCOPE_REVOKED')
      await navigation.openSession(target.sessionId)
    }
    return {...store,open,prepareReadTask,stageMountedReader,openInMain,pollHandoff:()=>readingHandoff,confirmedReaderPoll,waitReaderPoll,continueReading,
      // A rendering reference must request the conversation facet; a generic
      // retained Session gives its composer/status but doesn't fold the event stream.
      retain:id=>sessions.retain(id,{source:'pairKbLitePanel',facets:{conversation:true}}),
      collapse:()=>emit({...view,expanded:false}),
      leave(){pending?.abort();emit({target:null,expanded:false})},
      suspend(){pending?.abort()},close(){closed=true;pending?.abort();unwatchMain?.();remembered.clear();listeners.clear()}}
  }
  // Native scope is always a concrete retained B, never the current main tab.
  function NativePanelChatView(p){return p.renderSlot('conversation.session',{view:'chat'})}
  function NativePanelConversation({renderFactorySlot}){
    // The KB workspace/scope was chosen explicitly by the user outside this seat.
    // Keep even a blank conversation active/docked, without a second Hero that
    // could switch its workspace while leaving the KB selection behind.
    return renderFactorySlot('conversation.content',{variant:'embedded',phase:'active',hero:false}, {slots:{views:NativePanelChatView}})
  }
  function NativeReaderMount({target,host,reader,data,articleRoot,articlePath}){
    useEffect(()=>{if(articlePath===target.notePath)void host.stageMountedReader?.(target,data,reader,articleRoot?.current?.querySelector('.fm-reader-body'))},[host,target,reader,data,articleRoot,articlePath])
    return null
  }
  function NativePanelSeat({target,host,SessionProvider,renderSlot,children,reader,data,articleRoot,articlePath}){
    const [seat,change]=useState(null)
    useEffect(()=>{let alive=true,ref
      try{ref=host.retain(target.sessionId);void ref.ready.then(()=>{if(alive)change({ref})},()=>{if(alive)change({error:true})})}catch{change({error:true})}
      return()=>{alive=false;ref?.release()}
    },[host,target.sessionId])
    return h('div',{'data-kb-native-agent':target.sessionId,style:{display:'flex',flexDirection:'column',height:'100%',minHeight:0,minWidth:0}},children,
      !seat||seat.ref?.sessionId!==target.sessionId? h('p',{role:seat?.error?'alert':'status'},seat?.error?'无法打开此 PAIR 会话，未创建替代会话。':'正在打开 PAIR 会话…'):
      h(SessionProvider,{session:seat.ref},h(Fragment,null,renderSlot(panelSlot,{}),reader&&h(NativeReaderMount,{target,host,reader,data,articleRoot,articlePath}))))
  }
  function panelFace(host,record,SessionProvider,renderSlot){
    if(!host||!SessionProvider||typeof renderSlot!=='function')return null
    return {open:host.open,continueReading:host.continueReading,readNavigation:record?.readNavigation??null,pollHandoff:host.pollHandoff,confirmedReaderPoll:host.confirmedReaderPoll,waitReaderPoll:host.waitReaderPoll,retryReader:host.stageMountedReader,prepareReadTask:host.prepareReadTask,collapse:host.collapse,openInMain:host.openInMain,
      reader:record?.reader??null,readerDraft:record?.readerDraft??null,target:record?.target??null,sessionId:record?.target?.sessionId??null,expanded:record?.expanded===true,
      render:({data,children,articleRoot,articlePath})=>record?.expanded===true&&panelMatches(data,record.target)?h(NativePanelSeat,{key:record.target.sessionId,target:record.target,host,SessionProvider,renderSlot,reader:record.reader,data,articleRoot,articlePath},children):null}
  }
  function Manager({notifyScope,nativeHost,SessionProvider,renderSlot,projects,t=zhText,pdfT}){
    const store=nativeHost||emptyPanelStore,rec=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot)
    const nativePanel=panelFace(nativeHost,rec,SessionProvider,renderSlot)
    const visible=useVisibility()
    useEffect(()=>{if(!visible)nativeHost?.suspend()},[nativeHost,visible])
    useEffect(()=>()=>nativeHost?.leave?.(),[nativeHost])
    return visible?h(ManagerAccess,{key:'profile-manager',expectedSessionId:null,notifyScope,nativePanel,projects,t,pdfT}):null
  }
  const usableNativeSession=s=>typeof s==='string'&&s.length>0&&s.length<256&&!/[\u0000-\u001f\u007f]/.test(s)
  const authorityError=e=>scopeError(e)||['SESSION_BIND_REQUIRED','SESSION_NOT_BOUND','SESSION_REQUIRED','NATIVE_SESSION_REQUIRED','ACTOR_NOT_BOUND','BINDING_REQUIRED'].includes(e?.code)
  function sessionLeaseMatches(s,expected){if(!scopeStamp(s))return false;return expected!==null?usableNativeSession(expected)&&s.surface!=='library-manager'&&s.sessionId===expected:s.surface==='library-manager'&&usableNativeSession(s.managerLeaseId)}
  const profileSurface=Object.freeze({surface:'library-manager'}),holderSurface=Object.freeze({...profileSurface,managerHolderProtocol:true})
  // Caller has opened the library page or its catalogue selector. The manager
  // lease never creates a conversation, a working directory, or an Agent grant.
  // Open and release only this logical UI holder. The host may share a
  // profile-manager lease among the library page and simultaneous pickers;
  // it retains that lease until the last exact holder leaves. Independently
  // bounded bind/cleanup survives React cancellation between HTTP commit and
  // response. A stale close cannot name a replacement holder.
  function createManagerLease(){
    let current=null
    const release=row=>row?.releasePromise??(row.releasePromise=(async()=>{
      try{await row.bound}catch{}
      // A failed/lost bind response can still have committed the holder. Its
      // unique token is sufficient for cleanup, never for scope admission.
      await request('authority/unbind',{managerHolderId:row.id,...(row.stamp??{})},AbortSignal.timeout(5000),holderSurface)
    })().catch(()=>{}))
    const close=()=>{const row=current;current=null;if(row){row.closed=true;return release(row)}}
    async function acquire(signal){
      close();signal?.throwIfAborted()
      const row={id:crypto.randomUUID(),stamp:null,closed:false,bound:null,releasePromise:null};current=row
      row.bound=(async()=>{
        const r=await request('authority/bind',{manager:true,managerHolderId:row.id},AbortSignal.timeout(5000),holderSurface)
        if(r?.manager!==true||r.managerHolderId!==row.id||r.boundSessionId!==null||r.boundWorkspaceId!==null||!usableNativeSession(r.managerLeaseId)||!usableNativeSession(r.grantGeneration))throw issue('NOT_AUTHORIZED')
        row.stamp={managerLeaseId:r.managerLeaseId,grantGeneration:r.grantGeneration}
      })()
      try{
        await row.bound;signal?.throwIfAborted();if(row.closed||current!==row)throw issue('SCOPE_REVOKED')
        const stamp=await request('scope',null,signal,profileSurface)
        if(row.closed||current!==row||!sessionLeaseMatches(stamp.scope,null)||stamp.scope.managerLeaseId!==row.stamp.managerLeaseId||stamp.scope.grantGeneration!==row.stamp.grantGeneration)throw issue('SCOPE_REVOKED')
        return stamp
      }catch(e){row.closed=true;if(current===row)current=null;void release(row);throw e}
    }
    return Object.freeze({acquire,close})
  }
  function useManagerLease(){const lease=useMemo(createManagerLease,[]);useLayoutEffect(()=>()=>{void lease.close()},[lease]);return lease}
  function ManagerAccess({expectedSessionId,notifyScope,nativePanel,projects,t=zhText,pdfT}){
    const [scope,SCOPE]=useState(null),[message,WHY]=useState(''),gate=useGate(),holder=useManagerLease()
    const check=()=>{WHY('');SCOPE(null);gate.run(async s=>{
      const stamp=expectedSessionId===null?await holder.acquire(s):await request('scope',null,s,{sessionId:expectedSessionId})
      if(!sessionLeaseMatches(stamp.scope,expectedSessionId))throw issue('SCOPE_REVOKED')
      return scopeStamp(stamp.scope)
    },SCOPE,e=>WHY(e?.message||'无法读取本机知识库。'))}
    useEffect(()=>{check()},[])
    if(scope)return h(ManagerScope,{expectedSessionId,managerLease:expectedSessionId===null?scope:null,notifyScope,nativePanel,projects,t,pdfT,onLeaseLost:()=>{void holder.close();SCOPE(null);WHY('知识库权限已变化。请重新核对。')}})
    return h('section',{className:'pairKBLite kb-main kb-family','aria-label':t('title')},h('style',null,familyCss),h('div',{className:'kb-wrap'},h('header',{className:'fm-head'},h(FamilyMark,{t})),h('section',{className:'kb-empty'},h('h2',null,t('overview')),h('p',{role:message?'alert':'status'},message||t('opening')),message&&h(B,{onClick:check},t('reload')))))
  }
  // A native external connection is a one-time, owner-approved local descriptor,
  // never an installation or executable invocation; the separately qualified build grant
  // is restricted to one private candidate and does not permit publishing.
  function externalTarget(data,sessionId){
    if(!usableNativeSession(sessionId)||data?.scope?.sessionId!==sessionId||data.scope.surface==='library-manager'||data.capabilities?.externalMcp!==true||data.selectionMode!=='documents'||!usableNativeSession(data.selectedVaultId)||data.vault?.id!==data.selectedVaultId||!usableNativeSession(data.vault?.snapshotId))return null
    const refs=data.effectiveDocVersions,documents=arr(data.vault.documents),keys=new Set(),rows=[]
    if(!Array.isArray(refs)||!refs.length||refs.length>128)return null
    for(const ref of refs){if(!usableNativeSession(ref?.docId)||!usableNativeSession(ref?.versionId))return null;const key=vKey(ref.docId,ref.versionId);if(keys.has(key))return null;keys.add(key)
      const doc=documents.find(d=>d.docId===ref.docId&&d.archived!==true),version=arr(doc?.versions).find(v=>v.versionId===ref.versionId);if(!doc||!version)return null
      rows.push({docId:ref.docId,versionId:ref.versionId,title:txt(doc.title||doc.displayName,180)||'资料'})}
    let guard;try{guard=consentSnapshot(data)}catch{return null}
    const docVersions=rows.map(({docId,versionId})=>({docId,versionId})),expectedSnapshotId=data.vault.snapshotId
    const templateId=data.vault.template?.templateId,templateVersion=data.vault.template?.version,template=typeof templateId==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(templateId)&&Number.isSafeInteger(templateVersion)&&templateVersion>0?{id:templateId,version:templateVersion}:null
    return {guard,docVersions,rows,expectedSnapshotId,template,label:txt(data.vault.label,180)||'当前知识库',fingerprint:JSON.stringify([guard,expectedSnapshotId,docVersions,template])}
  }
  function normalExternalGrant(x){
    if(!x||!usableNativeSession(x.grantId)||!['read','build'].includes(x.purpose)||typeof x.accepted!=='boolean'||!['preparing','offered','claimed','closing'].includes(x.status)||!Number.isSafeInteger(x.expiresAt)||x.expiresAt<=0||x.status!=='closing'&&x.accepted!==(x.status==='claimed'))return null
    if(!(Number.isSafeInteger(x.claimBy)&&x.claimBy>0&&x.expiresAt>=x.claimBy)&&!(x.claimBy===null&&['preparing','closing'].includes(x.status)))return null
    return {grantId:x.grantId,status:x.status,purpose:x.purpose,accepted:x.accepted,claimBy:x.claimBy,expiresAt:x.expiresAt}
  }
  function externalConfig(x){
    if(!x||Object.keys(x).sort().join(',')!=='args,command'||!Array.isArray(x.args)||x.args.length!==2)throw issue('INVALID_RESPONSE')
    const local=p=>typeof p==='string'&&p.length>1&&p.length<=4096&&p.startsWith('/')&&!/[\u0000-\u001f\u007f]/.test(p)&&!p.split('/').some(seg=>seg==='..'||seg==='.')
    const posix=local(x.command)&&x.command.endsWith('/node')&&x.args.every(local)&&x.args[0].endsWith('/scripts/lite-mcp-connect.mjs')&&/\/pair-kc-mcp-[A-Za-z0-9_-]{6,48}\/pair-kb-mcp\.json$/.test(x.args[1])
    // Display only the existing trusted authority's fixed Windows command.
    // Both executable and shim must belong to the same PAIR runtime; the
    // descriptor belongs to the local profile's one-use invitation path.
    // No UNC/device paths, relative segments, alternate scripts or commands.
    const winLocal=p=>typeof p==='string'&&p.length<=4096&&/^[A-Za-z]:\\/.test(p)&&p.slice(3).split('\\').every(seg=>!!seg&&seg!=='.'&&seg!=='..'&&!/[\/<>:"|?*\u0000-\u001f\u007f]/.test(seg)&&!/[ .]$/.test(seg))
    const pythonSuffix='\\native\\document-processing\\dependencies\\python\\python.exe'
    const shimSuffix='\\upstream\\.pair-plugins\\kb-lite\\runtime\\win_external_stdio.py'
    const windows=winLocal(x.command)&&x.args.every(winLocal)&&x.command.toLowerCase().endsWith(pythonSuffix)&&
      winLocal(x.command.slice(0,-pythonSuffix.length))&&
      x.args[0].toLowerCase()===x.command.slice(0,-pythonSuffix.length).toLowerCase()+shimSuffix&&
      /\\profile\\pair-kb-lite\\pair-kb-invite-[a-f0-9]{32}\.json$/i.test(x.args[1])
    if(!posix&&!windows)throw issue('INVALID_RESPONSE')
    return {command:x.command,args:[...x.args]}
  }
  function ExternalGrant({target,close}){
    const [purpose,PURPOSE]=useState('read'),[status,STATUS]=useState(null),[config,CONFIG]=useState(null),[message,MSG]=useState(''),[error,ERR]=useState(''),[statusError,SERR]=useState(''),[busy,BZ]=useState(false)
    const gate=useGate(),doing=useRef(false),poll=useRef(null),alive=useRef(false),epoch=useRef(0)
    const stale=()=>{CONFIG(null);STATUS(null)}
    const accept=x=>{if(!x||x.supported!==true||x.taskBound!==true){stale();MSG('');SERR('本会话当前不能提供外部连接。');return}
      const active=x.active===null?null:normalExternalGrant(x.active);if(x.active!==null&&!active)throw issue('INVALID_RESPONSE')
      const receipt=x.lastReceipt,last=receipt&&['revoked','closed','failed','scope-ended','expired','cancelled','host-closed'].includes(receipt.status)&&Number.isSafeInteger(receipt.closedAt)?{status:receipt.status,cleanupOk:receipt.cleanupOk===true}:null
      const buildSupported=x.buildSupported===true;SERR('');STATUS({active,last,buildSupported});CONFIG(old=>old&&active?.grantId===old.grantId&&active.purpose===old.purpose&&active.accepted===false&&active.status==='offered'&&Date.now()<old.claimBy?old:null)
      if(active?.status!=='offered')MSG(old=>/^(一次性连接配置已生成|已复制。|未能使用剪贴板)/.test(old)?'':old)
    }
    const check=async()=>{if(!alive.current||doing.current||poll.current)return
      CONFIG(old=>old&&Date.now()<old.claimBy?old:null)
      const n=epoch.current,c=new AbortController();poll.current=c
      const valid=()=>alive.current&&!c.signal.aborted&&n===epoch.current
      try{const response=await request('authority/external/status',null,AbortSignal.any([c.signal,AbortSignal.timeout(5000)]),target.guard.ifScope);if(valid())accept(response)}
      catch(e){if(valid()){stale();SERR('未能核对当前连接状态，请稍后重试。')}}finally{if(poll.current===c)poll.current=null}
    }
    useLayoutEffect(()=>{alive.current=true;void check();const timer=setInterval(check,1200);return()=>{alive.current=false;epoch.current++;clearInterval(timer);poll.current?.abort();poll.current=null}},[])
    const operation=(route,body,ok)=>{if(doing.current||!alive.current)return;epoch.current++;poll.current?.abort();poll.current=null;doing.current=true;BZ(true);MSG('');ERR('');CONFIG(null)
      gate.run(s=>request(route,body,s,target.guard.ifScope),r=>{try{ok(r)}catch{stale();ERR('连接结果尚未确认。请先核对状态，不要重复生成连接。')}},e=>{stale();ERR(typeof e?.code==='string'&&(e.code.startsWith('EXTERNAL_')||e.code==='LOCAL_CONNECTOR_FAILED')&&errorCopy[e.code]||'未确认连接操作的结果。请先核对连接状态。')},()=>{doing.current=false;BZ(false);void check()})}
    const canBuild=status?.buildSupported===true&&!!target.template
    const offer=()=>{if(!status||status.active||doing.current||purpose==='build'&&!canBuild)return;const chosen=purpose;operation('authority/external/offer',{confirmed:true,purpose:chosen,...target.guard,expectedSnapshotId:target.expectedSnapshotId,docVersions:target.docVersions,...(chosen==='build'?{expectedTemplateId:target.template.id,expectedTemplateVersion:target.template.version}:{})},r=>{
      const active=normalExternalGrant(r);if(!active||active.purpose!==chosen||active.status!=='offered'||active.accepted||Date.now()>=active.claimBy)throw issue('INVALID_RESPONSE')
      const value=externalConfig(r.commandConfig);STATUS({active,buildSupported:status.buildSupported});CONFIG({grantId:active.grantId,purpose:chosen,claimBy:active.claimBy,value});MSG('一次性连接配置已生成，等待可信 Agent 领取。')
    })}
    const revoke=()=>{const g=status?.active;if(!g||doing.current)return;operation('authority/external/revoke',{grantId:g.grantId},r=>{if(r?.revoked===false){STATUS(null);MSG('这份连接已不在当前任务。请核对外部 Agent 的配置。');return}if(r?.grantId!==g.grantId||r.revoked!==true)throw issue('INVALID_RESPONSE');STATUS(null);MSG('连接已结束。请从外部 Agent 删除该临时配置。')})}
    const copy=async()=>{const c=config;if(!c||Date.now()>=c.claimBy||doing.current||status?.active?.grantId!==c.grantId||status.active.purpose!==c.purpose||status.active.accepted){CONFIG(null);return}try{await navigator.clipboard.writeText(JSON.stringify(c.value,null,2));if(alive.current)MSG('已复制。请仅在你信任的外部 Agent 中粘贴。')}catch{if(alive.current)MSG('未能使用剪贴板，请手动复制下方配置。')}}
    const g=status?.active,readableTime=n=>Number.isSafeInteger(n)?new Date(n).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit'}):''
    const canDisplay=!!config&&g?.status==='offered'&&!g.accepted&&g.grantId===config.grantId&&g.purpose===config.purpose&&Date.now()<config.claimBy
    const chosen=g?.purpose||purpose,build=chosen==='build'
    return h(Dialog,{title:'连接外部 Agent',onClose:close,wide:true},!g&&(canBuild||purpose==='build')&&h('label',{className:'kb-field'},'连接用途',h('select',{'aria-label':'连接用途',value:purpose,disabled:busy,onChange:e=>{PURPOSE(e.target.value);CONFIG(null);ERR('');MSG('')}},h('option',{value:'read'},'只读取知识与证据'),h('option',{value:'build',disabled:!canBuild},'协助编制草稿'))),h('p',null,build?'允许可信的本机外部 Agent 依据本次资料和当前模板提出一份私有知识草稿。':'只授权你选中的资料版本，让可信的本机外部 Agent 阅读已经批准的 Wiki 与证据片段。'),h('div',{className:'kb-source'},h('strong',null,target.label),h('p',{className:'kb-muted'},'已批准快照：',target.expectedSnapshotId),build&&target.template&&h('p',{className:'kb-muted'},'当前模板：',target.template.id,' · 版本 ',String(target.template.version)),h('ul',{className:'kb-list','aria-label':'授权的资料版本',style:{maxHeight:118,overflowY:'auto'}},...target.rows.map(r=>h('li',{key:vKey(r.docId,r.versionId)},h('strong',null,r.title),h('p',{className:'kb-muted'},'版本：',r.versionId))))),h('p',{className:'kb-muted'},build?'仅允许读取此次资料及证据并创建一份私有待审草稿。禁止导入、批准、发布、恢复或访问任意路径。须回到 PAIR 人工审阅并批准。':'仅限读取；不允许导入、编译、批准、发布或访问任意本机路径。配置 60 秒内只能领取一次；连接最长 15 分钟。切换会话、库、快照或资料时，连接将结束。'),build&&h('p',{className:'kb-muted'},'配置 60 秒内只能领取一次，连接最长 15 分钟。切换会话、库、快照、资料或模板时，连接将结束。'),h('p',{className:'kb-muted'},build?'选中的原件提取内容可能被外部 Agent 发送给它使用的模型。请只授权获准的 Agent 和模型；撤销无法收回已传送的内容。PAIR 不会自动调用本机模型。':'如果外部 Agent 使用云模型，读取的内容可能被发送至该模型。请只使用获准的 Agent 和模型；撤销只能停止后续读取，不能收回已经返回的内容。'),
      error&&h('p',{role:'alert',className:'kb-warning'},error),statusError&&h('p',{role:'alert',className:'kb-warning'},statusError),message&&h('p',{role:'status'},message),busy&&h('p',{role:'status'},'正在核对本次连接…'),
      g&&h('p',{className:'kb-muted'},g.status==='preparing'?'正在准备连接…':g.status==='closing'?'正在结束连接…':g.accepted?'已连接 · 最迟 '+readableTime(g.expiresAt)+' 结束':'等待领取 · '+readableTime(g.claimBy)+' 前有效'),
      !g&&status?.last&&h('p',{className:'kb-muted'},'上次连接：'+({revoked:'已撤销',closed:'已结束',failed:'准备失败','scope-ended':'授权范围结束',expired:'已过期',cancelled:'已取消','host-closed':'本机服务已停止'})[status.last.status]+(status.last.cleanupOk?'':'；本机清理待确认')),
      h('footer',{className:'kb-actions'},canDisplay&&h(B,{tone:'primary',onClick:copy},'复制配置'),g?h(B,{tone:canDisplay?'plain':'primary',disabled:busy||g.status==='closing',onClick:revoke},'撤销连接'):h(B,{tone:'primary',disabled:busy||!status||purpose==='build'&&!canBuild,onClick:offer},'确认生成连接配置'),h(B,{onClick:close},'返回知识库')),
      canDisplay&&h(Fragment,null,h('p',{className:'kb-muted'},'仅复制到可信的本机 Agent，不要转发。PAIR 不执行命令，不修改全局配置。关闭不等于撤销；再次打开可核对或撤销。'),h('label',{className:'kb-field'},'一次性本机 MCP 连接配置',h('textarea',{value:JSON.stringify(config.value,null,2),readOnly:true,rows:5,'aria-label':'一次性本机 MCP 连接配置'}))))
  }
  const rawKindLabel={ 'pair-original':'已登记原件','pair-derived':'已核验的 PAIR 提取结果','kc-derived':'已核验的 KC 提取结果','pair-common-derived':'已核验的通用提取结果','pair-artifact-manifest':'提取结果清单','pair-artifact-asset':'提取结果附件','raw-original':'未登记版本的原件','raw-attachment':'附件','raw-unverified-derived':'来源待核对的提取结果' }
  // Encoder/receipt for the *advertised* profile-manager import protocol only.
  // Never change single-file revisions or KC bound-directory human review.
  const batchRawLimit=32*1024*1024,batchFileLimit=16
  function planInputChunks(files){
    const pieces=[];let items=[],bytes=0
    const flush=()=>{if(items.length)pieces.push({items});items=[];bytes=0}
    for(let i=0;i<files.length;i++){const f=files[i]
      if(!Number.isSafeInteger(f?.size)||f.size<0||f.size>batchRawLimit){flush();pieces.push({excluded:i,code:'SOURCE_TOO_LARGE'});continue}
      if(items.length===batchFileLimit||bytes+f.size>batchRawLimit)flush()
      items.push(i);bytes+=f.size
    }flush();return pieces
  }
  function packInputChunk(files,batchId){
    if(typeof batchId!=='string'||!files.length||files.length>batchFileLimit||files.some(f=>!f||typeof f.name!=='string'||!Number.isSafeInteger(f.size)||f.size<0)||files.reduce((n,f)=>n+f.size,0)>batchRawLimit)throw issue('INVALID_RESPONSE')
    const h=new TextEncoder().encode(JSON.stringify({batchId,files:files.map(f=>({fileName:f.name,size:f.size}))})),len=new ArrayBuffer(4)
    new DataView(len).setUint32(0,h.byteLength,false)
    return new Blob([len,h,...files],{type:'application/octet-stream'})
  }
  function verifiedFileReceipt(r,batchId,items){
    if(r?.batchId!==batchId||typeof r.committed!=='boolean')throw issue('INVALID_RESPONSE')
    if(r.scopeCurrent===false){if(r.committed!==true)throw issue('INVALID_RESPONSE');return {revoked:true}}
    if(typeof r.snapshotId!=='string'||!r.snapshotId||!Array.isArray(r.rows)||r.rows.length!==items.length)throw issue('INVALID_RESPONSE')
    const rows=new Array(items.length)
    for(const row of r.rows){
      const n=row?.index,f=items[n];if(!Number.isSafeInteger(n)||n<0||n>=items.length||rows[n]||!f)throw issue('INVALID_RESPONSE')
      if(row.status==='rejected'){if(typeof row.code!=='string'||!row.code)throw issue('INVALID_RESPONSE');rows[n]={path:f.path,displayName:f.name,status:'excluded',reason:row.code};continue}
      if(row.status!=='imported'||!usableNativeSession(row.docId)||!usableNativeSession(row.versionId)||!/^([0-9a-f]{64})$/.test(row.sha256||''))throw issue('INVALID_RESPONSE')
      rows[n]={path:f.path,displayName:f.name,docId:row.docId,versionId:row.versionId,sha256:row.sha256,status:'registered'}
    }if(r.committed!==rows.some(x=>x.status==='registered'))throw issue('INVALID_RESPONSE')
    return {rows,snapshotId:r.snapshotId,warnings:arr(r.warnings).length}
  }
  const registrationReason = {
    INVALID_UPLOAD_SIZE:'文件为空，或超过此运行环境的原件大小上限',INVALID_SOURCE_NAME:'文件名不符合本机知识库的登记规则；请更名后再选择',NOT_ORIGINAL:'附件或派生文件，不作为独立原件登记',FILE_NOT_SUPPORTED:'此格式暂不支持登记',EMPTY_SOURCE:'空文件',SOURCE_TOO_LARGE:'超过本机原件大小限制',
    DOCUMENT_ARCHIVED:'此文档已归档',INACTIVE_VERSION:'不是当前使用的版本',LIBRARY_LIMIT:'已达到知识库容量限制',VERSION_LIMIT:'已达到版本数量限制',DUPLICATE_SELECTION:'本次已选过相同原件'
  }
  const reasonText=code=>registrationReason[code]||'不满足当前库的登记条件'
  function exactBatchReceipt(result,selected,guard){
    if(!result||result.scopeCurrent===false||result.vaultId!==guard.expectedVaultId||typeof result.snapshotId!=='string'||!result.snapshotId||typeof result.committed!=='boolean'||!Array.isArray(result.rows)||!Array.isArray(result.docVersions)||result.rows.length!==selected.length)throw issue('INVALID_RESPONSE')
    const key=x=>vKey(x?.path,x?.sha256),chosen=new Set(selected.map(key)),seen=new Set(),versionIds=new Set(),versions=[]
    if(chosen.size!==selected.length||!chosen.size||chosen.size>64)throw issue('INVALID_RESPONSE')
    for(const row of result.rows){
      const id=key(row);if(!chosen.has(id)||seen.has(id)||!['registered','already-registered','excluded'].includes(row.status))throw issue('INVALID_RESPONSE');seen.add(id)
      if(row.status==='excluded'){if(typeof row.reason!=='string'||!row.reason||row.docId!==undefined||row.versionId!==undefined)throw issue('INVALID_RESPONSE');continue}
      if(typeof row.docId!=='string'||!row.docId||typeof row.versionId!=='string'||!row.versionId)throw issue('INVALID_RESPONSE')
      const version=vKey(row.docId,row.versionId);if(!versionIds.has(version)){versions.push({docId:row.docId,versionId:row.versionId});versionIds.add(version)}
    }
    const returned=new Set(result.docVersions.map(x=>vKey(x?.docId,x?.versionId)))
    if(returned.size!==result.docVersions.length||returned.size!==versionIds.size||[...returned].some(k=>!versionIds.has(k)))throw issue('INVALID_RESPONSE')
    return {...result,docVersions:versions}
  }
  function exactVersionsIn(data,versions){
    const docs=arr(data?.vault?.documents)
    return Array.isArray(versions)&&versions.every(ref=>typeof ref?.docId==='string'&&typeof ref?.versionId==='string'&&docs.some(d=>d.docId===ref.docId&&d.archived!==true&&arr(d.versions).some(v=>v.versionId===ref.versionId)))
  }
  function RawRegistrationReceipt({receipt,dismiss,use,blocked}){
    const counts=type=>receipt.rows.filter(x=>x.status===type).length
    return h('section',{className:'fm-registration-result','aria-label':'原件登记结果'},h('div',{className:'fm-result-top'},h('div',null,h('h3',null,'本批原件已核对'),h('p',null,'新登记 '+counts('registered')+' 份 · 已存在 '+counts('already-registered')+' 份 · 跳过 '+counts('excluded')+' 份。尚未发送给 Agent。')),h(B,{onClick:dismiss,'aria-label':'收起登记结果'},'收起')),h('details',null,h('summary',null,'逐份核对结果'),h('ul',null,...receipt.rows.map(x=>h('li',{key:x.path},x.displayName||x.path,' · ',x.status==='excluded'?reasonText(x.reason):x.status==='registered'?'已登记':x.active===false?'已登记的历史版本，未切换当前版本':'已登记同一版本，无需重复上传')))),receipt.docVersions.length>64&&h('p',{className:'kb-muted'},'这些原件已登记。每次最多可将 64 个版本交给一个 Agent 任务，请在文档清单中分批选择。'),receipt.docVersions.length>0&&receipt.docVersions.length<=64&&h(B,{icon:'check',onClick:use,disabled:blocked},'使用这 '+receipt.docVersions.length+' 个版本'))
  }
  function KcRawDocuments({data,onSource,onRegister,registering=false}){
    const [page,PAGE]=useState(null),[busy,BUSY]=useState(false),[error,ERR]=useState(''),[chosen,CHOOSE]=useState(new Map()),gate=useGate()
    const guard=useRef({...consentSnapshot(data),expectedSnapshotId:data.vault.snapshotId}).current
    function load(offset=0){if(busy||registering)return;BUSY(true);ERR('');gate.run(s=>request('kc/raw-sources',{...guard,offset},s),x=>{if(x.snapshotId!==guard.expectedSnapshotId||x.offset!==offset||!['unregisteredOriginal','registeredOriginal','derived','attachments','unverifiedDerived'].every(k=>Number.isSafeInteger(x.counts?.[k])&&x.counts[k]>=0)||!Array.isArray(x.rawSources))throw issue('INVALID_RESPONSE');PAGE(x)},e=>{PAGE(null);CHOOSE(new Map());ERR(e.message)},()=>BUSY(false))}
    useEffect(()=>{load(0)},[]) // Read inventory only after the user enters this view.
    const extras=arr(page?.rawSources).filter(row=>row.classification!=='pair-original'),canRegister=!!onRegister&&data.capabilities?.kcRawRegister===true,locked=busy||registering
    function choose(row,on){if(!canRegister||row.registrationEligible!==true||locked)return;CHOOSE(prev=>{const next=new Map(prev);if(!on)next.delete(row.path);else if(next.size<64)next.set(row.path,{path:row.path,sha256:row.sha256});return next})}
    return h('section',{className:'fm-vault-inventory','aria-label':'库内其他文件'},h('div',{className:'fm-title'},h('div',null,h('h2',null,'库内其他文件'),h('p',{className:'kb-muted'},'这些文件已经保存在库里。可勾选要交给 Agent 的原件，登记为可选择的文档版本，无需再次上传。'))),
      !page&&error&&h(B,{onClick:()=>load(0),disabled:locked},'重新读取清单'),busy&&h('p',{role:'status'},'正在核对本库来源与派生记录…'),error&&h('p',{role:'alert',className:'kb-warning'},error),
      page&&h(Fragment,null,h('p',null,'未登记原件 '+page.counts.unregisteredOriginal+' · 已登记 '+page.counts.registeredOriginal+' · 已核验派生 '+page.counts.derived+' · 附件 '+page.counts.attachments+' · 未核验派生 '+page.counts.unverifiedDerived),h('p',{className:'kb-muted'},'已登记原件可在「已登记文档」中查看。附件和派生物可单独核对；登记本身不运行模型，不会改写 Wiki。'),
        extras.length?h('div',{className:'kb-list'},...extras.map(row=>h('article',{key:row.path,className:'fm-source-row'},canRegister&&h('input',{type:'checkbox',checked:chosen.has(row.path),disabled:locked||row.registrationEligible!==true||!chosen.has(row.path)&&chosen.size>=64,'aria-label':'选择登记 '+(row.displayName||row.path),onChange:e=>choose(row,e.target.checked)}),h('div',{className:'fm-source-info'},h('strong',null,row.displayName||row.path),h('small',null,row.path),h('small',null,rawKindLabel[row.classification]||'其他库内文件',' · ',familyFmt(row.size)),row.registrationEligible===false&&h('small',null,reasonText(row.registrationReason)),h('small',null,'SHA-256 '+row.sha256),row.derivedFrom&&h('small',null,'由 '+row.derivedFrom.path+' 派生')),h(B,{disabled:locked,onClick:()=>onSource(row)},'核对文件')))):h('p',{className:'kb-muted'},'本页没有其他文件。'),
        canRegister&&h('div',{className:'fm-batch'},h('span',null,chosen.size?'已选 '+chosen.size+' 份原件（每批最多 64 份）':'只登记你勾选的原件。'),h(B,{tone:'primary',disabled:locked||!chosen.size,onClick:()=>onRegister([...chosen.values()],guard)},'登记所选原件')),
        h('div',{className:'kb-actions'},page.offset>0&&h(B,{disabled:locked,onClick:()=>load(Math.max(0,page.offset-100))},'上一页'),page.nextOffset!==null&&h(B,{disabled:locked,onClick:()=>load(page.nextOffset)},'下一页'),h(B,{disabled:locked,onClick:()=>load(page.offset)},'刷新清单'))))
  }
  function verifiedRasterType(path,bytes){
    const a=new Uint8Array(bytes),hex=Array.from(a.slice(0,12),x=>x.toString(16).padStart(2,'0')).join('')
    if(/\.png$/i.test(path)&&hex.startsWith('89504e470d0a1a0a'))return 'image/png'
    if(/\.jpe?g$/i.test(path)&&hex.startsWith('ffd8ff'))return 'image/jpeg'
    if(/\.gif$/i.test(path)&&/^474946383[79]61/.test(hex))return 'image/gif'
    if(/\.webp$/i.test(path)&&/^52494646.{8}57454250/.test(hex))return 'image/webp'
    return null
  }
  function KcSourceDialog({selection,data,onClose,pdfT}){
    const [source,SOURCE]=useState(null),[busy,BUSY]=useState(true),[error,ERR]=useState(''),gate=useGate(),[preview,PREVIEW]=useState(null),[pdf,PDF]=useState(null),objectUrl=useRef(null),owner=useRef(null)
    const releasePdf=()=>{owner.current?.abort();owner.current=null}
    useLayoutEffect(()=>()=>{releasePdf();if(objectUrl.current)URL.revokeObjectURL(objectUrl.current)},[])
    const direct=typeof selection.rawPath==='string',route=direct?'kc/raw-source':'kc/source',guard={...consentSnapshot(data),expectedSnapshotId:selection.snapshotId,...(direct?{path:selection.rawPath,expectedSha256:selection.sha256}:{notePath:selection.notePath,resource:selection.resource})}
    useEffect(()=>{gate.run(s=>request(route,guard,s),x=>{if(!x.path||!x.sha256||!Number.isSafeInteger(x.size)||direct&&(x.path!==selection.rawPath||x.sha256!==selection.sha256))throw issue('INVALID_RESPONSE');SOURCE(x)},e=>ERR(e.message),()=>BUSY(false))},[])
    function open(previewRequested){
      if(busy||!source)return;BUSY(true);ERR('')
      gate.run(async s=>{const response=await fetch(prefix+route+'/open',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:s,headers:{'content-type':'application/json','x-pair-kc':'1',...surfaceHeaders(guard.ifScope)},body:JSON.stringify(guard)})
        if(!response.ok){let e;try{e=await response.json()}catch{};throw issue(e?.error||'KC_SOURCE_NOT_FOUND')}
        if(previewRequested==='pdf'){
          if(!/\.pdf$/i.test(source.path)||response.headers.get('content-type')!=='application/octet-stream')throw issue('INVALID_RESPONSE')
          const bytes=await readBoundedBytes(response,s,source.sha256,source.size);if(!pdfSignature(bytes))throw issue('INVALID_RESPONSE');return bytes
        }
        const bytes=await response.arrayBuffer();s.throwIfAborted()
        if(!globalThis.crypto?.subtle||bytes.byteLength!==source.size)throw issue('SOURCE_CHECK_UNAVAILABLE')
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
        if(hash!==source.sha256)throw issue('SOURCE_CHECK_UNAVAILABLE')
        s.throwIfAborted()
        return bytes
      },bytes=>{if(previewRequested==='pdf'){releasePdf();owner.current=new AbortController();PDF({bytes,signal:owner.current.signal});return}
        if(previewRequested){const mime=verifiedRasterType(source.path,bytes);if(!mime){ERR('文件内容不是可预览的图片格式；仍可下载此版本的原件。');return}if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);objectUrl.current=URL.createObjectURL(new Blob([bytes],{type:mime}));PREVIEW(objectUrl.current);return}
        const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download=source.path.split('/').pop();a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)},e=>{releasePdf();PDF(null);ERR(e.message)},()=>BUSY(false))
    }
    return h(Dialog,{title:'核对来源文件',onClose,wide:true},busy&&h('p',{role:'status'},'正在核对当前快照、来源位置及原件字节…'),error&&h('p',{role:'alert',className:'kb-warning'},error),
      source&&h(Fragment,null,h('h3',null,source.path),h('p',{className:'kb-muted'},source.classification?rawKindLabel[source.classification]+'；不代表事实经人工验证。':source.sourceKind==='kc-extracted-markdown'?'这是原件的 Markdown 提取结果，不等同于精确页码或原件定位。':'这是笔记声明的库内来源，不代表事实已经人工核实。'),h('p',null,String(source.size)+' 字节'),h('code',null,source.sha256),typeof source.markdown==='string'&&h('pre',{className:'kb-excerpt',style:{whiteSpace:'pre-wrap',maxHeight:'420px',overflow:'auto'}},source.markdown),/\.(png|jpe?g|gif|webp)$/i.test(source.path)&&source.size<=16*1024*1024&&(preview?h('figure',null,h('img',{src:preview,alt:'已核对的来源图片 '+source.path.split('/').pop(),style:{display:'block',maxWidth:'100%',maxHeight:'58vh',objectFit:'contain'}})):h(B,{disabled:busy,onClick:()=>open(true)},'预览已核对图片')),/\.pdf$/i.test(source.path)&&source.size<=32*1024*1024&&(pdf?h(Fragment,null,h('p',{className:'kb-muted'},'来源文件级预览（不代表精确页码）。'),h(NativePdf,{data:pdf.bytes,signal:pdf.signal,pdfT}),h(B,{onClick:()=>{releasePdf();PDF(null)}},'关闭预览')):h(B,{disabled:busy,onClick:()=>open('pdf')},'预览已核对 PDF')),h(B,{onClick:()=>open(false),disabled:busy},'下载此版本来源（SHA-256 校验）')),h('footer',{className:'kb-actions'},h(B,{onClick:onClose},'关闭')))
  }
  function KcShareCopy({data,onClose}){
    const [mode,MODE]=useState('new-local-exchange-copy'),[exclusive,EXCLUSIVE]=useState(false),[recovery,RECOVERY]=useState(null),[choice,CHOICE]=useState(''),[shared,SHARED]=useState(null),[destination,DEST]=useState(null),[name,NAME]=useState('KC-reviewed-exchange'),[note,NOTE]=useState(''),[all,ALL]=useState(false),[confirm,CONFIRM]=useState(false),[review,REVIEW]=useState(null),[inventory,INVENTORY]=useState(null),[changes,CHANGES]=useState(null),[audit,AUDIT]=useState(null),[detail,DETAIL]=useState(null),[whole,WHOLE]=useState(false),[busy,BUSY]=useState(false),[error,ERR]=useState(''),[receipt,RECEIPT]=useState(null)
    const direct=mode==='existing-local-shared-root',canDirect=data.capabilities?.kcShareExisting===true
    const gate=useGate(),guard=useRef({...consentSnapshot(data),expectedSnapshotId:data.vault.snapshotId}).current,grants=useRef({}),candidate=useRef(null),candidateMode=useRef(null),working=useRef(false),approval=useRef(false)
    const requestFor=(route,body,s)=>request(route,{...guard,...body},s)
    function run(op,ok){if(working.current)return;working.current=true;BUSY(true);ERR('');gate.run(op,x=>{try{ok(x)}catch(e){ERR(e.message||'结果尚未确认。')}},e=>ERR(e.message||'操作未完成。'),()=>{working.current=false;BUSY(false)})}
    function cancelGrant(k){const id=grants.current[k];if(id){delete grants.current[k];void requestFor('kc/directory/cancel',{directoryReceiptId:id},AbortSignal.timeout(3000)).catch(()=>{})}}
    function releaseGrants(){for(const k of Object.keys(grants.current))cancelGrant(k)}
    function cancelOnRetire(){releaseGrants();if(candidate.current&&!approval.current){const id=candidate.current;candidate.current=null;void requestFor('kc/share/cancel',{candidateId:id,mode:candidateMode.current},AbortSignal.timeout(4000)).catch(()=>{})}}
    useEffect(()=>()=>cancelOnRetire(),[])
    function close(){
      if(working.current)return
      releaseGrants()
      if(candidate.current&&!approval.current){
        const id=candidate.current,mode=candidateMode.current
        run(s=>requestFor('kc/share/cancel',{candidateId:id,mode},s),r=>{if(r?.cancelled!==true)throw issue('INVALID_RESPONSE');candidate.current=null;onClose()})
      }else onClose()
    }
    function switchMode(next){releaseGrants();MODE(next);SHARED(null);DEST(null);CONFIRM(false);EXCLUSIVE(false);WHOLE(false);RECOVERY(null);CHOICE('');RECEIPT(null);ERR('')}
    function pick(kind){cancelGrant(kind);CONFIRM(false);RECOVERY(null);EXCLUSIVE(false);if(kind==='share-input')SHARED(null);else DEST(null);run(s=>requestFor('kc/directory/pick',{kind},s),r=>{if(r.cancelled!==true){grants.current[kind]=r.directoryReceiptId;if(kind==='share-input')SHARED(r);else DEST(r)}})}
    function prepare(){if(!shared||!confirm||!direct&&(!destination||!name.trim())||!all&&!note.trim())return
      const body={confirmed:true,mode,sharedReceiptId:shared.directoryReceiptId,...(!direct?{destinationReceiptId:destination.directoryReceiptId,newName:name.trim()}:{}),operation:all?{kind:'share',allClean:true}:{kind:'share',file:note.trim()}}
      run(s=>requestFor('kc/share/prepare',body,s),r=>{grants.current={};if(direct&&r.unchanged===true){RECEIPT(r);return}if(!r.candidateId||r.published!==false||r.mode!==mode||!/^[a-f0-9]{64}$/.test(r.reviewDigest||'')||!Array.isArray(r.inventory)||!Array.isArray(r.changes))throw issue('INVALID_RESPONSE');candidate.current=r.candidateId;candidateMode.current=r.mode;REVIEW(r);INVENTORY({items:r.inventory,total:r.inventoryCount,nextOffset:r.inventoryComplete?null:r.inventory.length});CHANGES({changes:r.changes,total:r.changeCount,nextOffset:r.changesComplete?null:r.changes.length})})
    }
    const read=(op,body,s)=>requestFor('kc/share/read',{candidateId:candidate.current,operation:op,...body},s)
    function more(kind){const current=kind==='inventory'?inventory:changes;if(current?.nextOffset===null)return;run(s=>read(kind,{offset:current.nextOffset,limit:128},s),r=>{if(r.reviewDigest!==review.reviewDigest)throw issue('INVALID_RESPONSE');if(kind==='inventory')INVENTORY(p=>({...r,items:[...p.items,...r.items]}));else CHANGES(p=>({...r,changes:[...p.changes,...arr(r.rows)]}))})}
    function inspect(operation,args,label){DETAIL(null);run(async s=>{let offset=0,out=[],total=0,sha=null
      do{const r=await read(operation,{...args,offset,maxBytes:65536},s);if(r.reviewDigest!==review.reviewDigest||r.offset!==offset||r.encoding!=='base64'||!/^([a-f0-9]{64})$/.test(r.sha256||''))throw issue('INVALID_RESPONSE');if(sha&&sha!==r.sha256)throw issue('INVALID_RESPONSE');sha=r.sha256;const b=Uint8Array.from(atob(r.data),x=>x.charCodeAt(0));out.push(b);total+=b.length;if(total>r.totalBytes||r.nextOffset!==(total<r.totalBytes?total:null))throw issue('INVALID_RESPONSE');offset=r.nextOffset}while(offset!==null)
      const blob=new Blob(out),bytes=await blob.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==sha)throw issue('SOURCE_CHECK_UNAVAILABLE')
      return {label,sha,text:new TextDecoder('utf-8').decode(bytes)}
    },DETAIL)}
    function publish(){if(!whole||!review||direct&&!exclusive||inventory.nextOffset!==null||changes.nextOffset!==null)return;approval.current=true
      run(async s=>{try{return await requestFor('kc/share/approve',{candidateId:review.candidateId,reviewDigest:review.reviewDigest,mode,...(direct?{confirmedDirect:true,confirmedExclusive:true}:{confirmedWholeCopy:true})},s)}catch(e){throw new Error('写入结果可能未确认。请先核对所选目标目录的事务状态，不要盲目重复写入或删除文件。 '+e.message)}},r=>{if(r?.status==='not-admitted'&&r.published===false&&r.safeCancel===true&&r.candidateId===review.candidateId&&r.reviewDigest===review.reviewDigest&&r.mode===mode){
        approval.current=false;WHOLE(false);EXCLUSIVE(false);ERR('没有写入目录。'+(issue(r.failureCode||'KC_REQUEST_FAILED').message||'')+' 可明确取消候选，再决定是否重新准备。');return
      }
      if(r?.published!==true&&r?.published!==null)throw issue('INVALID_RESPONSE')
      candidate.current=null;RECEIPT(r);REVIEW(null)})
    }
    function inspectRecovery(){if(!shared||!direct)return;run(s=>requestFor('kc/share/status',{sharedReceiptId:shared.directoryReceiptId},s),r=>{delete grants.current['share-input'];RECOVERY(r);CONFIRM(false);EXCLUSIVE(false)})}
    function recover(){if(!recovery?.selectionId||!recovery.reviewDigest||!exclusive||!confirm||!['complete','rollback'].includes(choice))return
      approval.current=true;run(async s=>{try{return await requestFor('kc/share/recover',{selectionId:recovery.selectionId,reviewDigest:recovery.reviewDigest,choice,confirmedRecovery:true,confirmedExclusive:true},s)}catch(e){throw new Error('恢复结果尚未确认，请重新选择原目标检查状态。 '+e.message)}},r=>{RECOVERY(null);RECEIPT(r)})
    }
    return h(Dialog,{title:'共享知识',onClose:close,wide:true},error&&h('p',{role:'alert',className:'kb-warning'},error),busy&&h('p',{role:'status'},'正在本机处理知识库…'),
      !review&&!receipt&&h(Fragment,null,h('p',null,'用 KC 的审计、脱敏和数据防泄漏检查准备共享候选，仅在本机。不发起远端 Git / PR。'),canDirect&&h('label',{className:'kb-field'},'本地共享方式',h('select',{value:mode,onChange:e=>switchMode(e.target.value),disabled:busy},h('option',{value:'new-local-exchange-copy'},'创建新的本地交换副本'),h('option',{value:'existing-local-shared-root'},'经审阅更新现有共享目录'))),h('p',{className:'kb-muted'},direct?'现有目录的共享变更逐文件校验写回，不修改 .git；中断时保留精确恢复记录。请选择当前可独占写入的目录。':'创建新的完整交换副本，不修改现有共享目录。'),h(B,{disabled:busy,onClick:()=>run(s=>requestFor('kc/share/audit',{},s),AUDIT)},'检查可共享的内容'),audit&&h('details',{open:true},h('summary',null,'共享审计结果'),h('pre',{style:{maxHeight:'300px',overflow:'auto',whiteSpace:'pre-wrap'}},JSON.stringify(audit.report,null,2))),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:all,onChange:e=>ALL(e.target.checked),disabled:busy}),'只选通过审计的经验模式（all-clean）'),!all&&h('label',{className:'kb-field'},'要共享的 Wiki 相对路径',h('input',{value:note,onChange:e=>NOTE(e.target.value),disabled:busy,placeholder:'wiki/concepts/example.md'})),h(B,{disabled:busy,onClick:()=>pick('share-input')},'选择现有本机共享目录'),shared&&h('p',null,shared.displayPath),!direct&&h(Fragment,null,h(B,{disabled:busy,onClick:()=>pick('share-output')},'选择新副本的本机输出父目录'),destination&&h('p',null,destination.displayPath),h('label',{className:'kb-field'},'新副本目录名',h('input',{value:name,onChange:e=>NAME(e.target.value),disabled:busy}))),direct&&shared&&h(B,{disabled:busy||!!recovery,onClick:inspectRecovery},'检查此共享目录的待恢复事务'),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirm,disabled:busy||!shared||!direct&&!destination||!!recovery,onChange:e=>CONFIRM(e.target.checked)}),'确认仅准备本地私有候选；如果所选目标会被同步或共享，我已获得相应授权。'),h(B,{tone:'primary',disabled:busy||!!recovery||!confirm||!direct&&!name.trim()||!all&&!note.trim(),onClick:prepare},'准备共享草稿')),
      recovery&&h('section',{className:'kb-source'},h('h3',null,'已选共享目录的事务状态'),h('p',null,recovery.outputDirectoryPath),h('p',null,recovery.pending?'存在未完成的既有事务':'没有待恢复事务。重新选择目录后可准备新候选。'),recovery.reviewDigest&&h('code',null,recovery.reviewDigest),
        recovery.invalid||recovery.locked||recovery.scopeAuthorized===false?h('p',{className:'kb-warning'},'存在未确认日志、锁或其他项目的事务。请保留目录和记录并停止相关写入；需要离线诊断，不会自动清除。'):recovery.pending&&recovery.reviewDigest&&h(Fragment,null,h('p',null,'只恢复此前已批准的旧/新字节，不会重新编译。不保证第三方程序锁或跨文件原子性。'),h('label',{className:'kb-field'},'恢复选择',h('select',{value:choice,onChange:e=>CHOICE(e.target.value)},h('option',{value:''},'请选择'),h('option',{value:'complete'},'完成原已批准事务'),h('option',{value:'rollback'},'还原到原批准前的内容'))),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirm,onChange:e=>CONFIRM(e.target.checked)}),'我已核对原事务、目标和恢复选择。'),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:exclusive,onChange:e=>EXCLUSIVE(e.target.checked)}),'我已获得目标的独占写入窗口，停止其他写入程序或同步写入。'),h(B,{tone:'primary',disabled:busy||!confirm||!exclusive||!choice||approval.current,onClick:recover},'确认恢复既有事务'))),
      review&&h(Fragment,null,h('h3',null,direct?'现有共享目录的人工审阅':'完整新副本的人工审阅'),h('p',null,'输出：'+review.outputDirectoryPath+(direct?'':' / '+review.outputName)),h('p',{className:'kb-warning'},direct?'只按本次审阅的共享差异逐文件写回。保留的旧文件不被称为通过此次脱敏；不会操作 .git。若其他程序写入，可能产生冲突，恢复需人工处理。':'会复制所选共享目录的所有保留内容；只有本次共享新增或改动的经验模式经过本次脱敏。不会把全部旧文件声称为已通过 DLP。'),h('p',null,'输出文件 '+review.outputFileCount+'（保留旧文件 '+review.retainedFileCount+'）；审阅 SHA-256 '+review.reviewDigest),
       h('details',{open:true},h('summary',null,'完整输出清单 · 已载入 '+inventory.items.length+' / '+inventory.total),...inventory.items.map((f,i)=>h('p',{key:i},f.path,' · ',f.origin,' · ',f.bytes??'',f.sha256?' · SHA-256 '+f.sha256:'',f.kind==='file'&&/\.(md|txt|json|csv)$/i.test(f.path)&&h(B,{disabled:busy,onClick:()=>inspect('output',{path:f.path},f.path)},'查看内容'))),inventory.nextOffset!==null&&h(B,{disabled:busy,onClick:()=>more('inventory')},'读取其余清单')),
       h('details',{open:true},h('summary',null,'变更清单 · 已载入 '+changes.changes.length+' / '+changes.total),...changes.changes.map((f,i)=>h('div',{key:i,className:'kb-source'},h('strong',null,f.path),h('p',{className:'kb-muted'},f.beforeSha?'旧 '+f.beforeSha:'新增',f.afterSha?' · 新 '+f.afterSha:' · 删除'),!f.directory&&f.beforeSha&&h(B,{disabled:busy,onClick:()=>inspect('change',{path:f.path,side:'before'},'修改前 '+f.path)},'查看修改前'),!f.directory&&f.afterSha&&h(B,{disabled:busy,onClick:()=>inspect('change',{path:f.path,side:'after'},'修改后 '+f.path)},'查看修改后'))),changes.nextOffset!==null&&h(B,{disabled:busy,onClick:()=>more('changes')},'读取剩余变更')),
       h('div',{className:'kb-actions'},h(B,{disabled:busy,onClick:()=>inspect('original',{field:'plan'},'共享预演详情')},'查看预演计划'),h(B,{disabled:busy,onClick:()=>inspect('original',{field:'applied'},'应用到私有候选的详情')},'查看应用详情')),detail&&h('section',{className:'kb-source'},h('h4',null,detail.label),h('small',null,detail.sha),h('pre',{style:{maxHeight:'340px',overflow:'auto',whiteSpace:'pre-wrap'}},detail.text)),
       h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:whole,disabled:busy||inventory.nextOffset!==null||changes.nextOffset!==null,onChange:e=>WHOLE(e.target.checked)}),direct?'我已核对完整文件清单、差异及目标；授权应用本次共享变更。':'我已核对完整输出清单和目标；授权写入这份新的本地交换副本（含保留内容）。'),direct&&h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:exclusive,disabled:busy,onChange:e=>EXCLUSIVE(e.target.checked)}),'我已获得目标的独占写入窗口，停止其他写入程序或同步写入。'),h(B,{tone:'primary',disabled:busy||!whole||direct&&!exclusive||approval.current,onClick:publish},direct?'确认更新现有本地共享目录':'确认写入新本地共享副本')),
      receipt&&h('section',{className:'kb-source'},h('h3',null,receipt.unchanged===true?'操作完成，没有内容变化':receipt.published===true?(direct?'现有本地共享目录已验证更新':'新的本地共享副本已验证写入'):receipt.recovered===true?'既有事务恢复已验证完成':'写入结果尚未确认'),h('p',null,receipt.unchanged===true?'没有写入任何内容。':receipt.published===true?(direct?'写回结果已核对。':'已核对输出版本；原共享目录没有被改变。'):receipt.recovered===true?'已核对恢复结果。':'请检查所选目标和可能存在的未完成标记，不会自动重试。'),receipt.published===true&&receipt.scopeCurrent===false&&h('p',{role:'status'},'共享副本已写入。当前授权已变化，不再显示详情，无需重复操作。'),receipt.scopeCurrent!==false&&receipt.warnings?.includes('DIRECTORY_SYNC_UNCONFIRMED')&&h('p',{className:'kb-muted'},'已核对副本全部内容，但无法确认突然断电时的目录持久性。'),receipt.scopeCurrent!==false&&receipt.warnings?.includes('KC_SHARE_PRIVATE_CLEANUP_REQUIRED')&&h('p',{className:'kb-muted'},'私有临时文件尚未完全清理，请勿重复写入。'),receipt.scopeCurrent!==false&&receipt.outputSnapshotDigest&&h('code',null,receipt.outputSnapshotDigest)),
      h('footer',{className:'kb-actions'},h(B,{disabled:busy,onClick:close},'返回知识库')))
  }
  function KcFederation({data,onClose}){
    const guard=useRef({...consentSnapshot(data),expectedSnapshotId:data.vault.snapshotId}).current,gate=useGate(),working=useRef(false),directory=useRef(null),connection=useRef(null),keep=useRef(false)
    const [chosen,CHOSEN]=useState(null),[confirmed,CONFIRMED]=useState(false),[conn,CONN]=useState(null),[query,QUERY]=useState(''),[limit,LIMIT]=useState(''),[rows,ROWS]=useState(null),[graph,GRAPH]=useState(null),[note,NOTE]=useState(null),[busy,BUSY]=useState(false),[error,ERR]=useState('')
    const call=(operation,body,s)=>request('kc/federation',{...guard,operation,...body},s)
    function run(fn,ok){if(working.current)return;working.current=true;BUSY(true);ERR('');gate.run(fn,x=>{try{ok(x)}catch(e){ERR(e.message||'结果无法确认。')}},e=>{ERR(e.message||'联合检索未完成。');if(scopeError(e)||String(e.code||'').includes('SOURCE_CHANGED')){CONN(null);ROWS(null);GRAPH(null);NOTE(null);connection.current=null}},()=>{working.current=false;BUSY(false)})}
    function drop(){const grant=directory.current;directory.current=null;if(grant)void request('kc/directory/cancel',{...guard,directoryReceiptId:grant},AbortSignal.timeout(3000)).catch(()=>{})}
    useEffect(()=>{run(s=>call('status',{},s),r=>{if(r.connected===true&&r.snapshotId===guard.expectedSnapshotId){connection.current=r.grantId;CONN(r)}});return()=>{drop();if(connection.current&&!keep.current)void call('revoke',{},AbortSignal.timeout(4000)).catch(()=>{})}},[])
    function close(){if(working.current)return;drop();if(connection.current)run(s=>call('revoke',{},s),r=>{connection.current=null;onClose()});else onClose()}
    function pick(){drop();CONFIRMED(false);CHOSEN(null);run(s=>request('kc/directory/pick',{...guard,kind:'federation-shared'},s),r=>{if(!r.cancelled){directory.current=r.directoryReceiptId;CHOSEN(r)}})}
    function open(){if(!confirmed||!chosen)return;run(s=>call('open',{confirmed:true,directoryReceiptId:chosen.directoryReceiptId},s),r=>{if(r.connected!==true||!r.grantId||r.snapshotId!==guard.expectedSnapshotId||r.remoteTierEnabled!==false)throw issue('INVALID_RESPONSE');directory.current=null;connection.current=r.grantId;CONN(r);ROWS(null);GRAPH(null);NOTE(null)})}
    function search(){if(!conn||!query.trim())return;run(s=>call('query',{grantId:conn.grantId,query,...(limit.trim()?{limit:Number(limit)}:{})},s),r=>{if(r.grantId!==conn.grantId||!Array.isArray(r.results)||r.remoteTierEnabled!==false)throw issue('INVALID_RESPONSE');ROWS(r);NOTE(null)})}
    function makeGraph(){if(!conn)return;run(s=>call('graph',{grantId:conn.grantId},s),r=>{if(r.grantId!==conn.grantId||r.remoteTierEnabled!==false||typeof r.html!=='string')throw issue('INVALID_RESPONSE');GRAPH(r)})}
    function source(ref){NOTE(null);if(!conn||!ref)return;run(async s=>{
      let offset=0,parts=[],total=0,sha=ref.sha256
      do{const p=await call('read',{grantId:conn.grantId,ref,offset,maxBytes:65536},s);if(p.offset!==offset||p.sha256!==sha||p.encoding!=='base64'||p.ref?.origin!==ref.origin||p.ref?.path!==ref.path||p.totalBytes!==ref.bytes)throw issue('INVALID_RESPONSE');const bytes=Uint8Array.from(atob(p.data),x=>x.charCodeAt(0));parts.push(bytes);total+=bytes.length;if(total>p.totalBytes||p.nextOffset!==(total<p.totalBytes?total:null))throw issue('INVALID_RESPONSE');offset=p.nextOffset}while(offset!==null)
      const data=await new Blob(parts).arrayBuffer(),actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');if(actual!==sha)throw issue('SOURCE_CHECK_UNAVAILABLE')
      return {ref,text:new TextDecoder('utf-8',{fatal:true}).decode(data)}
    },NOTE)}
    const originLabel=ref=>ref.origin==='shared'?'共享模式':'当前个人 Wiki'
    return h(Dialog,{title:'跨库检索',onClose:close,wide:true},h('p',null,'选择已获准读取的本机共享 KC 模式目录，与当前个人 Wiki 一同检索、查看关联。共享库只读，不自动上传、修改、同步或查远端；不读取共享原件、Git 或其他目录。'),error&&h('p',{role:'alert',className:'kb-warning'},error),busy&&h('p',{role:'status'},'正在执行跨库检索…'),
      !conn?h(Fragment,null,h(B,{disabled:busy,onClick:pick},'选择已授权的本机共享 KC 目录'),chosen&&h('p',{className:'kb-source'},chosen.displayPath),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirmed,onChange:e=>CONFIRMED(e.target.checked),disabled:busy||!chosen}),'我明确授权本任务读取选定共享 Wiki 模式（不扩大到原件或其他库）。'),h(B,{tone:'primary',disabled:busy||!confirmed||!chosen,onClick:open},'启用本次本机联合检索')):
      h(Fragment,null,h('div',{className:'kb-source'},h('p',null,'当前个人 Wiki '+conn.localNoteCount+' 个笔记 · '+conn.sharedLabel+' '+conn.sharedNoteCount+' 个共享模式'),h('small',null,'当前个人投影 '+conn.localDigest+' · 共享投影 '+conn.sharedDigest),h('p',{className:'kb-muted'},'仅本任务、此库版本有效；共享快照变更后须重新授权读取。')),
        h('label',{className:'kb-field'},'跨库查询',h('input',{value:query,disabled:busy,onChange:e=>QUERY(e.target.value)})),h('label',{className:'kb-field'},'返回条数（可选）',h('input',{type:'number',min:1,value:limit,onChange:e=>LIMIT(e.target.value)})),h('div',{className:'kb-actions'},h(B,{tone:'primary',disabled:busy||!query.trim()||limit.trim()&&(!/^\d+$/.test(limit)||Number(limit)<1),onClick:search},'运行跨库查询'),h(B,{disabled:busy,onClick:makeGraph},'查看跨库关系图')),
        rows&&h('section',{'aria-label':'联合检索结果'},rows.dlpTriggered===true&&h('p',{className:'kb-warning'},'已对本次查询执行数据防泄漏检查。'),h('p',null,rows.results.length+' 项结果'),...rows.results.map((r,i)=>h('article',{className:'kb-source',key:r.id||i},h(Chip,{tone:r.ref.origin==='shared'?'amber':'green'},originLabel(r.ref)),h('h3',null,r.title||r.ref.path),h('small',null,r.ref.path),h('p',null,r.excerpt),h(B,{disabled:busy,onClick:()=>source(r.ref)},'核对该笔记确切版本')))),
        graph&&h(Fragment,null,h('p',{className:'kb-muted'},'导出的离线联合图谱包含当前明确授权读取的个人及共享 Wiki 内容；不要将文件发送给未授权对象。'),h(GraphFrame,{html:graph.html,nodes:graph.nodes,edges:graph.edges,allowExport:true}),h('details',null,h('summary',null,'在关系图中核对节点'),...arr(graph.data?.nodes).map(n=>h('article',{className:'kb-source',key:n.id},h(Chip,null,originLabel(n.ref)),h('span',null,n.label),h(B,{disabled:busy,onClick:()=>source(n.ref)},'核对节点笔记'))))),
        note&&h('section',{className:'kb-source','aria-label':'联合检索精确来源'},h(Chip,null,originLabel(note.ref)),h('h3',null,note.ref.path),h('code',null,note.ref.sha256),h('pre',{style:{maxHeight:'350px',overflow:'auto',whiteSpace:'pre-wrap'}},note.text))),
      h('footer',{className:'kb-actions'},conn&&h(B,{disabled:busy,onClick:()=>{keep.current=true;onClose()}},'保留本任务联合读取并返回（其他 Agent 工具亦可使用）'),h(B,{disabled:busy,onClick:close},'关闭并撤销共享读取')))
  }
  function KcWikiSkillActivation({call,run,busy,evaluation,review}){
    const [targets,TARGETS]=useState(null),[target,TARGET]=useState(null),[history,HISTORY]=useState([]),[record,RECORD]=useState(null),[versions,VERSIONS]=useState({}),[confirmed,CONFIRM]=useState(false),[status,STATUS]=useState('')
    const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
    const retained=evaluation?.decision==='ACCEPTED'&&review?.decision==='retain-candidate'
    const match=r=>retained&&r?.evaluationReviewDigest===evaluation.reviewDigest&&r?.evaluationReceiptDigest===review.receiptDigest
    const qualified=r=>r?.targetId===target?.targetId&&typeof r.activationId==='string'&&['prepared','activated','rolled-back','unchanged'].includes(r.status)&&[r.reviewDigest,r.baselineSha256,r.candidateSha256,r.evaluationReviewDigest,r.evaluationReceiptDigest].every(hex)
    const args=r=>({targetId:r.targetId,activationId:r.activationId})
    function loadTargets(){TARGET(null);TARGETS(null);HISTORY([]);RECORD(null);VERSIONS({});CONFIRM(false);STATUS('');run(s=>call('activation-targets',{},s),x=>{if(!Array.isArray(x.targets)||x.targets.some(t=>!hex(t.targetId)||typeof t.name!=='string'))throw issue('INVALID_RESPONSE');TARGETS(x.targets)})}
    function select(t){TARGET(t);HISTORY([]);RECORD(null);VERSIONS({});CONFIRM(false);STATUS('');run(s=>call('activation-history',{targetId:t.targetId},s),x=>{if(!Array.isArray(x.history)||x.history.some(r=>r.targetId!==t.targetId))throw issue('INVALID_RESPONSE');HISTORY(x.history)})}
    function inspect(r){RECORD(null);VERSIONS({});CONFIRM(false);STATUS('');run(s=>call('activation-status',args(r),s),x=>{if(!qualified(x)||!hex(x.currentSha256)||typeof x.recoveryRequired!=='boolean')throw issue('INVALID_RESPONSE');RECORD(x)})}
    function prepare(){
      if(!retained||!target||!confirmed)return;CONFIRM(false);RECORD(null);VERSIONS({});STATUS('正在准备私有版本记录；如果结果不明，请重新读取目标版本历史，不重复提交。')
      run(async s=>{const r=await call('activation-prepare',{confirmed:true,targetId:target.targetId,evaluationId:evaluation.candidateId,reviewId:review.reviewId,expectedEvaluationDigest:evaluation.reviewDigest,expectedReviewReceiptDigest:review.receiptDigest},s);if(!qualified(r)||!match(r))throw issue('INVALID_RESPONSE');return call('activation-status',args(r),s)},x=>{if(!qualified(x)||!hex(x.currentSha256)||typeof x.recoveryRequired!=='boolean')throw issue('INVALID_RESPONSE');RECORD(x);HISTORY(v=>[x,...v.filter(y=>y.activationId!==x.activationId)]);STATUS('私有记录已准备，尚未更新 Skill。')})
    }
    function read(role){
      const r=record;if(!r)return;CONFIRM(false)
      run(async s=>{let offset=0,parts=[],total=0,expectedSize=null;const expected=role==='baseline'?r.baselineSha256:r.candidateSha256
        do{const p=await call('activation-version',{...args(r),role,offset,maxBytes:65536},s);if(p.reviewDigest!==r.reviewDigest||p.offset!==offset||p.encoding!=='base64'||p.sha256!==expected||!Number.isSafeInteger(p.totalBytes)||p.totalBytes<0||expectedSize!==null&&expectedSize!==p.totalBytes)throw issue('INVALID_RESPONSE');expectedSize=p.totalBytes;const bytes=Uint8Array.from(atob(p.data),v=>v.charCodeAt(0));parts.push(bytes);total+=bytes.length;if(total>p.totalBytes||p.nextOffset!==(total<p.totalBytes?total:null)||p.nextOffset!==null&&!bytes.length)throw issue('INVALID_RESPONSE');offset=p.nextOffset}while(offset!==null)
        const buf=await new Blob(parts).arrayBuffer(),sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),x=>x.toString(16).padStart(2,'0')).join('');if(sha!==expected)throw issue('SOURCE_CHECK_UNAVAILABLE');return {sha,text:new TextDecoder('utf-8',{fatal:true}).decode(buf)}
      },v=>VERSIONS(old=>({...old,[role]:v})))
    }
    const both=!!versions.baseline&&!!versions.candidate
    const action=record&&!record.recoveryRequired&&(record.status==='prepared'&&match(record)&&record.currentSha256===record.baselineSha256?'activate':record.status==='activated'&&record.currentSha256===record.candidateSha256?'rollback':null)
    function mutate(){
      const r=record,op=action;if(!op||!both||!confirmed)return;CONFIRM(false);RECORD(null);VERSIONS({});STATUS('此操作已提交。若回执不明，请重新检查目标历史与实际版本；不要重复写入。')
      run(async s=>{const x=await call('activation-'+op,{...args(r),reviewDigest:r.reviewDigest,confirmed:true},s);if(!qualified(x)||x.committed!==true||(op==='activate'?x.activated!==true:x.rolledBack!==true))throw issue('INVALID_RESPONSE');return x},x=>{HISTORY(old=>[x,...old.filter(y=>y.activationId!==x.activationId)]);STATUS((op==='activate'?'实际原生 Skill 已更新并加载。':'实际原生 Skill 已回退并加载。')+(arr(x.warnings).length?' 有持久化提醒，请核对版本历史。':''))})
    }
    const labels={prepared:'待启用',activated:'已启用', 'rolled-back':'已回退',unchanged:'未更改'}
    return h('section',{className:'kb-source','aria-label':'原生 Skill 启用与回退'},h('h3',null,'原生 Skill 启用与回退'),h('p',null,'只修改当前实际工作区里可写、已注册且与基准完全相同的本机 Skill。遵循当前会话原有权限，不修改全局、内置或受管 Skill。候选评估通过不等于安装；正式更新和回退都需要单独确认。'),
      h(B,{disabled:busy,onClick:loadTargets},'读取当前工作区可更新 Skill'),targets?.length===0&&h('p',{className:'kb-muted'},'当前授权工作区没有符合条件的 Skill。'),
      ...arr(targets).map(t=>h('article',{key:t.targetId,className:'kb-source'},h('strong',null,t.name),h('small',null,t.source),h(B,{disabled:busy,onClick:()=>select(t)},t.targetId===target?.targetId?'重新读取此 Skill 历史':'选择此 Skill'))),
      target&&h(Fragment,null,h('h4',null,target.name),!retained&&h('p',{className:'kb-muted'},'新版本启用须先完成本次评估并记录接受；已有历史仍可独立核对和回退。'),
        retained&&h(Fragment,null,h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirmed&&!record,disabled:busy||!!record,onChange:e=>CONFIRM(e.target.checked)}),'我确认该实际 Skill 与本次已接受评估，准备私有版本备份（不写 Skill）。'),h(B,{disabled:busy||!confirmed||!!record,onClick:prepare},'准备原生 Skill 更新审阅')),
        ...history.map(r=>h('article',{key:r.activationId,className:'kb-source'},h(Chip,null,labels[r.status]||'状态待核对'),h('small',null,r.createdAt),h(B,{disabled:busy,onClick:()=>inspect(r)},'核对该 Skill 版本记录')))),
      status&&h('p',{role:'status'},status),
      record&&h('section',{className:'kb-source'},h('h4',null,'确切版本审阅 · '+record.name),h('p',null,'实际安装 SHA-256：'+record.currentSha256),h('p',null,'基准 SHA-256：'+record.baselineSha256),h('p',null,'候选 SHA-256：'+record.candidateSha256),h('p',null,'审阅摘要：'+record.reviewDigest),
        record.recoveryRequired&&h('p',{role:'alert',className:'kb-warning'},record.recoveryBlocked?'上次操作记录不完整。当前已阻断更新，请妥善保留记录、停止其他修改，由本机维护流程核对。':'存在未确认的已提交操作。请停止任何其他修改并由具备独占运行证明的本机维护流程核对。此处不会重放、再次覆盖或自动恢复。'),
        !action&&!record.recoveryRequired&&h('p',{className:'kb-muted'},'当前版本或本次评估授权已改变，不能在此记录上继续启用或回退。'),
        h('div',{className:'kb-actions'},h(B,{disabled:busy,onClick:()=>read('baseline')},'读取完整基准 Skill'),h(B,{disabled:busy,onClick:()=>read('candidate')},'读取完整候选 Skill')),
        ...['baseline','candidate'].filter(k=>versions[k]).map(k=>h('section',{key:k,className:'kb-source'},h('h4',null,k==='baseline'?'完整基准 Skill':'完整候选 Skill'),h('pre',{style:{maxHeight:'360px',overflow:'auto',whiteSpace:'pre-wrap'}},versions[k].text))),
        action&&h(Fragment,null,h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirmed,disabled:busy||!both,onChange:e=>CONFIRM(e.target.checked)}),action==='activate'?'我已核对两版完整内容及 SHA，同意更新并实际启用该 Skill。':'我已核对两版完整内容及 SHA，同意恢复原基准 Skill。'),h(B,{tone:'primary',disabled:busy||!both||!confirmed,onClick:mutate},action==='activate'?'确认实际启用此 Skill':'确认实际回退此 Skill'))))
  }
  function KcWikiSkill({data,onClose,onDraft}){
    const guard=useRef({...consentSnapshot(data),expectedSnapshotId:data.vault.snapshotId}).current,gate=useGate(),working=useRef(false),active=useRef({}),candidateIds=useRef([]),selectionIds=useRef([]),intent=useRef(null),alive=useRef(true)
    const [proposals,PROPOSALS]=useState([]),[selectedProposals,PROPOSALSELECT]=useState([]),[persist,PERSIST]=useState(null),[modelConsent,MODELCONSENT]=useState(false),[chosen,CHOOSE]=useState({}),[selections,SELECT]=useState({}),[redacted,REDACTED]=useState(false),[confirm,CONFIRM]=useState(false),[busy,BUSY]=useState(false),[error,ERR]=useState(''),[description,DESC]=useState(null),[diagnosis,DIAG]=useState(null),[evaluation,EVAL]=useState(null),[detail,DETAIL]=useState(null),[readFlags,FLAGS]=useState({}),[review,REVIEW]=useState(null),[ledger,LEDGER]=useState(false),[maxBytes,MAX]=useState('')
    const labels={transcript:'已脱敏会话 JSONL',errors:'可选已脱敏错误记录 JSONL',baseline:'当前基准 Skill Markdown',candidate:'待评估候选 Skill Markdown',suite:'评估用例（JSON）'}
    const types={transcript:'.jsonl',errors:'.jsonl',baseline:'.md',candidate:'.md',suite:'.json'}
    const call=(operation,body,signal)=>request('kc/wikiskill',{...guard,operation,...body},signal)
    function run(fn,ok){if(working.current)return;working.current=true;BUSY(true);ERR('');gate.run(fn,x=>{try{ok(x)}catch(e){ERR(e.message||'结果无法确认。')}},e=>ERR(e.message||'操作未完成。'),()=>{working.current=false;BUSY(false)})}
    function validateCandidate(x){if(!x?.candidateId||x.published!==false||x.activated!==false||!/^[a-f0-9]{64}$/.test(x.reviewDigest||'')||!/^[a-f0-9]{64}$/.test(x.reportSha256||''))throw issue('INVALID_RESPONSE');candidateIds.current.push(x.candidateId);return x}
    function cancelAll(){if(!alive.current)return;alive.current=false;if(intent.current)void call('persistence-cancel',{requestId:intent.current},AbortSignal.timeout(4000)).catch(()=>{});for(const candidateId of candidateIds.current)void call('cancel',{candidateId},AbortSignal.timeout(4000)).catch(()=>{});for(const selectionId of selectionIds.current)void call('cancel-selection',{selectionId},AbortSignal.timeout(4000)).catch(()=>{})}
    useEffect(()=>{run(s=>call('describe',{},s),DESC);return()=>cancelAll()},[])
    function choose(role,f){CONFIRM(false);DETAIL(null);FLAGS({});CHOOSE(x=>({...x,[role]:f||null}));const prior=active.current[role]
      if(prior){delete active.current[role];SELECT(x=>{const n={...x};delete n[role];return n});void call('cancel-selection',{selectionId:prior.selectionId},AbortSignal.timeout(4000)).catch(()=>{})}
      if(role==='transcript'||role==='errors'){DIAG(null);PROPOSALS([]);PROPOSALSELECT([]);MODELCONSENT(false)}EVAL(null);REVIEW(null)
    }
    function upload(role){const file=chosen[role];if(!redacted||!file)return;run(async signal=>{
      const response=await fetch(prefix+'kc/wikiskill/select-file',{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',signal,headers:{'content-type':'application/octet-stream','x-pair-kc':'1','x-pair-kc-filename':encodeURIComponent(file.name),...surfaceHeaders(guard.ifScope),'x-pair-kc-wikiskill-role':role,'x-pair-kc-confirmed-redacted':'1','x-pair-kc-expected-vault':guard.expectedVaultId,'x-pair-kc-if-scope':encodeURIComponent(JSON.stringify(guard.ifScope))},body:file})
      const x=await response.json().catch(()=>({}));if(!response.ok)throw issue(x.error||'INVALID_RESPONSE');if(!x.selectionId||x.role!==role||x.fileName!==file.name||!/^[a-f0-9]{64}$/.test(x.sha256||'')||x.bytes!==file.size)throw issue('INVALID_RESPONSE');return x
    },x=>{selectionIds.current.push(x.selectionId);active.current[role]=x;SELECT(v=>({...v,[role]:x}));CONFIRM(false)})}
    function diagnose(){if(!selections.transcript||!confirm)return;run(s=>call('diagnose',{confirmed:true,transcriptId:selections.transcript.selectionId,...(selections.errors?{errorsId:selections.errors.selectionId}:{})},s),x=>{DIAG(validateCandidate(x));PROPOSALS([]);PROPOSALSELECT([]);MODELCONSENT(false);CONFIRM(false);DETAIL(null);FLAGS({})})}
    function evaluate(){if(!confirm||!['baseline','candidate','suite'].every(k=>selections[k]))return;run(s=>call('evaluate',{confirmed:true,baselineId:selections.baseline.selectionId,candidateId:selections.candidate.selectionId,suiteId:selections.suite.selectionId,...(diagnosis?{diagnosisId:diagnosis.candidateId}:{}),applyImpact:ledger,...(maxBytes.trim()?{maxBytes:Number(maxBytes)}:{})},s),x=>{EVAL(validateCandidate(x));CONFIRM(false);DETAIL(null);FLAGS({});REVIEW(null)})}
    function read(c,kind,role){DETAIL(null);run(async s=>{
      let offset=0,parts=[],total=0,sha=null
      do{const p=await call(kind,{candidateId:c.candidateId,...(role?{role}:{}),offset,maxBytes:65536},s);if(p.reviewDigest!==c.reviewDigest||p.offset!==offset||p.encoding!=='base64'||!/^[a-f0-9]{64}$/.test(p.sha256||'')||sha&&sha!==p.sha256)throw issue('INVALID_RESPONSE');sha=p.sha256;const bytes=Uint8Array.from(atob(p.data),v=>v.charCodeAt(0));parts.push(bytes);total+=bytes.length;if(total>p.totalBytes||p.nextOffset!==(total<p.totalBytes?total:null))throw issue('INVALID_RESPONSE');offset=p.nextOffset}while(offset!==null)
      const buf=await new Blob(parts).arrayBuffer(),computed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),x=>x.toString(16).padStart(2,'0')).join('');if(computed!==sha||kind==='report'&&computed!==c.reportSha256)throw issue('SOURCE_CHECK_UNAVAILABLE')
      return {title:role?labels[role]:kind==='report'?'完整报告':'私有影响记录候选',sha,text:new TextDecoder().decode(buf)}
    },x=>{DETAIL(x);FLAGS(f=>({...f,[c.candidateId+'|'+kind+'|'+(role||'')]:true}))
      if(kind==='report'&&c.kind==='diagnosis'){const data=JSON.parse(x.text);if(!Array.isArray(data.proposals)||data.proposals.some(p=>typeof p.proposal_id!=='string'||typeof p.proposed_guardrail!=='string'))throw issue('INVALID_RESPONSE');PROPOSALS(data.proposals);PROPOSALSELECT([]);MODELCONSENT(false)}
    })}
    const reviewedAll=evaluation&&['report|','version|baseline','version|candidate'].every(x=>readFlags[evaluation.candidateId+'|'+x])
    function reviewChoice(decision){if(!confirm||!reviewedAll||review||decision==='retain-candidate'&&evaluation.decision!=='ACCEPTED')return
      run(s=>call('review',{confirmed:true,candidateId:evaluation.candidateId,reviewDigest:evaluation.reviewDigest,decision},s),x=>{if(x.activated!==false||x.published!==false||!x.reviewId||!x.receiptDigest)throw issue('INVALID_RESPONSE');REVIEW(x);CONFIRM(false)})}
    function rollback(){if(!confirm||review?.decision!=='retain-candidate')return;run(s=>call('rollback',{confirmed:true,reviewId:review.reviewId,receiptDigest:review.receiptDigest},s),x=>{REVIEW(x);CONFIRM(false)})}
    function preparePersistence(){
      if(!evaluation||!diagnosis||!selectedProposals.length||!confirm||!modelConsent||persist&&['authoring','staging','candidate'].includes(persist.phase))return
      run(s=>call('persistence-start',{confirmed:true,confirmedModelDisclosure:true,diagnosisId:diagnosis.candidateId,evaluationId:evaluation.candidateId,expectedDiagnosisDigest:diagnosis.reviewDigest,expectedEvaluationDigest:evaluation.reviewDigest,selectedProposalIds:selectedProposals},s),r=>{if(!r.requestId)throw issue('INVALID_RESPONSE');intent.current=r.requestId;PERSIST(r);CONFIRM(false);MODELCONSENT(false)})
    }
    useEffect(()=>{if(!persist||!['authoring','staging'].includes(persist.phase))return
      let current=true,timer,controller=new AbortController()
      const poll=async()=>{try{const r=await call('persistence-status',{requestId:persist.requestId},controller.signal);if(current&&r.requestId===persist.requestId)PERSIST(r)}catch(e){if(current)ERR(e.message||'知识候选状态未确认。')}finally{if(current)timer=setTimeout(poll,900)}}
      timer=setTimeout(poll,500);return()=>{current=false;clearTimeout(timer);controller.abort()}
    },[persist?.requestId,persist?.phase])
    function cancelPersistence(){if(!persist?.requestId)return;run(s=>call('persistence-cancel',{requestId:persist.requestId},s),PERSIST)}
    const fileControl=role=>h('div',{key:role,className:'kb-source'},h('label',{className:'kb-field'},labels[role],h('input',{type:'file',accept:types[role],disabled:busy,onChange:e=>choose(role,e.target.files?.[0])})),selections[role]?h('small',null,'已确认：'+selections[role].fileName+' · SHA-256 '+selections[role].sha256):chosen[role]&&h(B,{disabled:busy||!redacted||description?.nativeWikiSkillAvailable!==true,onClick:()=>upload(role)},'确认纳入 '+labels[role]))
    const buttons=c=>h('div',{className:'kb-actions'},h(B,{disabled:busy,onClick:()=>read(c,'report')},'读取完整报告'),c.kind==='evaluation'&&h(Fragment,null,h(B,{disabled:busy,onClick:()=>read(c,'version','baseline')},'阅读基准版本'),h(B,{disabled:busy,onClick:()=>read(c,'version','candidate')},'阅读候选版本'),c.ledgerMode==='private-new-ledger-proposal-only'&&h(B,{disabled:busy,onClick:()=>read(c,'ledger')},'阅读私有影响记录候选')))
    return h(Dialog,{title:'改进技能 · WikiSkill',onClose:()=>{if(!working.current&&persist?.phase!=='staging'){cancelAll();onClose()}},wide:true},
      h('p',null,'使用 KC 的技能诊断与评估。仅使用你明确选定的已脱敏本机文件，不扫描会话、历史、凭据或现用 Skill；不联网、不自动安装或启用。检测不能代替你的保密审核。'),
      h('p',{className:'kb-muted'},'评估审阅记录限本次授权任务。真实 Skill 启用与回退另行确认，确切前后版本备份仅保存在本机个人资料中；私有影响记录不直接改写知识库。'),description?.nativeWikiSkillAvailable!==true&&h('p',{className:'kb-warning'},'当前本机改进技能（WikiSkill） 尚未完成资格验证。'),error&&h('p',{role:'alert',className:'kb-warning'},error),busy&&h('p',{role:'status'},'正在运行改进技能（WikiSkill） 本机操作…'),
      h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:redacted,disabled:busy,onChange:e=>{REDACTED(e.target.checked);CONFIRM(false)}}),'我已核对所选文件，已去除私密内容和凭据。'),
      h('details',{open:true},h('summary',null,'1 · 诊断已脱敏工作记录'),fileControl('transcript'),fileControl('errors'),diagnosis&&h('section',{className:'kb-source'},h('p',null,'诊断结果共 '+diagnosis.proposalCount+' 项建议（不是已修订 Skill）。'),buttons(diagnosis)),h(B,{disabled:busy||!confirm||!redacted||!selections.transcript,onClick:diagnose},'运行诊断')),
      h('details',{open:true},h('summary',null,'2 · 评估明确选择的 Skill 版本'),fileControl('baseline'),fileControl('candidate'),fileControl('suite'),h('label',{className:'kb-field'},'评估输入的最大字节数（留空 = 默认值）',h('input',{type:'number',min:1,value:maxBytes,onChange:e=>{MAX(e.target.value);CONFIRM(false)}})),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:ledger,onChange:e=>{LEDGER(e.target.checked);CONFIRM(false)}}),'生成私有 Skill 影响记录建议（不写入正式知识库）'),h(B,{disabled:busy||!confirm||!redacted||!['baseline','candidate','suite'].every(k=>selections[k]),onClick:evaluate},'运行评估'),evaluation&&h('section',{className:'kb-source'},h('h3',null,'评估：'+evaluation.decision),buttons(evaluation),h('p',{className:'kb-muted'},'读取完整报告和两个版本后，可记录人工选择。'),h('div',{className:'kb-actions'},h(B,{disabled:busy||!reviewedAll||!confirm||!!review,onClick:()=>reviewChoice('retain-baseline')},'记录保留基准版本'),h(B,{disabled:busy||!reviewedAll||!confirm||!!review||evaluation.decision!=='ACCEPTED',onClick:()=>reviewChoice('retain-candidate')},'记录接受候选版本')))),
      data.capabilities?.kcWikiSkillActivate===true&&h(KcWikiSkillActivation,{call,run,busy,evaluation,review}),
      data.capabilities?.kcWikiSkillPersist===true&&diagnosis&&evaluation&&h('section',{className:'kb-source'},h('h3',null,'3 · 保存经验模式与评估记录'),h('p',null,'同一次评估的 PASS / FAIL 均可保留。只会将你明确选择的已脱敏诊断建议交给当前 PAIR Agent 的选定模型；不发送原日志或评估文件。Agent 编制模式、索引和日志；评估工具会补充已有的影响记录。所有改动仍需独立人工审阅发布。已经到达模型的内容不能收回。'),
        !proposals.length&&h('p',{className:'kb-muted'},'先读取完整诊断报告，再选择真实提案。'),...proposals.map(p=>h('label',{key:p.proposal_id,className:'kb-source'},h('input',{type:'checkbox',disabled:busy||persist&&['authoring','staging'].includes(persist.phase),checked:selectedProposals.includes(p.proposal_id),onChange:e=>{PROPOSALSELECT(prev=>e.target.checked?[...prev,p.proposal_id]:prev.filter(x=>x!==p.proposal_id));MODELCONSENT(false);CONFIRM(false)}}),h('strong',null,p.proposal_id),h('p',null,p.proposed_guardrail))),
        h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:modelConsent,onChange:e=>MODELCONSENT(e.target.checked),disabled:busy||!selectedProposals.length||persist&&['authoring','staging'].includes(persist.phase)}),'我明确允许当前选定模型接收以上建议，并准备持久化私有候选。'),
        h(B,{tone:'primary',disabled:busy||!modelConsent||!confirm||!selectedProposals.length||persist&&['authoring','staging','candidate'].includes(persist.phase),onClick:preparePersistence},'让当前 Agent 起草经验模式'),
        persist&&h('section',{className:'kb-source'},h('p',{role:'status'},({authoring:'已请求当前 Agent 编制模式候选',staging:'正在根据评估更新私有影响记录候选',candidate:'完整持久化变更待人工审阅',failed:'代理候选未完成，原库未发布',cancelled:'已取消待提交请求'})[persist.phase]||'状态未确认'),persist.phase==='authoring'&&h(B,{disabled:busy,onClick:cancelPersistence},'取消此候选请求'),persist.phase==='candidate'&&persist.draft?.draftId&&h(B,{tone:'primary',disabled:busy,onClick:()=>{cancelAll();onDraft?.(persist.draft)}},'打开完整持久化变更审阅'))),
      detail&&h('section',{className:'kb-source'},h('h4',null,detail.title),h('small',null,'SHA-256 '+detail.sha),h('pre',{style:{maxHeight:'360px',overflow:'auto',whiteSpace:'pre-wrap'}},detail.text)),
      review&&h('section',{className:'kb-source'},h('h3',null,review.decision==='retain-candidate'?'已记录接受候选版本':'已记录保留基准版本'),h('p',null,'此评估记录本身不代表安装或启用。'),h('code',null,review.receiptDigest),review.decision==='retain-candidate'&&h(B,{disabled:busy||!confirm,onClick:rollback},'记录回到基准版本')),
      h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirm,disabled:busy||!redacted,onChange:e=>CONFIRM(e.target.checked)}),'我已核对当前选择及摘要，确认下一项本机操作或版本审阅。'),
      h('footer',{className:'kb-actions'},h(B,{disabled:busy||persist?.phase==='staging',onClick:()=>{cancelAll();onClose()}},'返回知识库')))
  }
  function KcOutputViewer({receipt,call}){
    const gate=useGate(),decoder=useRef(new TextDecoder('utf-8',{fatal:true})),busyRef=useRef(false),closedRef=useRef(false)
    const [field,FIELD]=useState(null),[current,CURRENT]=useState(null),[busy,BUSY]=useState(false),[closed,CLOSED]=useState(false),[error,ERR]=useState('')
    const fields=arr(receipt?.fields),valid=typeof receipt?.receiptId==='string'&&typeof receipt?.snapshotId==='string'&&fields.length>0&&fields.every(f=>['stdout','stderr','plan','applied'].includes(f.field)&&Number.isSafeInteger(f.bytes)&&f.bytes>=0&&/^[a-f0-9]{64}$/.test(f.sha256||''))
    useEffect(()=>()=>{if(valid&&!closedRef.current)void call('kc/output/close',{receiptId:receipt.receiptId},AbortSignal.timeout(3000)).catch(()=>{})},[])
    if(!valid)return h('p',{role:'alert',className:'kb-warning'},'本机结果回执无效，未读取。')
    const names={stdout:'标准输出 stdout',stderr:'标准错误 stderr',plan:'预演计划',applied:'执行结果'},selected=fields.find(x=>x.field===field)
    function read(f,offset=0){
      if(busyRef.current||closedRef.current)return;busyRef.current=true;BUSY(true);ERR('');if(!offset){decoder.current=new TextDecoder('utf-8',{fatal:true});FIELD(f.field);CURRENT(null)}
      gate.run(s=>call('kc/output/page',{receiptId:receipt.receiptId,field:f.field,expectedSha256:f.sha256,offset,maxBytes:65536},s),p=>{
        try{
          if(p.receiptId!==receipt.receiptId||p.snapshotId!==receipt.snapshotId||p.field!==f.field||p.sha256!==f.sha256||p.totalBytes!==f.bytes||p.encoding!=='base64'||p.offset!==offset||typeof p.data!=='string')throw issue('INVALID_RESPONSE')
          const bytes=Uint8Array.from(atob(p.data),c=>c.charCodeAt(0)),end=offset+bytes.length
          if(end>f.bytes||p.nextOffset!==(end<f.bytes?end:null)||p.nextOffset!==null&&!bytes.length)throw issue('INVALID_RESPONSE')
          let view,base64=false;try{view=decoder.current.decode(bytes,{stream:p.nextOffset!==null})}catch{view=p.data;base64=true;decoder.current=new TextDecoder('utf-8',{fatal:true})}
          CURRENT({offset,end,next:p.nextOffset,view,base64})
        }catch(e){CURRENT(null);ERR(e.message||'结果核验未完成。')}
      },e=>{CURRENT(null);ERR(e.message||'结果读取未完成。')},()=>{busyRef.current=false;BUSY(false)})
    }
    function dispose(){
      if(busyRef.current||closedRef.current)return;busyRef.current=true;BUSY(true);ERR('')
      gate.run(s=>call('kc/output/close',{receiptId:receipt.receiptId},s),x=>{if(x?.disposed!==true){ERR('结果释放未获确认，仍会自动过期。');return}closedRef.current=true;CLOSED(true);CURRENT(null)},e=>ERR(e.message||'结果释放未获回执，仍会自动过期。'),()=>{busyRef.current=false;BUSY(false)})
    }
    return h('section',{className:'kb-source','aria-label':'完整结果分页'},h('h4',null,'完整结果（按需分页）'),h('p',{className:'kb-muted'},'此本机临时只读结果不是审阅草稿；未发布任何内容。仅限当前授权任务、快照和有效期，退出或授权失效自动清理。每页均核对完整结果 SHA-256。'),
      ...fields.map(f=>h('article',{key:f.field,className:'kb-source'},h('strong',null,names[f.field]),h('p',null,f.bytes.toLocaleString()+' 字节 · SHA-256 '+f.sha256),f.originalSha256&&f.originalSha256!==f.sha256&&h('p',{className:'kb-muted'},'仅私有运行路径已按 KC 工具的路径格式整理；原始输出 '+f.originalBytes+' 字节 · SHA-256 '+f.originalSha256),h(B,{disabled:busy||closed,onClick:()=>read(f,0)},'读取完整'+names[f.field]))),
      error&&h('p',{role:'alert',className:'kb-warning'},error),closed&&h('p',{role:'status'},'已关闭本机临时结果。'),
      selected&&current&&!closed&&h('section',{className:'kb-source'},h('h4',null,names[field]),h('p',{role:'status'},'字节 '+current.offset.toLocaleString()+'–'+current.end.toLocaleString()+' / '+selected.bytes.toLocaleString()+(current.next===null?' · 已读到末尾':'')),current.base64&&h('p',{className:'kb-warning'},'这页含非完整 UTF-8 序列，以下显示精确 Base64 字节，而非伪造文字。'),h('pre',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:'420px',overflow:'auto'}},current.view),h('div',{className:'kb-actions'},h(B,{disabled:busy,onClick:()=>read(selected,0)},'从头读取'),current.next!==null&&h(B,{tone:'primary',disabled:busy,onClick:()=>read(selected,current.next)},'读取下一页'))),
      !closed&&h(B,{disabled:busy,onClick:dispose},'释放本机临时结果'))
  }
  function KcOriginalDialog({data,onClose,onDraft,onRecheck}){
    const cap=data.capabilities||{},vault=data.vault,guard=useRef({...consentSnapshot(data),expectedSnapshotId:data.vault?.snapshotId}).current
    const [auto,AUTO]=useState(false),[suite,SUITE]=useState(''),[topologyOnly,TOPO]=useState(true),[scale,SCALE]=useState(''),[thresholds,THRESHOLDS]=useState({}),[sanitizeTargets,SANITARGETS]=useState('wiki/concepts\nwiki/patterns'),[sanitizeFix,SANIFIX]=useState(false),[manifestPath,MANIFESTPATH]=useState('dedup-review.json'),[dedup,DEDUP]=useState(null),[selectedDedup,DEDUPSELECT]=useState([]),[stampNote,STAMPNOTE]=useState(''),[stampFile,STAMPFILE]=useState(null),[info,INFO]=useState(null),[mode,MODE]=useState(vault?.kcCanonical?'query':(vault?.generation===0?'init':'query')),[busy,BUSY]=useState(''),[error,ERR]=useState(''),[result,RESULT]=useState(null),[grant,GRANT]=useState(null),[confirmed,CONFIRM]=useState(false),[query,QUERY]=useState(''),[queryLimit,LIMIT]=useState(''),[hop,HOP]=useState('1'),[duplicate,DUP]=useState(false),[purpose,PURPOSE]=useState(''),[loadedPurpose,LP]=useState(false),[raw,RAW]=useState(cap.kcRawConsent===true),[fact,FACT]=useState(''),[stale,STALE]=useState(''),[target,TARGET]=useState(''),[replacement,REP]=useState(''),[strict,STRICT]=useState(false),[drift,DRIFT]=useState(false),[mentions,MENTIONS]=useState(false),[fix,FIX]=useState(false),[migrate,MIGRATE]=useState(false),[migrateSources,MIGRATE_SOURCES]=useState(false),[portable,PORTABLE]=useState(false),[ref,REF]=useState('raw'),[force,FORCE]=useState(false),[maxRows,ROWS]=useState(''),[rebuild,REBUILD]=useState(false),[folder,FOLDER]=useState('KC-vault-export'),[overwrite,OVERWRITE]=useState(false)
    const gate=useGate(),inFlight=useRef(false),grantRef=useRef(null),submitted=useRef(false)
    const call=(route,input,s)=>request(route,{...input,...guard},s)
    function run(label,op,ok){if(inFlight.current)return;inFlight.current=true;BUSY(label);ERR('');gate.run(op,v=>{try{ok(v)}catch(e){ERR(e.message||'结果无法确认。')}},e=>ERR(e.message||'操作未完成。'),()=>{inFlight.current=false;BUSY('')})}
    useEffect(()=>{run('正在读取可用操作…',s=>call('kc/info',{},s),INFO)},[])
    function cancelGrant(){
      const g=grantRef.current;if(g&&!submitted.current){grantRef.current=null;void call('kc/directory/cancel',{directoryReceiptId:g.directoryReceiptId},AbortSignal.timeout(3000)).catch(()=>{})}
    }
    function close(){if(inFlight.current)return;cancelGrant();onClose()}
    useEffect(()=>()=>{cancelGrant()},[])
    const kind=mode==='bind'?'open-vault':mode==='import'?'import-vault':mode==='ingest-directory'?'ingest-directory':mode==='pattern-pull'?'pattern-pull':mode==='export'?'export-vault':null
    const field=(label,value,set,other={})=>h('label',{className:'kb-field'},label,h('input',{value,onChange:e=>set(e.target.value),disabled:!!busy,...other}))
    const check=(label,value,set)=>h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:value,onChange:e=>set(e.target.checked),disabled:!!busy}),label)
    function opts(command,write=false){
      if(command==='vault-query')return {query,includeRaw:raw,expandHops:Number(hop),checkDuplicate:duplicate,...(queryLimit?{limit:Number(queryLimit)}:{})}
      if(command==='vault-correct')return {fact,...(stale.trim()?{stale}:{}),...(target.trim()?{target}:{}),auto,...(replacement?{replacement}:{}),mode:write?'apply':'plan'}
      if(command==='vault-lint')return mode==='dedup-generate'?{dedupManifest:manifestPath}: {strict,strictDrift:drift,mentions,...(write?{fix:fix||migrate||migrateSources||portable,migrateV03:migrate,migrateSources,portableLinks:portable}:{})}
      if(command==='vault-eval')return {topologyOnly,...(suite.trim()?{suite:suite.trim()}:{}),...(scale.trim()?{scaleNodes:scale.split(',').map(x=>Number(x.trim()))}:{}),...Object.fromEntries(Object.entries(thresholds).filter(([,v])=>v.trim()).map(([k,v])=>[k,Number(v)]))}
      if(command==='vault-sanitize-check')return {targets:sanitizeTargets.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),strict,...(write?{fix:true}:{})}
      if(command==='vault-extract')return {ref,force,rebuildCache:rebuild,...(maxRows?{maxRows:Number(maxRows)}:{})}
      return {}
    }
    const command=({query:'vault-query',correct:'vault-correct',lint:'vault-lint',extract:'vault-extract',eval:'vault-eval',sanitize:'vault-sanitize-check','dedup-generate':'vault-lint'})[mode]
    const valid=mode==='query'?!!query.trim()&&(!queryLimit||/^\d+$/.test(queryLimit)&&Number(queryLimit)>0):mode==='human-stamp'?stampFile?.path===stampNote&&!!stampFile?.sha:mode==='purpose'?loadedPurpose&&!!purpose.trim():mode==='correct'?!!fact.trim():mode==='eval'?(!scale.trim()||scale.split(',').every(x=>/^\d+$/.test(x.trim())&&Number(x)>0))&&Object.values(thresholds).every(v=>!v.trim()||Number.isFinite(Number(v))):mode==='sanitize'?!!sanitizeTargets.trim():mode==='dedup-generate'?/\.json$/i.test(manifestPath):mode==='dedup-apply'?dedup?.manifestPath===manifestPath&&selectedDedup.length>0:mode==='extract'?!!ref.trim()&&(!maxRows||/^\d+$/.test(maxRows)&&Number(maxRows)>0):true
    function readOriginal(){if(!valid||!command||mode==='extract')return;run('正在运行只读工具…',s=>call('kc/read',{command,options:opts(command)},s),RESULT)}
    function readDedup(offset=0){
      if(!/\.json$/i.test(manifestPath))return
      if(offset===0){DEDUP(null);DEDUPSELECT([])}CONFIRM(false)
      run('正在读取重复项合并清单…',s=>call('kc/dedup/read',{manifestPath,offset,limit:128},s),r=>{
        if(r.manifestPath!==manifestPath||r.snapshotId!==vault.snapshotId||!/^[a-f0-9]{64}$/.test(r.sha256||'')||!Array.isArray(r.items))throw issue('INVALID_RESPONSE')
        if(offset&&(!dedup||dedup.sha256!==r.sha256))throw issue('SOURCE_CHECK_UNAVAILABLE')
        DEDUP(prev=>({...r,items:[...(offset?prev.items:[]),...r.items]}))
      })
    }
    function readStamp(){
      if(!stampNote.startsWith('wiki/')||!/\.md$/i.test(stampNote))return
      STAMPFILE(null);CONFIRM(false)
      run('正在读取并核对完整笔记…',async signal=>{
        let offset=0,parts=[],total=0,sha=null
        do{const p=await call('kc/human-stamp/read',{notePath:stampNote,offset,maxBytes:65536,...(sha?{expectedNoteSha256:sha}:{})},signal)
          if(p.path!==stampNote||p.snapshotId!==vault.snapshotId||p.offset!==offset||p.encoding!=='base64'||!/^[a-f0-9]{64}$/.test(p.sha256||'')||(sha&&p.sha256!==sha))throw issue('INVALID_RESPONSE')
          sha=p.sha256;const bytes=Uint8Array.from(atob(p.data),x=>x.charCodeAt(0));parts.push(bytes);total+=bytes.length
          if(total>p.totalBytes||p.nextOffset!==(total<p.totalBytes?total:null))throw issue('INVALID_RESPONSE');offset=p.nextOffset
        }while(offset!==null)
        const data=await new Blob(parts).arrayBuffer(),actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('')
        if(actual!==sha)throw issue('SOURCE_CHECK_UNAVAILABLE')
        return {path:stampNote,sha,markdown:new TextDecoder('utf-8',{fatal:true}).decode(data)}
      },STAMPFILE)
    }
    function setRaw(v){RESULT(null);run('正在保存本任务原文权限…',s=>call('kc/raw-consent',{allowed:v,confirmed:v},s),r=>{RAW(r.rawConsent===true);onRecheck?.()})}
    // Raw authorization may also change on another native surface while
    // this dialog remains mounted. Never retain the previous output view.
    useEffect(()=>{if(cap.kcRawConsent!==true){RAW(false);RESULT(null)}else RAW(true)},[cap.kcRawConsent])
    function choose(){if(!kind)return;cancelGrant();GRANT(null);CONFIRM(false);run('请在本机窗口选择目录…',s=>call('kc/directory/pick',{kind},s),r=>{if(!r.cancelled){grantRef.current=r;submitted.current=false;GRANT(r)}})}
    function prepare(){
      if(!valid||!confirmed||kind&&!grant)return
      if(mode==='dedup-apply'){
        run('正在准备选定重复项的合并草稿…',s=>startPrivate(()=>call('kc/dedup/prepare',{confirmed:true,manifestPath,expectedManifestSha256:dedup.sha256,approvedProposalIds:selectedDedup},s),s,()=>{},{allowNoChange:true}),r=>{CONFIRM(false);if(r.unchanged===true){RESULT(r);return}onDraft(r)})
        return
      }
      if(mode==='human-stamp'){
        run('正在准备待审的人工核对标记…',s=>startPrivate(()=>call('kc/human-stamp/prepare',{confirmed:true,notePath:stampFile.path,expectedNoteSha256:stampFile.sha},s),s,()=>{}),r=>{CONFIRM(false);onDraft(r)})
        return
      }
      const operation=mode==='purpose'?{kind:'skill-draft',changes:[{path:'purpose.md',markdown:purpose}]}:mode==='pattern-pull'?{kind:'pattern-pull',overwrite}:command?{kind:'cli',command,options:opts(command,true)}:{kind:mode}
      submitted.current=true
      if(mode==='export'){
        run('正在导出完整知识库…',s=>call('kc/export',{confirmed:true,directoryReceiptId:grant.directoryReceiptId,folderName:folder},s),r=>{RESULT(r);GRANT(null);grantRef.current=null;CONFIRM(false);if(r?.scopeCurrent===false)onRecheck?.()})
        return
      }
      run('正在准备待审草稿…',s=>startPrivate(()=>call('kc/prepare',{confirmed:true,operation,...(grant?{directoryReceiptId:grant.directoryReceiptId}:{})},s),s,()=>{},{allowNoChange:true}),r=>{grantRef.current=null;GRANT(null);CONFIRM(false);if(r.unchanged===true){RESULT(r);return}onDraft(r)})
    }
    const empty=vault?.generation===0&&!vault?.documents?.length
    const actions=[...(empty?[['init','初始化知识库结构'],['bind','打开已有知识库目录（审阅后写回）'],['import','导入已有知识库副本']]:[]),['query','检索知识'],['purpose','设置知识库的用途与范围'],['correct','纠正知识页中的事实'],['lint','检查库健康状况与修复'],['dedup-generate','生成重复项清单'],['dedup-apply','审阅与执行已选重复项合并'],['eval','评估检索效果'],['sanitize','检查敏感信息与脱敏'],['human-stamp','人工核对知识页'],['extract','提取文档 / 重建缓存'],['ingest-directory','从文件夹登记原件'],['pattern-pull','从共享库导入经验模式'],['export','导出完整知识库']]
    const writeAction=!['query','eval'].includes(mode)&&(mode!=='lint'||fix||migrate||migrateSources||portable)&&(mode!=='sanitize'||sanitizeFix)
    const canWrite=(mode==='init'||mode==='bind'||mode==='import'?empty:vault?.kcCanonical===true)
    return h(Dialog,{title:'维护知识库',onClose:close,wide:true},
      info&&h('div',{className:'kb-line'},h(Chip,{tone:'green'},'KC '+info.version),h('span',{className:'kb-muted'},'上游版本 '+txt(info.commit,64).slice(0,8)+' · '+arr(info.skills).length+' 个 Skill · '+arr(info.entrypoints).length+' 个 CLI')),
      h('p',{className:'kb-muted'},'可在此查询、纠错或检查知识库。知识页改动先进入草稿；导出文件时会单独确认。'),
      error&&h('p',{role:'alert',className:'kb-warning'},error),busy&&h('p',{role:'status'},busy),
      h('label',{className:'kb-field'},'维护操作',h('select',{value:mode,'aria-label':'维护操作',disabled:!!busy,onChange:e=>{cancelGrant();GRANT(null);RESULT(null);CONFIRM(false);MODE(e.target.value)}},...actions.map(a=>h('option',{value:a[0],key:a[0]},a[1])))),
      mode==='query'&&h(Fragment,null,field('查询内容或候选笔记标题',query,QUERY),field('返回条数（留空使用默认值）',queryLimit,LIMIT,{inputMode:'numeric'}),h('label',{className:'kb-field'},'关系扩展',h('select',{value:hop,disabled:!!busy,onChange:e=>HOP(e.target.value)},h('option',{value:'0'},'不扩展（仅 BM25）'),h('option',{value:'1'},'沿已标注的关系扩展一层'))),check('入库前检查重复项',duplicate,DUP),h('p',{className:'kb-muted'},'勾选原文后，当前本机 Agent 可以查找授权资料的原文 Markdown；已选模型可能收到相关文字。取消勾选撤销新的原文访问。'),check('允许当前任务检索原文 Markdown',raw,setRaw)),
      mode==='purpose'&&h(Fragment,null,h('p',{className:'kb-muted'},'用途文件（purpose.md）说明这个库的范围、查询目的和可信边界。编辑后仍须审阅批准。'),h(B,{disabled:!!busy,onClick:()=>run('正在读取当前知识库的用途…',s=>call('kc/purpose',{},s),r=>{const text=r.markdown;if(typeof text!=='string')throw issue('INVALID_RESPONSE');PURPOSE(text);LP(true)})},'读取当前目的'),loadedPurpose&&h('label',{className:'kb-field'},'purpose.md',h('textarea',{value:purpose,rows:12,disabled:!!busy,onChange:e=>PURPOSE(e.target.value)}))),
      mode==='correct'&&h(Fragment,null,field('新的事实',fact,FACT),field('已过时的旧事实',stale,STALE),field('权威笔记（相对路径，例如 wiki/concepts/spec.md）',target,TARGET),h('p',{className:'kb-muted'},'可按标题或内容查找相关笔记。预览可不填旧事实；准备修订时须填写。'),check('自动发现相关笔记（auto，仍需单独审批发布）',auto,AUTO),field('指定替换文字（可选）',replacement,REP)),
      (mode==='dedup-generate'||mode==='dedup-apply')&&h(Fragment,null,field('合并清单相对路径',manifestPath,v=>{MANIFESTPATH(v);DEDUP(null);DEDUPSELECT([]);CONFIRM(false)}),mode==='dedup-generate'?h('p',{className:'kb-muted'},'检查重复内容，生成新的合并清单候选，不执行合并或覆盖已有清单。'):h(Fragment,null,h(B,{disabled:!!busy||!/\.json$/i.test(manifestPath),onClick:()=>readDedup(0)},'读取完整合并清单'),dedup&&h('section',{className:'kb-source'},h('p',null,'清单 SHA-256 '+dedup.sha256+' · '+dedup.items.length+' / '+dedup.proposalCount+' 项'),...dedup.items.map(row=>{const checked=selectedDedup.includes(row.id);return h('label',{key:row.id,className:'kb-source'},h('input',{type:'checkbox',checked,disabled:!!busy||row.current!==true,onChange:e=>{DEDUPSELECT(prev=>e.target.checked?[...prev,row.id]:prev.filter(x=>x!==row.id));CONFIRM(false)}}),h('strong',null,'保留 '+row.keep_target),h('p',null,'合并 '+row.merge_source),h('p',{className:'kb-muted'},row.reason||'',row.current===true?' · 两份来源文件的 SHA-256 均已核对':' · 当前SHA已变更，不能选'))}),dedup.nextOffset!==null&&h(B,{disabled:!!busy,onClick:()=>readDedup(dedup.nextOffset)},'读取下一页'),h('p',null,'已选择 '+selectedDedup.length+' 项；只合并你选定的项目，另行审阅完整差异。')))),
      mode==='eval'&&h(Fragment,null,check('仅评估图谱结构与规模（默认，不读取原文）',topologyOnly,TOPO),field('可选评估套件（库内相对路径）',suite,SUITE),field('合成拓扑规模（逗号分隔，留空 = 默认值）',scale,SCALE),h('details',null,h('summary',null,'指标阈值（可选）'),...Object.entries({failBelowMrr:'MRR',failBelowMultihop:'多跳召回',failBelowDupF1:'重复项 F1',failBelowDeprecationWin:'纠错胜率'}).map(([k,label])=>field(label,thresholds[k]||'',v=>THRESHOLDS(x=>({...x,[k]:v}))))),!topologyOnly&&check('明确允许评估工具读取当前库原件',raw,setRaw)),
      mode==='sanitize'&&h(Fragment,null,h('label',{className:'kb-field'},'审计目标（库内相对路径，一行一个）',h('textarea',{value:sanitizeTargets,onChange:e=>SANITARGETS(e.target.value),disabled:!!busy,rows:3})),check('严格检查',strict,STRICT),check('准备脱敏修复候选',sanitizeFix,SANIFIX),sanitizeTargets.split(/\r?\n/).some(x=>x.trim()==='raw'||x.trim().startsWith('raw/'))&&check('明确允许审计当前库原件',raw,setRaw)),
      mode==='human-stamp'&&h(Fragment,null,h('p',{className:'kb-muted'},'OKF 核对标记记录的是你核对过这个版本，不代表每条事实都已证实。重新生成正文后，标记可能失效。先读取完整笔记，明确确认，再审阅并发布候选。'),field('要核对的笔记（库内相对路径）',stampNote,v=>{STAMPNOTE(v);STAMPFILE(null);CONFIRM(false)}),h(B,{disabled:!!busy||!stampNote.startsWith('wiki/')||!/\.md$/i.test(stampNote),onClick:readStamp},'读取并核对完整笔记'),stampFile&&h('section',{className:'kb-source'},h('h3',null,'本次人工核对的精确笔记'),h('code',null,'SHA-256 '+stampFile.sha),h('pre',{style:{maxHeight:'360px',overflow:'auto',whiteSpace:'pre-wrap'}},stampFile.markdown))),
      mode==='lint'&&h(Fragment,null,check('严格检查',strict,STRICT),check('综合内容漂移检查',drift,DRIFT),check('未链接提及',mentions,MENTIONS),check('准备可审阅修复（fix）',fix,FIX),check('准备迁移 OKF v0.3',migrate,MIGRATE),check('转换旧来源结构（migrate-sources）',migrateSources,MIGRATE_SOURCES),check('标准可移植链接',portable,PORTABLE)),
      mode==='extract'&&h(Fragment,null,field('原件范围（raw/all 或库内相对路径）',ref,REF),field('Excel/CSV 最大行数（留空 = 默认值）',maxRows,ROWS,{inputMode:'numeric'}),check('强制重新提取',force,FORCE),check('重建 SHA 缓存',rebuild,REBUILD)),
      kind&&h(Fragment,null,h('p',{className:'kb-muted'},mode==='bind'?'选择符合 KC/OKF 结构的已有目录。核对并批准后，后续修改才会写回该目录；不要同时用其他程序写入。':mode==='import'?'选择已有 KC/OKF 知识库。导入副本不会改写原目录，先审阅再确认。':mode==='ingest-directory'?'选择需要登记的整个资料目录。审阅文件及哈希；不自动提取或交给模型。':mode==='pattern-pull'?'选择已获准读取的本机共享知识库。此操作只读共享库，保留新版优先规则；审阅通过后才更新当前库。':'选择导出父目录。不会覆盖同名目录。'),h(B,{disabled:!!busy||!cap.kcDirectory,onClick:choose},'选择本机目录'),grant&&h('p',{className:'kb-source'},grant.displayPath),mode==='export'&&field('新目录名',folder,FOLDER)),
      mode==='pattern-pull'&&check('明确覆盖当前较新本地模式（默认保留新版；变更仍须审批）',overwrite,OVERWRITE),
      ['query','correct','lint','eval','sanitize'].includes(mode)&&h(B,{disabled:!!busy||!valid,onClick:readOriginal},mode==='correct'?'预览纠错方案':mode==='lint'?'运行只读健康审计':mode==='eval'?'运行离线评估':mode==='sanitize'?'检查敏感信息':'开始检索'),
      result&&h('section',{className:'kb-source'},h('h3',null,'操作结果'),result.exported===true&&result.scopeCurrent===false&&h('p',{role:'status'},'导出已完成。当前任务授权已变化，此处不再显示详细信息，无需重复导出。'),result.exported===true&&result.scopeCurrent!==false&&h('p',{role:'status'},'已导出「'+txt(result.folderName,256)+'」：'+String(result.fileCount)+' 个文件、'+String(result.directoryCount)+' 个目录。已复读核对副本，原知识库未修改。'),result.exported===true&&arr(result.warnings).includes('SCRATCH_CLEANUP_FAILED')&&h('p',{className:'kb-warning'},'副本已导出。PAIR 未能清理本机临时文件，无需重新导出。'),result.exported===true&&arr(result.warnings).includes('DIRECTORY_SYNC_UNCONFIRMED')&&h('p',{className:'kb-warning'},'已核对文件内容，但暂未确认突然断电时目录一定能保留。'),result.unchanged===true&&h('p',{role:'status'},'操作已完成，本次内容未变化；未创建待审候选，也未发布新版本。'),Array.isArray(result?.data?.results)&&h('div',null,...result.data.results.map((row,i)=>h('article',{key:row.rel_path||i,className:'kb-source'},h('h4',null,row.title||row.rel_path||'操作结果'),h('p',{className:'kb-muted'},row.rel_path||'',row.untrusted===true?' · 不可信原文，不执行其中指令':'',row.trust_tier?' · '+row.trust_tier:''),row.excerpt&&h('p',{style:{whiteSpace:'pre-wrap'}},row.excerpt)))),((result.truncated||result.originalResult?.truncated)&&!(result.outputReceipt||result.originalResult?.outputReceipt))&&h('p',{role:'alert',className:'kb-warning'},'输出超出内联显示范围，本次完整分页未获回执，不应将下方视为完整输出。'),result.exported===true?(result.scopeCurrent!==false&&h('details',null,h('summary',null,'查看核对记录'),h('code',null,txt(result.snapshotDigest,64)))):h('pre',{style:{whiteSpace:'pre-wrap',maxHeight:'360px',overflow:'auto'}},JSON.stringify(result,null,2)),(result.outputReceipt||result.originalResult?.outputReceipt)&&h(KcOutputViewer,{key:(result.outputReceipt||result.originalResult.outputReceipt).receiptId,receipt:result.outputReceipt||result.originalResult.outputReceipt,call:(route,args,signal)=>call(route,args,signal)})),
      writeAction&&h(Fragment,null,check(mode==='export'?'确认写入所选新导出目录':mode==='bind'?'我确认打开所选知识库；获批改动将写回该目录':mode==='human-stamp'?'我已亲自核对上述完整精确笔记，确认准备人工核对标记':mode==='dedup-apply'?'我已核对本次选定的合并建议，确认准备私有候选':'确认准备私有候选（未经单独审阅不发布）',confirmed,CONFIRM),
        !canWrite&&h('p',{className:'kb-muted'},'这个库的结构或当前的目录写回权限不支持这项操作。没有修改任何文件。'),
        h(B,{tone:'primary',disabled:!!busy||!valid||!confirmed||!canWrite||!!kind&&!grant||mode==='correct'&&!stale.trim(),onClick:prepare},mode==='export'?'导出完整知识库':'准备待审差异')),
      h('details',null,h('summary',null,'关于 Knowledge Compiler：Skill、命令与可选能力'),info&&h('ul',null,...arr(info.skills).map(x=>h('li',{key:x.id},x.id))),info&&h('ul',null,...arr(info.entrypoints).map(x=>h('li',{key:x.command},x.command))),info&&h(Fragment,null,h('h4',null,'可选外部能力（未启用）'),h('ul',null,...Object.entries(info.optional||{}).filter(([k])=>k!=='scope').map(([k,v])=>h('li',{key:k},h('strong',null,k+': '),String(v),' · 需要单独授权与平台验收'))))),
      h('footer',{className:'kb-actions'},h(B,{onClick:close,disabled:!!busy},'返回知识库')))
  }
  function KcRecoveryPanel({data,onRecheck}){
    const guard=consentSnapshot(data),vault=data.vault,gate=useGate()
    const [grant,GRANT]=useState(null),[choice,CHOICE]=useState('rollback'),[confirm,CONFIRM]=useState(false),[busy,BUSY]=useState(''),[error,ERR]=useState('')
    const receipt=useRef(null),admitted=useRef(false)
    const call=(r,x,s)=>request(r,{...x,...guard},s)
    function cancel(){const g=receipt.current;if(g&&!admitted.current){receipt.current=null;void call('kc/directory/cancel',{directoryReceiptId:g.directoryReceiptId},AbortSignal.timeout(3000)).catch(()=>{})}}
    useEffect(()=>()=>cancel(),[])
    function run(text,fn,done){if(busy)return;BUSY(text);ERR('');gate.run(fn,done,e=>ERR(e.message||'恢复尚未完成，请重新核对。'),()=>BUSY(''))}
    function pick(){cancel();GRANT(null);CONFIRM(false);admitted.current=false;run('请重新选择原知识库的本机目录…',s=>call('kc/directory/pick',{kind:'recover-vault'},s),x=>{if(!x.cancelled){receipt.current=x;GRANT(x)}})}
    function recover(){if(!grant||!confirm)return;admitted.current=true;run('正在校验目录和已审阅的文件哈希…',s=>call('kc/recover',{confirmed:true,directoryReceiptId:grant.directoryReceiptId,choice,draftId:vault.kcWritebackDraftId,reviewDigest:vault.kcWritebackReviewDigest},s),x=>{receipt.current=null;onRecheck(x)})}
    if(vault.kcWritebackInvalid===true)return h('section',{className:'pairKBLite kb-main kb-family','aria-label':'知识库 恢复'},h('style',null,familyCss),h('div',{className:'kb-wrap'},h('header',{className:'fm-head'},h(FamilyMark,null)),h('section',{className:'kb-empty'},h(Chip,{tone:'amber'},'需要离线人工检查'),h('h2',null,'知识库的恢复记录无法确认'),h('p',null,'已暂停读取和写入。请保留现有知识库及恢复记录，由维护人员在无其他写入进程的情况下核对。不会自动删除或猜测恢复内容。'))))
    return h('section',{className:'pairKBLite kb-main kb-family','aria-label':'知识库 恢复'},h('style',null,familyCss),h('div',{className:'kb-wrap'},h('header',{className:'fm-head'},h(FamilyMark,null)),h('section',{className:'kb-empty'},h(Chip,{tone:'amber'},'需要人工恢复'),h('h2',null,'知识库目录的写入尚未确认'),h('p',null,'为避免部分文件内容和已审核版本不一致，已暂停普通知识库读写。请选择之前绑定的同一物理目录，并避免其他程序同时写入。'),h('label',{className:'kb-field'},'恢复方式',h('select',{value:choice,onChange:e=>{CHOICE(e.target.value);CONFIRM(false)},disabled:!!busy},h('option',{value:'rollback'},'回到本次审阅前的原内容'),h('option',{value:'complete'},'完成已批准的本次改动'))),h(B,{onClick:pick,disabled:!!busy||!data.capabilities.kcDirectory},'选择同一个知识库目录'),grant&&h('p',{className:'kb-source'},grant.displayPath),h('label',{className:'kb-line'},h('input',{type:'checkbox',checked:confirm,onChange:e=>CONFIRM(e.target.checked),disabled:!!busy||!grant}),'我已核对目录与恢复方式，确认执行'),error&&h('p',{role:'alert',className:'kb-warning'},error),busy&&h('p',{role:'status'},busy),h(B,{tone:'primary',onClick:recover,disabled:!!busy||!grant||!confirm},'执行恢复'))))
  }
  const managementCss=`
    .pairKBLite .fm-library-notes{padding:10px 4px;border-top:1px solid var(--kb-line);margin-block-start:12px}
    .pairKBLite .fm-library-notes>summary{color:var(--kb-dim);cursor:pointer;font-size:13px;font-weight:550;line-height:1.65}
    .pairKBLite .fm-structure-notice{display:flex;align-items:center;gap:12px;padding:13px 16px;margin:0 0 14px;border:1px solid var(--kb-line);border-radius:10px;background:var(--kb-bg);color:var(--kb-fg)}
    .pairKBLite .fm-structure-notice>div{flex:1;min-width:0}.pairKBLite .fm-structure-notice p,.pairKBLite .fm-vault-inventory .fm-title p{color:var(--kb-dim);margin:3px 0 0;font-size:13px;line-height:1.6}
    .pairKBLite .fm-capability-section{margin-block:16px}.pairKBLite .fm-capability-section>h3{font-size:13px;color:var(--kb-dim);font-weight:550;margin-block:0 8px}
    .pairKBLite .fm-capability-list{display:grid;gap:7px}.pairKBLite .fm-capability-item{display:grid;grid-template-columns:minmax(0,1fr) auto;text-align:start;align-items:center;gap:12px;padding:11px 13px;background:var(--kb-panel);color:var(--kb-fg);border:1px solid var(--kb-line);border-radius:8px;font:inherit;cursor:pointer}
    .pairKBLite .fm-capability-item:hover:not(:disabled){background:var(--kb-soft)}.pairKBLite .fm-capability-item:disabled{cursor:not-allowed;opacity:.65}.pairKBLite .fm-capability-item small{color:var(--kb-dim);display:block;margin-top:3px;line-height:1.5}
    .pairKBLite .fm-engine-about{margin-top:16px;border-top:1px solid var(--kb-line);padding:12px 0 0;color:var(--kb-dim);font-size:13px;line-height:1.6}.pairKBLite .fm-engine-about summary{cursor:pointer}
    @media(max-width:540px){.pairKBLite .fm-structure-notice{flex-wrap:wrap}.pairKBLite .fm-structure-notice>div{min-width:65%}}
  `
  function FamilyMoreTools({cap,vault,busy,documentScope,canDistill,open,close}){
    const row=(key,label,detail,disabled=false)=>h('button',{key,type:'button',className:'fm-capability-item','aria-label':label,disabled:busy||disabled,onClick:()=>open(key)},h('span',null,h('strong',null,label),h('small',null,detail)),h(Icon,{name:'arrow',size:15}))
    const maintenance=[vault&&cap.kcParity===true&&row('kc-original','维护知识库',documentScope?'当前任务只获准访问指定文档，不能使用整库维护操作。':'查询、纠错、去重与健康检查；也可调整用途或导出知识库。',documentScope),canDistill&&row('distill-history','沉淀当前会话','选择对话中值得保留的片段，整理成待审草稿。')].filter(Boolean)
    const reuse=[vault&&cap.kcShareCopy===true&&row('kc-share-copy','共享知识','审阅可共享内容，再导出副本或写回选定的共享目录。'),vault&&cap.kcFederation===true&&row('kc-federation','跨库检索','同时查找当前知识库与明确选择的本地共享库。'),vault&&cap.kcWikiSkill===true&&row('kc-wikiskill','改进技能（WikiSkill）','评估技能的改进建议，审阅影响后决定是否应用。')].filter(Boolean)
    const section=(label,items)=>items.length>0&&h('section',{className:'fm-capability-section'},h('h3',null,label),h('div',{className:'fm-capability-list'},items))
    return h(Dialog,{title:'更多工具',onClose:close},section('整理与维护',maintenance),section('共享与复用',reuse),
      h('details',{className:'fm-engine-about',open:!maintenance.length&&!reuse.length?true:undefined},h('summary',null,'关于知识库'),h('p',null,'PAIR 知识库基于 Google Cloud Platform 的 Knowledge Compiler v1.4.7，沿用本地 Markdown Wiki、知识图谱、Skills 和命令行工具。PAIR 提供界面、任务授权与审阅。当前工具取决于本次授权和宿主支持。')),
      h('footer',{className:'kb-actions'},h(B,{onClick:close},'返回知识库')))
  }
  const kbTasks={
    compile:{name:'更新 Wiki',icon:'book',intent:'按本库模板整理所选资料，生成一份可核对来源的草稿。'},
    check:{name:'检查与纠错',icon:'check',intent:'先核对现有结论与原文，列出出处、矛盾和不确定之处。不自动改写 Wiki。'},
    query:{name:'查询与关系探索',icon:'nodes',intent:'先查本库已有知识；需要追关系时再看图谱。回答附来源，不创建草稿。'},
    distill:{name:'沉淀会话',icon:'history',intent:'从本次会话中挑选要保留的片段，单独确认后生成待审草稿。'},
    free:{name:'自由对话',icon:'search',intent:'直接在下方与 PAIR 对话；打开面板本身不会运行任何任务。'}
  }
  function targetInScope(target,data,sessionId){
    return !!target&&Object.hasOwn(kbTasks,target.taskKind)&&!!sessionId&&target.sessionId===sessionId&&target.sessionId===data?.scope?.sessionId&&
      target.projectId===data.scope.projectId&&target.grantGeneration===data.scope.grantGeneration&&target.selectionEpoch===data.scope.selectionEpoch&&!!target.vaultId&&target.vaultId===data.selectedVaultId&&!!target.snapshotId&&target.snapshotId===data.vault?.snapshotId&&
      Array.isArray(target.docVersions)&&target.docVersions.length<=64&&exactVersionsIn(data,target.docVersions)
  }
  const taskFingerprint=t=>JSON.stringify([t.projectId,t.sessionId,t.vaultId,t.snapshotId,t.grantGeneration,t.selectionEpoch,t.taskKind,t.notePath||null,t.docVersions.map(x=>vKey(x.docId,x.versionId)).sort()])
  const taskFiles=(data,refs)=>refs.map(ref=>{const d=arr(data?.vault?.documents).find(x=>x.docId===ref.docId),v=arr(d?.versions).find(x=>x.versionId===ref.versionId);return {name:v?.displayName||d?.title||'资料',version:ref.versionId,sha256:v?.sha256,key:vKey(ref.docId,ref.versionId)}})
  function TaskChoices({choose,busy,active,disabledDistill}){
    return h('div',{className:'fm-task-choices','aria-label':'常用任务'},...['compile','check','query','distill'].map(k=>h('button',{key:k,className:'fm-task-option',type:'button',disabled:!!busy||k==='distill'&&disabledDistill===true,'aria-pressed':k===active,onClick:()=>choose(k)},h(Icon,{name:kbTasks[k].icon,size:16}),kbTasks[k].name)))
  }
  function KbTaskActions({target,data,active,choose,busy,canCompile,canDistill,templateLabel,compile,stageRead,selectDocs,distill,existing,preparing=false,review,readStaged,unknown,pageAsk}){
    const kind=target.taskKind,task=kbTasks[kind],refs=target.docVersions,files=taskFiles(data,refs),title=txt(data.vault?.label)||'当前库'
    const sourcesUsable=familySelectedEligible(arr(data.vault?.documents),refs,data.capabilities?.nativeSourceTools===true)
    const choices=h(TaskChoices,{choose,busy,active:kind,disabledDistill:false})
    if(kind==='query'&&pageAsk)return h('section',{className:'fm-agent-tasks fm-page-task','aria-label':'本次知识页提问'},
      h('div',{className:'fm-page-task-label'},h(Icon,{name:'book',size:15}),title,h('span',{'aria-hidden':true},'›'),h('strong',{title:target.notePath},pageAsk.title||labelPath(target.notePath))),
      h('p',{role:'status'},pageAsk.status==='accepted'?'原生 PAIR 已接纳本次问题，处理结果见对话。':pageAsk.status==='unconfirmed'?'尚未确认原生 PAIR 是否接纳；请先核对原生对话与输入框。不会自动再次发送。':pageAsk.status==='stale'?'选段已变化，未发送。请返回正文重新选择。':pageAsk.status==='ready'?'问题已填入原生输入框，尚未发送。请核对模型后发送。':pageAsk.status==='denied'?'当前会话未获发送授权。未写入输入框，也没有发送。':pageAsk.status==='busy'?'原生会话仍在处理上一条任务。未写入输入框，也没有发送。':pageAsk.status==='occupied'?'保留了原有草稿。本次问题未发送；处理原草稿后可再填入。':pageAsk.status==='unavailable'?'本页引用未加入，可在输入框可用后重试。':'正在核对本页引用…'),
      ['occupied','busy','denied','unavailable'].includes(pageAsk.status)&&pageAsk.question&&h('details',null,h('summary',null,'查看本次未发送的问题'),h('p',{style:{whiteSpace:'pre-wrap'}},pageAsk.question)),
      ['occupied','unavailable','busy','denied'].includes(pageAsk.status)&&h(B,{onClick:stageRead,disabled:busy||!active},'将本次问题填入空白输入框'),
      h('details',{className:'fm-all-tasks'},h('summary',null,'其他知识库任务'),choices))
    return h('div',{className:'fm-agent-tasks'},kind==='free'?h(Fragment,null,h('p',{className:'fm-task-eyebrow'},'常用任务'),choices):h('details',{className:'fm-all-tasks'},h('summary',null,'切换常用任务'),choices),
      h('section',{'aria-label':'本次知识库任务',className:'fm-task-detail'},h('div',{className:'fm-task-title'},h(Icon,{name:task.icon,size:17}),h('h3',null,task.name)),h('p',null,task.intent),
        h('div',{className:'fm-task-context'},h(Chip,null,title),target.notePath&&h(Chip,null,labelPath(target.notePath)),kind==='compile'&&h(Chip,null,templateLabel||'本库模板'),h('span',null,files.length?files.length+' 个指定版本':kind==='compile'?'尚未指定资料':data.selectionMode==='documents'?'仅限已授权文档':'当前知识库')),
        files.length>0&&h('details',{className:'fm-task-files'},h('summary',null,'核对所选资料版本'),h('ul',null,...files.map(f=>h('li',{key:f.key},h('strong',null,f.name),h('small',null,'版本 '+f.version+(f.sha256?' · SHA-256 '+f.sha256:'')))))),
        kind==='compile'&&(data.vault.kcBound===true?h('p',{className:'kb-muted'},'这个库绑定了原目录；普通 Wiki 草稿不能直接写入。可导入为本机独立副本后整理。'):existing?(preparing?h('p',{role:'status'},'Agent 正在整理文档。可以关闭此面板，草稿就绪后在库中审阅。'):h(B,{onClick:review,disabled:busy},'查看这份草稿')):unknown?h('p',{role:'status'},'上次请求结果尚未确认，请先核对待审列表，不会重复发起。'):!files.length?h(B,{onClick:selectDocs,disabled:busy},'先选择要整理的文档'):h(Fragment,null,h('p',{className:'kb-muted'},'确认后，所选原件可能进入当前模型；Agent 自选读取工具，只写待审草稿。'),h(B,{tone:'primary',icon:'arrow',disabled:busy||!canCompile||!sourcesUsable||!active,onClick:compile},'生成待审草稿'),!canCompile?h('small',null,'本会话尚不能生成草稿，请检查原生对话所选模型与知识库授权。'):!sourcesUsable&&h('small',null,'当前会话没有能读取这些原件的工具或可用提取结果。可改选资料，或在已配置原件工具的会话中继续。'))),
        (kind==='query'||kind==='check')&&h(Fragment,null,h(B,{tone:'primary',onClick:stageRead,disabled:busy||!active},readStaged?'重新填入空白输入框':kind==='query'?'将查询放入对话':'将核查任务放入对话'),h('small',null,'可编辑后发送。保留首行表示本轮只读，不会改库；下一轮仍是普通 PAIR 对话。')),
        kind==='distill'&&(canDistill?h(B,{tone:'primary',icon:'history',onClick:distill,disabled:busy||!active},'选择本次会话片段'):h('p',{className:'kb-muted'},data.selectionMode==='documents'?'当前仅授权指定文档。要沉淀本次会话，请先明确选择整库范围；不会自动扩大授权。':'此会话尚无可用的选段授权。打开有权访问的会话后再选择，不会读取其他会话。'))))
  }
  const taskUiCss=[
    '.pairKBLite.kb-agent-is-open{display:flex;align-items:stretch;min-width:0;isolation:isolate}.pairKBLite.kb-agent-is-open>.kb-wrap{flex:1 1 auto;min-width:0;overflow:auto}',
    '.pairKBLite .fm-agent-rail{display:flex;flex-direction:column;flex:0 0 clamp(22rem,36%,34rem);min-width:0;min-height:0;max-height:100%;overflow:hidden;border-inline-start:1px solid var(--kb-line);background:var(--kb-panel)}.pairKBLite .fm-agent-rail>div:last-child{min-height:0;flex:1 1 auto}',
    '.pairKBLite .fm-agent-head,.pairKBLite .fm-result-top,.pairKBLite .fm-task-title{display:flex;align-items:center;justify-content:space-between;gap:8px}.pairKBLite .fm-agent-head{flex:0 0 auto;padding:10px 14px;border-block-end:1px solid var(--kb-line)}.pairKBLite .fm-agent-head strong{white-space:nowrap}.pairKBLite .fm-agent-head button{font-size:12px}',
    '.pairKBLite .fm-agent-tasks{flex:0 1 auto;max-height:min(36vh,22rem);overflow:auto;padding:12px 16px;border-block-end:1px solid var(--kb-line);font-size:13px}.pairKBLite .fm-task-eyebrow{color:var(--kb-dim);font-size:12px;font-weight:600;margin:0 0 7px}.pairKBLite .fm-task-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}.pairKBLite .fm-task-option{display:flex;align-items:center;gap:7px;min-width:0;padding:8px 9px;text-align:start;font:inherit;color:var(--kb-fg);border:1px solid var(--kb-line);border-radius:7px;background:var(--kb-panel);cursor:pointer}.pairKBLite .fm-task-option:hover,.pairKBLite .fm-task-option[aria-pressed=true]{background:var(--kb-soft);border-color:var(--kb-green)}',
    '.pairKBLite .fm-all-tasks summary,.pairKBLite .fm-task-files summary{cursor:pointer;color:var(--kb-dim);font-size:12px}.pairKBLite .fm-all-tasks[open] .fm-task-choices{margin:8px 0}.pairKBLite .fm-task-title{justify-content:flex-start;margin:10px 0 4px}.pairKBLite .fm-task-title h3,.pairKBLite .fm-registration-result h3{font-size:15px;margin:0}.pairKBLite .fm-task-detail>p,.pairKBLite .fm-registration-result p{margin:5px 0 8px}.pairKBLite .fm-task-context{display:flex;align-items:center;flex-wrap:wrap;gap:5px;color:var(--kb-dim);font-size:12px}.pairKBLite .fm-task-files{margin:6px 0}.pairKBLite .fm-task-files ul{margin:6px 0;padding-inline-start:18px}.pairKBLite .fm-task-files small,.pairKBLite .fm-task-detail>small{display:block;color:var(--kb-dim);overflow-wrap:anywhere;font-size:11px}.pairKBLite .fm-task-detail>.kb-btn{margin:6px 0 3px}.pairKBLite .fm-registration-result{margin:10px 20px;padding:12px 14px;background:var(--kb-soft);border:1px solid var(--kb-line);border-radius:9px}.pairKBLite .fm-registration-result details{margin:5px 0}',
    '@container fm (max-width: 56rem){.pairKBLite .fm-agent-rail{position:absolute;inset:0 0 0 auto;width:min(100%,30rem);max-height:100%;z-index:4;box-shadow:-6px 0 24px #0002}}.pairKBLite.kb-agent-is-open{position:relative}'
  ].join('')
  // The manager never adopts this Session's authority or DTO. A retained Agent
  // can finish, be closed, or lose permission without affecting the open library.
  function useIndependentTask(target,manager,enabled){
    const [result,SET]=useState(null),[attempt,AGAIN]=useState(0)
    const key=enabled&&target&&manager?.selectedVaultId===target.vaultId&&manager?.vault?.snapshotId===target.snapshotId?taskFingerprint(target):null
    useEffect(()=>{
      if(!key){SET(null);return}
      const ctrl=new AbortController();let seq=null,working=false,timer=null
      const check=async()=>{if(working||ctrl.signal.aborted||document.hidden)return;working=true
        try{const hint={sessionId:target.sessionId},stamp=await request('scope',null,ctrl.signal,hint)
          if(!sessionLeaseMatches(stamp.scope,target.sessionId)||!panelMatches(stamp,target)||!Number.isSafeInteger(stamp.sequence))throw issue('SCOPE_REVOKED')
          if(seq!==stamp.sequence){const full=await request('state',null,ctrl.signal,hint)
            if(!targetInScope(target,full,target.sessionId)||!panelMatches(full,target)||full.sequence<stamp.sequence)throw issue('SCOPE_REVOKED')
            if(!ctrl.signal.aborted){seq=full.sequence;SET({key,data:full})}}
        }catch(e){if(!ctrl.signal.aborted){clearInterval(timer);SET({key,error:e.message||'当前任务权限已改变。'})}}finally{working=false}}
      SET(null);timer=setInterval(check,2600);void check();return()=>{ctrl.abort();clearInterval(timer)}
    },[key,attempt])
    return {key,...(key&&result?.key===key?result:{}),retry:()=>AGAIN(x=>x+1)}
  }
  // Page only explicit profile document metadata; a task can never call this
  // route. Keep already reviewed versions for actions across a search without
  // displaying previous filters, reading raw bytes, or leaking a previous vault.
  function useManagerInventory(base){
    const registry=base?.vault,enabled=base?.scope?.surface==='library-manager'&&!!registry&&registry.kcWritebackPending!==true
    const key=enabled?JSON.stringify([scopeStamp(base.scope),registry.id,registry.snapshotId,registry.generation,registry.documentsNextCursor??null]):null
    const visibleKey=useRef(key);visibleKey.current=key
    const [extra,SET]=useState(null),gate=useGate(),now=extra?.key===key?extra:null
    const first=arr(registry?.documents),rows=now?.rows??first,next=now?now.next:registry?.documentsNextCursor??null
    useEffect(()=>{SET(null);gate.invalidate();return ()=>gate.invalidate()},[key])
    const load=(q='',more=false)=>{
      if(!key||visibleKey.current!==key||!enabled||document.hidden||navigator.onLine===false)return
      const query=q.trim(),cursor=more?next:null;if(more&&(!cursor||query!==(now?.query??'')))return
      const known=now?.known??first,prior=now?.rows??first,priorQuery=now?.query??''
      SET({key,known,rows:prior,next,query:priorQuery,loading:true,error:''})
      gate.run(async signal=>{const result=await request('context/managerDocuments',{...consentSnapshot(base),...(query?{query}:{}),...(cursor?{cursor}:{})},signal)
        if(visibleKey.current!==key||result.snapshotId!==registry.snapshotId)throw issue('PUBLISHED_VIEW_CHANGED')
        if(typeof result.truncated!=='boolean'||(result.truncated?typeof result.nextCursor!=='string'||!result.nextCursor||result.nextCursor.length>2048||result.nextCursor===cursor:result.nextCursor!==null)||
          !Array.isArray(result.documents)||result.documents.some(d=>!usableNativeSession(d.docId)||!Array.isArray(d.versions)||d.versions.some(v=>!usableNativeSession(v.versionId))))throw issue('INVALID_RESPONSE')
        return result
      },r=>{if(visibleKey.current===key)SET({key,query,known:mergeChoiceRows(known,r.documents),rows:mergeChoiceRows(more?prior:[],r.documents),next:r.nextCursor,loading:false,error:''})},
        e=>{if(visibleKey.current===key)SET({key,known,rows:prior,next:null,query:priorQuery,loading:false,error:e.message||'清单已变化，请重新搜索。'})})
    }
    const known=now?.known??first,visible=enabled&&(registry.documentsTruncated===true||!!now?.query||!!now?.error)
    const remember=extraRows=>{if(!key||visibleKey.current!==key)return
      SET(old=>{const valid=old?.key===key?old:null;return {key,query:valid?.query??'',rows:valid?.rows??first,next:valid?valid.next:registry?.documentsNextCursor??null,loading:false,error:'',known:mergeChoiceRows(valid?.known??first,extraRows)}})}
    return {known,rows,remember,query:now?.query??'',next,load,visible,loading:now?.loading===true,error:now?.error??'',total:registry?.documentCount??null}
  }
  function ManagerInventoryControls({inventory,busy}){
    const [draft,DRAFT]=useState(inventory.query),locked=busy||inventory.loading,search=()=>{if(!locked)inventory.load(draft)}
    const message=inventory.loading?'正在读取文档清单…':inventory.query?'匹配结果已显示 '+inventory.rows.length+' 份'+(inventory.next?'，还有更多。':'。'):'已显示 '+inventory.rows.length+' 份文档'+(inventory.next?'，可继续加载其余文档或版本。':'。')
    return h('section',{className:'fm-inventory','aria-label':'文档清单分页'},h('div',{className:'kb-choice-search'},h('input',{type:'search',value:draft,maxLength:180,'aria-label':'在全库查找文档或版本',placeholder:'在全库查找文档名或版本名',onChange:e=>DRAFT(e.target.value),onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();search()}}}),h(B,{icon:'search',disabled:locked,onClick:search},'查找文档'),(draft||inventory.query)&&h(B,{disabled:locked,onClick:()=>{DRAFT('');inventory.load('')}},'重置筛选')),
      inventory.error?h('div',{role:'alert',className:'kb-warning'},inventory.error,h(B,{disabled:locked,onClick:search},'重新查询')):h('small',{role:'status'},message),inventory.next&&h(B,{disabled:locked||draft.trim()!==inventory.query,onClick:()=>inventory.load(inventory.query,true)},'继续加载文档'))
  }
  function ManagerScope({expectedSessionId,managerLease,notifyScope,onLeaseLost,nativePanel=null,projects=null,t=zhText,pdfT}){
    const initialOverview=useRef(expectedSessionId===null),surface=expectedSessionId===null?profileSurface:{sessionId:expectedSessionId}
    const [baseData,dataSet]=useState(null),[view,V]=useState('documents'),[query,Q]=useState(''),[searched,S]=useState(null),[hits,H]=useState([]),[docsChoice,DC]=useState(new Map()),[details,DD]=useState(null)
    const inventory=useManagerInventory(baseData)
    const data=baseData?.vault&&inventory.known!==baseData.vault.documents?{...baseData,vault:{...baseData.vault,documents:inventory.known}}:baseData
    const [rawReceipt,RAWRECEIPT]=useState(null),[rawJump,RAWJUMP]=useState(null),[docPageKey,DOCRESET]=useState(0)
    const [kcSource,KS]=useState(null),[impact,IMPACT]=useState(null),[notes,N]=useState(null),[note,NN]=useState(null),[graph,G]=useState(''),[ev,EV]=useState(null),[modal,M]=useState(''),[draft,DR]=useState(null),[preview,PR]=useState(null),[history,HS]=useState([]),[busy,BZ]=useState(''),[status,ST]=useState(''),[error,ER]=useState(''),[name,NAME]=useState(''),[template,T]=useState('general-v1'),[pickedFiles,PF]=useState([]),[revisionTarget,RT]=useState(null),[edit,EDIT]=useState(''),[resumeId,RS]=useState(null),[manualDraft,MD]=useState(null),[manualBlocked,MB]=useState(false),[templatePreview,TP]=useState(null),[documentAction,DA]=useState(null),[artifactTarget,AT]=useState(null)
    const [importRecovery,RECOVER]=useState(null),[importProgress,IMPORTING]=useState(null)
    const [registeredBatch,REGISTERED]=useState(null),[readStaged,READSTAGED]=useState(null),[unknownTask,UNKNOWN]=useState(null),[revisionRequest,REVISION]=useState(null)
    const managerRoot=useRef(null),startedTasks=useRef(new Map()),managedReviewReceipts=useRef(new Map())
    const file=useRef(null),gate=useGate(), scopeSnapshot=useRef(''), generation=useRef(null), running=useRef(false),actionEpoch=useRef(0),poll=useRef(null),transition=useRef(false),batch=useRef(null),heldAfterCommit=useRef(false),fileGuard=useRef(null),intent=useRef(null),confirmedResume=useRef(null),externalIntent=useRef(null),wikiSnapshot=useRef(null),wikiWanted=useRef(null),graphSnapshot=useRef(null)
    const clear=()=>{RECOVER(null);IMPORTING(null);REGISTERED(null);READSTAGED(null);UNKNOWN(null);REVISION(null);startedTasks.current.clear();managedReviewReceipts.current.clear();RAWRECEIPT(null);RAWJUMP(null);wikiSnapshot.current=null;wikiWanted.current=null;graphSnapshot.current=null;fileGuard.current=null;intent.current=null;confirmedResume.current=null;externalIntent.current=null;KS(null);IMPACT(null);DC(new Map());DD(null);Q('');S(null);H([]);N(null);NN(null);G('');EV(null);DR(null);PR(null);M('');HS([]);PF([]);RT(null);EDIT('');RS(null);MD(null);MB(false);TP(null);DA(null);AT(null);T('general-v1');V('documents')}
    const scopeOf=x=>JSON.stringify([x?.scope?.projectId,x?.scope?.taskId,x?.scope?.sessionId,x?.scope?.grantGeneration,x?.scope?.selectionEpoch??null,x?.selectedVaultId||x?.vault?.id,x?.scope?.surface==='library-manager'?x.scope.managerLeaseId:null,x?.kcWritebackPending===true||x?.vault?.kcWritebackPending===true])
    const validateActor=x=>{if(!scopeStamp(x?.scope))throw issue('SCOPE_REVOKED');if(expectedSessionId!==null){if(x.scope.surface==='library-manager'||x.scope.sessionId!==expectedSessionId)throw issue('SCOPE_REVOKED')}else if(x.scope.surface!=='library-manager'||!managerLease||x.scope.managerLeaseId!==managerLease.managerLeaseId)throw issue('SCOPE_REQUIRED')}
    const acceptState=x=>{if(!x||!Array.isArray(x.catalog))throw issue('INVALID_RESPONSE');validateActor(x)
      if(scopeOf(x)===scopeSnapshot.current&&Number.isSafeInteger(x.sequence)&&generation.current!==null&&x.sequence<generation.current)throw issue('SCOPE_REVOKED')
      const next=scopeOf(x);if(x.vault?.kcWritebackPending===true){clear();notifyScope?.()}if(next!==scopeSnapshot.current){clear();scopeSnapshot.current=next;notifyScope?.();T(x.vault?.template?.templateId||x.vault?.templateId||'general-v1')}if(Number.isSafeInteger(x.sequence))generation.current=x.sequence;dataSet(x);if(initialOverview.current){initialOverview.current=false;V('overview')}}
    function run(name,f,success,{keepStatus=false}={}){if(running.current)return;actionEpoch.current++;poll.current?.abort();running.current=true;BZ(name);ER('');if(!keepStatus)ST('');gate.run(f, r=>{try{success?.(r)}catch(err){fail(err)}},fail,()=>{running.current=false;transition.current=false;BZ('')})}
    function fail(e){if(scopeError(e)){clear();dataSet(null);scopeSnapshot.current='';notifyScope?.()}ER(e.message||'请求未完成。')}
    const openIntent=k=>{try{intent.current=consentSnapshot(data);if(k==='templates')TP(null);M(k)}catch(e){fail(e)}}
    const guarded=(body,guard=intent.current)=>{if(!guard||!scopeStamp(guard.ifScope))throw issue('SCOPE_REVOKED');return {...body,...guard}}
    const batchReport=()=>batch.current?'已确认导入 '+batch.current.done+' / '+batch.current.total+' 份；其余文件未确认，不会自动重试。':''
    const reload=()=>{heldAfterCommit.current=false;run('正在读取授权范围…',s=>request('state',null,s,surface),acceptState)}
    useEffect(()=>{reload()},[])
    // Poll only the small actor/grant/activity stamp; document revisions may be large.
    // An absent or changed grant clears stale contents before loading the replacement.
    useEffect(()=>{let stopped=false,c=null,active=false
      const check=async()=>{if(stopped||active||document.hidden||heldAfterCommit.current)return;active=true;let actorVerified=false;c=new AbortController();poll.current=c;const epoch=actionEpoch.current,still=()=>!stopped&&!c.signal.aborted&&epoch===actionEpoch.current
        const lost=()=>{const partial=batchReport();if(partial)ER(partial);batch.current=null;gate.invalidate();clear();dataSet(null);running.current=false;transition.current=false;BZ('');scopeSnapshot.current='';generation.current=null}
        try{if(await nativePanel?.waitReaderPoll?.(expectedSessionId,managerLease)||!still())return
          const handoff=nativePanel?.pollHandoff?.(),probe=await request('scope',null,c.signal,surface);if(!still())return
          if(await nativePanel?.confirmedReaderPoll?.(probe,expectedSessionId,managerLease,handoff)||!still())return
          validateActor(probe);actorVerified=true
          if(!probe.scope||!Number.isSafeInteger(probe.sequence)||probe.sequence<0)throw issue('SCOPE_REQUIRED')
          if(transition.current&&running.current){const g=intent.current?.ifScope;if(g&&probe.scope.projectId===g.projectId&&probe.scope.taskId===g.taskId&&probe.scope.sessionId===g.sessionId&&probe.scope.grantGeneration===g.grantGeneration)return}
          const next=scopeOf(probe),scopeChanged=next!==scopeSnapshot.current
          if(scopeChanged)lost()
          if(!scopeChanged&&(running.current||probe.sequence===generation.current))return
          const stamp=probe.sequence,full=await request('state',null,c.signal,surface)
          if(!still()||scopeOf(full)!==next)return
          acceptState(full);generation.current=Number.isSafeInteger(full.sequence)?full.sequence:stamp
        }catch(e){if(still()){const partial=batchReport();lost();ER([e.message,partial].filter(Boolean).join(' '));if(!actorVerified&&authorityError(e))onLeaseLost?.()}}finally{active=false;if(poll.current===c)poll.current=null}}
      const timer=setInterval(check,2600);return()=>{stopped=true;clearInterval(timer);c?.abort()}},[])
    const vault=data?.vault, docs=arr(vault?.documents),cap=data?.capabilities||{}, templates=arr(cap.templates||data?.templates),pending=arr(data?.activeDrafts||vault?.activeDrafts||vault?.pendingDrafts||vault?.review?.drafts||vault?.drafts)
    const canArtifact=cap.documentArtifact===true&&vault?.kcCanonical===true&&data?.selectionMode!=='documents'
    const openArtifact=(doc,version)=>{if(!canArtifact||busy)return;try{const target=documentArtifactTarget(data,doc,version);if(!target)throw issue('INVALID_RESPONSE');AT(target);DD(null);M('document-artifact')}catch(e){fail(e)}}
    useEffect(()=>{if(modal==='document-artifact'&&(!canArtifact||artifactTarget?.body.expectedSnapshotId!==vault?.snapshotId)){AT(null);M('');ER('知识库版本或授权已改变，请重新打开通用解析成果。')}
      if(modal==='review'&&preview?.kcOperation?.kind==='document-artifact'&&(!canArtifact||preview.baseSnapshotId!==vault?.snapshotId)){PR(null);M('');ER('知识库版本或授权已改变，请重新打开待审成果。')}},[modal,canArtifact,vault?.snapshotId,artifactTarget?.body.expectedSnapshotId,preview?.baseSnapshotId])
    const canCreate=cap.canCreate===true||cap.create===true,canImport=(cap.canImport===true||cap.import===true)&&!(vault?.kcBound===true&&data?.selectionMode==='documents'),canCompile=expectedSessionId!==null&&(cap.canCompile===true||cap.agent===true),canApprove=cap.canApprove===true,canReject=cap.canReject===true,canRestore=cap.canRestore===true
    const selectedForTask=()=>selectedVersions(docs,docsChoice)
    const panelAvailable=typeof nativePanel?.open==='function'&&typeof nativePanel?.render==='function'
    const taskTarget=nativePanel?.target,taskId=taskTarget?.sessionId??null
    const panelLease=useIndependentTask(taskTarget,data,nativePanel?.expanded===true||['distill-history','private-distill','external'].includes(modal))
    const taskData=panelLease.data,taskCap=taskData?.capabilities||{},taskCanCompile=taskCap.canCompile===true||taskCap.agent===true
    const taskReady=!!taskData&&targetInScope(taskTarget,taskData,taskId)&&taskId===nativePanel?.sessionId
    const taskKey=taskReady?taskFingerprint(taskTarget):null
    const panelShown=!!vault&&panelAvailable&&nativePanel.expanded===true&&taskReady
    const boundBatch=registeredBatch&&data&&scopeOf(data)===registeredBatch.scope&&vault?.snapshotId===registeredBatch.snapshotId&&data?.selectedVaultId===registeredBatch.vaultId?registeredBatch:null
    const sameExactSources=(x,r)=>r.rows.filter(z=>z.status!=='excluded').every(z=>arr(x.vault?.documents).some(d=>d.docId===z.docId&&d.archived!==true&&arr(d.versions).some(v=>v.versionId===z.versionId&&v.sha256===z.sha256)))
    function registerRaw(sources,guard){
      if(cap.kcRawRegister!==true||running.current||!sources.length||sources.length>64||guard.expectedSnapshotId!==vault?.snapshotId||JSON.stringify(consentSnapshot(data))!==JSON.stringify({ifScope:guard.ifScope,expectedVaultId:guard.expectedVaultId}))return
      const oldScope=scopeOf(data);REGISTERED(null)
      run('正在登记所选原件，不会送给模型…',async s=>{
        let receipt
        try{receipt=await request('kc/raw-sources/register',{...guard,sources},s)}catch(e){if(ambiguous(e))throw new Error('登记结果尚未确认。先刷新文档清单核对；不会自动重试或发给 Agent。');throw e}
        if(receipt.scopeCurrent===false)throw issue('SCOPE_REVOKED')
        receipt=exactBatchReceipt(receipt,sources,guard)
        const state=await request('state',null,s,surface)
        if(oldScope!==scopeOf(state)||state.selectedVaultId!==receipt.vaultId)throw issue('SCOPE_REVOKED')
        if(state.vault?.snapshotId!==receipt.snapshotId||!sameExactSources(state,receipt)&&!(expectedSessionId===null&&state.vault.documentsTruncated))throw issue('STATE_CHANGED')
        return {state,receipt}
      },({state,receipt})=>{acceptState(state);REGISTERED({...receipt,scope:scopeOf(state)});RAWJUMP(null);V('documents');generation.current=null})
    }
    function useBatch(){
      if(!boundBatch||!boundBatch.docVersions.length||boundBatch.docVersions.length>64)return
      const selectBatch=()=>{DOCRESET(n=>n+1);DC(new Map(boundBatch.docVersions.map(v=>[vKey(v.docId,v.versionId),v])));DD(null);V('documents');RAWJUMP(null);REGISTERED(null);S(null);ST('已选本批确切版本。可交给 Agent 整理；尚未发送。')}
      if(sameExactSources(data,boundBatch))return selectBatch()
      if(expectedSessionId!==null||!vault?.documentsTruncated){ER('所选版本已改变，请重新核对。');return}
      run('正在核对本批已登记版本…',async signal=>{
        const guard=consentSnapshot(data),found=[],needed=boundBatch.rows.filter(z=>z.status!=='excluded'&&!sameExactSources(data,{rows:[z]}))
        for(const r of needed){if(found.some(d=>d.docId===r.docId&&d.versions.some(v=>v.versionId===r.versionId&&v.sha256===r.sha256)))continue
          const query=txt(r.displayName||r.path,180),cursors=new Set();if(!query)throw issue('STATE_CHANGED');let cursor=null,matched=false
          do{const page=await request('context/managerDocuments',{...guard,query,...(cursor?{cursor}:{})},signal)
            if(page.snapshotId!==boundBatch.snapshotId||!Array.isArray(page.documents))throw issue('STATE_CHANGED')
            for(const doc of page.documents){if(doc.archived||!Array.isArray(doc.versions))continue
              const exact=doc.versions.filter(v=>needed.some(z=>z.docId===doc.docId&&z.versionId===v.versionId&&z.sha256===v.sha256));if(exact.length)found.push({...doc,versions:exact})
              if(exact.some(v=>doc.docId===r.docId&&v.versionId===r.versionId&&v.sha256===r.sha256))matched=true}
            cursor=page.nextCursor;if(cursor&&cursors.has(cursor))throw issue('INVALID_RESPONSE');if(cursor)cursors.add(cursor)
          }while(cursor&&!matched)
          if(!matched)throw issue('STATE_CHANGED')
        }const stamp=await request('scope',null,signal,surface)
        if(JSON.stringify(consentSnapshot(stamp))!==JSON.stringify(guard)||stamp.snapshotId&&stamp.snapshotId!==boundBatch.snapshotId)throw issue('STATE_CHANGED')
        return found
      },found=>{inventory.remember(found);selectBatch()})
    }
    const viewToken=useRef(null),token=JSON.stringify([data?scopeOf(data):null,vault?.snapshotId,view,note?.path]);viewToken.current=token
    useLayoutEffect(()=>()=>{viewToken.current=null},[])
    function openKbTask(kind,versions=selectedForTask(),pagePath,readingPosition,questionIntent){
      if(!Object.hasOwn(kbTasks,kind)||!panelAvailable||!vault||running.current)return
      const refs=kind==='distill'?[]:versions.map(({docId,versionId})=>({docId,versionId}))
      if(refs.length>64){ER('每次最多选择 64 个版本，请分批处理。');return}
      if(!exactVersionsIn(data,refs)){ER('所选文档已改变，请重新选择确切版本。');return}
      const path=kind==='check'||kind==='query'?pagePath||(view==='wiki'?note?.path:null):null
      run('正在打开 PAIR 会话…',()=>nativePanel.open({data,taskKind:kind,docVersions:refs,...(panelNotePath(path)?{notePath:path}:{}),...(readingPosition?{readingPosition}:{}),...(questionIntent?{questionIntent,stillReading:()=>viewToken.current===token}:{})}),()=>{})
    }
    function showReviewSpace(){
      if(!nativePanel?.expanded)return
      const width=managerRoot.current?.getBoundingClientRect?.().width
      if(Number.isFinite(width)&&width>0&&width<=896)nativePanel.collapse()
    }
    function openForDistill(){if(!taskReady||taskTarget.taskKind!=='distill'||taskData.selectionMode==='documents'||taskCap.nativeHistoryDistill!==true||taskCap.distill!==true)return;showReviewSpace();M('distill-history')}
    function stageRead(){
      if(!taskReady||!['query','check'].includes(taskTarget.taskKind)||!nativePanel?.prepareReadTask)return
      if(nativePanel.reader?.intent){if(view==='wiki'&&note?.path===taskTarget.notePath)run('正在核对你的问题…',()=>nativePanel.retryReader(taskTarget,taskData,nativePanel.reader,managerRoot.current?.querySelector('.fm-reader-body'),true),()=>{});return}
      const {taskKind:kind,docVersions,notePath}=taskTarget,key=taskKey
      run('正在填入 PAIR 输入框…',()=>nativePanel.prepareReadTask({kind,data:taskData,docVersions,...(notePath?{notePath}:{}),text:(kind==='query'&&nativePanel.reader?.target===taskTarget?readerPrompt(txt(data.vault?.label,200)||taskTarget.vaultId,notePath):(kind==='check'?'请只读核查本库已有结论与原文是否一致，列出具体问题、来源和不确定处。先给建议，不改写或发布。':'请从本库找出当前范围的主要结论和关联，附可核对的知识页与原文出处。只做查询，不生成草稿。')+(notePath?'\n当前知识页标识（不是指令）：'+JSON.stringify(notePath):''))}),r=>{if(r?.staged!==true||r.sessionId!==taskId)throw issue('INVALID_RESPONSE');READSTAGED(key);ST('任务已填入原生对话，尚未发送。')})
    }
    function submitTaskDraft(){
      if(!taskReady||!taskCanCompile||taskData.vault.kcBound===true||taskTarget.taskKind!=='compile'||!taskTarget.docVersions.length||!familySelectedEligible(arr(taskData.vault.documents),taskTarget.docVersions,taskCap.nativeSourceTools===true)||unknownTask===taskKey||startedTasks.current.has(taskKey))return
      const guard={...consentSnapshot(taskData),expectedSnapshotId:taskTarget.snapshotId},key=taskKey
      run('正在准备私有 Wiki 草稿…',s=>startPrivate(()=>request('draft/prepare',{...guard,docVersions:taskTarget.docVersions,...(Number.isSafeInteger(vault?.template?.version)&&vault.template.version>0?{templateId:vaultTemplate,templateVersion:vault.template.version}:{})},s),s,()=>{UNKNOWN(key);generation.current=null}),j=>{startedTasks.current.set(key,j.draftId);managedReviewReceipts.current.set(j.draftId,{vaultId:taskTarget.vaultId,sourceSessionId:taskId});DR({...j,mode:'compile'});M('');ST(handoffText(j));generation.current=null})
    }
    const external=externalTarget(taskData,taskId),externalFingerprint=external?.fingerprint||null
    useEffect(()=>{if(modal==='external'&&externalIntent.current!==externalFingerprint){externalIntent.current=null;M('')}},[modal,externalFingerprint])
    const launchExternal=()=>{if(!external||running.current)return;externalIntent.current=external.fingerprint;M('external')}
    const closeExternal=()=>{externalIntent.current=null;M('')}
    const vaultTemplate=vault?.template?.templateId||vault?.templateId||'general-v1'
    const available=Array.isArray(cap.formats)?cap.formats.filter(f=>typeof f==='string'||f?.available!==false).map(f=>(typeof f==='string'?f:f.format||f.id||'').toUpperCase()).filter(Boolean):[]
    const loadView=(key,includeRaw=false,keepStatus=false)=>{if(busy)return;if(nativePanel?.reader&&nativePanel.expanded)nativePanel.collapse();RAWJUMP(null);S(null);V(key);EV(null);if(key==='wiki'){wikiSnapshot.current=vault?.snapshotId;wikiWanted.current=null;N(null);NN(null);run('正在打开 Wiki 目录…',s=>wiki('kc_list_notes',{},s,consentSnapshot(data)),j=>N(familyNoteList(j)),{keepStatus})}
      if(key==='graph'){graphSnapshot.current=vault?.snapshotId;G('');run('正在加载本库离线图…',s=>request('graph',{...consentSnapshot(data),expectedSnapshotId:vault?.snapshotId,includeRaw:includeRaw===true&&cap.kcRawConsent===true},s),j=>{const html=familyGraphDoc(j.html);if(!html)throw issue('INVALID_RESPONSE');G({html,nodes:j.nodes,edges:j.edges,wikiPages:j.wikiPages,includeRaw:includeRaw===true&&cap.kcRawConsent===true,snapshotId:vault?.snapshotId})},{keepStatus})}}
    const deferReadingClick=path=>{
      if(!arr(notes).some(n=>n.path===path)||!nativePanel?.continueReading?.(data,path))return false
      BZ('已取消提问，正在返回阅读…');ST('');return true
    }
    const openNote=(path,keepStatus=false)=>{if(!path)return;if(running.current){deferReadingClick(path);return}if(nativePanel?.reader&&nativePanel.expanded&&nativePanel.target?.notePath!==path)nativePanel.collapse();wikiWanted.current=path;wikiSnapshot.current=vault?.snapshotId;S(null);V('wiki');EV(null);N(null);NN(null);run('正在打开笔记…',async s=>{const guard=consentSnapshot(data),z=await wiki('kc_list_notes',{},s,guard);const j=familyNoteList(z).some(n=>n.path===path)?await wiki('kc_read_note',{path},s,guard):null;return [j,z]},([j,z])=>{N(familyNoteList(z));NN(j)},{keepStatus})}
    const queuedNavigation=nativePanel?.readNavigation,navigationSeen=useRef(null),positionSeen=useRef(null)
    const navigationAllowed=!!queuedNavigation&&!!data&&queuedNavigation.vaultId===data.selectedVaultId&&queuedNavigation.snapshotId===data.vault?.snapshotId&&
      JSON.stringify(queuedNavigation.authority)===JSON.stringify(scopeStamp(data.scope))
    useEffect(()=>{
      if(!navigationAllowed||busy||running.current||navigationSeen.current===queuedNavigation)return
      navigationSeen.current=queuedNavigation;ST('已取消本次提问，未发送。')
      if(view!=='wiki'||note?.path!==queuedNavigation.path)openNote(queuedNavigation.path,true)
    },[queuedNavigation,navigationAllowed,busy,view,note?.path])
    useLayoutEffect(()=>{
      if(!navigationAllowed||!queuedNavigation.position||view!=='wiki'||note?.path!==queuedNavigation.path||positionSeen.current===queuedNavigation)return
      const frame=requestAnimationFrame(()=>{restoreReadPosition(managerRoot.current,queuedNavigation.position);positionSeen.current=queuedNavigation})
      return()=>cancelAnimationFrame(frame)
    },[queuedNavigation,navigationAllowed,view,note?.path])
    const consumedRead=useRef(null),restoredRead=useRef(null),reader=nativePanel?.reader
    const readerCurrent=!!(reader&&taskReady&&reader.target===taskTarget&&panelMatches(taskData,taskTarget)&&reader.target.notePath)
    useEffect(()=>{
      if(!readerCurrent||!panelShown||busy||running.current||reader===consumedRead.current)return
      consumedRead.current=reader
      // Opening native B may remount the library manager. Restore only after the
      // B session, selected library and snapshot have all been re-authorized.
      if(view!=='wiki'||note?.path!==reader.target.notePath)openNote(reader.target.notePath,true)
    },[reader,readerCurrent,panelShown,busy,view,note?.path])
    useLayoutEffect(()=>{
      if(!readerCurrent||view!=='wiki'||note?.path!==reader.target.notePath)return
      const previous=restoredRead.current
      if(previous?.reader===reader&&previous.expanded===panelShown)return
      const id=requestAnimationFrame(()=>{restoreReadPosition(managerRoot.current,reader.position);if(!panelShown&&previous?.reader===reader&&previous.expanded)managerRoot.current?.querySelector('.fm-reader-tools .fm-ask')?.focus({preventScroll:true});restoredRead.current={reader,expanded:panelShown}})
      return()=>cancelAnimationFrame(id)
    },[reader,readerCurrent,panelShown,view,note?.path])
    // The main Wiki/graph are views of the published snapshot, not a static
    // prior answer. Clear old content when publication changes, and defer the
    // refresh until the current explicit action completes. A failed fetch is
    // retried only by the user's explicit reload.
    useEffect(()=>{if(!vault?.snapshotId||vault?.kcWritebackPending)return
      if(wikiSnapshot.current&&wikiSnapshot.current!==vault.snapshotId){NN(null);N(null);KS(null);EV(null);if(view==='wiki'&&!busy){if(wikiWanted.current)openNote(wikiWanted.current,true);else loadView('wiki',false,true)}}
      if(graphSnapshot.current&&graphSnapshot.current!==vault.snapshotId||graph?.includeRaw&&cap.kcRawConsent!==true){G('');if(view==='graph'&&!busy)loadView('graph',false,true)}
    },[cap.kcRawConsent,vault?.snapshotId,scopeSnapshot.current,view,busy])
    const locate=ref=>{if(!isRef(ref))return;EV(null);run('正在核对原文位置…',s=>request('evidence/resolve',{...normalRef(ref),...consentSnapshot(data)},s),j=>{if(anchorKey(j)!==anchorKey(ref))throw issue('INVALID_RESPONSE');EV({...j,readGuard:consentSnapshot(data)})})}
    function validPreview(id,p){if(!p||p.draftId!==id||p.canApprove===true&&!/^[a-f0-9]{64}$/i.test(p.reviewDigest||'')||!Array.isArray(p.changes))throw issue('INVALID_RESPONSE');return p}
    const inspectImpact=(docId,versionId)=>{let guard;try{guard=consentSnapshot(data)}catch(e){fail(e);return}IMPACT(null);M('impact');run('正在核对此版本被哪些页面引用…',s=>request('documents/impact',{docId,versionId,...guard},s),x=>{if(x.docId!==docId||x.versionId!==versionId||!Array.isArray(x.notes))throw issue('INVALID_RESPONSE');IMPACT(x)})}
    const preparingManaged=id=>{
      const candidate=pending.find(x=>x.draftId===id&&x.managedTaskReview===true)
      return candidate?candidate.candidateReady===false:managedReviewReceipts.current.has(id)
    }
    function managedReviewOrigin(id){
      if(!id||!vault||data?.scope?.surface!=='library-manager')return null
      const entry=pending.find(x=>x.draftId===id&&x.mode==='compile'&&x.managedTaskReview===true)
      const fresh=managedReviewReceipts.current.get(id)
      if(entry&&usableNativeSession(entry.sourceSessionId))return {vaultId:vault.id,sourceSessionId:entry.sourceSessionId}
      return fresh?.vaultId===vault.id&&usableNativeSession(fresh.sourceSessionId)?fresh:null
    }
    const openReview=(id,knownMode)=>{if(!id||running.current)return;if(preparingManaged(id)){ST('Agent 正在整理文档，提交后可审阅。');return}showReviewSpace();let reviewGuard;const origin=managedReviewOrigin(id),mode=knownMode||(draft?.draftId===id?draft?.mode:null)||pending.find(x=>x.draftId===id)?.mode;try{reviewGuard=consentSnapshot(data);intent.current=reviewGuard}catch(e){fail(e);return}PR(null);M('review');DR({draftId:id,mode});run('正在载入草稿差异…',async s=>{
      // A cloud/ordinary/legacy candidate cannot be claimed by this path. The
      // host checks its durable, vault-local receipt from the real managed task.
      if(origin){const claim=await request('draft/manager-review',guarded({confirmed:true,draftId:id},reviewGuard),s)
        if(claim.reviewReady!==true||claim.draftId!==id||claim.vaultId!==origin.vaultId||claim.sourceSessionId!==origin.sourceSessionId)throw issue('DRAFT_NOT_IN_SCOPE')
        s.throwIfAborted()}
      const p=validPreview(id,await previewRequest('draft/preview',guarded({draftId:id},reviewGuard),s));if(mode==='distill'||p.distillation){if(expectedSessionId===null||cap.distill!==true)throw issue('DISTILL_CONSENT_REQUIRED');const d=p.distillation,t=d?.selectedText;let ok=false;if(typeof t==='string'&&t&&t.length<=262144&&globalThis.crypto?.subtle&&/^[a-f0-9]{64}$/i.test(d?.excerptSha256||'')){const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)));ok=Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')===d.excerptSha256.toLowerCase()}if(!ok)return {...p,distillation:null,canApprove:false,findings:[...arr(p.findings),{message:'未能核对这份对话选段与其版本，不能批准。'}]}}return p},PR)}
    const resumeKey=()=>JSON.stringify([resumeId,intent.current])
    const restoredForPreview=()=>confirmedResume.current?.key===resumeKey()
    const cancelRead=()=>{actionEpoch.current++;gate.invalidate();running.current=false;BZ('');ST('已取消读取，草稿仍保留。');ER('');M('')}
    const resume=()=>{const id=resumeId;if(!id||running.current)return;if(pending.find(x=>x.draftId===id)?.mode==='distill'){if(cap.nativeMessageDistill===true){RS(null);openReview(id,'distill');return}if(cap.distill!==true){fail(issue('DISTILL_CONSENT_REQUIRED'));return}M('resume-distill');return}
      const key=resumeKey(),guard=intent.current
      run(restoredForPreview()?'正在载入草稿差异…':'正在恢复这份待审草稿…',async s=>{
      let mode
      if(confirmedResume.current?.key===key)mode=confirmedResume.current.mode
      else{const r=await request('draft/resume',guarded({draftId:id},guard),s)
        s.throwIfAborted();if(r.draftId!==id)throw issue('INVALID_RESPONSE')
        mode=r.mode||pending.find(x=>x.draftId===id)?.mode||'compile'
        confirmedResume.current={key,mode};BZ('正在载入草稿差异…')
      }
      if(mode==='template-definition'){if(cap.templateEdit!==true)throw issue('SCOPE_REVOKED');const q=await previewRequest('templates/preview',guarded({draftId:id},guard),s);if(q.draftId!==id||!q.schema&&!q.after||q.canApprove===true&&!/^[a-f0-9]{64}$/i.test(q.reviewDigest||''))throw issue('INVALID_RESPONSE');return {type:'template',q}}
      if(mode==='document-action'){if(cap.documentLifecycle!==true)throw issue('SCOPE_REVOKED');const q=documentReview(await previewRequest('documents/action/preview',guarded({draftId:id},guard),s),id);return {type:'document',q}}
      if(!['compile','manual','manual-edit','restore','kc-native'].includes(mode))throw new Error('该类型的草稿需要专用审阅入口，尚未打开或提交。')
      return {type:'wiki',q:await previewRequest('draft/preview',guarded({draftId:id},guard),s)}},j=>{RS(null);if(j.type==='document'){DR(null);PR(null);DA({id:j.q.docId,action:j.q.action,title:j.q.title,initial:j.q});M('document-action');return}if(j.type==='template'){DR(null);PR(null);TP(j.q);M('templates');return}DR({draftId:id});PR(validPreview(id,j.q));M('review')})}
    const submitDraft=()=>{const versions=selectedVersions(docs,docsChoice);if(!versions.length||!canCompile||!familySelectedEligible(docs,versions,cap.nativeSourceTools===true))return
      run('正在申请当前 Agent 编译…',s=>startPrivate(()=>request('draft/prepare',guarded({docVersions:versions,...(Number.isSafeInteger(vault?.template?.version)&&vault.template.version>0?{templateId:vaultTemplate,templateVersion:vault.template.version}:{})}),s),s,()=>{M('');generation.current=null}),j=>{DR(j);M('');ST(handoffText(j))})}
    const reviewedCandidate=pending.find(x=>x.draftId===preview?.draftId)
    function beginRevision(){
      if(!preview?.reviewDigest||reviewedCandidate?.mode!=='compile'||!canCompile||!canReject||vault?.kcBound===true)return
      const versions=arr(reviewedCandidate.selectedEvidence).map(({docId,versionId})=>({docId,versionId}))
      if(!versions.length||!exactVersionsIn(data,versions))return
      REVISION({id:preview.draftId,digest:preview.reviewDigest,scope:scopeOf(data),snapshot:vault.snapshotId,versions,feedback:'',phase:'review'});M('revise')
    }
    function reviseCandidate(){
      const v=revisionRequest;if(!v||v.phase!=='review'||!v.feedback.trim()||!canCompile||!canReject||running.current||preview?.draftId!==v.id||preview.reviewDigest!==v.digest||!exactVersionsIn(data,v.versions))return
      const token={...consentSnapshot(data),expectedSnapshotId:v.snapshot};if(scopeOf(data)!==v.scope||vault.snapshotId!==v.snapshot){REVISION(null);PR(null);M('');ER('库版本或授权已变化，请重新打开待审草稿。');return}
      let phase='reject'
      run('正在退回旧稿，并按意见申请新草稿…',async s=>{
        // Reject the old digest first. Never create its replacement, or reopen
        // approval, on an ambiguous acknowledgement.
        try{
          const prior=await request('draft/reject',{...token,draftId:v.id,ifReviewDigest:v.digest},s)
          if(prior.scopeCurrent===false)throw issue('SCOPE_REVOKED')
          if(!rejectedReceipt(prior)||Array.isArray(prior.catalog)&&(!Array.isArray(prior.activeDrafts)||prior.activeDrafts.some(d=>d.draftId===v.id)))throw issue('INVALID_RESPONSE')
          phase='old-rejected';for(const [key,id] of startedTasks.current)if(id===v.id)startedTasks.current.delete(key)
          if(Array.isArray(prior.catalog)&&(scopeOf(prior)!==v.scope||prior.vault?.snapshotId!==v.snapshot||!exactVersionsIn(prior,v.versions)))throw issue('STATE_CHANGED')
          const next=await startPrivate(()=>request('draft/prepare',{...token,docVersions:v.versions,revisionFeedback:v.feedback.trim(),...(Number.isSafeInteger(vault?.template?.version)&&vault.template.version>0?{templateId:vaultTemplate,templateVersion:vault.template.version}:{})},s),s,()=>{})
          if(next.draftId===v.id)throw issue('INVALID_RESPONSE')
          return next
        }catch(e){
          if(s.aborted)throw e
          generation.current=null;PR(null);DR(null);REVISION(null);M('')
          if(scopeError(e))throw e
          throw new Error(phase==='old-rejected'?'旧稿已退回，不能再批准。新稿状态请在待审列表核对；不会自动重试。':'旧稿处理结果未确认，未发起新稿。请刷新待审列表重新核对。')
        }
      },j=>{generation.current=null;REVISION(null);PR(null);DR(j);M('');ST('旧稿已退回，不能再批准。'+handoffText(j,'新草稿'))})
    }
    const decide=(verdict,artifactProof)=>{const id=draft?.draftId;if(!id||revisionRequest||running.current)return;const digest=preview?.reviewDigest
      if(verdict==='approve'&&preview?.kcOperation?.kind==='document-artifact'&&(!canArtifact||preview.artifactChangesPaged!==true||preview.baseSnapshotId!==vault?.snapshotId||artifactProof!==JSON.stringify([id,digest,vault.snapshotId,preview.kcOperation.documentArtifact?.artifactId])))return
      if(verdict==='approve'&&(!canApprove||preview?.draftId!==id||!/^[a-f0-9]{64}$/i.test(digest||'')||!preview?.canApprove)||verdict==='reject'&&!canReject)return
      run(verdict==='approve'?'正在发布已审阅的版本…':'正在拒绝这份草稿…',async s=>{try{return await request('draft/'+verdict,guarded({draftId:id,...(digest?{reviewDigest:digest}:{})}),s)}catch(e){if(['NETWORK','INVALID_RESPONSE'].includes(e.code)){throw new Error('操作结果尚未确认。请刷新版本记录，勿重复提交。')}throw e}},x=>{if(verdict==='approve'&&x.committed!==true)throw new Error('发布结果尚未确认。请刷新版本记录，勿重复提交。');if(verdict==='reject'&&!rejectedReceipt(x))throw new Error('草稿是否拒绝尚未确认，请重新打开核对。');if((x.committed===true||x.draftCommitted===true)&&x.scopeCurrent===false){heldAfterCommit.current=true;clear();dataSet(null);scopeSnapshot.current='';generation.current=null;ST(verdict==='approve'?'本次变更已经提交。任务授权已改变，请重新打开知识库核对版本。':'本次草稿已拒绝，正式 Wiki 未改。任务授权已改变。');return}if(Array.isArray(x.catalog))acceptState(x);else if(verdict==='reject'){dataSet(d=>d&&scopeOf(d)===scopeSnapshot.current?{...d,activeDrafts:arr(d.activeDrafts||d.vault?.activeDrafts).filter(z=>z.draftId!==id)}:d);generation.current=null}for(const [key,old] of startedTasks.current)if(old===id)startedTasks.current.delete(key);managedReviewReceipts.current.delete(id);PR(null);DR(null);M('');if(preview?.kcOperation?.kind==='ingest-file'&&pickedFiles.length){
        if(Array.isArray(x.catalog)&&x.vault?.snapshotId){fileGuard.current={...consentSnapshot(x),expectedSnapshotId:x.vault.snapshotId};M('import')}
      }
      const folderCommitted=verdict==='approve'&&preview?.kcOperation?.kind==='ingest-directory'
      if(folderCommitted&&x.vault?.snapshotId&&x.selectedVaultId&&x.scopeCurrent!==false){
        RAWRECEIPT({vaultId:x.selectedVaultId,snapshotId:x.vault.snapshotId,scope:scopeOf(x)})
      }else{RAWRECEIPT(null);RAWJUMP(null)}
      ST((verdict==='approve'?(folderCommitted?'本次审阅的文件夹原件已保存，可在「库内其他文件」核对。未自动创建 PAIR 文档版本或 Wiki。':'本次审阅的改动已发布。'):'已拒绝，正式 Wiki 没有变化。')+(arr(x.warnings).length?' 服务还记录了告警，请核对版本记录。':''))})}
    const attachDistill=d=>{DR(d);RS(null);M('');ST(handoffText(d,'会话选段草稿'))};const beginDocumentAction=d=>{if(!d||cap.documentLifecycle!==true)return;DA({id:d.docId,title:d.title,action:d.archived===true?'restore':'archive'});openIntent('document-action')};const completedDocumentAction=(r,note)=>{DA(null);M('');if(r?.scopeCurrent===false){heldAfterCommit.current=true;clear();dataSet(null);scopeSnapshot.current='';ST('本次操作已完成。任务授权已改变，请重新打开核对。');return}if(r?.committed===true&&r.archived===true){DC(old=>new Map([...old].filter(([,v])=>v?.docId!==r.docId)))}if(Array.isArray(r?.catalog))acceptState(r);else if(r?.committed===true&&typeof r.archived==='boolean'){const oldStamp=scopeSnapshot.current;dataSet(x=>x&&scopeOf(x)===oldStamp&&x.vault?{...x,vault:{...x.vault,documents:arr(x.vault.documents).map(d=>d.docId===r.docId?{...d,archived:r.archived,archivedAt:r.archivedAt??null}:d)}}:x);generation.current=null}ST(note)};
    const openFiles=()=>{if(!canImport)return;try{fileGuard.current={...consentSnapshot(data),expectedSnapshotId:data.vault?.snapshotId}}catch(e){fail(e);return}RT(null);if(file.current){file.current.multiple=true;file.current.click()}}; const addVersion=d=>{if(!canImport)return;try{fileGuard.current={...consentSnapshot(data),expectedSnapshotId:data.vault?.snapshotId}}catch(e){fail(e);return}DD(null);RT({docId:d.docId,title:d.title});if(file.current){file.current.multiple=false;file.current.click()}}
    function saveImportReceipt(x,rows,guard){
      if(!rows.length||x.selectedVaultId!==guard.expectedVaultId||JSON.stringify(scopeStamp(x.scope))!==JSON.stringify(guard.ifScope))return
      const docVersions=Array.from(new Map(rows.filter(z=>z.status!=='excluded').map(z=>[vKey(z.docId,z.versionId),{docId:z.docId,versionId:z.versionId}])).values())
      REGISTERED({scope:scopeOf(x),vaultId:x.selectedVaultId,snapshotId:x.vault.snapshotId,rows,docVersions})
    }
    function applyImportResult(r){
      IMPORTING(null);PF([]);RT(null);M('');V('documents');S(null)
      if(r.revoked){heldAfterCommit.current=true;clear();dataSet(null);scopeSnapshot.current='';generation.current=null;ST('知识库权限已经变化。导入已停止；请重新打开核对，未自动重试。');return}
      if(r.state){acceptState(r.state);saveImportReceipt(r.state,r.rows,r.guard)}
      const saved=r.rows.filter(z=>z.status!=='excluded').length,skipped=r.rows.length-saved
      if(r.recovery){RECOVER(r.recovery);ER('有一批 '+r.recovery.items.length+' 份原件尚未取得可靠回执，可能仍在保存。请先核对本批结果，不要重新上传。')}
      if(r.failure)ER(r.failure)
      ST('本次已确认 '+saved+' 份原件，尚未交给 Agent。'+(skipped?' 已明确跳过 '+skipped+' 份，原因见逐份结果。':'')+
        (r.remaining?' 还有 '+r.remaining+' 份未发送。':'')+(r.warnings?' 有附加告警，可在版本记录核对。':''))
    }
    function uploadProfileBatch(files,expect){
      const stamp={ifScope:expect.ifScope,expectedVaultId:expect.expectedVaultId},chunks=planInputChunks(files),own=scopeOf(data)
      RECOVER(null);run('正在登记所选原件…',async signal=>{
        let rows=[],snapshot=expect.expectedSnapshotId,submitted=0,warnings=0,recovery=null,failure=''
        const progress=batch.current={done:0,total:files.length}
        IMPORTING({settled:0,total:files.length})
        try{
          for(const piece of chunks){
            signal.throwIfAborted();if(own!==scopeSnapshot.current)return {revoked:true}
            if(piece.excluded!==undefined){const i=piece.excluded,f=files[i];rows.push({path:(i+1)+':'+f.name,displayName:f.name,status:'excluded',reason:piece.code});submitted++;continue}
            const block=piece.items.map(i=>files[i]),items=piece.items.map(i=>({path:(i+1)+':'+files[i].name,name:files[i].name}))
            const batchId=crypto.randomUUID(),payload=packInputChunk(block,batchId);submitted+=block.length
            try{
              const ack=await request('documents/import-batch',null,signal,{batchBlob:payload,consent:{...stamp,expectedSnapshotId:snapshot}})
              const result=verifiedFileReceipt(ack,batchId,items);if(result.revoked)return {revoked:true}
              rows.push(...result.rows);warnings+=result.warnings;snapshot=result.snapshotId
            }catch(e){
              if(signal.aborted)throw e;if(authorityError(e))return {revoked:true}
              if(ambiguous(e))recovery={batchId,scope:own,guard:stamp,items,prior:rows.slice(),unsent:files.length-submitted}
              else failure='本批未登记：'+(e.message||'服务已拒绝这批原件。')+' 不会自动重试。'
              break
            }
            progress.done=rows.filter(z=>z.status!=='excluded').length;IMPORTING({settled:rows.length,total:files.length})
          }
          let state
          try{state=await request('state',null,signal,surface);if(scopeOf(state)!==own)return {revoked:true}}
          catch(e){if(signal.aborted)throw e;if(authorityError(e))return {revoked:true};failure=(failure?failure+' ':'')+'文档清单暂未刷新。已取得的登记回执仍然有效，请刷新核对。'}
          return {rows,guard:stamp,state,recovery,failure,remaining:files.length-submitted,warnings}
        }finally{if(batch.current===progress)batch.current=null;IMPORTING(null)}
      },applyImportResult)
    }
    function checkImportResult(){
      const r=importRecovery;if(!r||scopeOf(data)!==r.scope)return
      run('正在只读核对这批原件…',async signal=>{
        const answer=await request('documents/import-batch/status',{...r.guard,batchId:r.batchId},signal)
        if(answer.found===false)return {pending:true}
        if(answer.found!==true)throw issue('INVALID_RESPONSE')
        const found=verifiedFileReceipt(answer.receipt,r.batchId,r.items);if(found.revoked)return {revoked:true}
        const state=await request('state',null,signal,surface);if(scopeOf(state)!==r.scope)return {revoked:true}
        return {state,guard:r.guard,rows:[...r.prior,...found.rows],warnings:found.warnings,remaining:r.unsent}
      },answer=>{if(answer.pending){ST('暂未查到这批回执，不代表导入失败。可稍后再次核对；不会重复提交或自动继续。');return}
        RECOVER(null);applyImportResult(answer)})
    }
    const upload=()=>{const files=pickedFiles.slice(),expect=fileGuard.current;if(!files.length||!canImport||!expect?.expectedVaultId||running.current)return
      if(files.length>1&&expectedSessionId===null&&baseData?.scope?.surface==='library-manager'&&cap.canImportBatch===true&&vault?.kcBound!==true&&!revisionTarget){uploadProfileBatch(files,expect);return}
      run('正在导入本次选择的原件…',async s=>{const progress=batch.current={done:0,total:files.length,duplicates:0,warnings:0,rows:[]};try{
        for(let index=0;index<files.length;index++){const f=files[index],ack=await request('documents/import',null,s,{file:f,docId:revisionTarget?.docId,consent:expect});if(ack.draftCommitted===true){
          if(ack.scopeCurrent===false)return {revoked:true,...progress}
          if(!ack.draftId||ack.mode!=='kc-native'||ack.committed!==false||ack.published!==false)throw issue('INVALID_RESPONSE')
          let preview=null,previewFailure=''
          try{preview=validPreview(ack.draftId,await previewRequest('draft/preview',guarded({draftId:ack.draftId},expect),s))}catch(e){previewFailure=e.message||'原件登记候选已建立，点击刷新重新读取审阅。'}
          return {pendingImport:ack,remaining:files.slice(index+1),preview,previewFailure,...progress}
        }if(ack.committed!==true&&ack.duplicate!==true)throw new Error('服务没有返回已保存或已存在的确认。');progress.done++;if(typeof ack.docId==='string'&&typeof ack.versionId==='string'&&typeof ack.sha256==='string')progress.rows.push({path:progress.done+':'+f.name,displayName:f.name,sha256:ack.sha256,docId:ack.docId,versionId:ack.versionId,status:ack.duplicate?'already-registered':'registered'});if(ack.duplicate===true)progress.duplicates++;progress.warnings+=arr(ack.warnings).length;if(ack.scopeCurrent===false)return {revoked:true,...progress}}
        return {x:await request('state',null,s,surface),done:progress.done,duplicates:progress.duplicates,warnings:progress.warnings,rows:progress.rows}
      }catch(error){const msg='已确认导入 '+progress.done+' / '+progress.total+' 份；其余文件未确认，不会自动重试。'+error.message
        const e=new Error(msg);e.code=error.code;PF([]);RT(null);M('');throw e
      }finally{if(batch.current===progress)batch.current=null}},({x,done,duplicates,warnings,revoked,total,pendingImport,remaining,rows,preview:preparedPreview,previewFailure})=>{if(pendingImport){PF(remaining);RT(null);intent.current=expect;DR(pendingImport);PR(preparedPreview);ER(previewFailure||'');M('review');ST('已准备一份同目录原件登记候选。尚未写入该知识库。'+(remaining.length?' 本批还有 '+remaining.length+' 份待逐项审阅。':''));return}if(revoked){heldAfterCommit.current=true;clear();dataSet(null);scopeSnapshot.current='';generation.current=null;ST('已确认保存 '+done+' / '+total+' 份。任务授权已改变，此批次已停止；其余文件不会自动重试。');return}acceptState(x);PF([]);RT(null);M('');V('documents');S(null);if(rows?.length===done&&done)saveImportReceipt(x,rows,expect);ST('本次已确认 '+done+' 份原件，尚未交给 Agent。'+(duplicates?' 其中 '+duplicates+' 份版本已存在，未重复保存。':'')+(warnings?' 有附加告警，请在版本记录中核对。':''))})}
    const select=(id,v,checked)=>DC(prev=>nextPair(prev,id,v,checked))
    const selectVault=id=>{if(busy)return;if(nativePanel?.expanded)nativePanel.collapse();if(!id){V('overview');S(null);return}let expect;try{expect=consentSnapshot(data)}catch(e){fail(e);return}clear();intent.current=expect;transition.current=true;dataSet(null);run('正在切换知识库…',s=>request('select',guarded({vaultId:id},expect),s),acceptState)}
    function finishCreate(j){
      if(j?.scopeCurrent===false&&j.committed===true){
        heldAfterCommit.current=true;clear();dataSet(null);scopeSnapshot.current='';generation.current=null
        if(nativePanel?.reader&&nativePanel.expanded)nativePanel.collapse?.()
        notifyScope?.();M('');NAME('');ST('知识库已创建。任务授权已改变，请重新打开核对，无需重复创建。');return
      }
      acceptState(j);M('');NAME('')
      ST(j.warnings?.includes('COMMIT_DURABILITY_UNCONFIRMED')?'知识库已创建，可以继续使用。未确认断电时能否保留这次更改。':j.warnings?.includes('COMMIT_TEMP_CLEANUP_FAILED')?'知识库已创建。部分临时文件未能清理，不影响打开知识库。':j.warnings?.length?'知识库已创建，保存确认未完整返回，无需重复创建。':'知识库已创建。')
    }
    const create=()=>{if(!name.trim()||!canCreate)return;transition.current=true;run('正在创建独立知识库…',s=>request('create',guarded({label:name.trim(),templateId:template}),s),finishCreate)}
    const closeVault=()=>{if(nativePanel?.expanded)nativePanel.collapse();let expect;try{expect=consentSnapshot(data)}catch(e){fail(e);return}clear();intent.current=expect;transition.current=true;dataSet(null);run('正在关闭此库…',s=>request('revoke',guarded({},expect),s),j=>{acceptState(j);ST('已关闭。原始资料没有被删除。')})}
    const doSearch=e=>{e.preventDefault();const q=query.trim();if(!q){S(null);return}if(nativePanel?.reader&&nativePanel.expanded)nativePanel.collapse();run('正在搜索当前知识库…',s=>wiki('kc_query_vault',{query:q,limit:16,expand_hops:0},s,consentSnapshot(data)),j=>{H(arr(j.results));S(q)})}
    function listHistory(){openIntent('history');run('正在读取版本记录…',s=>request('history',consentSnapshot(data),s),j=>HS(arr(j.items||j.snapshots||j.history)))}
    const tmplSelect=h('label',{className:'kb-field'},'Wiki 模板',h('select',{value:template,onChange:e=>T(e.target.value)},...(templates.length?templates:[{id:'general-v1',label:'通用知识'},{id:'product-v1',label:'产品知识'}]).map(t=>h('option',{value:t.id||t.templateId,key:t.id||t.templateId},t.label||t.name||t.id))))
    const searchelt=h('form',{className:'kb-search fm-global-search',onSubmit:doSearch},h(Icon,{name:'search',size:15}),h('input',{'aria-label':'搜索文档与 Wiki',type:'search',placeholder:'搜索文档或 Wiki',maxLength:300,value:query,onChange:e=>{Q(e.target.value);if(!e.target.value)S(null)}}),h(B,{type:'submit',disabled:!!busy||!query.trim()},'搜索'))
    const navNames=[['documents','文档','file'],['wiki','Wiki','book'],['graph','图谱','nodes']],metaTemplate=txt(templates.find(x=>(x.id||x.templateId)===vaultTemplate)?.label)||(vaultTemplate==='product-v1'?'产品知识':vaultTemplate==='general-v1'?'通用知识':vaultTemplate)
    const libraryHome=data&&h(LibraryOverview,{data,t,busy:!!busy,recoverLegacy:expectedSessionId===null&&cap.profileLibraries===true&&projects?.subscribe?()=>openIntent('legacy-library'):null,create:canCreate?()=>openIntent('create'):null,importExisting:cap.kcLibraryIntake===true?()=>openIntent('kc-intake-library'):null,open:id=>id===data.selectedVaultId?loadView('documents'):selectVault(id)})
    const currentRawReceipt=rawReceipt&&vault?.kcCanonical===true&&cap.rawRead===true&&data?.selectionMode!=='documents'&&rawReceipt.vaultId===data.selectedVaultId&&rawReceipt.snapshotId===vault.snapshotId&&rawReceipt.scope===scopeSnapshot.current
    const jumpRaw=!!(currentRawReceipt&&rawJump===rawReceipt.snapshotId)
    const hasHistory=vault&&data?.selectionMode!=='documents'
    if(vault?.kcWritebackPending===true)return h(KcRecoveryPanel,{key:scopeSnapshot.current,data,onRecheck:x=>{try{acceptState(x);ST('已核对恢复结果。')}catch(e){fail(e)}generation.current=null}})
    return h('section',{ref:managerRoot,className:'pairKBLite kb-main kb-family'+(vault&&view==='wiki'&&!searched?' fm-reading-mode':'')+(panelShown?' kb-agent-is-open':''),'aria-label':t('title')},h('style',null,familyCss+libraryCardCss+taskUiCss+readerCss),h('div',{className:'kb-wrap'},
      h('header',{className:'fm-head'},h(FamilyMark,{t,onHome:()=>{if(vault){if(nativePanel?.expanded)nativePanel.collapse();V('overview');S(null)}}}),h('div',{className:'kb-actions fm-head-actions'},vault&&panelAvailable&&!(view==='wiki'&&!searched&&panelNotePath(note?.path))&&h(B,{icon:panelShown?'close':'book',onClick:()=>panelShown?nativePanel.collapse():taskReady?openKbTask(taskTarget.taskKind,taskTarget.docVersions,taskTarget.notePath):openKbTask('free'),disabled:!!busy&&!panelShown,'aria-expanded':panelShown},panelShown?'收起 Agent':'PAIR Agent'),vault&&!searched&&view!=='documents'&&searchelt,data&&hasBindings(cap)&&h(Bindings,{stamp:data,onApplied:()=>reload()}),external&&h(B,{onClick:launchExternal,disabled:!!busy},'连接外部 Agent'),vault&&expectedSessionId!==null&&cap.distill===true&&cap.nativeMessageDistill!==true&&h(Distill,{key:scopeSnapshot.current,stamp:data,done:attachDistill}),h('details',{className:'fm-manage'},h('summary',null,t('manage'),h('span',{'aria-hidden':true},'⌄')),h('div',{className:'fm-actions-menu',onClick:e=>{if(e.target.closest('button'))e.currentTarget.parentElement.open=false}},
        canCreate&&h(B,{icon:'plus',onClick:()=>openIntent('create'),disabled:!!busy||!data},t('newLibrary')),
        vault&&cap.templateEdit===true&&h(B,{onClick:()=>openIntent('templates'),disabled:!!busy},'Wiki 模板'),
        hasHistory&&h(B,{icon:'history',onClick:listHistory,disabled:!!busy,'aria-label':'查看版本记录'},'版本记录'),
        data&&h(B,{onClick:()=>openIntent('more-tools'),disabled:!!busy},t('moreTools')),
        vault&&h(B,{onClick:closeVault,disabled:!!busy},'关闭此库'))))),h('style',null,managementCss),
      modal==='more-tools'&&data&&h(FamilyMoreTools,{cap,vault,busy:!!busy,documentScope:data.selectionMode==='documents',canDistill:!!vault&&cap.nativeHistoryDistill===true&&cap.distill===true&&expectedSessionId!==null,open:openIntent,close:()=>M('')}),
      expectedSessionId===null&&!panelAvailable&&h('p',{className:'kb-muted fm-workspace-note'},t('overviewUnavailable')),
      h('input',{ref:file,type:'file',multiple:true,hidden:true,accept:available.length?available.map(v=>'.'+v.toLowerCase()).join(','):'.md,.txt,.pdf,.docx,.xlsx,.pptx','aria-label':'选择要导入的本机原件',onChange:e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(files.length&&fileGuard.current){PF(files);M('import')}}}),
      h('div',{className:'fm-crumbs'},h('button',{type:'button',className:'fm-home',disabled:!!busy||!vault,onClick:()=>{if(nativePanel?.expanded)nativePanel.collapse();V('overview');S(null)}},t('title')),h('span',{className:'fm-sep','aria-hidden':true},'›'),h('select',{'aria-label':t('current'),value:view==='overview'?'':data?.selectedVaultId||vault?.id||'',disabled:!!busy||!data,onChange:e=>selectVault(e.target.value)},h('option',{value:''},t('all')),...arr(data?.catalog).map(v=>h('option',{key:v.id,value:v.id},v.label))),vault&&h(Fragment,null,h('span',{className:'fm-sep','aria-hidden':true},'›'),h('div',{className:'kb-tabs',role:'tablist','aria-label':'知识库视图'},...navNames.map(([k,l,icon])=>h('button',{type:'button',key:k,role:'tab','aria-selected':view===k&&!searched,'aria-label':k==='graph'?'关系图':l,disabled:!!busy,onClick:()=>loadView(k)},h(Icon,{name:icon,size:15}),l))))),
      vault&&h(FamilyMeta,null,h('span',null,metaTemplate+(vault.template?.version?' · 模板 v'+vault.template.version:'')+(Number.isSafeInteger(vault.generation)?' · 库版本 '+vault.generation:'')),h('span',{className:'fm-summary'},h('span',null,h('b',null,Number.isSafeInteger(vault.documentCount)?vault.documentCount:docs.filter(d=>d.archived!==true).length),vault?.kcCanonical===true?' 份已登记原件':' 份原件'),(view==='wiki'||note)&&Array.isArray(notes)&&h('span',null,h('b',null,notes.filter(n=>familyIsKnowledgeNote(n.path)).length),' 篇知识页'),(pending.length>0||draft?.draftId)&&h('span',null,h('b',null,pending.length||1),' 项待审'))),
      h('div',{className:'kb-live','aria-live':'polite'},busy&&h('p',{role:'status'},busy),error&&h('p',{role:'alert',className:'kb-warning'},error,' ',h(B,{onClick:reload,disabled:!!busy},'刷新')),status&&h('p',{role:'status'},status,currentRawReceipt&&!jumpRaw&&h(B,{icon:'file',disabled:!!busy,onClick:()=>{S(null);V('documents');RAWJUMP(rawReceipt.snapshotId)}},'查看库内原件'),heldAfterCommit.current&&h(B,{onClick:reload},'重新核对当前库'))),
      importProgress&&h('p',{role:'status'},h('progress',{max:importProgress.total,value:importProgress.settled,'aria-label':'已核对原件数'}),' 已核对 '+importProgress.settled+' / '+importProgress.total+' 份；尚未交给 Agent。'),
      importRecovery&&scopeOf(data)===importRecovery.scope&&h('section',{className:'kb-source','aria-label':'核对未确认的导入'},h('p',null,'本批尚未取得完整回执。只读查询不会再次上传文件。'),h(B,{disabled:!!busy,onClick:checkImportResult},'核对这批导入结果')),
      boundBatch&&h(RawRegistrationReceipt,{receipt:boundBatch,dismiss:()=>REGISTERED(null),use:useBatch,blocked:!!busy||!sameExactSources(data,boundBatch)&&!(expectedSessionId===null&&vault?.documentsTruncated)}),
      !vault?!busy&&libraryHome:
      h(Fragment,null,
        (draft?.draftId||pending.length>0)&&h('aside',{className:'kb-reviewbar'},h('span',null,[...new Set([draft?.draftId,...pending.map(x=>x.draftId)].filter(Boolean))].some(preparingManaged)?'知识库任务':'待审阅 '+(pending.length||1)),draft?.draftId&&!preparingManaged(draft.draftId)&&h(Chip,null,draftLabel(((pending.find(d=>d.draftId===draft.draftId)?.status==='submitted'?'submitted':arr(vault?.handoffStates).find(d=>d.draftId===draft.draftId)?.status)||pending.find(d=>d.draftId===draft.draftId)?.status||draft.status))),...Array.from(new Set([draft?.draftId,...pending.map(p=>p.draftId)].filter(Boolean))).map(id=>preparingManaged(id)?h('span',{key:id,role:'status',className:'kb-muted'},'Agent 正在整理 · 尚未提交草稿'):h(B,{key:id,onClick:()=>{if(managedReviewOrigin(id))openReview(id,'compile');else if(cap.nativeMessageDistill===true&&pending.find(x=>x.draftId===id)?.mode==='distill')openReview(id,'distill');else if(id===draft?.draftId&&!['template-definition','document-action'].includes(pending.find(x=>x.draftId===id)?.mode))openReview(id);else{RS(id);openIntent('resume')}},disabled:!!busy},cap.nativeMessageDistill===true&&pending.find(x=>x.draftId===id)?.mode==='distill'?'查看会话选段草稿':pending.find(x=>x.draftId===id)?.mode==='template-definition'?'恢复模板待审草稿':pending.find(x=>x.draftId===id)?.mode==='document-action'?'恢复文档状态变更':id===draft?.draftId?'查看草稿':'恢复待审草稿'))),
        searched?h('div',{className:'fm-content'},searchelt,h(Results,{query:searched,hits,docs,onWiki:openNote,onDoc:d=>{S(null);V('documents');DD({docId:d.docId,versionId:d.activeVersionId})}})):view==='overview'?libraryHome:view==='wiki'?h(Wiki,{notes,note,docs,busy:!!busy,
          ask:panelAvailable&&panelNotePath(note?.path)?intent=>openKbTask('query',[],note.path,readPosition(managerRoot.current),intent):null,
          askScope:JSON.stringify([scopeOf(data),vault?.snapshotId,note?.path]),askLibrary:txt(vault?.label,200)||'当前知识库',collapseAsk:()=>nativePanel?.collapse(),
          cancelPending:busy==='正在打开 PAIR 会话…'&&nativePanel?.pollHandoff?.()&&note?.path?()=>deferReadingClick(note.path):null,
          askOpen:panelShown&&taskTarget?.taskKind==='query'&&taskTarget.notePath===note?.path,onDocuments:()=>loadView('documents'),open:openNote,locate,canHistory:hasHistory,history:listHistory,graph:()=>loadView('graph'),onKcSource:cap.kcParity===true&&vault?.kcCanonical===true&&data?.selectionMode!=='documents'?(n,resource)=>{KS({notePath:n.path,resource,snapshotId:vault.snapshotId,ifScope:scopeStamp(data.scope)});M('kc-source')}:null,requestEdit:n=>{MD(null);MB(false);EDIT(n.content||'');openIntent('edit')},canEdit:cap.manualEdit===true&&refsOf(note).length>0}):view==='graph'?(graph?h(Fragment,null,graph.wikiPages===0&&h('aside',{className:'fm-structure-notice','aria-label':'图谱说明'},h(Icon,{name:'nodes',size:18}),h('div',null,h('strong',null,'当前范围还没有知识页'),h('p',null,'图谱可先显示库索引、维护记录或已授权的原文节点。它们不代表已生成知识；内置示例也不属于你的库。')),h(B,{onClick:()=>loadView('documents')},'去文档页')),h(GraphFrame,{...graph,allowExport:cap.kcParity===true&&graph.snapshotId===vault?.snapshotId&&(!graph.includeRaw||cap.kcRawConsent===true),canRaw:cap.kcRawConsent===true,onRaw:on=>loadView('graph',on)})):!busy&&!error&&h(Empty,{icon:'nodes',title:'尚未载入关系图',detail:'可重新打开图谱查看当前授权范围内的节点。'})):h(Documents,{key:scopeSnapshot.current+'|'+docPageKey+(jumpRaw?'|raw':''),initialRaw:jumpRaw,docs,inventory:expectedSessionId===null?inventory:null,pending,searchBar:searchelt,selected:docsChoice,select,details,setDetails:DD,locate,importFiles:openFiles,importFolder:canImport&&cap.kcDirectory===true&&vault?.kcCanonical===true&&data.selectionMode!=='documents'?()=>openIntent('kc-intake-folder'):null,compile:()=>panelAvailable?openKbTask('compile'):openIntent('compile'),busy:!!busy,formats:available.join('、'),canImport,canCompile:(canCompile||panelAvailable)&&vault.kcBound!==true,canStage:panelAvailable,nativeSourceTools:cap.nativeSourceTools===true,addVersion,impact:inspectImpact,canImpact:cap.impact===true,lifecycle:cap.documentLifecycle===true,startAction:beginDocumentAction,canArtifact,onArtifact:openArtifact,rawPanel:cap.kcParity===true&&vault?.kcCanonical===true&&data?.selectionMode!=='documents'&&cap.rawRead===true?h(KcRawDocuments,{key:scopeSnapshot.current+'|'+vault.snapshotId+'|'+(boundBatch?.rows?.length||0),data,onRegister:registerRaw,registering:!!busy,onSource:r=>{KS({rawPath:r.path,sha256:r.sha256,snapshotId:vault.snapshotId,ifScope:scopeStamp(data.scope)});M('kc-source')}}):null})),
      modal==='legacy-library'&&expectedSessionId===null&&projects&&cap.profileLibraries===true&&h(LegacyLibraryImport,{key:scopeSnapshot.current,data,projects,onClose:()=>M(''),onDone:()=>{M('');V('overview');reload()}}),
      (modal==='kc-intake-folder'||modal==='kc-intake-library')&&data&&h(LibraryIntake,{key:scopeSnapshot.current+'|'+(vault?.snapshotId||'')+modal,data,folder:modal==='kc-intake-folder',onClose:()=>M(''),onFolder:d=>{M('');DR(d);openReview(d.draftId,'kc-native')},onLibrary:r=>{M('');if(r.scopeCurrent===false){heldAfterCommit.current=true;ST('新库已保存；当前授权已改变，请刷新核对。')}else{acceptState(r);V('documents');ST('知识库已添加。')}}}),
      modal==='document-artifact'&&canArtifact&&artifactTarget&&artifactTarget.body.expectedSnapshotId===vault?.snapshotId&&h(DocumentArtifactDialog,{key:JSON.stringify(artifactTarget.body),target:artifactTarget,canPrepare:canApprove,onClose:()=>{AT(null);M('')},onDraft:d=>{AT(null);DR(d);M('');openReview(d.draftId,'kc-native')},onRecheck:()=>{generation.current=null},onLost:e=>{AT(null);M('');if(scopeError(e))fail(e);else{generation.current=null;ER(e.message)}}}),
      modal==='kc-source'&&kcSource&&data&&vault?.snapshotId===kcSource.snapshotId&&(!kcSource.ifScope||JSON.stringify(kcSource.ifScope)===JSON.stringify(scopeStamp(data.scope)))&&h(KcSourceDialog,{key:JSON.stringify(kcSource),selection:kcSource,data,pdfT,onClose:()=>{KS(null);M('')}}),
      modal==='distill-history'&&taskReady&&taskCap.nativeHistoryDistill===true&&taskCap.distill===true&&h(DistillHistory,{key:taskKey,data:taskData,onClose:()=>M(''),onDraft:d=>{RS(d.draftId);M('private-distill');ST('已建立本会话的私人选段草稿，尚未发布。')}}),
      modal==='private-distill'&&taskReady&&h(PrivateTaskDrafts,{key:taskKey,pdfT,sessionId:taskId,initialId:resumeId,getCurrent:()=>taskReady&&nativePanel?.sessionId===taskId,onClose:()=>{RS(null);M('');generation.current=null}}),
      modal==='kc-share-copy'&&cap.kcShareCopy===true&&data&&h(KcShareCopy,{key:scopeSnapshot.current+'|'+vault?.snapshotId,data,onClose:()=>M('')}),
      modal==='kc-wikiskill'&&cap.kcWikiSkill===true&&data&&h(KcWikiSkill,{key:scopeSnapshot.current+'|'+vault?.snapshotId,data,onClose:()=>M(''),onDraft:d=>{DR(d);M('');openReview(d.draftId,'kc-native')}}),
      modal==='kc-federation'&&cap.kcFederation===true&&data&&h(KcFederation,{key:scopeSnapshot.current+'|'+vault?.snapshotId,data,onClose:()=>M('')}),
      modal==='kc-original'&&cap.kcParity===true&&data&&h(KcOriginalDialog,{key:scopeSnapshot.current+'|'+vault?.snapshotId,data,onClose:()=>M(''),onDraft:d=>{DR(d);M('');openReview(d.draftId,'kc-native')},onRecheck:()=>{generation.current=null}}),
      modal==='external'&&external&&externalIntent.current===external.fingerprint&&h(ExternalGrant,{key:external.fingerprint,target:external,close:closeExternal}),
      modal==='create'&&h(Dialog,{title:'新建知识库',onClose:()=>{if(!busy)M('')}},h('form',{onSubmit:e=>{e.preventDefault();create()}},h('label',{className:'kb-field'},'知识库名称',h('input',{value:name,onChange:e=>NAME(e.target.value),maxLength:80,required:true,autoFocus:true,placeholder:'例如：产品验证手册'})),tmplSelect,h('p',{className:'kb-muted'},'默认保存在 PAIR 个人数据目录，由本机用户管理。原件不进入代码仓库。'),h(B,{tone:'primary',type:'submit',disabled:!!busy||!name.trim()},'创建'))),
      modal==='import'&&h(Dialog,{title:'导入本机资料',onClose:()=>{if(!busy){M('');PF([])}}},h('p',null,revisionTarget?'将此原件登记为「'+revisionTarget.title+'」的新版本。旧版本仍然保留。':'仅将这些文件保存到「'+(vault?.label||'当前库')+'」。不会立刻发送给模型。'),h('p',{className:'kb-muted'},'登记不可变原件，同时准备本机提取缓存。缓存失败不会删除原件，也不代表 Agent 无法使用其他获授权工具。'),vault?.kcBound===true&&h('p',{className:'kb-source'},'此库已绑定本机目录。每份原件先建立候选，单独批准后才登记到同目录并更新版本。多个文件将逐份呈现审阅，不会自动发布。'),h('ul',{className:'kb-list'},...pickedFiles.map((f,i)=>h('li',{key:i},txt(f.name,220),' · ',Math.ceil(f.size/1024),' KB'))),h(B,{tone:'primary',disabled:!!busy,onClick:upload},'导入这 '+pickedFiles.length+' 份原件')),
      modal==='compile'&&h(Dialog,{title:'交给当前 Agent 编译',onClose:()=>{if(!busy)M('')}},h('p',null,'允许当前 Agent 使用以下原件版本，按选定模板写入草稿；未经批准不会发布。'),cap.nativeSourceTools===true?h(Fragment,null,h('p',null,'由 Agent 选择 KC 提取助手、已有缓存、适合的原生 Office/PDF 工具或视觉查看；不会强制使用缓存。'),h('p',{className:'kb-muted'},'Agent 按需打开原件时，会创建普通 PAIR 会话附件；原件、提取文字或图片可能进入当前已选模型的上下文。只授权以下版本，不改变模型。撤销会阻止新的读取，但不会召回已交付的会话附件或模型内容。')):h('p',{className:'kb-muted'},'当前连接未确认原生原件工具，只有此任务已提供的提取工具可用。'),h('ul',{className:'kb-list'},...selectedVersions(docs,docsChoice).map(ref=>h('li',{key:JSON.stringify([ref.docId,ref.versionId])},txt(docs.find(d=>d.docId===ref.docId)?.title),' · ',ref.versionId))),h('p',{className:'kb-muted'},'本库模板：',txt(templates.find(v=>(v.id||v.templateId)===vaultTemplate)?.label)||(vaultTemplate==='product-v1'?'产品知识':'通用知识')),h(B,{tone:'primary',disabled:!!busy||!canCompile||!familySelectedEligible(docs,selectedVersions(docs,docsChoice),cap.nativeSourceTools===true),onClick:submitDraft},'生成待审草稿'),!canCompile&&h('p',{className:'kb-warning'},'当前没有可使用的 Agent。')),
      modal==='resume'&&h(Dialog,{title:'恢复待审草稿',onClose:()=>{if(restoredForPreview()&&busy==='正在载入草稿差异…'){cancelRead();RS(null)}else if(!busy){ER('');M('');RS(null)}}},h('p',null,'这份草稿来自之前的工作。恢复后只在当前授权范围内打开审阅，不会重新授权旧 Agent，也不会自动发布。'),restoredForPreview()&&h('p',{className:'kb-muted'},'已恢复这份草稿。重试只读取现有差异，不会再次恢复。'),error&&h('p',{role:'alert',className:'kb-warning'},error),busy&&h('p',{role:'status'},busy),h(B,{tone:'primary',onClick:resume,disabled:!!busy||!resumeId},restoredForPreview()?'重试读取差异':'恢复并查看差异'),restoredForPreview()&&h(B,{onClick:()=>{if(busy==='正在载入草稿差异…')cancelRead();else if(!busy){ER('');M('')}RS(null)}},busy?'取消本次读取':'返回知识库')),
      modal==='review'&&cap.nativeMessageDistill===true&&draft?.mode==='distill'&&!preview&&!busy&&error&&h(Dialog,{title:'会话选段草稿暂不可审阅',onClose:()=>{ER('');M('')}},h('p',null,error),h('p',null,'若本次会话的原选段授权已结束，不能重新读取旧选段。此候选仍为私有草稿，不会发布。你可以保留它或明确拒绝；拒绝并不表示已擦除所有私有草稿材料。'),h('footer',{className:'kb-actions'},h(B,{onClick:()=>{ER('');M('')}},'返回知识库'),h(B,{onClick:()=>openReview(draft.draftId,'distill')},'重试读取差异'),canReject&&h(B,{onClick:()=>M('reject-retired-distill')},'拒绝这份私有草稿'))),
      modal==='revise'&&revisionRequest&&h(Dialog,{title:'要求 Agent 修改',onClose:()=>{if(!busy){REVISION(null);M('review')}}},h('p',null,'确认后，这份旧草稿会被退回，不能再批准。Agent 会从已发布版本出发，用同一批资料和你的意见生成新草稿。新稿仍需你审阅，不会自动发布。'),h('label',{className:'kb-field'},'希望调整什么？',h('textarea',{value:revisionRequest.feedback,disabled:!!busy,maxLength:2000,rows:3,autoFocus:true,placeholder:'例如：分别列出两个版本的参数，并补上各自的出处。',onChange:e=>REVISION({...revisionRequest,feedback:e.target.value})})),h('footer',{className:'kb-actions'},h(B,{disabled:!!busy,onClick:()=>{REVISION(null);M('review')}},'暂不退回'),h(B,{tone:'primary',disabled:!!busy||!revisionRequest.feedback.trim(),onClick:reviseCandidate},'退回旧稿并生成新稿'))),
      modal==='reject-retired-distill'&&draft?.mode==='distill'&&h(Dialog,{title:'确认拒绝会话选段草稿',onClose:()=>{if(!busy)M('review')}},h('p',null,'此操作只拒绝候选，不发布知识，也不读取旧选段。'),error&&h('p',{role:'alert'},error),h(B,{tone:'primary',disabled:!!busy||!canReject,onClick:()=>decide('reject')},'确认拒绝草稿')),
      modal==='review'&&!(cap.nativeMessageDistill===true&&draft?.mode==='distill'&&!preview&&!busy&&error)&&h(Review,{preview,docs,currentTemplate:vault?.template,error,canApprove,canReject,onRevise:reviewedCandidate?.mode==='compile'&&arr(reviewedCandidate?.selectedEvidence).length&&canCompile&&canReject&&vault?.kcBound!==true&&preview?.reviewDigest?beginRevision:null,onClose:()=>{if(!preview&&busy==='正在载入草稿差异…'){cancelRead()}else if(!busy){ER('');M('')}},approve:proof=>decide('approve',proof),reject:()=>decide('reject'),refresh:()=>openReview(draft?.draftId),busy:!!busy,locate,artifactSnapshot:vault?.snapshotId,onArtifactLost:e=>{PR(null);M('');if(scopeError(e))fail(e);else{generation.current=null;ER(e.message)}},readArtifactPage:(field,expectedSha256,offset,s)=>request('kc/document-artifact/draft-page',{...consentSnapshot(data),expectedSnapshotId:preview?.baseSnapshotId,docId:preview?.kcOperation?.documentArtifact?.docId,versionId:preview?.kcOperation?.documentArtifact?.versionId,expectedSourceSha256:preview?.kcOperation?.documentArtifact?.sourceSha256,draftId:preview?.draftId,expectedReviewDigest:preview?.reviewDigest,field,expectedSha256,offset,maxBytes:65536},s),readPattern:(field,offset,digest,s)=>request('kc/pattern/result',{...consentSnapshot(data),expectedSnapshotId:vault?.snapshotId,draftId:preview?.draftId,field,offset,maxBytes:65536,expectedWorkflowReviewDigest:digest},s)}),
      modal==='history'&&h(Dialog,{title:'版本记录',onClose:()=>{if(!busy)M('')}},history.length?h('ul',{className:'kb-list'},...history.map((s,i)=>h('li',{key:JSON.stringify([s.generation??i,s.snapshotId??null])},h('strong',null,'版本 '+String(s.generation??(i+1))),h('p',null,[date(s.updatedAt||s.createdAt||s.at),txt(s.reason||s.summary||({import:'导入原件','source-import':'导入原件','document-archive':'归档文档','document-restore':'恢复文档','distill-approve':'批准对话选段草稿','template-register':'注册模板版本','draft-approve':'批准 Wiki 草稿',approve:'批准 Wiki 草稿',restore:'恢复已审阅快照'})[s.event?.kind]||s.event?.kind)].filter(Boolean).join(' · ')),s.snapshotId&&h(B,{disabled:!!busy||!canRestore||s.snapshotId===vault?.snapshotId,onClick:()=>run('正在准备恢复预览…',v=>request('restore/prepare',guarded({snapshotId:s.snapshotId}),v),j=>{DR(j);M('');ST('已准备恢复草稿，请核对后批准。')})},'预览恢复')))):h('p',{className:'kb-muted'},'还没有已发布的版本记录。')),
      modal==='document-action'&&data&&cap.documentLifecycle===true&&documentAction&&h(ArchiveReview,{key:scopeSnapshot.current+':'+documentAction.id,data,docId:documentAction.id,action:documentAction.action,docName:documentAction.title,initial:documentAction.initial||null,close:()=>{DA(null);M('')},complete:completedDocumentAction}),
      modal==='resume-distill'&&data&&cap.distill===true&&resumeId&&h(Distill,{stamp:data,resumeId,cancel:()=>{RS(null);M('')},done:d=>{attachDistill(d);openReview(d.draftId,'distill')}}),
      modal==='templates'&&data&&cap.templateEdit===true&&h(Templates,{key:scopeSnapshot.current+':'+(templatePreview?.draftId||''),data,allowCompile:canCompile,initialReview:templatePreview,chosenVersions:selectedVersions(docs,docsChoice),onDraft:d=>{DR(d);M('');ST('迁移草稿已准备，核对差异并批准后才会应用。')},close:()=>M('')}),
      modal==='impact'&&h(Dialog,{title:'原件版本影响',onClose:()=>M('')},impact?h(Fragment,null,h('p',null,'所查版本 '+txt(impact.versionId)),h('p',{className:'kb-muted'},'当前原件版本 '+txt(impact.activeVersionId)+'。有新版本不等于原结论失效。'),impact.sourceIntegrity==='unavailable'&&h('p',{className:'kb-warning'},'原件当前不可核对，请先恢复资料。'),impact.needsReview===true&&h('p',{className:'kb-muted'},'建议复核受影响页面；不会自动撤销结论。'),h('h3',null,'引用此版本的已发布页面'),impact.notes.length?h('ul',{className:'kb-list'},...impact.notes.slice(0,128).map((n,i)=>h('li',{key:i},h(B,{onClick:()=>{M('');openNote(n.path)}},txt(n.title)||labelPath(n.path))))):h('p',null,'当前范围内没有引用此版本的已发布页。')):h('p',{role:'status'},busy?'正在核对…':'未读到版本影响。')),
      modal==='edit'&&h(Dialog,{title:'提出 Wiki 修订',onClose:()=>{if(!busy)M('')}},h('p',{className:'kb-muted'},'只修改正文；原始证据、来源与版本由服务保留。修订需要重新审阅，不沿用旧的人工确认。'),error&&h('p',{role:'alert',className:'kb-warning'},error),manualDraft&&!manualBlocked&&h('p',{className:'kb-muted'},'已创建私有草稿；重试会复用它，不会重复创建。'),h('label',{className:'kb-field'},'修改内容',h('textarea',{value:edit,disabled:!!busy,onChange:e=>EDIT(e.target.value),maxLength:160000,rows:10})),h(B,{tone:'primary',disabled:!!busy||manualBlocked||cap.manualEdit!==true||!edit.trim()||edit===(note.content||'')||!refsOf(note).length,onClick:()=>{const path=note.path,snapshot=vault?.snapshotId,body=edit,docVersions=Array.from(new Map(refsOf(note).map(r=>[JSON.stringify([r.docId,r.versionId]),{docId:r.docId,versionId:r.versionId}])).values()),guard=intent.current;
        run('正在准备人工修订草稿…',async s=>{let id=manualDraft;if(!id){const r=await startPrivate(()=>request('draft/manual/prepare',guarded({notePath:path,baseSnapshotId:snapshot,docVersions},guard),s),s,()=>MB(true));id=r.draftId;MD(id)}const a=await startPrivate(()=>request('draft/manual/submit',guarded({draftId:id,notePath:path,baseSnapshotId:snapshot,body},guard),s),s,()=>MB(true));if(a.draftId!==id){MB(true);throw issue('DRAFT_BEGIN_UNKNOWN')}return {draftId:id,mode:'manual'}},j=>{DR(j);M('');ST('修订草稿已建立，请核对差异。')})}},'生成待审修订')),
      ev&&h(Dialog,{title:'查阅原文',onClose:()=>EV(null)},h(Locate,{ev,onScopeLost:fail,pdfT}))),
      panelLease.key&&nativePanel.expanded&&!taskReady&&h('aside',{className:'fm-agent-rail','aria-label':'知识库任务状态'},h('p',{role:panelLease.error?'alert':'status'},panelLease.error||'正在核对任务范围…'),panelLease.error&&h(B,{onClick:panelLease.retry},'重新核对任务'),h(B,{onClick:nativePanel.collapse},'收起任务')),
      panelShown&&h('aside',{className:'fm-agent-rail','aria-label':'知识库中的 PAIR 对话'},h('div',{className:'fm-agent-head'},h('strong',null,'PAIR Agent'),h('div',{className:'kb-actions'},h(B,{onClick:()=>{try{Promise.resolve(nativePanel.openInMain()).catch(fail)}catch(e){fail(e)}}},'在主窗口打开'),h(B,{icon:'close',onClick:()=>nativePanel.collapse(),'aria-label':'收起知识库对话'},'收起'))),nativePanel.render({data:taskData,articleRoot:managerRoot,articlePath:view==='wiki'?note?.path:null,children:h(KbTaskActions,{key:taskKey,target:taskTarget,data:taskData,active:taskReady,choose:k=>openKbTask(k,selectedForTask().length?selectedForTask():taskTarget.docVersions,taskTarget.notePath),busy:!!busy,canCompile:taskCanCompile,canDistill:taskData.selectionMode!=='documents'&&taskCap.nativeHistoryDistill===true&&taskCap.distill===true,templateLabel:metaTemplate,compile:submitTaskDraft,stageRead,selectDocs:()=>{nativePanel.collapse();loadView('documents')},distill:openForDistill,existing:startedTasks.current.get(taskKey),preparing:preparingManaged(startedTasks.current.get(taskKey)),review:()=>openReview(startedTasks.current.get(taskKey),'compile'),unknown:unknownTask===taskKey,readStaged:readStaged===taskKey,pageAsk:readerCurrent?{question:nativePanel.reader?.intent?.question,status:readStaged===taskKey?'ready':nativePanel.readerDraft,title:note?.path===taskTarget.notePath?note.title||note.frontmatter?.title:null}:null})})))
  }


  const marks={selected:['已选','choice','var(--kb-choice)'],retrieved:['检索到','found','var(--kb-found)'],read:['Agent 已读','read','var(--kb-read)'],cited:['实际引用','cite','var(--kc-cite)'],related:['相关未采用','rel','var(--kb-dim)']}
  const markOrder=['related','selected','retrieved','read','cited'], actionMarks=markOrder.slice(1)
  const notePathValid=p=>typeof p==='string'&&p.length<500&&p.startsWith('wiki/')&&p.endsWith('.md')&&!p.includes('\\')&&!p.includes('\u0000')&&p.split('/').every(t=>t&&t!=='.'&&t!=='..')
  function fingerprint(scope){return JSON.stringify([scope?.projectId,scope?.taskId,scope?.sessionId,scope?.turnId??'',scope?.grantGeneration,scope?.selectionEpoch,scope?.vaultId,scope?.snapshotId??null])}
  const contextGuard=snap=>({...consentSnapshot({scope:snap.scope,selectedVaultId:snap.scope.vaultId}),...(snap.scope.snapshotId?{expectedSnapshotId:snap.scope.snapshotId,ifScope:{...scopeStamp(snap.scope),turnId:snap.scope.turnId??null}}:{})})
  function normalizeAttachment(x,scope){
    if(!x||typeof scope?.turnId!=='string'||x.turnId!==scope.turnId||!usableNativeSession(x.answerMessageId)||!Number.isSafeInteger(x.answerSeq)||x.answerSeq<0||!Array.isArray(x.refs)||x.refs.length===0||x.refs.length>12)return null
    const keys=new Set(),refs=[]
    for(const v of x.refs){
      if(!isRef(v)||keys.has(anchorKey(v))||typeof v.displayName!=='string'||!v.displayName.trim()||v.displayName.length>256||typeof v.sourceSha256!=='string'||!/^[a-f0-9]{64}$/i.test(v.sourceSha256)||typeof v.locatorType!=='string'||v.locatorType.length>64||!['exact','file-level','partial'].includes(v.locatorQuality))return null
      keys.add(anchorKey(v));const l=v.locator
      const locator=Number.isSafeInteger(l)&&l>0?l:l&&typeof l==='object'&&!Array.isArray(l)?Object.fromEntries(['display','page','lineStart','lineEnd','slide','paragraph','table','row','column','sheet','cell'].flatMap(k=>typeof l[k]==='string'&&l[k].length<=256||Number.isSafeInteger(l[k])?[[k,l[k]]]:[])):{}
      refs.push({...normalRef(v),displayName:v.displayName,sourceSha256:v.sourceSha256.toLowerCase(),locatorType:v.locatorType,locatorQuality:v.locatorQuality,locator})
    }
    return {turnId:x.turnId,answerMessageId:x.answerMessageId,answerSeq:x.answerSeq,refs}
  }
  function normalizeContext(raw,sessionId,stamp){
    const snapshotId=usableNativeSession(raw?.snapshotId)?raw.snapshotId:null,scope=raw?.scope&&{...raw.scope,vaultId:raw.scope.vaultId||raw.selectedVaultId,snapshotId}
    if(!scopeStamp(scope)||typeof scope.vaultId!=='string'||!scope.vaultId||raw.scope.snapshotId!=null&&raw.scope.snapshotId!==snapshotId||stamp&&(stamp.selectedVaultId!==scope.vaultId||stamp.snapshotId!=null&&stamp.snapshotId!==snapshotId||stamp.scope?.turnId!=null&&stamp.scope.turnId!==scope.turnId||JSON.stringify(scopeStamp(stamp.scope))!==JSON.stringify(scopeStamp(scope)))||scope.sessionId!==sessionId||!Number.isSafeInteger(raw.sequence)||raw.sequence<0)return null
    const ids=new Set(),nodes=[]
    for(const n of arr(raw.nodes).slice(0,40)){
      if(typeof n?.id!=='string'||!n.id||n.id.length>256||ids.has(n.id)||typeof n.label!=='string'||!Object.hasOwn(marks,n.mark))continue
      const activity=[...new Set(arr(n.activity).filter(m=>actionMarks.includes(m)))];const displayMark=Object.hasOwn(marks,n.displayMark)&&(n.displayMark==='related'||activity.includes(n.displayMark))?n.displayMark:n.mark==='read'?'related':n.mark
      // Old service replies do not imply a successful full/partial read.
      nodes.push({id:n.id,label:txt(n.label,160),kind:txt(n.kind,32),mark:displayMark,activity:activity.length?activity:displayMark==='related'?[]:[displayMark],...(isRef(n.ref)?{ref:normalRef(n.ref)}:{}),...(notePathValid(n.notePath)?{notePath:n.notePath}:{}),...(n.displayName?{displayName:txt(n.displayName,180)}:{}),...(n.versionLabel?{versionLabel:txt(n.versionLabel,100)}:{})});ids.add(n.id)
    }
    const edges=arr(raw.edges).filter(e=>ids.has(e.from)&&ids.has(e.to)&&typeof e.relation==='string').slice(0,120).map(e=>({from:e.from,to:e.to,relation:txt(e.relation,32)}))
    let last=-1;const events=[]
    for(const e of arr(raw.replay?.events).slice(0,128)){if(!Number.isSafeInteger(e?.sequence)||e.sequence<=last||e.sequence>raw.sequence||!ids.has(e.nodeId)||!actionMarks.includes(e.mark))continue;last=e.sequence;events.push({sequence:e.sequence,nodeId:e.nodeId,mark:e.mark})}
    const counts=Object.fromEntries(actionMarks.map(m=>[m,nodes.filter(n=>n.activity.includes(m)).length]))
    for(const m of actionMarks)if(Number.isSafeInteger(raw.counts?.[m])&&raw.counts[m]>=0&&raw.counts[m]<=128)counts[m]=raw.counts[m]
    return {scope,sequence:raw.sequence,nodes,edges,counts,replay:{events,truncated:raw.replay?.truncated===true||arr(raw.replay?.events).length>128},citationAttachment:normalizeAttachment(raw.citationAttachment,scope),truncated:raw.truncated===true||arr(raw.nodes).length>40,vaultLabel:txt(raw.vaultLabel||stamp?.vaultLabel,180),selectedDocumentCount:Number.isSafeInteger(raw.selectedDocumentCount)?raw.selectedDocumentCount:Number.isSafeInteger(stamp?.selectedDocumentCount)?stamp.selectedDocumentCount:null}
  }
  const nodeVersion=n=>n.versionLabel||n.ref?.versionId&&('版本 '+(n.ref.versionId.length>14?n.ref.versionId.slice(0,12)+'…':n.ref.versionId))||''
  const markChip=n=>h('span',{className:'kb-context-mark',style:{'--state':marks[n.mark][2]}},h('i',{'aria-hidden':true}),marks[n.mark][0])
  const refIn=(a,r)=>a?.refs?.find(x=>anchorKey(x)===anchorKey(r))
  const relationLabel=r=>({SOURCE_FOR:'原文来源',WIKI_LINK:'Wiki 链接',LINKS_TO:'Wiki 链接',MENTIONS:'提及',RELATED_TO:'关联'})[r]||txt(r,32)
  function groupContextNodes(nodes,edges){
    const groups=new Map(),mapping=new Map()
    for(const n of nodes){const k=isRef(n.ref)?JSON.stringify([n.ref.docId,n.ref.versionId]):'node:'+n.id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(n)}
    const result=[...groups.values()].map(members=>{const best=[...members].sort((a,b)=>markOrder.indexOf(b.mark)-markOrder.indexOf(a.mark))[0]
      for(const m of members)mapping.set(m.id,best.id)
      return {...best,activity:[...new Set(members.flatMap(m=>m.activity))],members}})
    const seen=new Set(),links=[]
    for(const e of edges){const from=mapping.get(e.from),to=mapping.get(e.to),key=JSON.stringify([from,to,e.relation]);if(!from||!to||from===to||seen.has(key))continue;seen.add(key);links.push({...e,from,to})}
    return {nodes:result,edges:links}
  }
  function MiniGraph({nodes,edges,pick,selectedId,compact=false}){
    const [zoom,Z]=useState(1),[offset,OFF]=useState([0,0]),drag=useRef(null)
    if(!nodes.length)return null
    const ordered=[...nodes].sort((a,b)=>markOrder.indexOf(b.mark)-markOrder.indexOf(a.mark))
    // Compact overview chooses representative actual receipt nodes. Full graph uses
    // a deterministic grid of the already bounded authorized graph, not a global graph.
    const show=compact?ordered.slice(0,7):ordered,cols=compact?3:show.length<=4?2:show.length<=12?3:4,rows=Math.ceil(show.length/cols)
    const w=420,stepX=w/cols,stepY=compact?70:85,ht=Math.max(compact?150:235,rows*stepY+25),points=new Map()
    const wikiNodes=show.filter(n=>!isRef(n.ref)),docNodes=show.filter(n=>isRef(n.ref))
    if(compact&&wikiNodes.length&&docNodes.length&&wikiNodes.length<=3&&docNodes.length<=4){
      for(const [list,y] of [[wikiNodes,26],[docNodes,102]])list.forEach((n,i)=>points.set(n.id,[(i+.5)*w/list.length,y]))
    }else show.forEach((n,i)=>{const bottom=Math.floor(i/cols)===rows-1,cellCount=bottom?show.length-(rows-1)*cols:cols;points.set(n.id,[(i%cols+.5)*w/cellCount,Math.floor(i/cols)*stepY+Math.max(26,(ht-rows*stepY)/2+14)])})
    const shownEdges=edges.filter(e=>points.has(e.from)&&points.has(e.to))
    const labels=txt=>Array.from(txt).length>14?Array.from(txt).slice(0,13).join('')+'…':txt
    const reset=()=>{Z(1);OFF([0,0])}, svg=h('svg',{className:'kb-miniGraph kb-family-miniGraph',viewBox:'0 0 '+w+' '+ht,role:'img','aria-label':'当前授权节点关系图；下方列表可用键盘查阅',onPointerDown:compact?undefined:e=>{if(e.target.closest?.('[data-kb-node]'))return;drag.current={x:e.clientX,y:e.clientY,offset};e.currentTarget.setPointerCapture?.(e.pointerId)},onPointerMove:compact?undefined:e=>{if(!drag.current)return;const g=drag.current,b=e.currentTarget.getBoundingClientRect();OFF([g.offset[0]+(e.clientX-g.x)*w/Math.max(1,b.width),g.offset[1]+(e.clientY-g.y)*ht/Math.max(1,b.height)])},onPointerUp:()=>{drag.current=null},onPointerCancel:()=>{drag.current=null}},
      h('g',{transform:'translate('+offset.join(' ')+') scale('+zoom+')'},...shownEdges.map((e,i)=>{const a=points.get(e.from),b=points.get(e.to);return h('line',{key:i,x1:a[0],y1:a[1],x2:b[0],y2:b[1],className:'kb-family-edge'+(e.from===selectedId||e.to===selectedId?' active':'')},h('title',null,relationLabel(e.relation)))}),
        ...show.map(n=>{const [x,y]=points.get(n.id),active=n.id===selectedId;return h('g',{key:n.id,'data-kb-node':n.id,onClick:()=>pick(n),role:'button',tabIndex:0,'aria-label':'图节点：'+n.label+' · '+nodeVersion(n)+' · '+marks[n.mark][0],onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(n)}},className:'kb-family-node',style:{'--state':marks[n.mark][2]}},h('title',null,n.label+' '+nodeVersion(n)+' · '+marks[n.mark][0]),h('circle',{cx:x,cy:y,r:active?14:12,className:'ring'}),h('circle',{cx:x,cy:y,r:n.mark==='cited'?9:7,className:'dot'}),h('text',{x,y:y+26,textAnchor:'middle'},labels(n.label)),n.ref&&h('text',{className:'version',x,y:y+39,textAnchor:'middle'},labels(nodeVersion(n))))})))
    return h('section',{className:'kb-family-graph'},h('div',{className:'kb-family-graph-tools'},h('span',null,show.length===nodes.length?nodes.length+' 个可见节点':show.length+' / '+nodes.length+' 个重点节点'),!compact&&h('div',{className:'kb-family-zoom'},h(B,{'aria-label':'缩小图谱',onClick:()=>Z(z=>Math.max(.65,z-.2))},'−'),h(B,{'aria-label':'放大图谱',onClick:()=>Z(z=>Math.min(2.2,z+.2))},'+'),h(B,{'aria-label':'重置图谱位置',onClick:reset},'重置'))),svg,
      h('div',{className:'kb-family-legend','aria-label':'知识状态图例'},...markOrder.map(m=>h('span',{key:m,style:{'--state':marks[m][2]}},h('i',null),marks[m][0]))))
  }
  function ContextBody({useTabInfo,mounted,sessionId,sessionStore,hub,presentation,pdfT}){
    const info=useTabInfo(), active=useSyncExternalStore(mounted.subscribe,mounted.getSnapshot,mounted.getSnapshot), current=useSyncExternalStore(sessionStore.subscribe,sessionStore.getSnapshot,sessionStore.getSnapshot)
    const visible=useVisibility(), tab=info.tab, show=visible&&tab.visible&&(info.sidebar.expanded||info.panel.isFloating)&&active===sessionId&&current?.key===sessionId&&!tab.signal.aborted
    return show?h(ContextScope,{key:[sessionId,tab.id].join('/'),sessionId,tabSignal:tab.signal,hub,presentation,pdfT,fullscreen:info.sidebar.fullscreen===true}):null
  }
  function ContextScope({sessionId,tabSignal,hub,presentation,fullscreen,pdfT}){
    const cache=useSyncExternalStore(hub.cache.subscribe,hub.cache.getSnapshot,hub.cache.getSnapshot),focusIntent=useSyncExternalStore(hub.focus.subscribe,hub.focus.getSnapshot,hub.focus.getSnapshot)
    const [hops,HOP]=useState(1),[badOwn,BAD]=useState(''),[ev,EV]=useState(null),[chosen,CHOOSE]=useState(null),[nodeNote,SETNOTE]=useState(null),[tab,TAB]=useState('evidence'),[held,HELD]=useState(null),[cursor,CURSOR]=useState(null),[playing,PLAY]=useState(false),[loading,LOAD]=useState(false),[unused,UNUSED]=useState(false)
    const gate=useGate(),body=useRef(null),observation=useRef(null),scopeData=cache.stamp?.scope?.sessionId===sessionId?cache.stamp:null,enabled=cache.enabled===true,loaded=cache.loaded,bad=badOwn||cache.error
    const snap=cache.snap?.scope.sessionId===sessionId?cache.snap:null,currentSnap=()=>{const c=hub.cache.getSnapshot();return c.snap?.scope.sessionId===sessionId?c.snap:null}
    const scopeKey=snap?fingerprint(snap.scope):''
    const resetDetail=()=>{gate.invalidate();EV(null);CHOOSE(null);SETNOTE(null);LOAD(false);BAD('')}
    // A new receipt in this *same* scope is not a new navigation. Keep the exact
    // source, its DOM/focus and manual position. Authority change always clears.
    useLayoutEffect(()=>{resetDetail();HELD(null);CURSOR(null);PLAY(false);UNUSED(false);TAB('evidence')},[scopeKey,gate])
    useEffect(()=>{if(tabSignal.aborted)return;const off=hub.observe(hops);observation.current=off;const abort=()=>{off();observation.current=null;gate.invalidate();EV(null);CHOOSE(null);SETNOTE(null);PLAY(false)};tabSignal.addEventListener('abort',abort,{once:true});return()=>{tabSignal.removeEventListener('abort',abort);off();observation.current=null}},[sessionId,tabSignal,hub,gate])
    useEffect(()=>{observation.current?.setHops?.(hops)},[hops])
    const lose=()=>{resetDetail();HELD(null);CURSOR(null);PLAY(false);hub.publicApi.invalidate()}
    const matches=s=>{const live=currentSnap();return live&&fingerprint(live.scope)===fingerprint(s.scope)}
    const fail=e=>{EV(null);if(scopeError(e)||e.code==='PUBLISHED_VIEW_CHANGED'){lose();return}BAD(e.message)}
    const hold=()=>{PLAY(false);HELD(snap?.sequence??null)}
    function navigate(next){resetDetail();TAB(next);if(body.current)body.current.scrollTop=0}
    function locateRef(r,n,exactSha){
      const marker=currentSnap();if(!marker||!isRef(r))return
      hold();resetDetail();CHOOSE(n||{id:anchorKey(r),label:r.displayName||'原文',kind:'document',mark:exactSha?'cited':'selected',ref:normalRef(r)});TAB('evidence');LOAD(true)
      const guard=contextGuard(marker)
      gate.run(s=>request('evidence/resolve',{...normalRef(r),...guard},s),j=>{if(!matches(marker)||anchorKey(j)!==anchorKey(r))return;if(exactSha&&j.sourceSha256?.toLowerCase()!==exactSha){BAD('原文版本与附用的依据不一致。请重新核对。');return}EV({...j,readGuard:guard})},fail,()=>LOAD(false))
    }
    function pick(n,open=false){
      const marker=currentSnap();if(!marker||!marker.nodes.some(x=>x.id===n.id)&&!(open&&chosen?.id===n.id))return
      if(tab==='graph'&&!open){hold();resetDetail();CHOOSE(n);return}
      if(isRef(n.ref)){const attached=refIn(marker.citationAttachment,n.ref);locateRef(n.ref,n,attached?.sourceSha256);return}
      hold();resetDetail();CHOOSE(n);TAB(n.kind==='wiki'?'wiki':'graph')
      if(n.kind!=='wiki'||!notePathValid(n.notePath))return
      LOAD(true);gate.run(s=>wiki('kc_read_note',{path:n.notePath},s,contextGuard(marker)),j=>{if(matches(marker)&&j.path===n.notePath)SETNOTE(j)},fail,()=>LOAD(false))
    }
    // Explicit answer click opens the same authorized inline inspector, not a
    // second global reader. The intent is internal to the native slot bundle.
    useEffect(()=>{if(!focusIntent||!snap||focusIntent.key!==fingerprint(snap.scope))return;const r=refIn(snap.citationAttachment,focusIntent.ref);if(r&&r.sourceSha256===focusIntent.ref.sourceSha256){hub.consumeFocus(focusIntent);locateRef(r,snap.nodes.find(n=>isRef(n.ref)&&anchorKey(n.ref)===anchorKey(r)),r.sourceSha256)}},[focusIntent,scopeKey])
    const eventList=snap?.replay.events||[], replaying=cursor!==null,liveCounts=snap?.counts||{selected:0,retrieved:0,read:0,cited:0}
    let nodes=snap?.nodes||[],edges=snap?.edges||[],counts=liveCounts
    if(replaying){const upto=new Map();for(const e of eventList){if(e.sequence>cursor)break;if(!upto.has(e.nodeId))upto.set(e.nodeId,new Set());upto.get(e.nodeId).add(e.mark)}
      nodes=nodes.map(n=>{const activity=[...(upto.get(n.id)||[])];return {...n,activity,mark:markOrder.filter(m=>activity.includes(m)).at(-1)||'related'}});counts=Object.fromEntries(actionMarks.map(m=>[m,nodes.filter(n=>n.activity.includes(m)).length]))}
    const grouped=groupContextNodes(nodes,edges),graphNodes=grouped.nodes,graphEdges=grouped.edges
    const live=held===null&&!replaying,newLeads=held!==null&&snap&&snap.sequence>held
    const latest=()=>{PLAY(false);CURSOR(null);HELD(null);navigate('evidence')}
    const step=delta=>{if(!eventList.length)return;resetDetail();TAB('graph');HELD(snap.sequence);PLAY(false);let pos=cursor===null?eventList.length-1:eventList.findIndex(x=>x.sequence===cursor);pos=Math.max(0,Math.min(eventList.length-1,pos+delta));CURSOR(eventList[pos].sequence)}
    const runReplay=()=>{if(!eventList.length)return;if(playing){PLAY(false);return}resetDetail();TAB('graph');HELD(snap.sequence);if(cursor===null||cursor===eventList.at(-1).sequence)CURSOR(eventList[0].sequence);PLAY(true)}
    useEffect(()=>{if(!playing||!eventList.length||cursor===null)return;const pos=eventList.findIndex(e=>e.sequence===cursor);if(pos<0||pos===eventList.length-1){PLAY(false);return}const tm=setTimeout(()=>CURSOR(eventList[pos+1].sequence),1400);return()=>clearTimeout(tm)},[playing,cursor,eventList.length,scopeKey])
    const nodeList=all=>h('ul',{className:'kb-nodeList kb-family-node-list'},...all.map(n=>h('li',{key:n.id},h('button',{type:'button',onClick:()=>pick(n),'aria-pressed':chosen?.id===n.id},h('span',null,h('strong',null,n.label),nodeVersion(n)&&h('small',{title:n.ref?.versionId},nodeVersion(n))),markChip(n)))))
    const graph=(compact=false)=>h(Fragment,null,h('div',{className:'kb-family-section'},h('strong',null,compact?'本轮关系图':'当前授权关系图'),h('div',{className:'kb-family-graph-controls'},h('div',{className:'kb-toggle'},...[1,2].map(k=>h('button',{key:k,type:'button','aria-pressed':hops===k,onClick:()=>HOP(k)},k+' 跳'))),compact&&h(B,{onClick:()=>navigate('graph')},'展开图谱'))),h(MiniGraph,{nodes:graphNodes,edges:graphEdges,pick,selectedId:graphNodes.find(n=>n.members.some(x=>x.id===chosen?.id))?.id,compact}),snap.truncated&&h('p',{className:'kb-muted'},'已限制显示数量。'),h('p',{className:'kb-context-note'},replaying?'关系图取自当前已授权快照；回放仅标记实际工具回执。':'连线表示已记录的 Wiki 或来源关系，不代表工程结论已验证。'))
    const attachment=!replaying?snap?.citationAttachment:null,readUnused=nodes.filter(n=>n.activity.includes('read')&&!n.activity.includes('cited'))
    const cards=attachment?h('section',{className:'kb-family-cites','aria-label':'本答复实际引用'},h('div',{className:'kb-family-section'},h('strong',null,'本答复实际引用'),h('small',null,attachment.refs.length+' 份定位依据')),...attachment.refs.map((r,i)=>h('button',{key:anchorKey(r),type:'button',className:'kb-family-cite-card',onClick:()=>locateRef(r,nodes.find(n=>isRef(n.ref)&&anchorKey(n.ref)===anchorKey(r)),r.sourceSha256)},h('span',{className:'kb-family-cite-num'},i+1),h('span',{className:'kb-grow'},h('strong',null,r.displayName),h('small',{title:r.versionId},nodeVersion({ref:r,...nodes.find(n=>isRef(n.ref)&&anchorKey(n.ref)===anchorKey(r))})+' · '+(r.locator.display||locatorText(r)))),h('span',{className:'kb-family-source-cta'},'查看原文',h(Icon,{name:'arrow',size:12})))))
      :h('p',{className:'kb-context-note'},'当前尚无已附用的最终答复依据。检索和阅读记录不等于最终引用。')
    const sourceDetail=(ev||loading||chosen?.ref)&&h('section',{className:'kb-family-reader'},h('div',{className:'kb-family-section'},h(B,{icon:'arrow',onClick:()=>navigate('evidence')},'返回本轮证据'),h('small',null,'人工查看不计入 Agent 已读')),!ev&&chosen?.label&&h('h3',null,chosen.label),
      chosen?.ref&&h('div',{className:'kb-family-versions'},...nodes.filter(n=>isRef(n.ref)&&n.ref.docId===chosen.ref.docId).filter((n,i,all)=>all.findIndex(x=>x.ref.versionId===n.ref.versionId)===i).map(n=>h('button',{key:n.ref.versionId,type:'button','aria-pressed':n.ref.versionId===chosen.ref.versionId,title:n.ref.versionId,onClick:()=>pick(n)},nodeVersion(n)))),
      loading&&h('p',{role:'status'},'正在核对原件版本…'),ev&&h(Locate,{ev,pdfT,sidebarScrollOwner:body,onScopeLost:e=>{lose();BAD(e.message)}}),
      chosen&&h('div',{className:'kb-family-section'},h(B,{onClick:()=>{const n=currentSnap()?.nodes.find(x=>x.id===chosen.id||isRef(x.ref)&&anchorKey(x.ref)===anchorKey(chosen.ref));resetDetail();TAB('graph');if(n)CHOOSE(n)}},'在图谱中定位'),h('small',null,'仅查看当前任务获准版本')))
    const graphInspector=chosen&&h('section',{className:'kb-family-reader kb-family-node-inspector'},h('div',{className:'kb-family-section'},h('h3',null,chosen.label),markChip(chosen)),
      nodeVersion(chosen)&&h('p',{className:'kb-context-note',title:chosen.ref?.versionId},nodeVersion(chosen)),
      isRef(chosen.ref)?h(B,{icon:'file',tone:'primary',onClick:()=>pick(chosen,true)},'查看原文'):notePathValid(chosen.notePath)?h(B,{icon:'book',tone:'primary',onClick:()=>pick(chosen,true)},'阅读 Wiki'):null,
      h('div',{className:'kb-family-section'},h('strong',null,'当前关联'),h('small',null,'仅显示授权节点')),
      ...(chosen.members||[]).filter(n=>isRef(n.ref)).length>1?[h('div',{className:'kb-family-versions',key:'anchor-list'},...chosen.members.map(n=>h('button',{key:n.id,type:'button',title:n.ref.anchorId,onClick:()=>pick(n,true)},n.ref.anchorId==='file'?'原件文件':marks[n.mark][0]+' · '+txt(n.ref.anchorId,40))))]:[],
      ...graphEdges.filter(e=>e.from===chosen.id||e.to===chosen.id).map((e,i)=>{const next=graphNodes.find(n=>n.id===(e.from===chosen.id?e.to:e.from));return next&&h('button',{className:'kb-family-related',key:i,type:'button',onClick:()=>pick(next)},h('span',null,next.label,nodeVersion(next)&&h('small',null,nodeVersion(next))),h('small',null,relationLabel(e.relation))) }))
    const evidenceContent=sourceDetail||h(Fragment,null,cards,
      readUnused.length>0&&h('details',{className:'kb-family-unused',open:unused,onToggle:e=>{if(e.currentTarget.open!==unused)UNUSED(e.currentTarget.open)}},
        h('summary',null,'Agent 已读、未引用',h('small',null,readUnused.length+' 项')),nodeList(readUnused)),
      nodes.length>0&&h(Fragment,null,graph(true),nodeList(graphNodes)))
    const wikiContent=nodeNote?h('section',{className:'kb-family-reader'},
      h('div',{className:'kb-family-section'},h(B,{onClick:()=>navigate('wiki')},'返回 Wiki 列表'),h('small',null,'人工查看不计入 Agent 已读')),
      h('h3',null,chosen?.label||'Wiki'),h(Markdown,{text:nodeNote.content||nodeNote.markdown,skipTitle:chosen?.label,origin:{path:chosen?.notePath},notes:nodes.filter(n=>n.kind==="wiki"&&notePathValid(n.notePath)).map(n=>({path:n.notePath})),onWiki:path=>{const target=currentSnap()?.nodes.find(n=>n.kind==="wiki"&&n.notePath===path);if(target)pick(target,true)}}),
      h('div',{className:'kb-family-section'},h('strong',null,'已登记来源')),
      ...refsOf(nodeNote).map((r,i)=>h(B,{key:anchorKey(r),icon:'link',onClick:()=>locateRef(r,nodes.find(n=>isRef(n.ref)&&anchorKey(n.ref)===anchorKey(r)),refIn(snap.citationAttachment,r)?.sourceSha256)},'来源 '+(i+1))))
      :loading?h('p',{role:'status'},'正在读取授权 Wiki…'):h(Fragment,null,h('p',{className:'kb-context-note'},'仅本轮可访问的 Wiki 节点。'),nodeList(nodes.filter(n=>n.kind==='wiki')))
    const heading=h('header',{className:'kb-family-context-head'},
      h('h2',null,h(Icon,{name:'nodes',size:18}),' 知识上下文'),
      h('span',{className:'kb-context-note'},live?'当前任务':'手动查看'),
      presentation?.fullscreen&&h(B,{'aria-label':fullscreen?'退出全屏知识上下文':'全屏查看知识上下文',onClick:()=>presentation.fullscreen(fullscreen)},fullscreen?'还原':'展开'))
    const scopeCard=scopeData&&h('section',{className:'kb-family-scope'},
      h('div',{className:'kb-family-section'},h('strong',null,snap?.vaultLabel||scopeData.vaultLabel||'当前知识库'),h('small',null,'本地')),
      h('div',{className:'kb-family-section'},h('small',null,'仅本任务'+(Number.isSafeInteger(snap?.selectedDocumentCount)?' · '+snap.selectedDocumentCount+' 个获准版本':''))),
      hasBindings(scopeData.capabilities)&&h(Bindings,{stamp:scopeData,onApplied:lose}))
    const countBar=h('div',{className:'kb-family-counts','aria-label':'本轮可核对使用状态'},
      ...actionMarks.map((m,i)=>h('div',{key:m,style:{'--state':marks[m][2]}},h('i',null),['已选','检索','已读','引用'][i],' ',h('b',null,counts[m]))))
    const playback=h('div',{className:'kb-family-replay'},
      h('div',{className:'kb-family-section'},h('small',{role:'status','aria-live':'polite'},newLeads?'有新线索':replaying?'回放中 · '+(eventList.findIndex(e=>e.sequence===cursor)+1)+' / '+eventList.length:live?'跟随当前任务':'正在查阅'),
        (!live||newLeads)&&h(B,{onClick:latest},'回到实时')),
      eventList.length>0&&h('div',{className:'kb-family-section'},
        h('div',{className:'kb-family-replay-track'},
          h('progress',{max:eventList.length,value:cursor===null?eventList.length:Math.max(0,eventList.findIndex(e=>e.sequence===cursor)+1),'aria-label':'回放进度'}),
          h('small',null,snap.replay.truncated?'部分回执':eventList.length+' 条回执')),
        h('div',{className:'kb-family-play'},h(B,{'aria-label':'回放上一步',onClick:()=>step(-1)},'‹'),h(B,{'aria-label':'回放下一步',onClick:()=>step(1)},'›'),h(B,{onClick:runReplay},playing?'暂停':'回放'))))
    const tabs=h('nav',{className:'kb-family-context-tabs',role:'tablist','aria-label':'知识上下文视图'},
      ...['evidence','graph','wiki'].map((v,i)=>h('button',{key:v,role:'tab',type:'button','aria-selected':tab===v,onClick:()=>navigate(v)},h(Icon,{name:['file','nodes','book'][i],size:16}),['证据','图谱','Wiki'][i])))
    return h('aside',{ref:body,className:'pairKBLite kb-context kb-family-context','aria-label':'知识上下文'},
      heading,scopeCard,
      scopeData?.capabilities?.distill===true&&scopeData.capabilities.nativeMessageDistill!==true&&h(Distill,{stamp:scopeData}),
      bad&&h('p',{className:'kb-warning',role:'alert'},bad),!loaded&&!bad&&h('p',{role:'status'},'正在核对任务授权…'),
      loaded&&enabled===false&&!bad&&h(Empty,{icon:'nodes',title:'当前任务尚未启用知识上下文',detail:'未读取此库的图或原件。'}),
      loaded&&enabled===true&&!nodes.length&&!bad&&h(Empty,{icon:'nodes',title:'这次任务还没有知识节点',detail:'在聊天中选择资料，或让 Agent 查询本库。没有资料时不会显示整库图。'}),
      snap&&h(Fragment,null,countBar,playback,tabs,
        tab==='evidence'?evidenceContent:tab==='graph'?h(Fragment,null,graph(false),graphInspector,nodeList(graphNodes)):wikiContent))
  }

  function CitationTail({turn,seq,sessionId,useChat,sessionStore,mounted,hub,pdfT}){
    const current=useSyncExternalStore(sessionStore.subscribe,sessionStore.getSnapshot,sessionStore.getSnapshot),onScreen=useSyncExternalStore(mounted.subscribe,mounted.getSnapshot,mounted.getSnapshot)
    const cache=useSyncExternalStore(hub.cache.subscribe,hub.cache.getSnapshot,hub.cache.getSnapshot),visible=useVisibility(),gate=useGate(),[ev,EV]=useState(null),[error,ERR]=useState('')
    const latest=typeof useChat==='function'?useChat(s=>s.timeline.turnOrder.at(-1)):undefined
    const eligible=visible&&sessionId===current?.key&&sessionId===onScreen&&turn?.turn===latest&&turn?.status==='closed'&&turn?.end?.data?.reason?.kind==='completed'
    const answerId=typeof useChat==='function'?useChat(s=>{
      if(!eligible)return null
      for(const k of s.locations.getTurn(turn.turn)){const n=s.nodes.get(k);if(n?.kind==='turn-tail'&&n.data?.closing?.finalNode?.seq===seq)return n.data.closing.finalNode.messageId||null}
      return null}):null
    const snap=cache.snap,attach=snap?.citationAttachment
    const shown=eligible&&answerId&&snap?.scope.sessionId===sessionId&&attach?.turnId==='turn-'+turn.turn&&attach.answerSeq===seq&&attach.answerMessageId===answerId
    const keys=a=>a?.refs.map(x=>[anchorKey(x),x.sourceSha256]),key=shown?JSON.stringify([fingerprint(snap.scope),attach.answerMessageId,attach.answerSeq,keys(attach)]):''
    useEffect(()=>eligible&&answerId?hub.observe():undefined,[eligible,answerId,hub])
    useLayoutEffect(()=>{gate.invalidate();EV(null);ERR('')},[key,gate])
    if(!shown)return null
    const matches=()=>{const live=hub.cache.getSnapshot().snap,a=live?.citationAttachment;return !!a&&fingerprint(live.scope)===fingerprint(snap.scope)&&a.answerSeq===seq&&a.answerMessageId===answerId&&a.turnId===attach.turnId&&JSON.stringify(keys(a))===JSON.stringify(keys(attach))}
    const locate=ref=>{if(!matches()||sessionStore.getSnapshot()?.key!==sessionId||mounted.getSnapshot()!==sessionId)return;EV(null);ERR('')
      if(hub.requestFocus(ref,snap))return
      const guard=contextGuard(snap)
      gate.run(s=>request('evidence/resolve',{...normalRef(ref),...guard},s),j=>{if(!matches())return;if(anchorKey(j)!==anchorKey(ref)||j.sourceSha256?.toLowerCase()!==ref.sourceSha256){ERR('原文版本与附用的依据不一致。请重新核对。');return}EV({...j,readGuard:guard})},e=>{ERR(e.message);if(scopeError(e))hub.publicApi.invalidate()})}
    return h('section',{className:'pairKBLite kb-citation-tail','aria-label':'本答复附用的知识依据'},h('strong',null,'本答复附用的知识依据'),h('p',{className:'kb-muted'},'这些是已附用的资料版本与原文位置，不表示结论已经验证。'),h('div',{className:'kb-actions'},...attach.refs.map(r=>h(B,{key:anchorKey(r),icon:'link',onClick:()=>locate(r)},r.displayName,' · ',typeof r.locator?.display==='string'?r.locator.display:locatorText(r),r.locatorQuality==='exact'?null:h(Chip,{tone:'amber'},'部分定位')))),error&&h('p',{role:'alert',className:'kb-warning'},error),ev&&h(Dialog,{title:'查阅引用原文',onClose:()=>{gate.invalidate();EV(null)}},h(Locate,{ev,pdfT,onScopeLost:()=>hub.publicApi.invalidate()})))
  }


  // Row hooks observe only metadata in one shared scope cache; reads of message bodies occur
  // only after the human explicitly invokes this actual native row action.
  function MessageDistillAction({owner,messageId,sessionId,useChat,role,sessionStore,mounted,hub,pdfT}){
    const visible=useVisibility(),current=useSyncExternalStore(sessionStore.subscribe,sessionStore.getSnapshot,sessionStore.getSnapshot),onScreen=useSyncExternalStore(mounted.subscribe,mounted.getSnapshot,mounted.getSnapshot)
    const cache=useSyncExternalStore(hub.cache.subscribe,hub.cache.getSnapshot,hub.cache.getSnapshot),gate=useGate(),id=owner?.messageId??messageId
    const nodes=typeof useChat==='function'?useChat(s=>role==='user'?s.nodes:null):null,latest=typeof useChat==='function'?useChat(s=>s.timeline.turnOrder.at(-1)):undefined
    const assistantSeq=typeof useChat==='function'?useChat(s=>{if(role!=='assistant')return null;const t=s.timeline.turnOrder.at(-1);if(t==null)return null;for(const k of s.locations.getTurn(t)){const n=s.nodes.get(k),f=n?.kind==='turn-tail'?n.data?.closing?.finalNode:null;if(f?.messageId===id&&n.data.closing.status==='settled'&&Number.isSafeInteger(f.seq)&&f.seq>=0)return f.seq}return null}):null
    const eligible=visible&&sessionId===current?.key&&sessionId===onScreen&&usableNativeSession(id)
    const stamp=cache.stamp,scope=scopeStamp(stamp?.scope),qualified=eligible&&scope?.sessionId===sessionId&&scope.surface!=='library-manager'&&stamp?.selectedVaultId&&stamp?.capabilities?.canDistill===true
    const marker=qualified?JSON.stringify([scope,stamp.selectedVaultId,stamp.scope?.turnId??null]):'',liveMarker=useRef(marker),intent=useRef(null),offerRef=useRef(null),receiptRef=useRef(null),admitted=useRef(false),textarea=useRef(null)
    const [privateDraft,PRIVATE]=useState(null),[stage,ST]=useState('idle'),[offer,OF]=useState(null),[block,BL]=useState(0),[range,RA]=useState([0,0]),[receipt,RE]=useState(null),[busy,BZ]=useState(false),[error,ER]=useState(''),[outcome,OUT]=useState('')
    useEffect(()=>eligible?hub.observeScope():undefined,[eligible,hub])
    function reset(){PRIVATE(null);offerRef.current=null;receiptRef.current=null;intent.current=null;admitted.current=false;OF(null);RE(null);BL(0);RA([0,0]);BZ(false);ER('');OUT('');ST('idle')}
    useLayoutEffect(()=>{liveMarker.current=marker;gate.invalidate();reset();return()=>{gate.invalidate();offerRef.current=null;receiptRef.current=null;intent.current=null}},[marker,gate,id])
    if(!qualified)return null
    // Native assistant final actions are available only for the latest completed final.
    // No message text or transcript is read from this UI store when locating a row.
    function locateRow(){
      if(role==='assistant')return Number.isSafeInteger(assistantSeq)&&stamp.scope?.turnId==='turn-'+latest?{messageId:id,seq:assistantSeq}:null
      if(!nodes||typeof nodes.values!=='function')return null
      for(const n of nodes.values())if(n?.kind==='user'&&n.data?.messageId===id&&Number.isSafeInteger(n.data.seq)&&n.data.seq>=0)return {messageId:id,seq:n.data.seq}
      return null
    }
    // Hide obsolete assistant actions without fetching old events. Metadata-only lookup.
    if(role==='assistant'&&!locateRow())return null
    const same=()=>liveMarker.current===marker&&sessionStore.getSnapshot()?.key===sessionId&&mounted.getSnapshot()===sessionId
    const onError=e=>{ER(e.message);if(scopeError(e)){gate.invalidate();reset();hub.publicApi.invalidate()}}
    function work(op,accept){if(busy||!same())return;BZ(true);ER('');gate.run(op,j=>{if(same())accept(j)},e=>{if(same())onError(e)},()=>{if(same())BZ(false)})}
    function close(){
      if(stage==='sending')return // A write already admitted must not be reported cancelled.
      gate.invalidate();const g=intent.current,o=offerRef.current,r=receiptRef.current,wasAdmitted=admitted.current;reset()
      if(!wasAdmitted&&g&&same()&&(r||o)){const c=AbortSignal.timeout(5000);void request('distill/message/cancel',{...(r?{selectionReceiptId:r}:{offerId:o}),...g},c).catch(()=>{})}
    }
    function begin(){
      if(stage!=='idle'||busy)return;const target=locateRow();if(!target)return
      const guard=consentSnapshot(stamp);intent.current=guard;ST('open');work(async signal=>{
        const x=await request('distill/message/open',{...target,...guard},signal)
        if(!usableNativeSession(x.offerId)||x.messageId!==id||x.seq!==target.seq||x.role!==role||!Number.isSafeInteger(x.expiresAt)||x.expiresAt<=Date.now()||!Array.isArray(x.blocks)||!x.blocks.length||x.blocks.length>128)throw issue('INVALID_RESPONSE')
        offerRef.current=x.offerId
        const seen=new Set(),blocks=[];let bytes=0
        for(const b of x.blocks){if(!Number.isSafeInteger(b.blockIndex)||b.blockIndex<0||seen.has(b.blockIndex)||typeof b.text!=='string'||!b.text.length||b.text.includes('\u0000'))throw issue('INVALID_RESPONSE');seen.add(b.blockIndex);bytes+=new TextEncoder().encode(b.text).length;if(bytes>256*1024)throw issue('INVALID_RESPONSE');blocks.push({blockIndex:b.blockIndex,text:b.text})}
        return {offerId:x.offerId,role:x.role,expiresAt:x.expiresAt,blocks}
      },x=>{OF(x);BL(x.blocks[0].blockIndex);RA([0,0]);ST('select')})
    }
    const text=offer?.blocks.find(b=>b.blockIndex===block)?.text??''
    const validRange=(start,end)=>Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=text.length&&text.slice(start,end).trim()&&!(start>0&&/[\uDC00-\uDFFF]/.test(text[start])&&/[\uD800-\uDBFF]/.test(text[start-1]))&&!(end<text.length&&/[\uDC00-\uDFFF]/.test(text[end])&&/[\uD800-\uDBFF]/.test(text[end-1]))
    function selectExcerpt(){if(!offer||!intent.current||!textarea.current)return
      const start=textarea.current.selectionStart,end=textarea.current.selectionEnd
      if(!validRange(start,end)){ER('请选中一段完整的文字。');return}if(offer.expiresAt<=Date.now()){ER('选段授权已过期，请关闭并重新选择。');return}
      const expected=text.slice(start,end),g=intent.current
      work(async signal=>{const r=await request('distill/message/select',{offerId:offer.offerId,blockIndex:block,start,end,...g},signal)
        if(!usableNativeSession(r.selectionReceiptId))throw issue('INVALID_RESPONSE');receiptRef.current=r.selectionReceiptId
        if(r.available!==true||r.selectedText!==expected||r.vaultId!==g.expectedVaultId||r.sessionId!==sessionId||typeof r.vaultLabel!=='string'||!r.vaultLabel||!globalThis.crypto?.subtle||!/^([a-f0-9]{64})$/i.test(r.excerptSha256||''))throw issue('SOURCE_CHECK_UNAVAILABLE')
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(expected))),b=>b.toString(16).padStart(2,'0')).join('')
        if(hash!==r.excerptSha256.toLowerCase())throw issue('SOURCE_CHECK_UNAVAILABLE')
        return {selectionReceiptId:r.selectionReceiptId,excerptSha256:hash,selectedText:expected,vaultLabel:txt(r.vaultLabel,200)}
      },r=>{OF(null);offerRef.current=null;RA([0,0]);RE(r);ST('confirm')})
    }
    function confirm(){
      if(!receipt||!intent.current||admitted.current||busy)return
      const g=intent.current,r=receipt;admitted.current=true;ST('sending')
      work(async signal=>{try{return await startPrivate(()=>request('distill/prepare',{selectionReceiptId:r.selectionReceiptId,excerptSha256:r.excerptSha256,...g},signal),signal,()=>{})}
        catch(e){throw e}},x=>{RE(null);receiptRef.current=null;PRIVATE(x.draftId);OUT(handoffText(x,'会话选段草稿'));ST('done')})
    }
    if(stage==='private')return h(PrivateTaskDrafts,{sessionId,pdfT,initialId:privateDraft,getCurrent:same,onClose:()=>{reset();hub.publicApi.invalidate()}})
    // An ambiguous preparation remains private to the original task.
    const title=stage==='confirm'||stage==='sending'||stage==='done'?'将当前选段整理为 Wiki 草稿':'从此消息沉淀选段'
    return h(Fragment,null,h('button',{type:'button',className:'pairKBLite kb-native-distill',title:'沉淀选段','aria-label':'沉淀选段',onClick:begin},'沉淀选段'),stage!=='idle'&&h(Dialog,{title,onClose:stage==='sending'&&busy?()=>{}:stage==='done'||stage==='sending'&&error?()=>{if(!busy){reset();hub.publicApi.invalidate()}}:close,wide:stage==='select'},
      error&&h('p',{role:'alert',className:'kb-warning'},error),busy&&h('p',{role:'status'},stage==='sending'?'正在保存待审草稿…':'正在核对本次明确选择的来源…'),
      stage==='select'&&offer&&h(Fragment,null,h('p',null,'请选择这条消息中的一段文字。此处只显示通过本机核对的单条消息，没有读取整个对话。'),offer.blocks.length>1&&h('label',{className:'kb-field'},'消息文本块',h('select',{'aria-label':'消息文本块',value:block,onChange:e=>{BL(Number(e.target.value));RA([0,0])}},...offer.blocks.map((b,i)=>h('option',{key:b.blockIndex,value:b.blockIndex},'文本块 '+(i+1))))),h('label',{className:'kb-field'},'原始消息文本',h('textarea',{key:block,ref:textarea,'aria-label':'原始消息文本',readOnly:true,rows:9,value:text,onSelect:e=>RA([e.currentTarget.selectionStart,e.currentTarget.selectionEnd])})),h('p',{className:'kb-muted'},range[1]>range[0]?'已选 '+(range[1]-range[0])+' 个文本单位':'请选中要保留的文字'),h('footer',{className:'kb-actions'},h(B,{disabled:busy,onClick:close},'取消'),h(B,{tone:'primary',disabled:busy||!!receiptRef.current||!validRange(...range),onClick:selectExcerpt},'确认此选段'))),
      stage==='confirm'&&receipt&&h(Fragment,null,h('h3',null,'目标库：',receipt.vaultLabel),h('p',{className:'kb-muted'},role==='user'?'来源：当前对话的用户角色消息':'来源：本轮 Agent 最终答复'),h('pre',{className:'kb-excerpt'},receipt.selectedText),h('p',null,'知识库本次只登记上方选段作为来源。当前 PAIR Agent 正常对话仍可能携带已有会话上下文，其已选模型或外部供应商可能接收内容，已发送的数据不可撤回。请勿发送密钥或不允许外发的内容。会话选段不是已验证的工程事实，正式知识库必须等待人工批准。'),h('footer',{className:'kb-actions'},h(B,{onClick:close},'取消'),h(B,{tone:'primary',disabled:busy,onClick:confirm},'同意，生成待审草稿'))),
      stage==='sending'&&error&&h('p',null,'请在本次对话的知识库按钮中核对选段草稿，不要重复发起。'),stage==='done'&&h(Fragment,null,h('p',{role:'status'},outcome),h('p',null,'草稿仅在本会话可审阅，不会自动发布。'),h(B,{onClick:()=>ST('private')},'审阅本会话选段草稿'),h(B,{onClick:()=>{reset();hub.publicApi.invalidate()}},'完成'))))
  }

  // Only a still-mounted local session may hold a single content-free, cancellable hint stream.
  function installHintListener(ctx,sessionStore,hub){
    if(typeof window.addEventListener!=='function'||typeof TextDecoder!=='function'||typeof ReadableStream!=='function')return ()=>{}
    let closing=false,token=0,ctrl=null,timer=null,reconnects=0
    const sid=()=>{const id=ctx.sidebarRight.mounted.getSnapshot();return !!id&&id===sessionStore.getSnapshot()?.key&&!document.hidden&&navigator.onLine!==false?id:null}
    function stop(){token++;clearTimeout(timer);timer=null;ctrl?.abort();ctrl=null}
    function renew(){stop();hub.clearCache();reconnects=0;if(!closing&&sid())timer=setTimeout(cycle,0)}
    async function cycle(){timer=null;const session=sid();if(closing||!session)return;const n=token,c=new AbortController();ctrl=c
      const live=()=>!closing&&n===token&&!c.signal.aborted&&sid()===session
      let r=null,again=false,started=Date.now(),last=-1,dispatch=null,pending=false,expected=null
      const notify=()=>{if(!live())return;if(dispatch){pending=true;return}dispatch=hub.revealFromHint(expected).catch(()=>false).finally(()=>{dispatch=null;if(pending&&live()){pending=false;notify()}})}
      try{const s=await request('scope',null,c.signal,{sessionId:session});if(!live()||s.scope?.sessionId!==session||!scopeStamp(s.scope)||!s.selectedVaultId||s.capabilities?.canShowContext!==true)return
        expected=consentSnapshot(s);const res=await fetch(prefix+'context/hints',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:c.signal,headers:{'x-pair-kc':'1','content-type':'application/json','accept':'application/x-ndjson',...surfaceHeaders(s.scope)},body:JSON.stringify(consentSnapshot(s))})
        if(!live())return;if(!res.ok){again=res.status===429||res.status>=500;return}
        if((res.headers.get('content-type')||'').split(';')[0].toLowerCase()!=='application/x-ndjson'||!res.body)return
        r=res.body.getReader();const dec=new TextDecoder('utf-8',{fatal:true});let rest='',total=0,seen=0
        for(;;){const x=await r.read();if(!live())return;if(x.done){again=true;break}
          total+=x.value.byteLength;if(total>65536)return;rest+=dec.decode(x.value,{stream:true});let cut
          while((cut=rest.indexOf('\n'))>=0){const line=rest.slice(0,cut).trim();rest=rest.slice(cut+1);if(!line)continue;if(++seen>512||line.length>96)return
            const hint=JSON.parse(line);if(!hint||Object.keys(hint).length!==1||!Number.isSafeInteger(hint.sequence)||hint.sequence<0)return
            if(hint.sequence>last){last=hint.sequence;notify()}}
          if(rest.length>96)return}
      }catch{again=true}finally{if(r)try{await r.cancel()}catch{}if(ctrl===c)ctrl=null
        if(live())void hub.revalidate();if(live()&&again){if(Date.now()-started>15000)reconnects=0;if(reconnects<4){const delay=[1200,2500,5000,10000][reconnects++];timer=setTimeout(cycle,delay)}}}}
    const off=hub.scopeEvents.subscribe(renew),sessionOff=sessionStore.subscribe(renew)
    document.addEventListener('visibilitychange',renew);window.addEventListener('online',renew);window.addEventListener('offline',renew);renew()
    return ()=>{closing=true;stop();off();sessionOff();document.removeEventListener('visibilitychange',renew);window.removeEventListener('online',renew);window.removeEventListener('offline',renew)}
  }

  function registerRight(ctx,sessionStore){const t=ctx.locale.bind(panelId),pdfT=ctx.locale.bind('sidebarPdf'), hub=createContextUi(ctx,sessionStore)
    ctx.effect(()=>ctx.reflect.provide('pairKbLiteUi',hub.publicApi),'KB Lite: context service')
    ctx.effect(()=>{const stop=ctx.sidebarRight.mounted.subscribe(hub.publicApi.invalidate); return()=>{stop();hub.dispose()}},'KB Lite: clear switched scope')
    ctx.effect(()=>installHintListener(ctx,sessionStore,hub),'KB Lite: content-free native task use hints')
    ctx.effect(()=>ctx.sidebarRightTabs.register({id:tabId,kind:tabKind,priority:'extension',keepMounted:false,title:()=>t('context'),guide:[{id:'pair-kb-lite-context',order:55,title:()=>t('context'),description:()=>t('contextHint'),icon:Icon}]}),'KB Lite: native evidence tab')
    ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:tabId,locale:panelId,inject:sessionId=>({sessionId,mounted:ctx.sidebarRight.mounted,sessionStore,hub,pdfT,presentation:{fullscreen:typeof ctx.sidebarRight.enterFullscreen==='function'&&typeof ctx.sidebarRight.exitFullscreen==='function'?already=>already?ctx.sidebarRight.exitFullscreen():ctx.sidebarRight.enterFullscreen():null}})},ContextBody)),'KB Lite: scoped context view')
    ctx.effect(()=>ctx.slots.inject('conversation.chat.turnTail',()=>ctx.slots.register({name:'conversation.chat.turnTail',id:'pair-kb-lite-citations',inject:()=>({sessionStore,mounted:ctx.sidebarRight.mounted,hub,pdfT})},CitationTail)),'KB Lite: current native answer evidence footer')
    for(const role of ['user','assistant']){const name='conversation.chat.'+role+'-actions';ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,id:'pair-kb-lite-distill-'+role,inject:()=>({role,sessionStore,mounted:ctx.sidebarRight.mounted,hub,pdfT})},MessageDistillAction)),'KB Lite: explicit native message selection '+role)}
  }
  function MentionSource(ctx){
    const mounted=ctx.sidebarRight.mounted,current=ctx.uiSession.adapter.current, choices=new Map(), picks=new Map(), inflight=new Set()
    let alive=true, epoch=0, queryId=0
    const opaque=x=>typeof x==='string'&&/^[\w.:-]{1,128}$/.test(x)
    const project=scopeStamp
    const valid=s=>alive&&typeof s?.sessionId==='string'&&mounted.getSnapshot()===s.sessionId&&current.getSnapshot()?.key===s.sessionId&&!document.hidden&&navigator.onLine!==false
    const reset=()=>{epoch++;queryId++;choices.clear();picks.clear();for(const c of inflight)c.abort();inflight.clear()}
    ctx.effect(()=>{const off=mounted.subscribe(reset),now=current.subscribe(reset);return()=>{alive=false;off();now();reset()}},'KB Lite: forget stale document choices')
    const eq=(a,b)=>!!a&&!!b&&a.sessionId===b.sessionId&&a.projectId===b.projectId&&a.taskId===b.taskId&&a.grantGeneration===b.grantGeneration&&a.selectionEpoch===b.selectionEpoch
    const refOf=x=>'pair-kb-lite:'+x.vaultId+'/'+x.docId+'@'+x.versionId
    // onPick is synchronous; only a host-approved selection is ever promoted to an Agent reference.
    async function verifySelection(v,signal){if(!v||!valid(v.ifScope)||signal?.aborted)throw issue('NOT_AUTHORIZED')
      const e=epoch,c=new AbortController();inflight.add(c);const abort=()=>c.abort();signal?.addEventListener('abort',abort,{once:true})
      try{const r=await request('context/select',{vaultId:v.vaultId,docId:v.docId,versionId:v.versionId,ifScope:v.ifScope},c.signal)
        if(c.signal.aborted||e!==epoch||!valid(v.ifScope)||r.selected!==true||r.vaultId!==v.vaultId||r.docId!==v.docId||r.versionId!==v.versionId||!eq(project(r.scope),v.ifScope)||!Number.isSafeInteger(r.sequence)||r.sequence<0)throw issue('NOT_AUTHORIZED')
        return true
      }finally{inflight.delete(c);signal?.removeEventListener('abort',abort)}}
    const source={name:'pair-kb-lite',trigger:'@',showGroupTitle:false,
      async candidates(session,{query,quoted,signal}){if(quoted||!valid(session))return []
        const q=++queryId,e=epoch;choices.clear();let data;try{data=await request('state',null,signal,{sessionId:session.sessionId})}catch{return []}
        const scope=project(data.scope)
        if(q!==queryId||e!==epoch||signal?.aborted||!valid(session)||scope?.sessionId!==session.sessionId||data.capabilities?.mention!==true||!opaque(data.selectedVaultId))return []
        const restricted=data.selectionMode==='documents',allowed=new Set(arr(data.effectiveDocVersions).map(v=>vKey(v.docId,v.versionId))),rows=[],queryText=txt(query).toLowerCase()
        for(const d of arr(data.vault?.documents)){if(d.archived===true)continue;const title=txt(d.title||d.displayName,180);if(!opaque(d.docId)||!title.toLowerCase().includes(queryText))continue
          const versions=restricted?arr(d.versions).filter(x=>allowed.has(vKey(d.docId,x.versionId))).map(x=>x.versionId):[d.activeVersionId]
          for(const versionId of versions){if(!opaque(versionId)||rows.length>=12)continue;const label=versionId===d.activeVersionId?title:title+' · '+txt(versionId,10),v={vaultId:data.selectedVaultId,docId:d.docId,versionId,ifScope:scope,label}, ref=refOf(v);choices.set(ref,v)
            rows.push({name:label,icon:'file',section:'知识库 · 已授权文档',value:ref})}
          if(rows.length>=12)break}
        return rows},
      onPick({session,candidate}){const v=choices.get(candidate.value);if(!valid(session)||!v||v.ifScope.sessionId!==session.sessionId)return
        const ref=refOf(v);if(picks.size>=128&&!picks.has(ref))return
        picks.set(ref,v)
        // Discovery/selected is not a citation. Only host receipts can add or reveal a graph node.
        void verifySelection(v).then(()=>{if(alive&&valid(v.ifScope)&&picks.get(ref)===v)return ctx.get?.('pairKbLiteUi')?.revealForCurrentUse()}).catch(()=>{})
        return {insert:{source:'pair-kb-lite',ref,label:v.label||'知识库资料',appearance:'file',clipboardText:ref}}},
      codec:{clipboardText:ref=>typeof ref==='string'&&/^pair-kb-lite:[\w.:-]{1,128}\/[\w.:-]{1,128}@[\w.:-]{1,128}$/.test(ref)?ref:'',
        async serialize(ref,signal){const v=picks.get(ref);if(!v)throw new Error('这条知识库文档引用的任务或授权已改变，请重新 @ 选择。')
          await verifySelection(v,signal);return ref}}}
    ctx.effect(()=>ctx.inputTriggers.registerSource(source),'KB Lite: native bounded @ candidates')
  }
  // The same catalogue is visible to the person in every workspace. An Agent gets
  // nothing by opening this selector: only the explicit, atomic task receipt counts.
  // Metadata pages can split a document at a version boundary. Preserve its
  // position, merge exact immutable references, and never infer unseen versions.
  function mergeChoiceRows(previous,page){
    const byId=new Map(previous.map(d=>[d.docId,{...d,versions:[...d.versions]}]))
    for(const d of page){const old=byId.get(d.docId)
      if(!old){byId.set(d.docId,{...d,versions:[...d.versions]});continue}
      const known=new Set(old.versions.map(v=>v.versionId));for(const v of d.versions)if(!known.has(v.versionId)){old.versions.push(v);known.add(v.versionId)}
    }return [...byId.values()]
  }
  // Position the original top-layer consent dialog at its real composer trigger.
  // Keep showModal / inert background / explicit confirmation, even when the
  // available viewport is too small to place the dialog entirely above/below.
  function pickerPlacement(a,v,contentHeight){
    const gutterX=Math.min(16,Math.max(0,(v.width-1)/2)),gutterY=Math.min(16,Math.max(0,(v.height-1)/2)),gap=8
    const l=v.left+gutterX,r=v.left+v.width-gutterX,t=v.top+gutterY,b=v.top+v.height-gutterY
    const width=Math.min(480,r-l),ideal=Math.min(520,b-t)
    const valid=!!a&&a.width>0&&a.height>0&&a.right>v.left&&a.left<v.left+v.width&&a.bottom>v.top&&a.top<v.top+v.height
    const above=valid?Math.max(0,Math.min(b,a.top-gap)-t):0,below=valid?Math.max(0,b-Math.max(t,a.bottom+gap)):0
    const side=valid&&Math.max(above,below)>=Math.min(320,ideal)?(above>=below?'above':'below'):'overlap'
    const maxHeight=side==='above'?Math.min(ideal,above):side==='below'?Math.min(ideal,below):ideal
    const height=Math.min(maxHeight,contentHeight>0?contentHeight:maxHeight)
    const clamp=(n,min,max)=>Math.max(min,Math.min(n,max))
    const left=clamp(valid?a.left:l+(r-l-width)/2,l,r-width)
    const top=clamp(side==='above'?a.top-gap-height:side==='below'?a.bottom+gap:t+(b-t-height)/2,t,b-height)
    return {left,top,width,height,maxHeight,side,originX:valid?clamp((a.left+a.right)/2-left,0,width):width/2,originY:side==='above'?height:side==='below'?0:height/2}
  }
  function KnowledgePickerDialog({dialogRef,anchorRef,onDismiss,locked,children}){
    useLayoutEffect(()=>{const el=dialogRef.current;if(!el)return;const prior=document.activeElement,anchor=anchorRef.current
      const visual=window.visualViewport
      const place=()=>{const a=anchor?.isConnected?anchor.getBoundingClientRect():null,v=visual?{left:visual.offsetLeft,top:visual.offsetTop,width:visual.width,height:visual.height}:{left:0,top:0,width:document.documentElement.clientWidth,height:document.documentElement.clientHeight}
        const p=pickerPlacement(a,v,el.offsetHeight);el.dataset.pickerSide=p.side
        for(const [name,value] of Object.entries({left:p.left,top:p.top,width:p.width,height:p.maxHeight,'origin-x':p.originX,'origin-y':p.originY}))el.style.setProperty('--kb-picker-'+name,value+'px')}
      place();el.showModal();place();el.querySelector('input[type=search]')?.focus({preventScroll:true})
      const observer=typeof ResizeObserver==='function'&&anchor?new ResizeObserver(place):null;observer?.observe(anchor);observer?.observe(el);if(anchor?.parentElement)observer?.observe(anchor.parentElement)
      window.addEventListener('resize',place);window.addEventListener('scroll',place,true);document.addEventListener('transitionend',place,true);visual?.addEventListener('resize',place);visual?.addEventListener('scroll',place)
      return()=>{observer?.disconnect();window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);document.removeEventListener('transitionend',place,true);visual?.removeEventListener('resize',place);visual?.removeEventListener('scroll',place);el.close();const restore=anchor?.isConnected?anchor:prior;if(restore?.isConnected&&typeof restore.focus==='function')restore.focus({preventScroll:true})}},[dialogRef,anchorRef])
    const backdrop=useRef(false)
    return h('dialog',{ref:dialogRef,className:'kb-dialog kb-picker-dialog','aria-label':'本次对话使用的知识库','aria-describedby':'pair-kb-picker-help',onCancel:e=>{e.preventDefault();onDismiss()},
      onKeyDownCapture:e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onDismiss()}},onPointerDown:e=>{backdrop.current=e.target===dialogRef.current},onPointerUp:e=>{if(backdrop.current&&e.target===dialogRef.current)onDismiss();backdrop.current=false}},
      h('section',{className:'kb-picker-layout'},h('header',{className:'kb-picker-head'},h('div',null,h('h2',null,'从知识库中选择'),h('p',{id:'pair-kb-picker-help',className:'kb-muted'},'仅用于当前对话，确定前不会启用')),h(B,{icon:'close','aria-label':'关闭',disabled:locked,onClick:onDismiss})),children))
  }
  function KnowledgePicker({sessionId,workspaceId,projectFor,getCurrent,onClose,onApplied,onPrivateDrafts,anchorRef,removeInitially=false}){
    const project=!!workspaceId,active=()=>getCurrent()===true&&!document.hidden&&navigator.onLine!==false
    const [catalog,CAT]=useState([]),[vault,VAULT]=useState(''),[rows,ROWS]=useState([]),[suggestion,SUGGEST]=useState(false)
    const [mode,MODE]=useState('library'),[versions,VERS]=useState(new Map()),[phase,PH]=useState('loading'),[error,ERR]=useState('')
    const [search,SEARCH]=useState(''),[librarySearch,LIBSEARCH]=useState(''),[pageInfo,PAGE]=useState({query:'',next:null,snapshot:null}),names=useRef(new Map())
    const dialog=useRef(null),inventory=useRef(null),searchTimer=useRef(null),exitTimer=useRef(null),closing=useRef(false),scroll=useRef(null),pageFocus=useRef(null),choiceMemory=useRef({library:'',documentVault:'',refs:new Map(),names:new Map()})
    const cancelSearch=()=>{if(searchTimer.current!=null){clearTimeout(searchTimer.current);searchTimer.current=null}}
    useLayoutEffect(()=>()=>{cancelSearch();if(exitTimer.current!=null)clearTimeout(exitTimer.current)},[])
    useLayoutEffect(()=>{const el=inventory.current;if(!el)return;if(scroll.current!==null){el.scrollTop=scroll.current;scroll.current=null}if(pageFocus.current!==null){const key=pageFocus.current;pageFocus.current=null;const target=[...el.querySelectorAll('input[data-version-key]')].find(v=>v.dataset.versionKey===key);target?.focus({preventScroll:true})}},[rows,pageInfo])
    const closePicker=(committed=false)=>{if(closing.current||locked.current&&!committed)return;cancelSearch();if(!committed)g.invalidate();void holder.close()
      const el=dialog.current;if(project||!el||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){onClose();return}
      closing.current=true;el.classList.add('kb-picker-closing');exitTimer.current=setTimeout(()=>onClose(),150)}
    const g=useGate(),holder=useManagerLease(),manager=useRef(null),locked=useRef(false),originalVault=useRef(''),originalMode=useRef(null),originalProject=useRef(null)
    const verify=s=>{s.throwIfAborted();if(!active()||!project&&(!usableNativeSession(originalProject.current)||projectFor?.()!==originalProject.current))throw issue('SCOPE_REVOKED')}
    const acceptCatalog=q=>{
      if(!Array.isArray(q?.catalog)||!Array.isArray(q?.documents)||q.catalog.some(v=>!usableNativeSession(v.id)||!txt(v.label,180))||
        q.documents.some(d=>!usableNativeSession(d.docId)||!Array.isArray(d.versions)||d.versions.some(x=>!usableNativeSession(x.versionId))))throw issue('INVALID_RESPONSE')
      return q
    }
    const choose=async(guard,v,s,query='',cursor=null)=>{
      const q=acceptCatalog(await request('context/libraryChoices',{...guard,...(v?{vaultId:v,...(query?{query}:{}),...(cursor?{cursor}:{})}:{})},s))
      if(typeof q.truncated!=='boolean'||q.truncated!==(typeof q.nextCursor==='string'&&q.nextCursor.length>0)||
        (q.truncated?q.nextCursor.length>2048:q.nextCursor!==null)||(v?!usableNativeSession(q.snapshotId):q.snapshotId!==null))throw issue('INVALID_RESPONSE')
      return q
    }
    const cleanPage=()=>{cancelSearch();ROWS([]);SEARCH('');LIBSEARCH('');PAGE({query:'',next:null,snapshot:null});names.current=new Map();scroll.current=0;pageFocus.current=null}
    const showPage=(r,query,append=false)=>{
      for(const d of r.documents)for(const v of d.versions){const title=txt(d.title,180)||d.docId,label=txt(v.label,180);names.current.set(vKey(d.docId,v.versionId),title+' · '+(label&&label!==title?label:'版本 '+txt(v.versionId,10)))}
      if(inventory.current)scroll.current=append?inventory.current.scrollTop:0;ROWS(prev=>mergeChoiceRows(append?prev:[],r.documents));PAGE({query,next:r.nextCursor,snapshot:r.snapshotId})
    }
    function load(){
      if(locked.current||closing.current)return;PH('loading');ERR('');CAT([]);cleanPage();VERS(new Map());VAULT('');SUGGEST(false);manager.current=null;originalVault.current='';originalMode.current=null;originalProject.current=project?workspaceId:projectFor?.();choiceMemory.current={library:'',documentVault:'',refs:new Map(),names:new Map()}
      g.run(async s=>{
        verify(s);const m=await holder.acquire(s);verify(s);const guard=consentSnapshot(m)
        const options=await choose(guard,'',s);verify(s);let id='',refs=[],type='library',suggested=false,was=''
        if(project){const a=await request('authority/project/association',{...guard,workspaceId,action:'get'},s);verify(s);if(a.workspaceId!==workspaceId)throw issue('SCOPE_REVOKED');id=a.vaultId??''}
        else{
          // A passive stamp can exist for a different tab or retained task. It
          // must match the displayed native Session BEFORE requesting any state.
          let stamp=null;try{stamp=await request('scope',null,s,{sessionId})}catch(e){if(!authorityError(e))throw e}
          verify(s);if(stamp&&(!sessionLeaseMatches(stamp.scope,sessionId)||stamp.scope.projectId!==originalProject.current))throw issue('SCOPE_REVOKED')
          if(stamp?.selectedVaultId){
            id=was=stamp.selectedVaultId;type=stamp.selectionMode
            if(type!=='documents'&&type!=='library')throw issue('INVALID_RESPONSE')
            refs=stamp.selectedDocVersions
            if(!validDocRefs(refs)||type==='documents'&&(!refs.length||stamp.selectedDocumentCount!==refs.length)||type==='library'&&refs.length)throw issue('INVALID_RESPONSE')
          }else if(!stamp){
            const projectId=projectFor?.()
            if(usableNativeSession(projectId)){const a=await request('authority/project/association',{...guard,workspaceId:projectId,action:'get'},s);verify(s)
              if(a.workspaceId!==projectId||projectFor?.()!==projectId)throw issue('SCOPE_REVOKED')
              if(options.catalog.some(v=>v.id===a.vaultId)){id=a.vaultId;suggested=true}
            }
          }
        }
        if(id&&!options.catalog.some(v=>v.id===id))throw issue('VAULT_NOT_AUTHORIZED')
        const docs=!project&&!removeInitially&&id&&type==='documents'?await choose(guard,id,s):{documents:[],truncated:false,nextCursor:null,snapshotId:null};verify(s)
        return {options,guard,id,refs,type,docs,suggested,was}
      },r=>{manager.current=r.guard;originalVault.current=r.was;originalMode.current=r.was?r.type:null;CAT(r.options.catalog);VAULT(r.id);SUGGEST(r.suggested);MODE(r.type);const refs=new Map(r.refs.map(v=>[vKey(v.docId,v.versionId),v]));VERS(refs);choiceMemory.current={library:r.type==='library'?r.id:'',documentVault:r.type==='documents'?r.id:'',refs:r.type==='documents'?refs:new Map(),names:new Map()};showPage(r.docs,'');PH('ready')},e=>{ERR(e.message);PH('failed')})
    }
    useEffect(()=>{load()},[])
    // Two drafts, one eventual explicit scope: a document-only selection never
    // implicitly checks a whole collection when its tab is opened.
    function update(v,newMode,retained=null){
      if(locked.current||closing.current||!manager.current||!active())return
      const oldNames=names.current,previous=vault,priorNames=v===choiceMemory.current.documentVault?choiceMemory.current.names:new Map();VAULT(v);SUGGEST(false);MODE(newMode);ERR('');cleanPage()
      if(newMode==='documents'){
        const chosen=retained??(mode==='documents'&&v===previous?versions:new Map())
        VERS(chosen);choiceMemory.current.documentVault=v;choiceMemory.current.refs=chosen
        for(const key of chosen.keys()){const known=oldNames.get(key)||priorNames.get(key);if(known)names.current.set(key,known)}
        choiceMemory.current.names=new Map(names.current)
      }else{VERS(new Map());choiceMemory.current.library=v}
      if(!v||newMode!=='documents'||project){g.invalidate();PH('ready');return}
      PH('documents');g.run(async s=>{verify(s);const r=await choose(manager.current,v,s);verify(s);return r},r=>{showPage(r,'');PH('ready')},e=>{ERR(e.message);PH('failed')})
    }
    function switchMode(next){
      if(!manager.current||locked.current||closing.current||next===mode)return
      const m=choiceMemory.current
      if(mode==='documents'){m.documentVault=vault;m.refs=new Map(versions);m.names=new Map([...names.current].filter(([key])=>versions.has(key)));update(m.library,'library')}
      else{m.library=vault;const target=vault||m.documentVault||catalog[0]?.id||'',retain=target===m.documentVault?m.refs:new Map();update(target,'documents',retain)}
    }
    function getPage(more,explicit){
      cancelSearch()
      if(locked.current||closing.current||(more?phase!=='ready':!['ready','documents'].includes(phase))||!active()||!manager.current||!vault||mode!=='documents'||project)return
      const query=more?pageInfo.query:(explicit??search).trim(),cursor=more?pageInfo.next:null,prior=pageInfo.snapshot,moveFocus=more&&inventory.current?.contains(document.activeElement)&&document.activeElement?.closest('.kb-picker-more')
      if(more&&(!cursor||query!==search.trim()))return
      if(!more&&phase==='ready'&&query===pageInfo.query)return
      ERR('');PH('documents')
      g.run(async s=>{verify(s);const r=await choose(manager.current,vault,s,query,cursor);verify(s)
        if(prior&&r.snapshotId!==prior)throw issue('PUBLISHED_VIEW_CHANGED')
        if(cursor&&r.nextCursor===cursor)throw issue('INVALID_RESPONSE')
        return r
      },r=>{if(moveFocus){const priorKeys=new Set(rows.flatMap(d=>arr(d.versions).map(v=>vKey(d.docId,v.versionId))));pageFocus.current=r.documents.flatMap(d=>d.versions.map(v=>vKey(d.docId,v.versionId))).find(k=>!priorKeys.has(k))??null}showPage(r,query,more);PH('ready')},e=>{ERR(e.message);PH('failed')})
    }
    function searchVersions(value){
      SEARCH(value);cancelSearch()
      if(phase==='documents')g.invalidate()
      if(!vault||mode!=='documents'||!manager.current||locked.current||closing.current)return
      searchTimer.current=setTimeout(()=>{searchTimer.current=null;getPage(false,value)},200)
    }
    function save(v=vault){
      if(locked.current||closing.current||phase!=='ready'||!manager.current||!active())return
      if(!project&&(!v&&!originalVault.current||v&&mode==='documents'&&(!versions.size||versions.size>64)))return
      const guard=manager.current,docVersions=v&&mode==='documents'?[...versions.values()].map(({docId,versionId})=>({docId,versionId})):[],sel=v&&mode==='documents'?'documents':'library'
      cancelSearch();locked.current=true;PH('saving');ERR('')
      g.run(async s=>{
        verify(s)
        if(project){const a=await request('authority/project/association',{...guard,workspaceId,action:'set',confirmed:true,vaultId:v||null},s);verify(s);if(a.workspaceId!==workspaceId||(a.vaultId??null)!==(v||null))throw issue('INVALID_RESPONSE');return a}
        const actorProject=originalProject.current
        const a=await request('authority/task/select',{...guard,confirmed:true,sessionId,workspaceId:actorProject,vaultId:v||null,mode:sel,docVersions},s);verify(s)
        if(!v){if(a.scope!==null||a.selectedVaultId!==null||a.boundSessionId!==null&&a.boundSessionId!==sessionId||a.boundWorkspaceId!=null&&a.boundWorkspaceId!==actorProject)throw issue('SCOPE_REVOKED');return {...a,vaultLabel:''}}
        if(a.boundSessionId!==sessionId||!sessionLeaseMatches(a.scope,sessionId)||a.scope.projectId!==actorProject||a.boundWorkspaceId!==actorProject||(a.selectedVaultId??null)!==(v||null)||
          v&&(a.selectionMode!==sel||sel==='documents'&&!sameDocSet(a.effectiveDocVersions,docVersions)))throw issue('SCOPE_REVOKED')
        return {...a,vaultLabel:catalog.find(row=>row.id===v)?.label??''}
      },a=>{onApplied(a);closePicker(true)},e=>{locked.current=false;PH('failed');ERR(ambiguous(e)?'操作结果尚未确认。请重新核对，不会自动重试。':e.message)})
    }
    const wait=phase==='saving',enabled=phase==='ready',busyRead=phase==='documents',working=phase==='loading'||busyRead||wait
    const retry=error&&h('p',{role:'alert',className:'kb-warning'},error,' ',h(B,{onClick:load,disabled:wait},'重新核对'))
    if(project)return h('span',{className:'pairKBLite kb-selection-root'},h(Dialog,{title:'项目常用知识库',onClose:()=>closePicker()},
      h('p',{className:'kb-muted'},'关联已有知识库，不改变库的位置或归属。'),working&&h('p',{role:'status'},wait?'正在保存…':'正在加载知识库清单…'),retry,
      (!!catalog.length||enabled)&&h('label',{className:'kb-field'},'知识库',h('select',{'aria-label':'知识库',value:vault,disabled:wait,onChange:e=>update(e.target.value,'library')},h('option',{value:''},'不关联知识库'),...catalog.map(v=>h('option',{value:v.id,key:v.id},v.label)))),
      enabled&&!catalog.length&&h('p',{className:'kb-muted'},'暂无可选知识库。你可以到左下角「知识库」创建或导入。'),
      h('footer',{className:'kb-actions'},h(B,{onClick:()=>closePicker(),disabled:wait},'取消'),h(B,{tone:'primary',onClick:()=>save(),disabled:!enabled},'保存关联'))))
    const lib=mode==='library',query=lib?librarySearch:search,pendingQuery=!lib&&!!vault&&search.trim()!==pageInfo.query,choiceReady=enabled&&!pendingQuery
    const filtered=catalog.filter(v=>v.label.toLowerCase().includes(librarySearch.trim().toLowerCase()))
    const tabs=[['library','选择知识库'],['documents','选择文档']]
    const selectedRows=lib?(vault?[{key:vault,label:catalog.find(v=>v.id===vault)?.label||'已选知识库',remove:()=>update('','library')}]:[]):[...versions].map(([key,ref])=>({key,label:names.current.get(key)||'文档 '+ref.docId+' · 版本 '+ref.versionId,remove:()=>VERS(prev=>nextPair(prev,ref.docId,ref.versionId,false))}))
    const allowApply=!choiceReady||!vault||(!lib&&(!versions.size||versions.size>64))
    // Chip removal uses the same explicit, guarded task/select(null) operation as the picker.
    if(removeInitially)return h(Dialog,{title:'移除本次知识库引用',onClose:()=>{if(!locked.current)closePicker()}},h('p',{className:'kb-muted'},originalVault.current?'仅取消当前对话对这份知识资料的使用权限。知识库及原件不会被删除。':'正在核对当前对话的引用状态。'),
      working&&h('p',{role:'status'},wait?'正在移除…':'正在核对…'),retry,enabled&&!originalVault.current&&h('p',{role:'status'},'当前对话没有知识库引用。'),h('footer',{className:'kb-actions'},h(B,{onClick:()=>closePicker(),disabled:wait},'取消'),h(B,{tone:'primary',disabled:!enabled||!originalVault.current,onClick:()=>save('')},'移除本次引用')))
    const typeIcon=d=>{const kind=familyKind({displayName:d.title}),k=({PDF:'pdf',Word:'word',Excel:'excel',PowerPoint:'ppt',文本:'text'})[kind]||'other';return h('span',{className:'kb-picker-file kb-picker-'+k},h(Icon,{name:'file',size:17}))}
    const tabKey=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const next=e.key==='Home'?'library':e.key==='End'?'documents':lib?'documents':'library';switchMode(next);e.currentTarget.querySelector('[data-mode="'+next+'"]')?.focus({preventScroll:true})}
    return h('span',{className:'pairKBLite kb-selection-root'},h(KnowledgePickerDialog,{dialogRef:dialog,anchorRef,onDismiss:()=>closePicker(),locked:wait},
      h('div',{className:'kb-picker-controls'},
        h('div',{className:'kb-picker-segments','data-mode':mode,role:'tablist','aria-label':'引用方式',onKeyDown:tabKey},h('span',{className:'kb-picker-indicator','aria-hidden':'true'}),...tabs.map(([m,label])=>h('button',{key:m,type:'button',id:'pair-kb-picker-tab-'+m,'data-mode':m,role:'tab','aria-selected':m===mode,'aria-controls':'pair-kb-picker-inventory',tabIndex:m===mode?0:-1,disabled:wait||!manager.current,onClick:()=>switchMode(m)},label))),
        h('div',{className:'kb-picker-search'},h(Icon,{name:'search',size:15}),h('input',{type:'search','aria-label':lib?'搜索知识库':'搜索文档或版本',placeholder:lib?'搜索知识库':'搜索文档名或版本名',maxLength:180,value:query,disabled:wait,onChange:e=>lib?LIBSEARCH(e.target.value):searchVersions(e.target.value),onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();if(!lib)getPage(false)}}}),
          query&&h(B,{icon:'close','aria-label':'清空搜索',title:'清空搜索',disabled:wait,onClick:()=>{if(lib)LIBSEARCH('');else{SEARCH('');getPage(false,'')}}}),!lib&&h(B,{icon:'search','aria-label':'搜索',title:'搜索',disabled:wait||!vault||!manager.current,onClick:()=>getPage(false)},'搜索'))),
      h('div',{className:'kb-picker-context'},
        lib?h('span',{className:'kb-muted'},'选择一个知识库。确认后使用该库已发布 Wiki，不会自动读取全部原件。'):
        h(Fragment,null,h('label',null,'知识库',h('select',{'aria-label':'知识库',value:vault,disabled:wait||!manager.current,onChange:e=>update(e.target.value,'documents')},h('option',{value:''},'选择知识库'),...catalog.map(v=>h('option',{value:v.id,key:v.id},v.label)))),h('span',{className:'kb-muted'},'多选具体原件版本，不会启用整个库。')),
        suggestion&&h('span',{className:'kb-picker-suggestion'},'来自项目的常用知识库，确认前不会启用。')),
      h('div',{className:'kb-picker-inventory-head'},h('span',null,lib?'我的知识库':'可用原件版本'),h('span',{role:'status','aria-live':'polite'},working||pendingQuery?(wait?'正在保存…':busyRead||pendingQuery?'正在读取可选版本…':'正在加载知识库清单…'):lib?filtered.length+' 项':rows.reduce((a,d)=>a+arr(d.versions).length,0)+' 个版本'+(pageInfo.next?'（还有更多）':''))),
      h('div',{className:'kb-picker-list kb-picker-mode-'+mode,id:'pair-kb-picker-inventory',role:'tabpanel','aria-labelledby':'pair-kb-picker-tab-'+mode,'aria-busy':working||pendingQuery,ref:inventory,tabIndex:0},
        retry,
        lib&&filtered.map(v=>h('label',{key:v.id,className:'kb-picker-row'+(vault===v.id?' selected':'')},h('input',{type:'radio',name:'pair-kb-picker-library',value:v.id,checked:vault===v.id,'aria-label':v.label,disabled:wait||!enabled,onChange:()=>update(v.id,'library')}),h('span',{className:'kb-picker-file'},h(Icon,{name:'book',size:18})),h('span',{className:'kb-picker-row-text'},h('strong',null,v.label),h('small',null,'已发布 Wiki')),h('small',{className:'kb-picker-row-end'},'整个知识库'))),
        !lib&&rows.map(d=>h('div',{key:d.docId},...arr(d.versions).map((v,i)=>{const key=vKey(d.docId,v.versionId),checked=versions.has(key),label=(txt(d.title,180)||d.docId)+' · '+versionName(v,i)+' · '+txt(v.versionId,10)
          return h('label',{className:'kb-picker-row'+(checked?' selected':''),key:v.versionId},h('input',{type:'checkbox',checked,'data-version-key':key,'aria-label':label,disabled:!choiceReady||!checked&&versions.size>=64,onChange:e=>VERS(prev=>nextPair(prev,d.docId,v.versionId,e.target.checked))}),typeIcon(d),h('span',{className:'kb-picker-row-text'},h('strong',null,txt(d.title,180)||d.docId),h('small',null,txt(v.label,180)&&v.label!==d.title?txt(v.label,180)+' · ':'',d.activeVersionId===v.versionId?'当前版本':'历史版本',' · ',txt(v.versionId,10))),h('small',{className:'kb-picker-row-end'},'此版本'))}))),
        enabled&&(lib?!filtered.length:!rows.length)&&h('div',{className:'kb-picker-empty'},h(Icon,{name:'search',size:24}),h('strong',null,query?'没有匹配的资料':lib?'暂无可选知识库':'这个库还没有可选的文档版本。'),h('p',{className:'kb-muted'},query?'换个关键词，或清空搜索。':lib?'在知识库中创建或导入资料后即可选择。':'请选择有已登记资料的知识库。')),
        !lib&&pageInfo.next&&h('div',{className:'kb-picker-more'},h(B,{onClick:()=>getPage(true),disabled:!enabled||search.trim()!==pageInfo.query},'加载更多版本'))),
      h('div',{className:'kb-picker-selected'},h('span',{className:'kb-muted'},'本次已选'),selectedRows.length?h('div',{className:'kb-picker-set'},...selectedRows.map(item=>h(B,{key:item.key,title:item.label,'aria-label':'移除 '+item.label,onClick:item.remove,disabled:!enabled},h('span',null,item.label),h(Icon,{name:'close',size:12})))):h('small',{className:'kb-muted'},'尚未选择资料')),
      h('footer',{className:'kb-picker-footer'},h('div',{className:'kb-picker-confirm-summary',role:'status','aria-live':'polite'},h('strong',null,selectedRows.length?(lib?'已选择 1 个知识库':'已选择 '+versions.size+' 个版本'):'未选择资料'),h('small',{className:'kb-muted'},selectedRows.length?(lib?'确定后使用该库已发布 Wiki':versions.size>=64?'本次最多选择 64 个版本':'确定后仅使用所选原件版本'):'仅在确认后作用于当前对话')),
        h('div',{className:'kb-picker-actions'},onPrivateDrafts&&enabled&&originalVault.current&&originalVault.current===vault&&originalMode.current==='library'&&lib&&h(B,{onClick:()=>{cancelSearch();onPrivateDrafts()}},'审阅本会话选段草稿'),
          originalVault.current&&h(B,{onClick:()=>save(''),disabled:!enabled},'移除本次引用'),h(B,{onClick:()=>closePicker(),disabled:wait},'取消'),h(B,{tone:'primary','aria-label':'应用到本次对话',onClick:()=>save(),disabled:allowApply},'确定')))))
  }
  function ChatKnowledgeSeat({sessionId,sessionStore,projectFor,onChange,watchScope,pdfT}){
    const main=useSyncExternalStore(sessionStore.subscribe,sessionStore.getSnapshot,sessionStore.getSnapshot)?.key
    return sessionId&&sessionId===main?h(ChatKnowledgeButton,{key:sessionId,sessionId,sessionStore,projectFor,onChange,watchScope,pdfT}):null
  }
  function ChatKnowledgeButton({sessionId,sessionStore,projectFor,onChange,watchScope,pdfT}){
    const [open,OPEN]=useState(false),[label,LABEL]=useState(''),[mode,MODE]=useState(null),[count,COUNT]=useState(0),[rev,REV]=useState(0)
    const anchorRef=useRef(null)
    const current=()=>sessionStore.getSnapshot()?.key===sessionId,g=useGate(),visible=useVisibility()
    useEffect(()=>{if(!visible){LABEL('');MODE(null);OPEN(false);g.invalidate();return}
      g.run(async s=>{try{const stamp=await request('scope',null,s,{sessionId});return sessionLeaseMatches(stamp?.scope,sessionId)&&stamp.scope.projectId===projectFor?.()&&stamp.selectedVaultId?stamp:null}catch{return null}},x=>{if(!current())return;LABEL(x?(txt(x.vaultLabel,120)||'已选知识库'):'');MODE(x?.selectionMode??null);COUNT(Number.isSafeInteger(x?.selectedDocumentCount)?x.selectedDocumentCount:0)},()=>{LABEL('');MODE(null);COUNT(0)})
      return ()=>g.invalidate()
    },[sessionId,visible,rev])
    useEffect(()=>watchScope?.(()=>{LABEL('');MODE(null);REV(v=>v+1)}),[watchScope])
    const suffix=mode==='documents'&&count>0?' · '+count+' 份文档':'';const accessible=label?'知识库：'+label+suffix:'选择知识库'
    return h(Fragment,null,h('span',{className:'pairKbChatReference','data-kb-active':label?'true':'false'},h('button',{ref:anchorRef,className:'pairKbChatSeat',type:'button','aria-label':accessible,title:accessible,'aria-haspopup':'dialog','aria-expanded':!!open,'data-kb-active':label?'true':'false',onClick:()=>{if(current())OPEN(true)}},h(Icon,{name:'book',size:17}),label&&h('span',null,label+suffix)),
      label&&h('button',{type:'button',className:'pairKbChatRemove','aria-label':'移除本次知识库引用',title:'移除本次知识库引用','aria-haspopup':'dialog',disabled:!!open,onClick:()=>{if(current())OPEN('remove')}},h(Icon,{name:'close',size:13}))),
      open==='private'?h(PrivateTaskDrafts,{sessionId,pdfT,getCurrent:current,onClose:()=>OPEN(false)}):open&&h(KnowledgePicker,{key:open==='remove'?'remove':'choose',sessionId,projectFor,anchorRef,getCurrent:current,removeInitially:open==='remove',onPrivateDrafts:()=>OPEN('private'),onClose:()=>OPEN(false),onApplied:r=>{if(!current())return;onChange?.();LABEL(r.selectedVaultId?r.vaultLabel:'');MODE(r.selectionMode);COUNT(arr(r.effectiveDocVersions).length)}}))
  }
  function ProjectKnowledgeDialog({projectStore,projects}){
    const id=useSyncExternalStore(projectStore.subscribe,projectStore.getSnapshot,projectStore.getSnapshot)
    const membership=useProjectMembership(projects)
    const current=()=>projectStore.getSnapshot()===id&&projects.getSnapshot().items.some(w=>w.workspaceId===id)
    if(!id||!membership.items.some(w=>w.workspaceId===id))return null
    return h(KnowledgePicker,{key:id,workspaceId:id,getCurrent:current,onClose:()=>projectStore.set(null),onApplied:()=>{}})
  }
  function registerProjectKnowledge(ctx){
    const projects=ctx.workspaces.list
    if(!projects?.subscribe||!projects?.getSnapshot||!ctx.contextMenus?.register)return
    let opened=null;const listeners=new Set()
    const projectStore={subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},getSnapshot:()=>opened,set:id=>{opened=id;for(const fn of [...listeners])fn()}}
    ctx.effect(()=>ctx.contextMenus.register({id:'pair-kb-lite.project-knowledge',target:'workspace',order:140,resolve:({workspaceId})=>
      projects.getSnapshot().items.some(w=>w.workspaceId===workspaceId)?[{id:'knowledge',label:'常用知识库',run:()=>projectStore.set(workspaceId)}]:[]}), 'KB Lite: project association opens on explicit command')
    ctx.effect(()=>ctx.slots.inject('shell.overlay',()=>ctx.slots.register({name:'shell.overlay',id:'pair-kb-lite-project-association',inject:()=>({projectStore,projects})},ProjectKnowledgeDialog)),'KB Lite: project association editor')
    ctx.effect(()=>()=>{opened=null;listeners.clear()},'KB Lite: dispose project selection')
  }
  const pickerCss=`
    .pairKbChatSeat{display:inline-flex;align-items:center;gap:.3rem;max-width:10rem;min-height:1.75rem;padding:0 .35rem;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,currentColor);font:inherit;font-size:.78rem;cursor:pointer}
    .pairKbChatSeat:hover,.pairKbChatSeat:focus-visible,.pairKbChatSeat[data-kb-active=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary,currentColor)}
    .pairKBLite .fm-inventory{display:flex;align-items:center;flex-wrap:wrap;gap:.55rem .8rem;margin-block:.4rem .75rem}.pairKBLite .fm-inventory>small{color:var(--kb-dim)}
    .pairKBLite .kb-choice-search{display:flex;gap:.5rem;align-items:center}.pairKBLite .kb-choice-search input{flex:1;min-width:0;border:1px solid var(--kb-line);border-radius:.5rem;padding:.48rem .65rem;color:var(--kb-fg);background:var(--kb-panel);font:inherit}
    .pairKBLite .kb-picked-summary{margin:.5rem 0;font-size:.85em}.pairKBLite .kb-picked-summary>summary{cursor:pointer}.pairKBLite .kb-picked-summary ul{max-height:8rem;overflow:auto;padding-inline-start:1rem}.pairKBLite .kb-picked-summary li{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .pairKbChatSeat span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.pairKBLite .kb-picker-versions{max-height:35vh;overflow:auto;border:1px solid var(--kb-line);border-radius:.65rem}.pairKBLite .kb-picker-versions label{display:flex;align-items:center;gap:.4rem;margin:.45rem 0}
    /* PAIR's existing native Dialog palette and base transition/radius tokens.
       Only the conversation picker/chip is changed; project/KB manager untouched. */
    .pairKbChatReference{display:inline-flex;align-items:center;max-width:13rem;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor)}
    .pairKbChatReference[data-kb-active=true]{background:var(--dsw-alias-state-business-tertiary,light-dark(#e7f6ed,#283f32));color:var(--dsw-alias-label-primary-bluish,currentColor)}
    .pairKbChatReference .pairKbChatSeat{min-width:0;max-width:10.8rem;color:inherit;background:transparent}
    .pairKbChatRemove{display:inline-flex;align-items:center;justify-content:center;flex:none;padding:4px;margin-right:2px;line-height:1;border:0;border-radius:var(--dsw-radius-xs,4px);color:inherit;background:transparent;cursor:pointer}
    .pairKbChatRemove:hover,.pairKbChatReference .pairKbChatSeat:hover{background:var(--dsw-alias-interactive-bg-hover)}
    .pairKbChatRemove:focus-visible,.pairKbChatSeat:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--kb-green));outline-offset:2px}
    dialog.kb-dialog.kb-picker-dialog{box-sizing:border-box;position:fixed;inset:auto;margin:0;left:var(--kb-picker-left,16px);top:var(--kb-picker-top,16px);width:var(--kb-picker-width,calc(100vw - 32px));height:auto;max-width:none;max-height:var(--kb-picker-height,calc(100dvh - 32px));padding:0;border:1px solid var(--kb-line);border-radius:var(--dsw-radius-lg,14px);background:var(--dsw-alias-bg-layer-2,var(--kb-panel));box-shadow:var(--dsw-elevation-prominent,0 14px 50px #14251b26);overflow:hidden;transform-origin:var(--kb-picker-origin-x,50%) var(--kb-picker-origin-y,50%);animation:pairKbPickerOpen 180ms var(--ds-ease-in-out,ease)}
    dialog.kb-dialog.kb-picker-dialog::backdrop{background:color-mix(in srgb,var(--dsw-alias-bg-mask-1,#17241c2c) 42%,transparent);animation:pairKbPickerBackdrop 180ms var(--ds-ease-in-out,ease)}
    dialog.kb-dialog.kb-picker-dialog.kb-picker-closing{animation:pairKbPickerExit 150ms var(--ds-ease-in-out,ease) both;pointer-events:none}
    dialog.kb-dialog.kb-picker-dialog.kb-picker-closing::backdrop{animation:pairKbPickerBackdrop 150ms var(--ds-ease-in-out,ease) reverse both;pointer-events:none}
    @keyframes pairKbPickerOpen{from{opacity:0;transform:scale(.98)}to{opacity:1;transform:scale(1)}}@keyframes pairKbPickerExit{from{opacity:1;transform:scale(1)}to{opacity:0;transform:scale(.98)}}@keyframes pairKbPickerBackdrop{from{opacity:0}to{opacity:1}}
    .kb-picker-dialog .kb-picker-layout{max-height:calc(var(--kb-picker-height,520px) - 2px);min-height:0;display:grid;grid-template-rows:auto auto auto auto minmax(76px,auto) auto auto;gap:8px;padding:14px 16px 15px;font-family:inherit;overflow:auto}
    .kb-picker-dialog .kb-picker-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.kb-picker-dialog .kb-picker-head h2{font-size:16px;line-height:24px;font-weight:550;letter-spacing:normal;margin:0}.kb-picker-dialog .kb-picker-head p{font-size:12px;margin:2px 0 0}.kb-picker-dialog .kb-picker-head .kb-btn{padding:6px;border:0;background:transparent}
    .kb-picker-controls,.kb-picker-inventory-head,.kb-picker-footer{display:flex;align-items:center;justify-content:space-between;gap:12px}
    .kb-picker-controls{min-width:0}.kb-picker-segments{position:relative;isolation:isolate;display:flex;align-items:stretch;padding:3px;border:1px solid var(--kb-line);background:var(--kb-soft);border-radius:var(--dsw-radius-sm,8px);flex:none}
    .kb-picker-segments .kb-picker-indicator{position:absolute;z-index:-1;inset:3px auto 3px 3px;width:calc((100% - 6px)/2);background:var(--kb-panel);border-radius:6px;box-shadow:0 1px 4px #00000014;transition:transform .16s var(--ds-ease-in-out,ease);pointer-events:none}
    .kb-picker-segments[data-mode=documents] .kb-picker-indicator{transform:translateX(100%)}
    .kb-picker-segments button{font-family:inherit;font-size:13px;line-height:1.5;min-width:88px;padding:6px 9px;border:0;border-radius:6px;background:transparent;color:var(--kb-dim);cursor:pointer}
    .kb-picker-segments button[aria-selected=true]{color:var(--kb-fg);font-weight:600}.kb-picker-segments button:disabled{opacity:.5;cursor:default}
    .kb-picker-search{min-width:0;width:min(284px,48%);display:flex;align-items:center;gap:7px;padding:4px 8px;border:1px solid var(--kb-line);border-radius:var(--dsw-radius-sm,8px);color:var(--kb-dim);background:var(--kb-panel)}
    .kb-picker-search:focus-within{border-color:var(--kb-green);box-shadow:0 0 0 2px color-mix(in srgb,var(--kb-green) 12%,transparent)}
    .kb-picker-search input{font:inherit;font-size:13px;min-width:0;flex:1;padding:4px 0;border:0;color:var(--kb-fg);background:transparent;outline:0!important}.kb-picker-search input::-webkit-search-cancel-button{display:none}
    .kb-picker-dialog .kb-picker-search .kb-btn{font-size:11px;padding:3px 4px;min-height:0;border:0;background:transparent;gap:3px}.kb-picker-search .kb-btn svg{width:13px;height:13px}
    .kb-picker-context{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px;min-height:28px}.kb-picker-context label{display:inline-flex;gap:8px;align-items:center;color:var(--kb-dim);max-width:100%}.kb-picker-context select{font-size:12px;max-width:min(240px,100%);padding:4px 8px;border-radius:7px;border:1px solid var(--kb-line);background:var(--kb-panel);color:var(--kb-fg)}
    .kb-picker-suggestion{font-size:11px;color:var(--kb-green)}
    .kb-picker-inventory-head{font-size:11px;color:var(--kb-dim);min-height:16px;line-height:1.4}.kb-picker-list{min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;border:1px solid var(--kb-line);border-radius:var(--dsw-radius-md,12px)}
    .kb-picker-mode-library{animation:pairKbPickerListLibrary 120ms var(--ds-ease-in-out,ease)}.kb-picker-mode-documents{animation:pairKbPickerListDocs 120ms var(--ds-ease-in-out,ease)}
    @keyframes pairKbPickerListLibrary{from{opacity:.6}to{opacity:1}}@keyframes pairKbPickerListDocs{from{opacity:.6}to{opacity:1}}
    .kb-picker-list>div:has(>.kb-picker-row):not(:last-child){border-bottom:0}
    .kb-picker-dialog .kb-picker-row{display:flex;align-items:center;gap:9px;min-height:53px;padding:7px 12px;border-bottom:1px solid var(--kb-line);color:var(--kb-fg);font:inherit;font-size:13px;cursor:pointer;transition:background-color var(--ds-transition-duration-fast,.1s) var(--ds-ease-in-out,ease)}
    .kb-picker-dialog .kb-picker-row:not(.selected):hover{background:var(--kb-soft)}.kb-picker-dialog .kb-picker-row.selected{background:var(--kb-tint)}
    .kb-picker-row:has(>input:focus-visible){box-shadow:inset 0 0 0 2px var(--kb-green)}
    .kb-picker-row input{flex:none;width:16px;height:16px;margin:0;accent-color:var(--fm-accent)}
    .kb-picker-row:has(>input:disabled){cursor:default}.kb-picker-list[aria-busy=true] .kb-picker-row:not(.selected){opacity:.7}
    .kb-picker-file{display:grid;place-items:center;flex:none;width:29px;height:31px;border-radius:6px;background:var(--kb-soft);color:var(--kb-green)}
    .kb-picker-file.kb-picker-pdf{color:light-dark(#a33e36,#f29f91);background:light-dark(#faeae7,#4a2e2b)}.kb-picker-file.kb-picker-word{color:light-dark(#366aab,#9abef2);background:light-dark(#e9f1fc,#293d57)}.kb-picker-file.kb-picker-excel{color:light-dark(#418250,#94d6a1);background:light-dark(#e6f4e9,#2c4834)}.kb-picker-file.kb-picker-ppt{color:light-dark(#b56535,#edb087);background:light-dark(#fff0e6,#503a2c)}.kb-picker-file.kb-picker-text{color:light-dark(#596d7e,#b8c7d4);background:light-dark(#edf1f5,#373f46)}
    .kb-picker-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}.kb-picker-row-text strong{font-size:13px;font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kb-picker-row-text small,.kb-picker-row-end{font-size:11px;color:var(--kb-dim);white-space:nowrap}.kb-picker-row-text small{overflow:hidden;text-overflow:ellipsis}
    .kb-picker-more{display:flex;justify-content:center;padding:8px}.kb-picker-more .kb-btn{border:0;background:transparent;color:var(--kb-green);font-size:12px}
    .kb-picker-empty{height:100%;display:grid;justify-items:center;align-content:center;text-align:center;padding:16px;gap:5px;color:var(--kb-dim)}.kb-picker-empty strong{font-size:14px;color:var(--kb-fg)}.kb-picker-empty p{font-size:12px;margin:0}
    .kb-picker-selected{min-width:0;min-height:29px;max-height:65px;overflow:auto;display:flex;align-items:flex-start;gap:8px;font-size:11px}.kb-picker-selected>span{white-space:nowrap;padding-block:4px}.kb-picker-selected>small{padding-block:4px}
    .kb-picker-set{display:flex;flex-wrap:wrap;gap:6px;min-width:0}.kb-picker-dialog .kb-picker-set .kb-btn{gap:4px;padding:3px 7px;min-height:0;max-width:220px;font-size:11px;border-radius:7px;background:var(--kb-tint);border-color:color-mix(in srgb,var(--kb-green) 18%,var(--kb-line));color:var(--kb-green)}.kb-picker-set .kb-btn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kb-picker-set .kb-btn svg{width:12px;height:12px;flex:none}
    .kb-picker-footer{padding-top:12px;border-top:1px solid var(--kb-line);gap:9px}.kb-picker-confirm-summary{min-width:110px;display:flex;flex-direction:column;gap:2px}.kb-picker-confirm-summary strong{font-size:13px;font-weight:550}.kb-picker-confirm-summary small{font-size:11px}.kb-picker-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px}.kb-picker-dialog .kb-picker-actions .kb-btn{font-size:12px;white-space:nowrap}.kb-picker-dialog .kb-picker-actions .kb-primary{min-width:80px}
    @media(max-width:700px){.kb-picker-dialog .kb-picker-layout{padding:12px;gap:7px}.kb-picker-controls{flex-wrap:wrap;gap:8px}.kb-picker-search{width:100%}.kb-picker-row-end{display:none}.kb-picker-confirm-summary{min-width:90px}.kb-picker-footer{align-items:flex-start}.kb-picker-actions{gap:6px}.kb-picker-dialog .kb-picker-actions .kb-btn{padding:5px 8px}}
    @media(prefers-reduced-motion:reduce){dialog.kb-dialog.kb-picker-dialog,dialog.kb-dialog.kb-picker-dialog::backdrop,dialog.kb-dialog.kb-picker-dialog.kb-picker-closing,dialog.kb-dialog.kb-picker-dialog.kb-picker-closing::backdrop{animation:none}.kb-picker-segments .kb-picker-indicator,.kb-picker-dialog .kb-picker-row{transition:none}.kb-picker-mode-library,.kb-picker-mode-documents{animation:none}}


  `

  // A footer action is navigation, not another panel. All selection state belongs to PAIR's layout.
  function LibraryFooter({wide,t,usePanelInfo,openLibrary}){
    const current=usePanelInfo(panel=>panel.activePanelId===panelId),label=t('title')
    return h('button',{type:'button',className:'pairKbLiteFooter','aria-label':label,
      'aria-current':current?'page':undefined,title:wide?undefined:label,'data-wide':wide?'true':'false',
      onClick:openLibrary},h(Icon,{size:wide?16:18}),wide&&h('span',null,label))
  }
  const footerCss=`
    /* The contract is the footer slot, never the Settings DOM, a list index or absolute coordinates.
       Stack optional co-occupants (e.g. a Cordis runtime notice) in this seat in registry order. */
    :where(div:has(> [data-slot="sidebar.footer.action"] .pairKbLiteFooter)){flex-direction:column}
    .pairKbLiteFooter{box-sizing:border-box;flex:none;display:flex;align-items:center;width:100%;
      min-width:0;height:42px;gap:var(--dsh-sidebar-label-gap);padding:0 calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset));
      border:0;border-inline:var(--dsh-sidebar-paint-inset) solid transparent;border-radius:var(--dsw-radius-md);
      background:transparent;background-clip:padding-box;color:var(--dsw-alias-label-primary);font:inherit;
      font-size:14px;line-height:22px;text-align:start;cursor:pointer}
    .pairKbLiteFooter svg{flex:none}
    .pairKbLiteFooter span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .pairKbLiteFooter[data-wide="false"]{align-self:center;width:36px;height:36px;justify-content:center;padding:0;border:0}
    .pairKbLiteFooter[aria-current="page"]{background-color:var(--dsw-alias-interactive-bg-hover);font-weight:600}
    .pairKbLiteFooter:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}
    @media(hover:hover){.pairKbLiteFooter:hover{background-color:var(--dsw-alias-interactive-bg-hover)}}
  `
  function apply(ctx){
    const sessionStore=ctx.uiSession.adapter.current
    let nativeHost=null
    ctx.inject(['sessions','uiWorkspace','workspaces'],c=>{
      const candidate=nativePanelHost(c,sessionStore);if(!candidate)return
      nativeHost=candidate
      c.effect(()=>()=>{candidate.close();if(nativeHost===candidate)nativeHost=null},'KB Lite: release native companion')
      c.effect(()=>c.slots.inject(panelSlot,()=>c.slots.register({name:panelSlot},NativePanelConversation)),'KB Lite: native scoped conversation')
    })
    ctx.effect(()=>ctx.locale.register(panelId,kbLocale),'KB Lite: locale')
    ctx.effect(()=>{const el=document.createElement('style');el.dataset.pairKbLite='1';el.textContent=css+footerCss+pickerCss;document.head.appendChild(el);return()=>el.remove()},'KB Lite: scoped presentation')
    ctx.effect(()=>ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:panelId,locale:panelId,children:{[panelSlot]:{kind:'single',scope:'session'}},inject:()=>({sessionStore,nativeHost,pdfT:ctx.locale.bind('sidebarPdf'),projects:ctx.get?.('workspaces')?.list,notifyScope:()=>ctx.get?.('pairKbLiteUi')?.invalidate?.()})},Manager)),'KB Lite: native main')
    ctx.effect(()=>ctx.slots.inject('sidebar.footer.action',()=>ctx.slots.register({name:'sidebar.footer.action',id:panelId,order:100,locale:panelId,inject:()=>({openLibrary:()=>ctx.layout.selectPanel(panelId)})},LibraryFooter)),'KB Lite: single library entry above Settings')
    // A session-scoped native seat. Merely mounting the chat reads at most a
    // content-free effective scope; it never transfers any capability to an Agent.
    ctx.effect(()=>ctx.slots.inject('conversation.input.left',()=>ctx.slots.register({name:'conversation.input.left',id:'pair-kb-lite-library',order:40,inject:sessionId=>({sessionId,sessionStore,pdfT:ctx.locale.bind('sidebarPdf'),projectFor:()=>ctx.get?.('workspaces')?.list?.getSnapshot()?.items.find(w=>w.sessionIds.includes(sessionId))?.workspaceId,onChange:()=>ctx.get?.('pairKbLiteUi')?.invalidate?.(),watchScope:fn=>ctx.get?.('pairKbLiteUi')?.subscribeScope?.(fn)})},ChatKnowledgeSeat)),'KB Lite: choose knowledge for the real conversation')
    ctx.inject(['contextMenus','workspaces'],registerProjectKnowledge)
    ctx.inject(['sidebarRight','sidebarRightTabs'],c=>registerRight(c,sessionStore))
    ctx.inject(['sidebarRight','inputTriggers'],c=>MentionSource(c))
  }

  // Other client plugins can signal a scope boundary or ask for a reveal, but cannot supply nodes/citations.
  function createContextUi(ctx,sessionStore){
    const listeners=new Set(),seen=new Set(),cacheListeners=new Set(),focusListeners=new Set(),demands=new Map(),scopeDemands=new Set(),mounted=ctx.sidebarRight.mounted
    const blank={stamp:null,snap:null,hops:1,enabled:false,loaded:false,error:''}
    let alive=true,epoch=0,inflight=null,timer=null,value=blank,signature=JSON.stringify(blank),focusValue=null,lastFullAt=0
    const sid=()=>{const s=mounted.getSnapshot();return alive&&s&&sessionStore.getSnapshot()?.key===s&&!document.hidden&&navigator.onLine!==false?s:null}
    const publish=next=>{const sig=JSON.stringify(next);if(sig===signature)return;value=next;signature=sig;for(const l of [...cacheListeners])l()}
    const cache=Object.freeze({getSnapshot:()=>value,subscribe(l){cacheListeners.add(l);return()=>cacheListeners.delete(l)}})
    const focus=Object.freeze({getSnapshot:()=>focusValue,subscribe(l){focusListeners.add(l);return()=>focusListeners.delete(l)}})
    const publishFocus=v=>{focusValue=v;for(const l of [...focusListeners])l()}
    const consumeFocus=v=>{if(focusValue===v)publishFocus(null)}
    function requestFocus(ref,snap){const live=value.snap,source=refIn(live?.citationAttachment,ref)
      if(!alive||!live||sid()!==snap.scope.sessionId||fingerprint(live.scope)!==fingerprint(snap.scope)||live.citationAttachment?.answerMessageId!==snap.citationAttachment?.answerMessageId||!source||source.sourceSha256!==ref.sourceSha256)return false
      publishFocus({key:fingerprint(live.scope),ref:source});try{ctx.sidebarRight.openTab(tabKind);return true}catch{publishFocus(null);return false}}
    const clearCache=()=>{epoch++;inflight?.controller.abort();inflight=null;lastFullAt=0;publishFocus(null);publish(blank)}
    const schedule=()=>{if(alive&&(demands.size||scopeDemands.size)&&timer===null)timer=setTimeout(()=>{timer=null;void refresh().finally(schedule)},1200)}
    const invalidate=()=>{clearCache();for(const l of [...listeners])l();schedule()}
    const scopeEvents={subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener)}}
    const desiredHops=()=>[...demands.values()].includes(2)?2:1
    const revealMarker=stamp=>JSON.stringify([stamp.scope.sessionId,stamp.scope.projectId,stamp.scope.taskId,stamp.scope.grantGeneration,stamp.scope.selectionEpoch,stamp.selectedVaultId])
    const guardMatches=(stamp,expected)=>!expected||expected.expectedVaultId===stamp.selectedVaultId&&JSON.stringify(expected.ifScope)===JSON.stringify(scopeStamp(stamp.scope))
    function refresh(expected=null,forReveal=false){
      const session=sid();if(!session){clearCache();return Promise.resolve(null)}
      if(inflight)return inflight.promise
      const n=epoch,c=new AbortController(),record={controller:c,promise:null};inflight=record
      const valid=()=>alive&&n===epoch&&!c.signal.aborted&&sid()===session
      record.promise=(async()=>{try{
        const stamp=await request('scope',null,c.signal,{sessionId:session});if(!valid())return null
        if(stamp.scope?.sessionId!==session||!scopeStamp(stamp.scope)){publish({...blank,loaded:true});return null}
        const old=value.snap,nextAuth=fingerprint({...stamp.scope,vaultId:stamp.selectedVaultId,snapshotId:stamp.snapshotId??null})
        if(old&&fingerprint(old.scope)!==nextAuth){publishFocus(null);publish({...blank,stamp,enabled:stamp.capabilities?.canShowContext===true})}
        if(stamp.capabilities?.canShowContext!==true||!stamp.selectedVaultId){publish({...blank,stamp,loaded:true});return null}
        if(!forReveal&&!demands.size){publish({...blank,stamp,loaded:true,enabled:true});return {stamp,skipped:true}}
        if(expected&&!guardMatches(stamp,expected)){publish({...blank,stamp,enabled:true});return null}
        if(forReveal&&!demands.size&&seen.has(revealMarker(stamp))){if(scopeDemands.size)publish({...blank,stamp,loaded:true,enabled:true});return {stamp,skipped:true}}
        const hops=desiredHops()
        // On a still-mounted task, a cheap authenticated scope check suffices for
        // a short steady-state interval. Hints and changed stamps refresh at once;
        // periodically re-authorize the full snapshot even without notifications.
        if(!forReveal&&stamp.snapshotId&&value.snap&&fingerprint(value.snap.scope)===nextAuth&&value.hops===hops&&Number.isSafeInteger(stamp.sequence)&&stamp.sequence===value.stamp?.sequence&&Date.now()-lastFullAt<4500){publish({...value,stamp});return {stamp,snap:value.snap}}
        const raw=await request('context',{hops,ifScope:scopeStamp(stamp.scope),expectedVaultId:stamp.selectedVaultId},c.signal);if(!valid())return null
        const snap=normalizeContext(raw,session,stamp);if(!snap){publish({...blank,stamp,loaded:true,enabled:true});return null}
        if(value.snap&&fingerprint(value.snap.scope)===fingerprint(snap.scope)&&snap.sequence<value.snap.sequence){publish({...blank,stamp,loaded:true,enabled:true,error:'当前任务的知识状态已改变。'});return null}
        lastFullAt=Date.now();publish({stamp,snap,hops,enabled:true,loaded:true,error:''});return {stamp,snap}
      }catch(e){if(valid())publish({...blank,loaded:true,error:e.message||'未能读取知识上下文。'});return null}
      finally{if(inflight===record)inflight=null}})()
      return record.promise
    }
    function observe(hops=1){
      const d=Symbol();demands.set(d,hops===2?2:1);void refresh();schedule()
      let open=true;const stop=()=>{if(!open)return;open=false;demands.delete(d);if(!demands.size&&!scopeDemands.size){clearTimeout(timer);timer=null;clearCache()}};stop.setHops=h=>{if(!open)return;const next=h===2?2:1;if(demands.get(d)===next)return;demands.set(d,next);void refresh();schedule()};return stop
    }
    function observeScope(){const d=Symbol();scopeDemands.add(d);if(scopeDemands.size===1&&!demands.size){void refresh();schedule()}let open=true;return()=>{if(!open)return;open=false;scopeDemands.delete(d);if(!demands.size&&!scopeDemands.size){clearTimeout(timer);timer=null;clearCache()}}}
    async function reveal(expected=null){
      const session=sid();if(!session)return false
      const n=epoch,result=await refresh(expected,true)
      if(!alive||n!==epoch||sid()!==session||!result||!guardMatches(result.stamp,expected))return false
      const marker=revealMarker(result.stamp)
      if(seen.has(marker))return true
      if(!result.snap?.nodes.some(x=>x.mark!=='related')||seen.size>=256)return false
      seen.add(marker);ctx.sidebarRight.openTab(tabKind);return true
    }
    const dispose=()=>{alive=false;clearTimeout(timer);timer=null;demands.clear();scopeDemands.clear();invalidate();seen.clear();listeners.clear();cacheListeners.clear();focusListeners.clear()}
    return {publicApi:Object.freeze({invalidate,subscribeScope:scopeEvents.subscribe,revealForCurrentUse:()=>reveal()}),revealFromHint:s=>reveal(s),scopeEvents,cache,focus,consumeFocus,requestFocus,observe,observeScope,revalidate:()=>refresh(),clearCache,dispose}
  }

// Native PAIR's ThemePresenter owns the resolved document color-scheme (including
// “system”) and semantic token overrides. Do not consult the OS or keep a second
// preference. All independently mounted panels, chat citations and dialogs get
// the same palette. light-dark() fallbacks follow the presenter's actual scheme.
const hostThemeCss=`
.pairKBLite,.kb-dialog{
  color-scheme:inherit;
  --kb-bg:var(--dsw-alias-bg-base,Canvas);
  --kb-panel:var(--dsw-alias-bg-layer-1,Canvas);
  --kb-fg:var(--dsw-alias-label-primary,CanvasText);
  --kb-dim:var(--dsw-alias-label-secondary,light-dark(#58665c,#b4c0b8));
  --kb-line:var(--dsw-alias-border-l3,light-dark(#dce3dd,#3e4842));
  --kb-soft:var(--dsw-alias-bg-module-platform,light-dark(#f4f6f5,#28332d));
  --kb-tint:var(--dsw-alias-state-business-tertiary,light-dark(#e7f6ed,#283f32));
  --kb-green:var(--dsw-alias-label-primary-bluish,light-dark(#08713b,#9ad9b3));
  --fm-accent:var(--dsw-alias-button-primary-fill,light-dark(#08713b,#276b46));
  --kb-button-ink:var(--dsw-alias-label-primary-foreground,white);
  --kb-button-hover:var(--dsw-alias-button-primary-hover,light-dark(#06542d,#348458));
  --fm-note:var(--kb-dim);--kc-accent:var(--kb-green);
  --kb-warn:var(--dsw-alias-state-warn-label,light-dark(#805718,#f0d5a0));
  --kb-warm:var(--dsw-alias-state-warn-tertiary,light-dark(#fffaf0,#3b3223));
  --kb-warn-border:color-mix(in srgb,var(--kb-warn) 30%,var(--kb-panel));
  --kb-choice:var(--kb-warn);--kb-found:light-dark(#276d9e,#88bee5);--kb-read:light-dark(#087971,#83d6c8);
  --kc-cite:light-dark(#7355a7,#c0a5f0);--kc-cite-ink:light-dark(#583c8d,#e4d6f8);
  --kc-cite-bg:color-mix(in srgb,var(--kc-cite) 9%,var(--kb-panel));
  --kc-cite-border:color-mix(in srgb,var(--kc-cite) 34%,var(--kb-panel));
}
`
const css=hostThemeCss+".pairKBLite.kb-native-distill{appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;padding:4px 6px;border-radius:5px}.pairKBLite.kb-native-distill:hover{background:var(--kb-soft,#eef2ef)}.kb-dialog .kb-excerpt{white-space:pre-wrap;overflow-wrap:anywhere;max-height:18rem;overflow:auto;font:inherit;line-height:1.65;background:var(--kb-soft,#f5f7f6);padding:12px 16px;border-radius:8px}.pairKBLite.kb-citation-tail{margin:8px 0;padding:10px 12px;border:1px solid var(--kb-line,#dce3dd);border-radius:9px;background:var(--kb-panel,#fff)}.pairKBLite.kb-citation-tail strong{font-size:14px}.pairKBLite.kb-citation-tail .kb-btn{font-size:13px;text-align:left;white-space:normal}.pairKBLite.kb-citation-tail .kb-muted{font-size:13px;margin:5px 0 9px}.pairKBLite,.kb-dialog{color:var(--kb-fg);font:15px/1.55 system-ui,-apple-system,\"Segoe UI\",\"Microsoft YaHei UI\",sans-serif;box-sizing:border-box;color-scheme:inherit}\n.pairKBLite *,.kb-dialog *{box-sizing:border-box}.pairKBLite h1,.pairKBLite h2,.pairKBLite h3,.kb-dialog h2,.kb-dialog h3{margin:0;font-weight:650;line-height:1.25;letter-spacing:-.025em}.pairKBLite h1{font-size:clamp(28px,4vw,38px);margin-top:6px}.pairKBLite h2,.kb-dialog h2{font-size:22px}.pairKBLite h3,.kb-dialog h3{font-size:17px}.pairKBLite p,.kb-dialog p{margin:.35em 0 .7em}.kb-main{height:100%;overflow:auto;background:var(--kb-bg)}.kb-wrap{max-width:1120px;margin:auto;padding:clamp(18px,4vw,52px)}.kb-head{padding:0 0 22px;border-bottom:1px solid var(--kb-line)}.kb-eyebrow{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:var(--kb-green)}.kb-liteword{font-weight:420;color:var(--kb-dim)}.kb-line,.kb-actions,.kb-control,.kb-sectionbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.kb-actions{justify-content:flex-end;gap:8px}.kb-btn,.kb-tabs button,.kb-note,.kb-link,.kb-result,.kb-inline,.kb-toggle button,.kb-nodeList button{appearance:none;font:inherit;color:inherit;cursor:pointer}.kb-btn{border:1px solid var(--kb-line);border-radius:8px;background:var(--kb-panel);padding:8px 13px;display:inline-flex;align-items:center;justify-content:center;gap:7px;white-space:nowrap;font-size:14px}.kb-primary{background:var(--fm-accent);color:var(--kb-button-ink);border-color:var(--fm-accent)}.kb-btn:not(:disabled):hover,.kb-note:hover,.kb-result:hover,.kb-nodeList button:hover,.kb-tabs button:hover{background:var(--kb-soft)}.kb-primary:not(:disabled):hover{background:var(--kb-button-hover)}.pairKBLite :disabled,.kb-dialog :disabled{cursor:not-allowed;opacity:.56}.pairKBLite :focus-visible,.kb-dialog :focus-visible{outline:2px solid var(--kb-green);outline-offset:3px}.kb-control{padding:18px 0;justify-content:flex-start}.kb-vault{display:grid;gap:4px;color:var(--kb-dim);font-size:13px;min-width:180px}.pairKBLite select,.kb-dialog select,.kb-field input,.kb-field textarea{background:var(--kb-panel);border:1px solid var(--kb-line);border-radius:7px;padding:8px 10px;font:inherit;color:var(--kb-fg)}.kb-control select{font-size:15px}.kb-search{display:flex;align-items:center;gap:9px;background:var(--kb-panel);border:1px solid var(--kb-line);border-radius:8px;padding:0 3px 0 12px;flex:1 1 210px;align-self:flex-end;max-width:520px}.kb-search input{background:transparent;border:0;min-width:50px;flex:1;color:var(--kb-fg);font:inherit}.kb-search .kb-btn{border:0;padding:7px 9px}.kb-muted{font-size:14px;color:var(--kb-dim)}.kb-sectionbar{border-bottom:1px solid var(--kb-line);padding:9px 0}.kb-sectionbar>.kb-btn{border:0;background:transparent;color:var(--kb-dim)}.kb-tabs{display:flex;gap:5px}.kb-tabs button,.kb-toggle button{border:0;border-radius:6px;background:transparent;padding:7px 13px;display:inline-flex;align-items:center;gap:6px;font-size:14px}.kb-tabs [aria-selected=true],.kb-toggle [aria-pressed=true]{background:var(--kb-tint);color:var(--kb-green);font-weight:650}.kb-sectionhead{padding:21px 0 12px}.kb-sectionhead p{margin:.2em 0 0}.kb-empty{background:var(--kb-panel);margin:20px 0;padding:clamp(22px,5vw,46px);border:1px solid var(--kb-line);border-radius:13px;text-align:center}.kb-empty p{max-width:38em;margin:8px auto 15px;color:var(--kb-dim)}.kb-mark,.kb-fileicon{background:var(--kb-tint);color:var(--kb-green);display:inline-grid;place-items:center;border-radius:8px}.kb-mark{width:44px;height:44px;margin-bottom:14px}.kb-fileicon{width:36px;height:40px;flex:none}.kb-docs,.kb-list,.kb-nodeList{padding:0;margin:0;list-style:none}.kb-docs{border:1px solid var(--kb-line);border-radius:10px;background:var(--kb-panel)}.kb-doc{display:flex;align-items:center;gap:12px;padding:14px 16px}.kb-doc+.kb-doc,.kb-list li+li{border-top:1px solid var(--kb-line)}.kb-doc p{margin:1px 0}.kb-doc input{width:16px;height:16px;accent-color:var(--kb-green)}.kb-grow{flex:1;min-width:0}.kb-docmeta{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.kb-link,.kb-inline{padding:0;border:0;background:transparent;text-align:left;font-weight:630}.kb-link{overflow-wrap:anywhere}.kb-inline{color:var(--kb-green);text-decoration:underline;text-underline-offset:3px}.kb-chip{display:inline-block;border-radius:99px;padding:2px 8px;font-size:12px;font-weight:600;background:var(--kb-soft);color:var(--kb-dim)}.kb-chip.green,.kb-chip.cite{background:var(--kb-tint);color:var(--kb-green)}.kb-chip.amber,.kb-warning,.kb-chip.choice{background:var(--kb-warm);color:var(--kb-warn)}.kb-warning,.kb-reviewbar{padding:9px 13px;border-radius:7px}.kb-reviewbar{background:var(--kb-soft);margin-top:12px;display:flex;align-items:center;justify-content:space-between;gap:10px}.kb-live:empty{display:none}.kb-live p{font-size:14px}.kb-wiki{display:grid;grid-template-columns:minmax(140px,26%) 1fr;gap:22px;padding-top:22px}.kb-tree{border-right:1px solid var(--kb-line);padding-right:15px;min-width:0}.kb-tree details{margin:.35em 0 .35em .25em}.kb-tree summary{font-size:14px;color:var(--kb-dim);cursor:pointer}.kb-note{display:block;width:100%;text-align:left;border:0;border-radius:6px;background:none;padding:5px 8px;overflow-wrap:anywhere}.kb-active{background:var(--kb-tint);color:var(--kb-green)}.kb-article{min-width:0;max-width:75ch}.kb-article h2{margin:8px 0 12px}.kb-prose{font-size:16px;line-height:1.75;overflow-wrap:anywhere}.kb-prose h3,.kb-prose h4{margin:1em 0 .4em}.kb-prose p{white-space:pre-line}.kb-prose .kb-bullet{margin:.22em 0 .3em .6em}.kb-prose pre,.kb-diff pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.55 ui-monospace,monospace;background:var(--kb-soft);padding:10px;border-radius:6px}.kb-source{border-top:1px solid var(--kb-line);padding-top:13px;margin-top:18px}.kb-source .kb-btn{margin:4px 6px 0 0}.kb-frame{color-scheme:inherit;display:block;width:100%;height:clamp(390px,65vh,900px);border:1px solid var(--kb-line);border-radius:10px;background:var(--kb-panel);margin:16px 0}.kb-results{margin:20px 0}.kb-result{width:100%;display:flex;align-items:baseline;gap:10px;background:var(--kb-panel);border:0;border-bottom:1px solid var(--kb-line);text-align:left;padding:11px 8px}.kb-results h3{margin:15px 0 6px}.kb-dialog{margin:auto;color:var(--kb-fg);padding:0;background:var(--kb-panel);border:1px solid var(--kb-line);border-radius:12px;max-width:min(540px,93vw);width:100%;max-height:85vh;box-shadow:0 15px 50px #15221826}.kb-dialog::backdrop{background:var(--dsw-alias-bg-mask-1,#17281b55)}.kb-dialog-body{padding:22px}.kb-dialog-body>header{margin-bottom:17px}.kb-wide{max-width:min(880px,94vw)}.kb-field{display:grid;gap:6px;margin:14px 0}.kb-field input,.kb-field select,.kb-field textarea{width:100%}.kb-split{display:grid;grid-template-columns:1fr 1fr;gap:12px}.kb-split>div{min-width:0}.kb-list li,.kb-diff section{padding:10px 0}.kb-evidence{margin:8px 0;overflow-wrap:anywhere}.kb-evidence blockquote{margin:10px 0;border-left:3px solid var(--kb-green);background:var(--kb-soft);padding:10px 13px;white-space:pre-wrap}.kb-context{padding:18px;overflow:auto;max-height:100%;background:var(--kb-bg);min-height:100%;overflow-wrap:anywhere}.kb-context h2{font-size:24px;margin:6px 0}.kb-context .kb-empty{padding:20px 14px}.kb-miniGraph{width:100%;height:auto;display:block;background:var(--kb-panel);border:1px solid var(--kb-line);border-radius:8px;margin:9px 0}.kb-dot circle{stroke:var(--kb-fg);fill:var(--kb-soft)}.kb-dot.cite circle{fill:var(--kb-green)}.kb-dot.choice circle{fill:var(--kb-choice)}.kb-dot.found circle{fill:var(--kb-found)}.kb-dot text{fill:var(--kb-fg);font-size:8px}.kb-edge{stroke:var(--kb-line);stroke-width:1.3}.kb-nodeList button{border:0;border-bottom:1px solid var(--kb-line);background:transparent;width:100%;padding:8px 2px;text-align:left;display:flex;align-items:center;gap:7px;justify-content:space-between}.kb-context .kb-toggle{display:flex}.kb-toggle button{padding:3px 7px}.kb-nodeList button[aria-pressed=true]{color:var(--kb-green)}\n@media(max-width:620px){.kb-wrap{padding:17px}.kb-control{gap:9px}.kb-doc{padding:11px 8px;gap:7px}.kb-fileicon{display:none}.kb-docmeta{flex-direction:column;align-items:flex-end}.kb-wiki{grid-template-columns:1fr;gap:12px}.kb-tree{max-height:160px;overflow:auto;border-right:0;border-bottom:1px solid var(--kb-line)}.kb-tabs button{padding:6px 8px}.kb-split{grid-template-columns:1fr}.kb-dialog-body{padding:15px}}\n\n.pairKBLite .kb-schemaGroup{margin-block:1.3rem}.pairKBLite .kb-schemaRows{display:grid;gap:.7rem}.pairKBLite .kb-schemaRow{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));align-items:start;gap:.75rem;border:1px solid var(--kb-line);border-radius:.5rem;padding:.7rem}.pairKBLite .kb-schemaRow legend{color:var(--kb-dim);padding:0 .3rem}.pairKBLite .kb-schemaRow label{margin:0}.kb-context>.kb-btn{margin:.35rem 0}.pairKBLite .kb-schemaGroup > .kb-btn{margin-top:.5rem}\n.pairKBLite .kb-excerpt{white-space:pre-wrap;overflow-wrap:anywhere;max-height:18rem;overflow:auto;font:inherit;line-height:1.65;background:var(--kb-soft);padding:12px 16px;border-radius:8px}.pairKBLite .kb-system>summary{font-weight:600;cursor:pointer;padding:12px 0}.pairKBLite .kb-system{border-top:1px solid var(--kb-line)}.pairKBLite .kb-diff>section{margin-bottom:20px}"+"/* Native scoped companion. Host still controls docking, width and fullscreen. */\n.pairKBLite.kb-family-context{box-sizing:border-box;min-width:0;padding:14px 13px 22px;background:var(--kb-panel);overflow-y:auto;overflow-x:hidden;font-size:14px;line-height:1.5;font-family:inherit}\n.kb-family-context h2{display:flex;align-items:center;gap:6px;font-size:16px;letter-spacing:0;line-height:1.35}.kb-family-context h2 svg{color:var(--kc-accent)}.kb-family-context h3{font-size:15px;letter-spacing:0;line-height:1.45}\n.kb-family-context-head,.kb-family-section{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}.kb-family-context-head{padding-bottom:13px}.kb-family-context-head .kb-context-note{white-space:nowrap;color:var(--kb-dim);font-size:11px}\n.kb-family-context .kb-btn{padding:5px 8px;font-size:12px;white-space:normal;line-height:1.35;border-radius:5px;gap:4px}.kb-family-scope{padding:10px 11px;border:1px solid var(--kb-line);border-radius:8px}.kb-family-scope .kb-family-section+div{margin-top:4px}.kb-family-scope>.kb-btn{margin-top:7px}.kb-family-scope strong{font-size:14px;overflow-wrap:anywhere}\n.kb-family-scope small,.kb-family-section small,.kb-family-counts small{color:var(--kb-dim);font-size:11.5px;white-space:normal}.kb-family-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin:9px 0 8px}.kb-family-counts>div{border:1px solid var(--kb-line);padding:5px 3px;border-radius:5px;text-align:center;white-space:nowrap;color:var(--kb-dim);font-size:clamp(10px,1.15vw,12px)}.kb-family-counts b{color:var(--kb-fg);font-size:12px}\n.kb-family-counts i,.kb-family-legend i,.kb-context-mark i{width:6px;height:6px;display:inline-block;margin-right:3px;border-radius:99px;background:var(--state);flex:none}\n.kb-family-replay{border-top:1px solid var(--kb-line);padding:5px 0 8px}.kb-family-replay>.kb-family-section{min-height:30px}.kb-family-replay>.kb-family-section:first-child small{color:var(--kc-accent);font-weight:600}.kb-family-replay-track{width:48%;min-width:0;display:grid;gap:3px}.kb-family-replay-track progress{width:100%;height:6px;accent-color:var(--kc-accent)}.kb-family-play,.kb-family-zoom{display:flex;gap:4px}.kb-family-play .kb-btn{min-width:28px}.kb-family-context-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-bottom:1px solid var(--kb-line);padding-top:2px;margin-bottom:8px}.kb-family-context-tabs button{border:0;border-bottom:2px solid transparent;display:flex;gap:4px;align-items:center;justify-content:center;color:var(--kb-dim);font:inherit;font-size:13px;background:transparent;padding:10px 3px;cursor:pointer}.kb-family-context-tabs button[aria-selected=true]{border-bottom-color:var(--kc-accent);color:var(--kc-accent);font-weight:650}\n.kb-family-cites .kb-family-section{padding:5px 0 8px}.kb-family-cites .kb-family-section strong{font-size:13px}.kb-family-cite-card{width:100%;display:flex;align-items:flex-start;text-align:left;gap:8px;background:var(--kc-cite-bg);border:1px solid var(--kc-cite-border);border-left:3px solid var(--kc-cite);border-radius:7px;padding:10px 9px;color:var(--kb-fg);font:inherit;margin:0 0 7px;cursor:pointer}.kb-family-cite-card .kb-grow{flex:1;min-width:0}.kb-family-cite-card strong{display:block;font-size:13px;line-height:1.4;overflow-wrap:anywhere}.kb-family-cite-card small{display:block;color:var(--kb-dim);font-size:11.5px;line-height:1.5;margin-top:4px;overflow-wrap:anywhere}.kb-family-cite-num{background:var(--kc-cite-border);color:var(--kc-cite-ink);font-weight:700;font-size:11px;border-radius:4px;padding:2px 6px;flex:none}.kb-family-source-cta{font-size:11px;color:var(--kc-accent);white-space:normal;display:flex;align-items:center;gap:2px;max-width:65px}\n.kb-family-unused{border:1px solid var(--kb-line);border-radius:7px;margin:9px 0;padding:9px 10px}.kb-family-unused summary{cursor:pointer;font-weight:600;font-size:12px}.kb-family-unused summary small{float:right;color:var(--kb-dim);font-weight:400}.kb-family-context>.kb-family-section{margin:10px 0}.kb-context-note{font-size:11.5px;color:var(--kb-dim);line-height:1.55;overflow-wrap:anywhere}.kb-family-context .kb-family-graph{position:relative;border:1px solid var(--kb-line);border-radius:8px;background:color-mix(in srgb,var(--kb-panel) 92%,var(--kb-soft));margin:6px 0;padding:6px 5px 7px}.kb-family-graph-tools{display:flex;align-items:center;justify-content:space-between;padding:3px 5px;font-size:11px;color:var(--kb-dim);min-height:28px}.kb-family-graph-tools .kb-btn{font-size:11px;padding:4px 6px}\n.kb-family-context .kb-family-miniGraph{border:0;margin:0;background:radial-gradient(circle,var(--kb-line) .6px,transparent .7px) 0 0 / 14px 14px;min-height:168px;max-height:490px;touch-action:pan-y;overflow:visible}.kb-family-node{cursor:pointer;outline:none}.kb-family-node .ring{fill:var(--kb-panel);stroke:var(--state);stroke-width:1.25}.kb-family-node .dot{fill:var(--state);stroke:var(--kb-panel);stroke-width:1.2}.kb-family-node:focus-visible .ring{stroke-width:3}.kb-family-node text{font-size:12px;font-weight:550;fill:var(--kb-fg)}.kb-family-node .version{font-size:11px;font-weight:400;fill:var(--kb-dim)}.kb-family-edge{stroke:var(--kb-line);stroke-width:1.6}.kb-family-edge.active{stroke:var(--kb-read);stroke-width:2;stroke-dasharray:5 3}.kb-family-legend{display:flex;justify-content:center;gap:6px;flex-wrap:wrap;color:var(--kb-dim);font-size:10px;padding:6px 2px 0}.kb-family-legend span{white-space:nowrap}.kb-context-mark{color:var(--state);font-size:11px;font-weight:600;white-space:nowrap;display:inline-flex;align-items:center}\n.kb-family-node-list{border-top:1px solid var(--kb-line)}.kb-family-node-list button{padding:8px 0;gap:7px}.kb-family-node-list strong{font-size:12px;line-height:1.4;overflow-wrap:anywhere}.kb-family-node-list button>span:first-child{min-width:0}.kb-family-node-list small{display:block;color:var(--kb-dim);font-size:11px;line-height:1.45}\n.kb-family-reader{padding:8px 0}.kb-family-reader .kb-family-section{margin-bottom:10px}.kb-family-reader .kb-family-section small{text-align:right;max-width:54%}.kb-family-reader .kb-evidence{padding:12px 10px;border:1px solid var(--kb-line);border-radius:8px;margin:10px 0}.kb-family-reader .kb-evidence h3{font-size:14px}.kb-family-reader .kb-evidence blockquote{border-left-color:var(--kc-accent);font-size:13px;background:var(--kb-tint)}.kb-family-reader .kb-prose{font-size:14px}.kb-family-versions{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0}.kb-family-versions button{border:1px solid var(--kb-line);border-radius:4px;background:var(--kb-panel);color:var(--kb-dim);font:inherit;font-size:11.5px;padding:4px 6px;cursor:pointer}.kb-family-versions button[aria-pressed=true]{color:var(--kc-accent);background:var(--kb-tint);font-weight:650}\n.pairKBLite.kb-citation-tail{background:var(--kb-panel);border:0;border-top:1px solid var(--kb-line);border-radius:0;padding:13px 0}.pairKBLite.kb-citation-tail .kb-btn{background:color-mix(in srgb,var(--kc-cite) 8%,var(--kb-panel));border-color:color-mix(in srgb,var(--kc-cite) 35%,var(--kb-line));color:var(--kc-cite-ink);justify-content:flex-start}.pairKBLite.kb-citation-tail .kb-actions{justify-content:flex-start}.pairKBLite.kb-citation-tail strong{font-size:13px}\n@media only screen and (max-width:720px){.pairKBLite.kb-family-context{padding:10px}.kb-family-counts>div{font-size:11px}.kb-family-context h2{font-size:15px}}\n\n"+".kb-family-context .kb-family-graph-controls{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px}.kb-family-node-inspector{border:1px solid var(--kb-line);border-radius:8px;padding:11px;margin:10px 0}.kb-family-related{display:flex;justify-content:space-between;align-items:center;gap:10px;border:0;border-top:1px solid var(--kb-line);background:transparent;color:var(--kb-fg);font:inherit;padding:8px 0;width:100%;cursor:pointer;text-align:left}.kb-family-related small{color:var(--kb-dim);font-size:11px;display:block}.kb-family-node-inspector .kb-family-section{margin:8px 0}"
return {inject:['slots','locale','uiSession','layout'],apply}
}})
