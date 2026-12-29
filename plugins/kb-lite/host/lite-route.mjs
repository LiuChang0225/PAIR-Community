import {Fault} from './bridge.mjs'
const prefix='/api/pair-kc/v1/'
const jsonHeaders={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}
const safeErrors=new Set(['MANIFEST_SIZE_LIMIT','VERSION_LIMIT','INVALID_BATCH_ID','IMPORT_BATCH_CONFLICT','IMPORT_RECEIPT_CHANGED','MANAGED_DRAFT_NOT_READY','MANAGED_DRAFT_RECEIPT_UNAVAILABLE','MANAGED_WORKSPACE_NOT_OWNED','MANAGED_WORKSPACE_UNAVAILABLE','MANAGED_WORKSPACE_BUSY','VAULT_ALREADY_ADOPTED','KC_WRITEBACK_STAGE_OWNERSHIP_UNCONFIRMED','WINDOWS_PROFILE_STORAGE_UNAVAILABLE','KC_BINDING_LOCK_UNAVAILABLE','DOCUMENT_ARTIFACT_CANONICAL_SOURCE_MISSING','DOCUMENT_ARTIFACT_CHANGED','DOCUMENT_ARTIFACT_GRANT_REQUIRED','DOCUMENT_ARTIFACT_INVALID','DOCUMENT_ARTIFACT_NOT_FOUND','DOCUMENT_ARTIFACT_SOURCE_MISMATCH','DOCUMENT_ASSET_NOT_IMAGE','DOCUMENT_FORMAT_UNSUPPORTED','DOCUMENT_IMAGE_LIMIT','DOCUMENT_OPTIONS_INVALID','DOCUMENT_PAGE_INVALID','DOCUMENT_PROCESSOR_BUSY','DOCUMENT_PROCESSOR_UNAVAILABLE','DOCUMENT_PROCESSOR_UNQUALIFIED','DOCUMENT_PROCESS_FAILED','DOCUMENT_RESULT_EXPIRED','DOCUMENT_RESULT_STORE_BUSY','DOCUMENT_RESULT_TOO_LARGE','DOCUMENT_RESULT_UNAVAILABLE','DOCUMENT_RUNTIME_UNAVAILABLE','DOCUMENT_SOURCE_CHANGED','DOCUMENT_SOURCE_INVALID','DOCUMENT_SOURCE_TOO_LARGE','DOCUMENT_VISION_UNAVAILABLE','KC_RESULT_SCOPE_REQUIRED','KC_RESULT_INVALID','KC_RESULT_EXPIRED','KC_RESULT_MISMATCH','KC_RESULT_UNAVAILABLE','KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID','KC_WIKISKILL_ACTIVATION_BUSY','KC_WIKISKILL_ACTIVATION_RECORD_INVALID','KC_WIKISKILL_ACTIVATION_RECOVERY_REQUIRED','KC_WIKISKILL_ACTIVATION_REQUIRED','KC_WIKISKILL_ACTIVATION_STATE_CHANGED','KC_WIKISKILL_ACTIVATION_UNQUALIFIED','KC_WIKISKILL_BASELINE_CHANGED','KC_WIKISKILL_CANDIDATE_NATIVE_INVALID','KC_WIKISKILL_EVALUATION_REQUIRED','KC_WIKISKILL_NATIVE_RELOAD_PENDING','KC_WIKISKILL_PROFILE_ROOT_INVALID','KC_WIKISKILL_SKILL_CATALOG_INCOMPLETE','KC_WIKISKILL_SKILL_WRITE_DENIED','KC_WIKISKILL_TARGET_AMBIGUOUS','KC_WIKISKILL_TARGET_CHANGED','KC_WIKISKILL_TARGET_REQUIRED','KC_WIKISKILL_TARGET_UNAVAILABLE','KC_WIKISKILL_VERSION_INVALID','KC_FEDERATION_GRANT_REQUIRED','KC_FEDERATION_NOTE_NOT_FOUND','KC_FEDERATION_QUERY_INVALID','KC_FEDERATION_ROOT_OVERLAP','KC_FEDERATION_RUNTIME_UNAVAILABLE','KC_FEDERATION_SOURCE_CHANGED','KC_FEDERATION_SOURCE_OVERLAP','KC_SHARED_WRITEBACK_RECOVERY_REQUIRED','KC_SHARED_TARGET_BUSY','KC_WIKISKILL_PERSISTENCE_PROOF_INVALID','KC_WIKISKILL_PERSISTENCE_GRANT_REQUIRED','KC_WIKISKILL_SOURCE_CHANGED','KC_HUMAN_STAMP_NOTE_REQUIRED','KC_WIKISKILL_CANDIDATE_UNAVAILABLE','KC_WIKISKILL_FILE_INVALID','KC_WIKISKILL_FILE_ROLE_INVALID','KC_WIKISKILL_HUMAN_APPROVAL_REQUIRED','KC_WIKISKILL_LEDGER_UNAVAILABLE','KC_WIKISKILL_REDACTION_REQUIRED','KC_WIKISKILL_REVIEW_INVALID','KC_WIKISKILL_SCANNER_UNAVAILABLE','KC_WIKISKILL_SCOPE_REQUIRED','KC_WIKISKILL_SELECTION_REQUIRED','KC_WIKISKILL_SELECTION_UNAVAILABLE','KC_WIKISKILL_SUITE_FORMAT_INVALID','KC_WIKISKILL_TRACE_FORMAT_INVALID','KC_SHARE_KNOWN_BOUND_WRITER','KC_SHARE_SOURCE_AUTHORITY_REQUIRED','KC_SHARE_EXCLUSIVE_WINDOW_REQUIRED','KC_SHARED_JOURNAL_INVALID','KC_SHARED_LOCK_NOT_PRESENT','KC_SHARED_LOCK_NOT_EMPTY','KC_SHARED_RECOVERY_REQUIRED','KC_SHARED_TARGET_CHANGED','KC_SHARED_CANDIDATE_UNAVAILABLE','KC_FULL_LIBRARY_GRANT_REQUIRED','KC_DIRECTORY_GRANT_REQUIRED','NATIVE_KC_DIRECTORY_UNAVAILABLE','KC_DIRECTORY_ROOT_NOT_ALLOWED','KC_DIRECTORY_CHANGED','KC_IMPORT_REQUIRES_EMPTY_LIBRARY','KC_ORIGINAL_COMMAND_FAILED','KC_CANONICAL_REQUIRED','KC_COMMAND_NOT_SUPPORTED','KC_CORRECTION_APPLY_REQUIRED','KC_VAULT_LAYOUT_INVALID','KC_READ_ONLY','KC_SOURCE_MISMATCH','KC_SOURCE_NOT_FOUND','KC_SOURCE_STREAM_REQUIRED','KC_FILE_CHANGED','KC_RAW_GRANT_REQUIRED','KC_WRITEBACK_RECOVERY_REQUIRED','KC_HUMAN_STAMP_UNQUALIFIED','STATE_CHANGED','KC_SHARE_BLOCKED','KC_SHARE_DIRECTORY_OVERLAP','KC_SHARE_OUTPUT_EXISTS','KC_SHARE_OUTPUT_NAME_INVALID','KC_SHARE_SCOPE_REQUIRED','KC_SHARE_SOURCE_CHANGED','KC_SHARE_SHARED_CHANGED','KC_SHARE_CANDIDATE_UNAVAILABLE','KC_SHARE_HUMAN_APPROVAL_REQUIRED','KC_SHARE_DIRECTORY_GRANT_REQUIRED','KC_REVIEW_PAGE_INVALID','KC_WORKFLOW_RESULT_INVALID','KC_WORKFLOW_OPERATION_INVALID','KC_PURPOSE_NOT_FOUND','KC_WRITEBACK_JOURNAL_INVALID','KC_BOUND_OPERATION_UNQUALIFIED','KC_BOUND_EXTERNAL_CHANGED','KC_DIRECTORY_NO_SOURCE_FILES','SCOPE_REQUIRED','SCOPE_REVOKED','NOT_AUTHORIZED','VAULT_NOT_SELECTED','KC_BUSY','KC_TIMEOUT','VAULT_CHANGED','PUBLISHED_VIEW_CHANGED','PUBLISHED_VIEW_UNAVAILABLE','PLATFORM_READ_BOUNDARY_UNVERIFIED','INVALID_ID','INVALID_LABEL','INVALID_UPLOAD_SIZE','REQUEST_TOO_LARGE','INVALID_REQUEST','FILE_NOT_SUPPORTED','DOCUMENT_SELECTION_REQUIRED','INVALID_REVIEW_DIGEST','HUMAN_APPROVAL_REQUIRED','DRAFT_NOT_IN_SCOPE','DRAFT_TOO_LARGE','INVALID_DRAFT_PAGES','EVIDENCE_NOT_AVAILABLE','READ_SCOPE_ONLY','NOTE_OUTSIDE_SCOPE','NO_RESPONSE','PYTHON_UNAVAILABLE','PYYAML_REQUIRED','PRIVATE_SCRATCH_CLEANUP_FAILED','DRAFT_CONFLICT','REVIEW_CONFLICT','REVIEW_CHANGED','VAULT_NOT_FOUND','SOURCE_CHANGED','TEMPLATE_NOT_SUPPORTED','SOURCE_SCOPE_REQUIRED','DRAFT_AGENT_NOT_BOUND','AUTHORITY_LOST','FEATURE_NOT_QUALIFIED','INVALID_SELECTION','INVALID_FOCUS','CITATION_NOT_VERIFIED','DRAFT_MODE_MISMATCH','MANUAL_EDIT_SNAPSHOT_STALE','NOTE_EVIDENCE_INDEX_INVALID','SOURCE_SCOPE_REQUIRED','DRAFT_AGENT_NOT_BOUND','DRAFT_STALE','APPROVAL_STALE','SOURCE_EXTRACTION_UNAVAILABLE','ORIGINAL_CHANGED','VAULT_BUSY','VAULT_NOT_AUTHORIZED','DRAFT_NOT_AUTHORIZED','EVIDENCE_NOT_FOUND','TEMPLATE_UNSUPPORTED','TEMPLATE_CHANGED','FORMAT_UNSUPPORTED','OPERATION_CANCELLED','SOURCE_NOT_IN_DRAFT_SCOPE','DRAFT_CLOSED','DRAFT_CHANGED','PUBLISHED_SNAPSHOT_CHANGED','RESULT_TOO_LARGE','FULL_LIBRARY_MANAGEMENT_REQUIRED','DOCUMENT_ARCHIVED','DOCUMENT_NOT_FOUND','DOCUMENT_ACTION_UNSUPPORTED','DOCUMENT_ACTION_ALREADY_APPLIED','DISTILL_SELECTION_TOO_LARGE','DISTILL_SELECTION_REQUIRED','DISTILL_MESSAGE_UNAVAILABLE','DISTILL_CONSENT_REQUIRED','DISTILL_CONSENT_ALREADY_USED','DISTILL_EXCERPT_MISMATCH','INVALID_DISTILL_EXCERPT','DRAFT_MODE_MISMATCH','TEMPLATE_VERSION_REQUIRED'])
const forbidden=new Set(['SCOPE_REQUIRED','SCOPE_REVOKED','NOT_AUTHORIZED','HUMAN_APPROVAL_REQUIRED','VAULT_NOT_SELECTED','VAULT_CHANGED','NOTE_OUTSIDE_SCOPE','READ_SCOPE_ONLY','DRAFT_NOT_IN_SCOPE','AUTHORITY_LOST'])
function fail(code){throw new Fault(code)}
const send=(res,status,data)=>{if(!res.writableEnded&&!res.destroyed){res.writeHead(status,jsonHeaders);res.end(JSON.stringify(data))}}
async function read(req,limit){
  const declared=Number(req.headers['content-length']??0)
  if(!Number.isSafeInteger(declared)||declared<0||declared>limit)fail('REQUEST_TOO_LARGE')
  let n=0;const chunks=[]
  for await(const b of req){n+=b.length;if(n>limit)fail('REQUEST_TOO_LARGE');chunks.push(Buffer.from(b))}
  return Buffer.concat(chunks)
}
async function readJson(req){
  try{
    const b=await read(req,2*1024*1024);const j=JSON.parse(b.length?b.toString('utf8'):'{}')
    if(!j||typeof j!=='object'||Array.isArray(j))fail('INVALID_REQUEST')
    return j
  }catch(e){if(e instanceof Fault)throw e;fail('INVALID_REQUEST')}
}
const mime=new Set(['application/pdf','text/plain','text/plain; charset=utf-8','text/markdown','text/markdown; charset=utf-8','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation','text/csv','text/csv; charset=utf-8','application/vnd.ms-excel','application/octet-stream','text/html','message/rfc822'])
function sendEvidence(res,e){
  const bytes=Buffer.isBuffer(e?.bytes)?e.bytes:e?.data instanceof Uint8Array?Buffer.from(e.data):null
  const type=e?.mime??e?.mediaType??e?.mimeType
  if(!bytes||!mime.has(type)||bytes.length>128*1024*1024)fail('EVIDENCE_NOT_AVAILABLE')
  // HTML/mail originals are never active same-origin content.
  const attachment=['text/html','message/rfc822','application/octet-stream'].includes(type)
  res.writeHead(200,{'content-type':attachment?'application/octet-stream':type,...(attachment?{'content-disposition':'attachment'}:{}),'content-length':bytes.length,'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; object-src 'none'; frame-ancestors 'self'; sandbox"})
  res.end(bytes)
}
function isUiRequest(req,origin,kind){
  return req.headers.host===new URL(origin).host&&req.headers.origin===origin&&req.headers['x-pair-kc']==='1'&&String(req.headers['content-type']||'').toLowerCase().startsWith(kind)
}
export function createLiteRoute(service,getOrigin,{maxFileBytes=32*1024*1024,resolveActor=null}={}){
  return {kind:'prefix',path:prefix.slice(0,-1),auth:'required',handler:async(req,res,peer)=>{
    const abort=new AbortController(),disconnect=()=>{if(!res.writableEnded)abort.abort()}
    req.once('aborted',disconnect);res.once('close',disconnect)
    const signal=AbortSignal.any([abort.signal,...(peer?.signal?[peer.signal]:[])])
    try{
      if(!peer||signal.aborted)return send(res,403,{error:'SCOPE_REQUIRED'})
      const origin=String(getOrigin()),expected=new URL(origin),u=new URL(req.url,origin)
      if(req.headers.host!==expected.host||u.origin!==origin||!u.pathname.startsWith(prefix))return send(res,403,{error:'ORIGIN_DENIED'})
      const op=u.pathname.slice(prefix.length)
      if(resolveActor)peer=resolveActor(peer,req.headers)
      if(req.method==='GET'&&op==='state')return send(res,200,await service.state(peer,signal))
      if(req.method==='GET'&&op==='scope')return send(res,200,await service.scope(peer,signal))
      if(req.method!=='POST')return send(res,405,{error:'METHOD_NOT_ALLOWED'})
      if(op==='documents/import'||op==='documents/import-batch'){
        if(!isUiRequest(req,origin,'application/octet-stream'))return send(res,403,{error:'ORIGIN_OR_FORMAT_DENIED'})
        let fileName;try{fileName=decodeURIComponent(String(req.headers['x-pair-kc-filename']??''))}catch{fail('INVALID_REQUEST')}
        const docId=typeof req.headers['x-pair-kc-doc-id']==='string'?req.headers['x-pair-kc-doc-id']:undefined
        // Authorization before buffering (bounded) user-selected local upload.
        const expectedVaultId=req.headers['x-pair-kc-expected-vault'];let expectedScope
        try{expectedScope=JSON.parse(decodeURIComponent(String(req.headers['x-pair-kc-if-scope']||'')))}catch{fail('INVALID_REQUEST')}
        const state=await service.scope(peer,signal);if(!state.selectedVaultId)fail('VAULT_NOT_SELECTED')
        if(typeof expectedVaultId!=='string'||expectedVaultId!==state.selectedVaultId||!expectedScope||['projectId','sessionId','taskId','grantGeneration','selectionEpoch'].some(k=>expectedScope[k]!==state.scope[k])||(state.scope.surface==='library-manager'&&(expectedScope.surface!==state.scope.surface||expectedScope.managerLeaseId!==state.scope.managerLeaseId))||(state.scope.surface!=='library-manager'&&expectedScope.surface==='library-manager'))fail('SCOPE_REVOKED')
        if(op==='documents/import-batch'){
          if(state.scope.surface!=='library-manager'||state.scope.sessionId!==undefined)fail('SCOPE_REQUIRED')
          const expectedSnapshotId=req.headers['x-pair-kc-expected-snapshot']
          if(typeof expectedSnapshotId!=='string'||!expectedSnapshotId)fail('INVALID_REQUEST')
          const limit=Math.min(maxFileBytes,32*1024*1024),bytes=await read(req,4+32768+limit)
          if(bytes.length<4)fail('INVALID_REQUEST')
          const h=bytes.readUInt32BE(0)
          if(!h||h>32768||h+4>bytes.length||bytes.length-4-h>limit)fail('INVALID_REQUEST')
          let head;try{head=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(4,4+h)))}catch{fail('INVALID_REQUEST')}
          if(!head||Object.keys(head).sort().join(',')!=='batchId,files'||!Array.isArray(head.files)||!head.files.length||head.files.length>16)fail('INVALID_REQUEST')
          let pos=4+h
          const files=head.files.map(f=>{
            if(!f||Object.keys(f).sort().join(',')!=='fileName,size'||typeof f.fileName!=='string'||f.fileName.length>240||
              !Number.isSafeInteger(f.size)||f.size<0||f.size>limit||pos+f.size>bytes.length)fail('INVALID_REQUEST')
            const data=bytes.subarray(pos,pos+f.size);pos+=f.size;return {fileName:f.fileName,bytes:data}
          })
          if(pos!==bytes.length)fail('INVALID_REQUEST')
          return send(res,200,await service.importDocuments(peer,{batchId:head.batchId,files,expectedVaultId,expectedScope,expectedSnapshotId},signal))
        }
        const bytes=await read(req,maxFileBytes)
        return send(res,200,await service.importDocument(peer,{fileName,bytes,docId,expectedVaultId,expectedScope,expectedSnapshotId:req.headers['x-pair-kc-expected-snapshot']},signal))
      }
      if(op==='kc/wikiskill/select-file'){
        if(!isUiRequest(req,origin,'application/octet-stream'))return send(res,403,{error:'ORIGIN_OR_FORMAT_DENIED'})
        let fileName,expectedScope;try{fileName=decodeURIComponent(String(req.headers['x-pair-kc-filename']??''));expectedScope=JSON.parse(decodeURIComponent(String(req.headers['x-pair-kc-if-scope']||'')))}catch{fail('INVALID_REQUEST')}
        const expectedVaultId=req.headers['x-pair-kc-expected-vault'],state=await service.scope(peer,signal)
        if(!state.selectedVaultId||typeof expectedVaultId!=='string'||expectedVaultId!==state.selectedVaultId||!expectedScope||['projectId','sessionId','taskId','grantGeneration','selectionEpoch'].some(k=>expectedScope[k]!==state.scope[k])||(state.scope.surface==='library-manager'&&(expectedScope.surface!==state.scope.surface||expectedScope.managerLeaseId!==state.scope.managerLeaseId))||(state.scope.surface!=='library-manager'&&expectedScope.surface==='library-manager'))fail('SCOPE_REVOKED')
        const role=req.headers['x-pair-kc-wikiskill-role'],confirmedRedacted=req.headers['x-pair-kc-confirmed-redacted']==='1'
        if(!['transcript','errors','baseline','candidate','suite'].includes(role)||!confirmedRedacted)fail('INVALID_REQUEST')
        const bytes=await read(req,maxFileBytes)
        return send(res,200,await service.kcWikiSkillSelect(peer,{fileName,bytes,role,confirmedRedacted,expectedVaultId,expectedScope},signal))
      }
      if(!isUiRequest(req,origin,'application/json'))return send(res,403,{error:'ORIGIN_OR_FORMAT_DENIED'})
      const input=await readJson(req)
      if(['documents/import-batch/status','draft/manager-review','context/managerDocuments','context/libraryChoices','kc/overview','kc/library/intake','kc/info','kc/share/audit','kc/share/prepare','kc/share/read','kc/share/approve','kc/share/cancel','kc/share/status','kc/share/recover','kc/wikiskill','kc/federation','kc/human-stamp/read','kc/human-stamp/prepare','kc/dedup/read','kc/dedup/prepare','kc/purpose','kc/pattern/result','kc/output/page','kc/output/close','kc/document-artifact/prepare','kc/document-artifact/list','kc/document-artifact/read','kc/document-artifact/draft-page','kc/raw-consent','kc/directory/pick','kc/directory/cancel','kc/read','kc/prepare','kc/export','kc/source','kc/source/open','kc/raw-sources','kc/raw-sources/register','kc/raw-source','kc/raw-source/open','kc/recover','create','select','revoke','draft/prepare','draft/resume','draft/preview','draft/approve','draft/reject','restore/prepare','history','wiki/rpc','graph','evidence/resolve','evidence/open','context','context/selectLibrary','context/selectDocuments','context/listAvailableDocuments','context/hints','templates/list','templates/prepare','templates/preview','templates/approve','documents/impact','draft/manual/prepare','draft/manual/submit','documents/action/prepare','documents/action/preview','documents/action/approve','distill/selection','distill/prepare','distill/message/open','distill/message/select','distill/message/cancel','distill/history/open','distill/history/page','distill/history/select'].includes(op)&&(!input.ifScope||!Object.hasOwn(input,'expectedVaultId')))fail('INVALID_REQUEST')
      switch(op){
        case 'documents/import-batch/status':return send(res,200,await service.importBatchStatus(peer,input,signal))
        case 'draft/manager-review':return send(res,200,await service.managerReview(peer,input,signal))
        case 'context/managerDocuments':return send(res,200,await service.managerDocuments(peer,input,signal))
        case 'context/libraryChoices':return send(res,200,await service.libraryChoices(peer,input,signal))
        case 'kc/overview':return send(res,200,await service.kcOverview(peer,input,signal))
        case 'kc/library/intake':return send(res,200,await service.kcLibraryIntake(peer,input,signal))
        case 'kc/info':return send(res,200,await service.kcInfo(peer,input,signal))
        case 'kc/wikiskill':return send(res,200,await service.kcWikiSkill(peer,input,signal))
        case 'kc/federation':return send(res,200,await service.kcFederation(peer,input,signal))
        case 'kc/dedup/read':return send(res,200,await service.kcDedupRead(peer,input,signal))
        case 'kc/dedup/prepare':return send(res,200,await service.kcDedupApply(peer,input,signal))
        case 'kc/human-stamp/read':return send(res,200,await service.kcHumanStampRead(peer,input,signal))
        case 'kc/human-stamp/prepare':return send(res,200,await service.kcHumanStampPrepare(peer,input,signal))
        case 'kc/share/audit':return send(res,200,await service.kcShareAudit(peer,input,signal))
        case 'kc/share/prepare':return send(res,200,await service.kcSharePrepare(peer,input,signal))
        case 'kc/share/read':return send(res,200,await service.kcShareRead(peer,input,signal))
        case 'kc/share/approve':return send(res,200,await service.kcShareApprove(peer,input,signal))
        case 'kc/share/cancel':return send(res,200,await service.kcShareCancel(peer,input,signal))
        case 'kc/share/status':return send(res,200,await service.kcShareStatus(peer,input,signal))
        case 'kc/share/recover':return send(res,200,await service.kcShareRecover(peer,input,signal))

        case 'kc/purpose':return send(res,200,await service.kcPurpose(peer,input,signal))
        case 'kc/pattern/result':return send(res,200,await service.kcPatternResult(peer,input,signal))
        case 'kc/document-artifact/prepare':return send(res,200,await service.kcDocumentArtifactPrepare(peer,input,signal))
        case 'kc/document-artifact/list':return send(res,200,await service.kcDocumentArtifactList(peer,input,signal))
        case 'kc/document-artifact/read':return send(res,200,await service.kcDocumentArtifactRead(peer,input,signal))
        case 'kc/document-artifact/draft-page':return send(res,200,await service.kcDocumentArtifactDraftPage(peer,input,signal))
        case 'kc/output/page':return send(res,200,await service.kcOutputPage(peer,input,signal))
        case 'kc/output/close':return send(res,200,await service.kcOutputClose(peer,input,signal))
        case 'kc/raw-consent':return send(res,200,await service.kcRawConsent(peer,input,signal))
        case 'kc/directory/pick':return send(res,200,await service.kcPickDirectory(peer,input,signal))
        case 'kc/directory/cancel':return send(res,200,await service.kcCancelDirectory(peer,input,signal))
        case 'kc/read':return send(res,200,await service.kcRead(peer,input,signal))
        case 'kc/prepare':return send(res,200,await service.kcPrepare(peer,input,signal))
        case 'kc/export':return send(res,200,await service.kcExport(peer,input,signal))
        case 'kc/recover':return send(res,200,await service.kcRecover(peer,input,signal))
        case 'kc/raw-sources/register':return send(res,200,await service.kcRegisterRawSources(peer,input,signal))
        case 'kc/raw-sources':return send(res,200,await service.kcRawSources(peer,input,signal))
        case 'kc/raw-source':return send(res,200,await service.kcRawSource(peer,input,signal))
        case 'kc/source':return send(res,200,await service.kcSource(peer,input,signal))
        case 'kc/source/open':
        case 'kc/raw-source/open':{
          const b=op==='kc/raw-source/open'?await service.kcOpenRawSource(peer,input,signal):await service.kcOpenSource(peer,input,signal)
          if(!(b.bytes instanceof Uint8Array)||b.bytes.length!==b.size)fail('KC_FILE_CHANGED')
          const name=String(b.path).split('/').pop()
          res.writeHead(200,{'content-type':'application/octet-stream','content-length':b.size,'content-disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(name),'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'"})
          res.end(b.bytes);return
        }
        case 'context/hints':{let opened=false;for await(const frame of service.contextHints(peer,input,signal)){if(signal.aborted)break;if(!opened){opened=true;res.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'})}if(!res.write(JSON.stringify({sequence:frame.sequence})+'\n'))break}if(!res.writableEnded)res.end();return}
        case 'context/listAvailableDocuments':return send(res,200,await service.listAvailableDocuments(peer,input,signal))
        case 'context':return send(res,200,await service.context(peer,input,signal))
        case 'context/select':if(!input.ifScope||typeof input.vaultId!=='string')fail('INVALID_REQUEST');return send(res,200,await service.selectContext(peer,input,signal))
        case 'context/selectLibrary':return send(res,200,await service.selectLibrary(peer,input,signal))
        case 'context/selectDocuments':return send(res,200,await service.selectDocuments(peer,input,signal))
        case 'templates/list':return send(res,200,await service.listTemplates(peer,input,signal))
        case 'templates/prepare':return send(res,200,await service.prepareTemplate(peer,input,signal))
        case 'templates/preview':return send(res,200,await service.previewTemplate(peer,input,signal))
        case 'templates/approve':return send(res,200,await service.approveTemplate(peer,input,signal))
        case 'documents/action/prepare':return send(res,200,await service.prepareDocumentAction(peer,input,signal))
        case 'documents/action/preview':return send(res,200,await service.previewDocumentAction(peer,input,signal))
        case 'documents/action/approve':return send(res,200,await service.approveDocumentAction(peer,input,signal))
        case 'distill/history/open':return send(res,200,await service.distillHistoryOpen(peer,input,signal))
        case 'distill/history/page':return send(res,200,await service.distillHistoryPage(peer,input,signal))
        case 'distill/history/select':return send(res,200,await service.distillHistorySelect(peer,input,signal))
        case 'distill/message/open':return send(res,200,await service.distillMessageOpen(peer,input,signal))
        case 'distill/message/cancel':return send(res,200,await service.distillMessageCancel(peer,input,signal))
        case 'distill/message/select':return send(res,200,await service.distillMessageSelect(peer,input,signal))
        case 'distill/selection':return send(res,200,await service.distillSelection(peer,input,signal))
        case 'distill/prepare':return send(res,200,await service.distillPrepare(peer,input,signal))
        case 'documents/impact':return send(res,200,await service.versionImpact(peer,input,signal))
        case 'draft/manual/prepare':return send(res,200,await service.manualPrepare(peer,input,signal))
        case 'draft/manual/submit':return send(res,200,await service.manualSubmit(peer,input,signal))
        case 'create':return send(res,200,await service.create(peer,input,signal))
        case 'select':return send(res,200,await service.select(peer,input,signal))
        case 'revoke':return send(res,200,await service.revoke(peer,input,signal))
        case 'draft/prepare':return send(res,200,await service.prepare(peer,input,signal))
        case 'draft/resume':return send(res,200,await service.resume(peer,input,signal))
        case 'draft/preview':return send(res,200,await service.preview(peer,input,signal))
        case 'draft/approve':return send(res,200,await service.approve(peer,input,signal))
        case 'draft/reject':return send(res,200,await service.reject(peer,input,signal))
        case 'history':return send(res,200,await service.history(peer,input,signal))
        case 'restore/prepare':return send(res,200,await service.restore(peer,input,signal))
        case 'wiki/rpc':return send(res,200,{rpc:await service.request(peer,input,signal)})
        case 'graph':return send(res,200,await service.graph(peer,input,signal))
        case 'evidence/resolve':return send(res,200,await service.evidence(peer,input,signal))
        case 'evidence/open':return sendEvidence(res,await service.openEvidence(peer,input,signal))
        default:return send(res,404,{error:'NOT_FOUND'})
      }
    }catch(e){
      const code=safeErrors.has(e?.code)?e.code:'KC_REQUEST_FAILED'
      if(!res.headersSent)send(res,forbidden.has(code)?403:code==='KC_BUSY'||code==='VAULT_BUSY'?429:code==='REQUEST_TOO_LARGE'||code==='RESULT_TOO_LARGE'?413:['DRAFT_STALE','APPROVAL_STALE','DRAFT_CHANGED','TEMPLATE_CHANGED','PUBLISHED_VIEW_CHANGED'].includes(code)?409:422,{error:code})
      else if(!res.writableEnded)res.destroy()
    }finally{req.off('aborted',disconnect);res.off('close',disconnect)}
  }}
}
