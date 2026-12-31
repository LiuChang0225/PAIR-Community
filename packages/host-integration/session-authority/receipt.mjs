/**
 * C2.5a/C2.5b private, receipt and mixed native physical records. The sole native owner must
 * explicitly supply the pinned pure C23 reducer in a synthetic qualification
 * mount; neither this codec nor its decisions authorize an SDK/tool call.
 * No generic event admission, plugin row, second journal, registry or live Engine.
 */
import {isGeneralProviderText} from './text-policy.mjs'
import {isNativeContextMessage,nativeAdditionalContext,nativeToolResultWithContext} from './native-context.mjs'
import {isNativeSystemEvent,nativeSystemPolicyFromEvents} from './native-system-policy.mjs'
import {createHash} from 'node:crypto'
import {SessionAuthorityError,parseEngineBinding} from './index.mjs'
const fail=code=>{throw new SessionAuthorityError(code)}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const rowType='pair/required-receipt'
export const nativeRowType='pair/required-native-event'
export const initialPermissionRowType='pair/required-control-batch'
export const nativeTitleRowType='pair/required-session-title'
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x)
const maxRows=4096, maxText=1024*1024
const opaque=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x20\x7f]/u.test(x)
const text=x=>typeof x==='string'&&x.length>0&&x.length<=maxText
function exact(value,keys){
 if(value===null||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 const d=Object.getOwnPropertyDescriptors(value)
 if(Reflect.ownKeys(d).length!==keys.length||keys.some(k=>!d[k]?.enumerable||!Object.hasOwn(d[k],'value')))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 return Object.fromEntries(keys.map(k=>[k,d[k].value]))
}
export function requireReceiptQualification(value){
 if(!value||!Object.isFrozen(value))fail('PAIR_RECEIPT_QUALIFICATION_REQUIRED')
 let fields
 try{fields=exact(value,['schema','qualification','reconcileReceipts'])}catch{fail('PAIR_RECEIPT_QUALIFICATION_REQUIRED')}
 if(!((fields.schema===1&&['C25a-synthetic-receipt-only','C25b-synthetic-mixed'].includes(fields.qualification))||(fields.schema===2&&['C214-synthetic-mixed-control','C216-synthetic-mixed-control-tool','C218-synthetic-mixed-control-tool-approval','C226b2-provider-text-preview','C226b4-provider-general-text','C-provider-general-tools','C-provider-native-context','C-provider-native-system','C-provider-native-system-tools','C-provider-native-system-tool-errors'].includes(fields.qualification)))||typeof fields.reconcileReceipts!=='function')fail('PAIR_RECEIPT_QUALIFICATION_REQUIRED')
 return value
}

export function isMixedQualification(qualifier){
 return ['C25b-synthetic-mixed','C214-synthetic-mixed-control','C216-synthetic-mixed-control-tool','C218-synthetic-mixed-control-tool-approval','C226b2-provider-text-preview','C226b4-provider-general-text','C-provider-general-tools','C-provider-native-context','C-provider-native-system','C-provider-native-system-tools','C-provider-native-system-tool-errors'].includes(requireReceiptQualification(qualifier).qualification)
}
export function isControlQualification(qualifier){
 return ['C214-synthetic-mixed-control','C216-synthetic-mixed-control-tool','C218-synthetic-mixed-control-tool-approval','C226b2-provider-text-preview','C226b4-provider-general-text','C-provider-general-tools','C-provider-native-context','C-provider-native-system','C-provider-native-system-tools','C-provider-native-system-tool-errors'].includes(requireReceiptQualification(qualifier).qualification)
}
export function isProviderPreviewQualification(qualifier){return requireReceiptQualification(qualifier).qualification==='C226b2-provider-text-preview'}
export function isProviderGeneralQualification(qualifier){return requireReceiptQualification(qualifier).qualification==='C226b4-provider-general-text'}
export function isProviderSystemToolsQualification(qualifier){return ['C-provider-native-system-tools','C-provider-native-system-tool-errors'].includes(requireReceiptQualification(qualifier).qualification)}
export function isProviderSystemToolErrorsQualification(qualifier){return requireReceiptQualification(qualifier).qualification==='C-provider-native-system-tool-errors'}
export function isProviderSystemQualification(qualifier){return requireReceiptQualification(qualifier).qualification==='C-provider-native-system'}
export function isProviderContextQualification(qualifier){return requireReceiptQualification(qualifier).qualification==='C-provider-native-context'}
export function isProviderToolQualification(qualifier){return requireReceiptQualification(qualifier).qualification==='C-provider-general-tools'}
export function requireProviderBindingQualification(binding,qualifier,historical=false){
 if(!historical&&binding.engineContractVersion===1&&qualifier&&(isProviderGeneralQualification(qualifier)||isProviderToolQualification(qualifier)||isProviderContextQualification(qualifier)||isProviderSystemQualification(qualifier)||isProviderSystemToolsQualification(qualifier)))fail('PAIR_SESSION_V3_EXECUTION_UNQUALIFIED')
 if(binding.engineContractVersion===2&&(!qualifier||!(isProviderPreviewQualification(qualifier)||historical&&(isProviderGeneralQualification(qualifier)||isProviderToolQualification(qualifier)||isProviderContextQualification(qualifier)||isProviderSystemQualification(qualifier)||isProviderSystemToolsQualification(qualifier)))))fail('PAIR_SESSION_V2_EXECUTION_UNQUALIFIED')
 if(binding.engineContractVersion===3&&(!qualifier||!(isProviderGeneralQualification(qualifier)||historical&&(isProviderToolQualification(qualifier)||isProviderContextQualification(qualifier)||isProviderSystemQualification(qualifier)||isProviderSystemToolsQualification(qualifier)))))fail('PAIR_SESSION_V3_EXECUTION_UNQUALIFIED')
 if(binding.engineContractVersion===4&&(!qualifier||!(isProviderToolQualification(qualifier)||historical&&(isProviderContextQualification(qualifier)||isProviderSystemQualification(qualifier)||isProviderSystemToolsQualification(qualifier)))))fail('PAIR_SESSION_V4_EXECUTION_UNQUALIFIED')
 if(binding.engineContractVersion===5&&(!qualifier||!(isProviderContextQualification(qualifier)||historical&&(isProviderSystemQualification(qualifier)||isProviderSystemToolsQualification(qualifier)))))fail('PAIR_SESSION_V5_CONTEXT_EXECUTION_UNQUALIFIED')
 if(binding.engineContractVersion===6&&(!qualifier||!(isProviderSystemQualification(qualifier)||historical&&isProviderSystemToolsQualification(qualifier))))fail('PAIR_SESSION_V6_SYSTEM_EXECUTION_UNQUALIFIED')
 if(binding.engineContractVersion===8&&(!qualifier||!isProviderSystemToolErrorsQualification(qualifier)))fail('PAIR_SESSION_V8_SYSTEM_TOOL_ERROR_EXECUTION_UNQUALIFIED')
 if(binding.engineContractVersion===7&&(!qualifier||!isProviderSystemToolsQualification(qualifier)||!historical&&isProviderSystemToolErrorsQualification(qualifier)))fail('PAIR_SESSION_V7_SYSTEM_TOOL_EXECUTION_UNQUALIFIED')
}
export function isToolQualification(qualifier){
 return ['C216-synthetic-mixed-control-tool','C218-synthetic-mixed-control-tool-approval'].includes(requireReceiptQualification(qualifier).qualification)
}
export function isApprovalQualification(qualifier){return requireReceiptQualification(qualifier).qualification==='C218-synthetic-mixed-control-tool-approval'}
export const fixtureToolName='pair_read_fixture'
export const fixtureApprovalReason='C218 fixture requires explicit owner approval'
export const fixtureToolText='Fixture pressure limit is 12 kPa. [doc-a#P1-L3]'
const fixtureArgs=value=>value==='{"id":"doc-a"}'
export function isSyntheticToolNativeEvent(event){
 const data=event?.data
 if(event?.type==='assistant/message'){
  const c=data?.message?.content,s=data?.stream
  return c?.length===1&&c[0].type==='tool-call'&&c[0].name===fixtureToolName&&opaque(c[0].id)&&fixtureArgs(c[0].arguments)&&
   s?.length===1&&s[0].type==='tool-call-chunks'&&s[0].name===fixtureToolName&&s[0].id===c[0].id&&s[0].args?.join('')===c[0].arguments
 }
 if(event?.type==='tool/call')return data?.name===fixtureToolName&&opaque(data.callId)&&fixtureArgs(data.arguments)
 if(event?.type==='tool/result'){
  const m=data?.message
  return m?.role==='tool'&&m.source?.kind==='tool'&&opaque(m.toolCallId)&&m.source.callId===m.toolCallId&&m.isError===false&&
   m.content?.length===1&&m.content[0].type==='text'&&m.content[0].text===fixtureToolText&&event.sourceEventSeqs?.length===1
 }
 return false
}
/** C216 physical attempt prefixes are deliberately closed, including
 * interrupted attempts. An old text history is not silently widened. */
export function isSyntheticApprovalNativeEvent(event){
 const d=event?.data
 if(event?.surfaceOp!==undefined||event?.sourceEventSeqs!==undefined)return false
 if(event?.type==='approval/asked')return uuid.test(d?.id??'')&&d.toolName===fixtureToolName&&opaque(d.callId)&&d.reason===fixtureApprovalReason
 if(event?.type==='approval/decided')return uuid.test(d?.id??'')&&['allowed-once','rejected','cancelled','unavailable'].includes(d.outcome)
 return false
}
export function validateFixtureToolTimeline(events,receiptRows,order,approval=false){
 const baseShape=['dispatch-intent','turn/start','user/message','step/start','assistant/message','tool/call','tool-intent',
  'tool-full-receipt','tool/result','step/end','step/start','tool-authorized','tool-result-dispatched','assistant/message','step/end','turn/end','terminal-committed']
 const shape=approval?[...baseShape.slice(0,7),'approval/asked','approval/decided',...baseShape.slice(7)]:baseShape
 const attempts=new Map(),receiptsByKey=new Map(receiptRows.map(r=>[r.attemptId+':'+r.entry.seq,r.entry]))
 for(const item of order){
  if(item.kind==='control')continue
  const actual=item.kind==='native'?events[item.seq]:receiptsByKey.get(item.attemptId+':'+item.seq)
  if(!actual)fail('PAIR_NATIVE_TOOL_FIXTURE_UNQUALIFIED')
  let group=attempts.get(item.attemptId)
  if(!group){group=[];attempts.set(item.attemptId,group)}
  const kind=item.kind==='native'?actual.type:actual.kind
  if(kind!==shape[group.length])fail('PAIR_NATIVE_TOOL_FIXTURE_UNQUALIFIED')
  group.push(actual)
 }
 const approvalIds=new Set()
 for(const originalRows of attempts.values()){
  if(approval){
   const asked=originalRows[7],decided=originalRows[8]
   if(asked&&(!isSyntheticApprovalNativeEvent(asked)||asked.data.callId!==originalRows[5].data.callId||approvalIds.has(asked.data.id)))fail('PAIR_NATIVE_APPROVAL_FIXTURE_UNQUALIFIED')
   if(asked)approvalIds.add(asked.data.id)
   if(decided&&(!isSyntheticApprovalNativeEvent(decided)||decided.data.id!==asked.data.id))fail('PAIR_NATIVE_APPROVAL_FIXTURE_UNQUALIFIED')
   if(originalRows.length>9&&decided?.data.outcome!=='allowed-once')fail('PAIR_NATIVE_APPROVAL_FIXTURE_UNQUALIFIED')
  }
  const rows=approval?[...originalRows.slice(0,7),...originalRows.slice(9)]:originalRows
  const at=i=>rows.at(i)
  const expect=(condition)=>{if(!condition)fail('PAIR_NATIVE_TOOL_FIXTURE_UNQUALIFIED')}
  const turn=at(1)?.data.turn,call=at(5)?.data.callId??at(4)?.data.message.content[0].id
  if(at(2))expect(at(2).data.content.length===1&&at(2).data.content[0].type==='text'&&
    at(2).data.content[0].text==='FIXTURE:READ synthetic document doc-a')
  for(const i of [3,4,5,8,9,10,13,14,15])if(at(i)){
   expect(at(i).data.turn===turn)
   if(i!==15)expect(at(i).data.step===(i<=9?1:2))
  }
  for(const i of [4,5,8])if(at(i))expect(isSyntheticToolNativeEvent(at(i)))
  if(at(5))expect(at(4).data.message.content[0].id===call)
  for(const i of [6,7,11,12])if(at(i))expect(at(i).callId===call)
  if(at(8))expect(at(8).data.message.toolCallId===call&&at(8).sourceEventSeqs[0]===at(5).seq)
  if(at(13))expect(at(13).data.message.content.length===1&&at(13).data.message.content[0].type==='text'&&
    at(13).data.message.content[0].text===fixtureToolText&&at(13).data.stream.every(s=>s.type==='text-chunks'))
  if(at(15))expect(at(15).data.reason.kind==='completed')
  if(at(16))expect(at(16).finalContent===fixtureToolText)
 }
}

export function requireReceiptSchema(qualifier,schema){
 requireReceiptQualification(qualifier)
 if((schema===2)!==isControlQualification(qualifier))fail('PAIR_RECEIPT_SCHEMA_UNSUPPORTED')
}
export function validateInitialPermissionEvents(events){
 if(!Array.isArray(events)||events.length!==3)fail('PAIR_PERMISSION_BOOTSTRAP_INVALID')
 const expected=[['permission/preset','preset','read-only'],['sandbox/mode','mode','read-only'],['approval/policy','policy','ask']]
 for(let i=0;i<3;i++){
  const e=exact(events[i],['type','seq','time','data']),[type,key,value]=expected[i]
  if(e.type!==type||e.seq!==i||!Number.isSafeInteger(e.time)||e.time<0||exact(e.data,[key])[key]!==value)
   fail('PAIR_PERMISSION_BOOTSTRAP_INVALID')
 }
}
export function makeInitialPermissionRow(headerSha256,generation,controlId,events){
 if(!hash(headerSha256)||!hash(generation)||typeof controlId!=='string'||!uuid.test(controlId))fail('PAIR_PERMISSION_BOOTSTRAP_INVALID')
 validateInitialPermissionEvents(events)
 return Object.freeze({type:initialPermissionRowType,schema:1,ordinal:1,headerSha256,generation,controlKind:'initial-permission',controlId,events:Object.freeze(events.map(event=>Object.freeze({...event,data:Object.freeze({...event.data})})))})
}
export function decodeInitialPermissionRow(value,ordinal){
 const r=exact(value,['type','schema','ordinal','headerSha256','generation','controlKind','controlId','events'])
 if(r.type!==initialPermissionRowType||r.schema!==1||r.ordinal!==1||ordinal!==1||r.controlKind!=='initial-permission')fail('PAIR_PERMISSION_BOOTSTRAP_INVALID')
 return makeInitialPermissionRow(r.headerSha256,r.generation,r.controlId,r.events)
}
// A title is a native host-only auxiliary record, not an SDK attempt event.
export function makeNativeTitleRow(ordinal,headerSha256,generation,mode,previousTitleSeq,terminalAttemptId,event){
 const bad=()=>fail('PAIR_NATIVE_TITLE_INVALID')
 if(!hash(headerSha256)||!hash(generation)||!Number.isSafeInteger(ordinal)||ordinal<2||ordinal>maxRows||
    !['automatic','rename','refresh'].includes(mode)||
    previousTitleSeq!==null&&(!Number.isSafeInteger(previousTitleSeq)||previousTitleSeq<0)||
    terminalAttemptId!==null&&!uuid.test(terminalAttemptId??''))bad()
 const e=exact(event,['type','seq','time','data']);const audit=e.type==='session/title-llm-request',d=audit?exact(e.data,['titleProvider','messageSeqs','route','system','messages','maxTokens',...Object.hasOwn(e.data,'reasoningEffort')?['reasoningEffort']:[]]):exact(e.data,['title','messageSeqs','source'])
 if(!['session/title','session/title-llm-request'].includes(e.type)||!Number.isSafeInteger(e.seq)||e.seq<3||!Number.isSafeInteger(e.time)||e.time<0||

   !Array.isArray(d.messageSeqs)||d.messageSeqs.length>maxRows||new Set(d.messageSeqs).size!==d.messageSeqs.length||
   d.messageSeqs.some(seq=>!Number.isSafeInteger(seq)||seq<0||seq>=e.seq))bad()
 if(audit){
   if(mode==='rename'||!d.messageSeqs.length||!opaque(d.titleProvider)||!text(d.system)||!Number.isSafeInteger(d.maxTokens)||d.maxTokens<1||
     'reasoningEffort'in d&&!opaque(d.reasoningEffort)||!Array.isArray(d.messages)||d.messages.length!==1)bad()
   exact(d.route,['provider','model']);if(!opaque(d.route.provider)||!opaque(d.route.model))bad()
   const m=exact(d.messages[0],['content','source','role','id']);exact(m.source,['kind'])
   if(m.role!=='user'||m.source.kind!=='dsh-session-title-llm'||!uuid.test(m.id)||!Array.isArray(m.content)||m.content.length!==1)bad()
   const c=exact(m.content[0],['type','text']);if(c.type!=='text'||!text(c.text))bad()
 }else{
 if(typeof d.title!=='string'||!d.title.trim()||Buffer.byteLength(d.title)>maxText)bad()
 const source=d.source,kind=source?.kind
 if(kind==='user'||kind==='fallback'){exact(source,['kind']);if(kind==='user'?(mode!=='rename'||d.messageSeqs.length!==0):(mode==='rename'||d.messageSeqs.length!==1))bad()}
 else if(kind==='provider'){
   exact(source,Object.hasOwn(source,'model')?['kind','provider','model']:['kind','provider']);
   if(!opaque(source.provider)||mode==='rename'||!d.messageSeqs.length)bad()
   if(source.model!==undefined){exact(source.model,['provider','model']);if(!opaque(source.model.provider)||!opaque(source.model.model))bad()}
 }else bad()
 }
 if(mode==='automatic'&&!terminalAttemptId||mode==='rename'&&terminalAttemptId!==null)bad()
 return Object.freeze({type:nativeTitleRowType,schema:1,ordinal,headerSha256,generation,mode,previousTitleSeq,terminalAttemptId,event})
}
export function decodeNativeTitleRow(value,ordinal){
 const row=exact(value,['type','schema','ordinal','headerSha256','generation','mode','previousTitleSeq','terminalAttemptId','event'])
 if(row.type!==nativeTitleRowType||row.schema!==1||row.ordinal!==ordinal)fail('PAIR_NATIVE_TITLE_INVALID')
 return makeNativeTitleRow(ordinal,row.headerSha256,row.generation,row.mode,row.previousTitleSeq,row.terminalAttemptId,row.event)
}
export function validateNativeTitleHistory(events,order,receipts,titles){
 let prior=null,active=null,terminal=null,audit=null
 const automaticAudit=new Set()
 const humans=new Set(),attemptHuman=new Map(),byReceipt=new Map(receipts.map(r=>[r.attemptId+':'+r.entry.seq,r.entry])),byOrdinal=new Map(titles.map(x=>[x.ordinal,x]))
 for(const item of order){
  if(item.kind==='receipt'){const entry=byReceipt.get(item.attemptId+':'+item.seq)
   if(entry.kind==='dispatch-intent')active=item.attemptId
   else if(entry.kind==='terminal-committed'){terminal=item.attemptId;active=null}
   else if(entry.kind==='no-send-confirmed')active=null
  }else if(item.kind==='native'){
   const event=events[item.seq];if(event.type==='user/message'&&event.data.source.kind==='user'){humans.add(event.seq);attemptHuman.set(item.attemptId,event.seq)}
  }else if(item.kind==='title'){
   const row=byOrdinal.get(item.ordinal),event=events[item.seq],d=event.data
   if(!row||active!==null||row.previousTitleSeq!==(prior?.seq??null)||d.messageSeqs.some(seq=>!humans.has(seq))||
    (row.mode==='automatic'&&(row.terminalAttemptId!==terminal||prior?.data.source.kind==='user'||!attemptHuman.has(terminal)||d.messageSeqs.some(seq=>seq>attemptHuman.get(terminal))))||
    (row.mode==='refresh'&&row.terminalAttemptId!==null)||
    (d.source?.kind==='fallback'&&d.messageSeqs[0]!==humans.values().next().value))
    fail('PAIR_NATIVE_TITLE_INVALID')
   if(event.type==='session/title-llm-request'){
    if(row.mode==='automatic'&&(automaticAudit.has(terminal)||prior?.data.source.kind==='user'))fail('PAIR_NATIVE_TITLE_INVALID')
    if(row.mode==='automatic')automaticAudit.add(terminal)
    audit=row
   }else{
    if(d.source.kind==='provider'&&d.source.model!==undefined){
      const request=audit?.event.data
      if(!request||audit.mode!==row.mode||audit.terminalAttemptId!==row.terminalAttemptId||audit.previousTitleSeq!==row.previousTitleSeq||
       request.titleProvider!==d.source.provider||request.route.provider!==d.source.model.provider||request.route.model!==d.source.model.model||
       JSON.stringify(request.messageSeqs)!==JSON.stringify(d.messageSeqs))fail('PAIR_NATIVE_TITLE_INVALID')
    }
    prior=event;audit=null
   }
  }
 }
}
// Only the wrapper is PAIR-owned. The embedded row is native codec output,
// independently strict-scanned and re-encoded by the body reader.
export function makeNativeRow(ordinal,attemptId,headerSha256,generation,event){
 if(!hash(headerSha256)||!hash(generation)||!Number.isSafeInteger(ordinal)||ordinal<1||ordinal>maxRows||
    typeof attemptId!=='string'||!uuid.test(attemptId)||event===null||typeof event!=='object'||Array.isArray(event)||
    typeof event.type!=='string'||event.type.startsWith('pair/required-'))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 return Object.freeze({type:nativeRowType,schema:1,ordinal,headerSha256,generation,attemptId,event})
}
export function decodeNativeRow(value,ordinal){
 const outer=exact(value,['type','schema','ordinal','headerSha256','generation','attemptId','event'])
 if(outer.type!==nativeRowType||outer.schema!==1||outer.ordinal!==ordinal)fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 const canonical=makeNativeRow(ordinal,outer.attemptId,outer.headerSha256,outer.generation,outer.event)
 if(JSON.stringify(canonical)!==JSON.stringify(value))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 return canonical
}

const keysets={
 'no-send-confirmed':['kind'],'dispatch-intent':['kind'],'tool-intent':['kind','callId'],
 'tool-authorized':['kind','callId'],'tool-result-dispatched':['kind','callId'],'tool-result-observed':['kind','callId','sdkEventId'],
 'tool-full-receipt':['kind','callId','content','detailedContent'],'tool-error-receipt':['kind','callId','content','errorCode'],'tool-error-observed':['kind','callId','sdkEventId','errorCode','transformedResultSha256'],'terminal-committed':['kind','finalContent'],
}
function entry(input,seq,general=false){
 const kind=Object.getOwnPropertyDescriptor(input??{},'kind')?.value
 if(['tool-error-receipt','tool-error-observed'].includes(kind)&&general!==8)fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 if(typeof kind!=='string'||!Object.hasOwn(keysets,kind))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 const e=exact(input,kind==='terminal-committed'&&[5,6,7,8].includes(general)?[...keysets[kind],'transformedSha256',...general>=6?['systemPolicySha256']:[]]:kind==='tool-result-observed'&&[7,8].includes(general)?[...keysets[kind],'hookEventId','transformedResultSha256']:keysets[kind]);if('errorCode'in e&&(general!==8||e.errorCode!=='FS_NOT_FOUND'))fail('PAIR_RECEIPT_EVIDENCE_INVALID');if('transformedResultSha256'in e&&!hash(e.transformedResultSha256))fail('PAIR_RECEIPT_EVIDENCE_INVALID');if('hookEventId'in e&&(!uuid.test(e.hookEventId)||!hash(e.transformedResultSha256)))fail('PAIR_RECEIPT_EVIDENCE_INVALID');if('systemPolicySha256'in e&&!hash(e.systemPolicySha256))fail('PAIR_RECEIPT_EVIDENCE_INVALID');if('transformedSha256'in e&&!hash(e.transformedSha256))fail('PAIR_RECEIPT_EVIDENCE_INVALID');if('sdkEventId'in e&&!uuid.test(e.sdkEventId))fail('PAIR_RECEIPT_EVIDENCE_INVALID');if('callId'in e&&!opaque(e.callId))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 for(const k of ['content','detailedContent','finalContent'])if(k in e&&!(general&&k==='finalContent'?isGeneralProviderText(e[k]):text(e[k])))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 return Object.freeze({seq,...e})
}
export function makeReceiptRow(ordinal,attemptId,seq,e,terminalEventId,headerSha256,generation,general=false){
 if(!hash(headerSha256)||!hash(generation)||!Number.isSafeInteger(ordinal)||ordinal<1||ordinal>maxRows||typeof attemptId!=='string'||!uuid.test(attemptId)||!Number.isSafeInteger(seq)||seq<1)
  fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 const payload=entry(e,seq,general)
 // C25a only: explicitly supplied SYNTHETIC terminal ID, never claimed to
 // have observed the SDK. Future C admission derives actual validated ID.
 if(payload.kind==='terminal-committed'? !opaque(terminalEventId)||!(general?terminalEventId.startsWith('sdk-')&&uuid.test(terminalEventId.slice(4)):terminalEventId.startsWith('fixture-')):terminalEventId!==undefined)
  fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 return Object.freeze({type:rowType,schema:1,ordinal,headerSha256,generation,attemptId,entry:payload,...terminalEventId===undefined?{}:{terminalEventId}})
}
export function decodeReceiptRow(value,ordinal,general=false){
 const kind=Object.getOwnPropertyDescriptor(value?.entry??{},'kind')?.value
 const outer=exact(value,['type','schema','ordinal','headerSha256','generation','attemptId','entry',...kind==='terminal-committed'?['terminalEventId']:[]])
 if(outer.type!==rowType||outer.schema!==1||outer.ordinal!==ordinal||!Object.hasOwn(keysets,kind))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 const e=exact(outer.entry,['seq',...keysets[kind],...kind==='terminal-committed'&&[5,6,7,8].includes(general)?['transformedSha256',...general>=6?['systemPolicySha256']:[]]:kind==='tool-result-observed'&&[7,8].includes(general)?['hookEventId','transformedResultSha256']:[]]),{seq,...input}=e
 const canonical=makeReceiptRow(ordinal,outer.attemptId,seq,input,outer.terminalEventId,outer.headerSha256,outer.generation,general)
 if(JSON.stringify(canonical)!==JSON.stringify(value))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 return canonical
}
const immutableBinding=envelope=>Object.freeze({sessionId:envelope.logicalHeader.id,...envelope.engineBinding})
function projection(qualifier,envelope,generation,revision,rows){
 const attemptId=rows[0].attemptId,scope=Object.freeze({binding:immutableBinding(envelope),generation,attemptId,revision})
 const entries=Object.freeze(rows.map(x=>x.entry)),terminalEventId=rows.at(-1).terminalEventId
 const decision=qualifier.reconcileReceipts(scope,{...scope,entries},{...scope,state:'unavailable',events:[]},envelope.engineBinding.engineContractVersion>=2?parseEngineBinding:undefined)
 if(!decision||decision.replayAllowed!==false||decision.reason==='invalid-or-contradictory-evidence'||
   !['complete','not-started-confirmed','unresolved-no-replay'].includes(decision.status))fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 return Object.freeze({scope,entries,decision:Object.freeze({...decision}),...terminalEventId===undefined?{}:{terminalEventId}})
}
export function projectReceiptRows(qualifier,envelope,rows,generation,revision='physical-validation'){
 requireReceiptQualification(qualifier)
 requireReceiptSchema(qualifier,envelope.hostReceiptSchema)
 if(rows.length)requireProviderBindingQualification(envelope.engineBinding,qualifier,true)
 if(![1,2].includes(envelope.hostReceiptSchema)||rows.length>maxRows)fail('PAIR_RECEIPT_SCHEMA_UNSUPPORTED')
 const physicalGeneration=generation??rows[0]?.generation
 const output=[],seen=new Set(),terminals=new Set();let group=[]
 const finish=()=>{if(group.length)output.push(projection(qualifier,envelope,physicalGeneration,revision,group))}
 for(const r of rows){
  if([4,7,8].includes(envelope.engineBinding.engineContractVersion)&&r.entry.kind==='no-send-confirmed')fail('PAIR_SESSION_V4_TOOL_RECEIPT_INVALID')
  if([2,3,5,6].includes(envelope.engineBinding.engineContractVersion)&&!['dispatch-intent','terminal-committed'].includes(r.entry.kind))fail(envelope.engineBinding.engineContractVersion===2?'PAIR_SESSION_V2_TEXT_ONLY':'PAIR_SESSION_V3_TEXT_ONLY')
  if(envelope.hostReceiptSchema===2&&r.entry.kind.startsWith('tool-')){
   if([4,7,8].includes(envelope.engineBinding.engineContractVersion)){if(!(isProviderToolQualification(qualifier)||isProviderContextQualification(qualifier)||isProviderSystemQualification(qualifier)||isProviderSystemToolsQualification(qualifier))||r.entry.kind==='tool-result-dispatched')fail('PAIR_SESSION_V4_TOOL_RECEIPT_INVALID')}
   else if(!isToolQualification(qualifier)||r.entry.kind==='tool-result-observed')fail('PAIR_NATIVE_TOOL_FIXTURE_UNQUALIFIED')
   if(![4,7,8].includes(envelope.engineBinding.engineContractVersion)&&r.entry.kind==='tool-full-receipt'&&(r.entry.content!==fixtureToolText||r.entry.detailedContent!==fixtureToolText))fail('PAIR_NATIVE_TOOL_FIXTURE_UNQUALIFIED')
  }
  if(r.headerSha256!==envelope.headerSha256||r.generation!==physicalGeneration)fail('PAIR_RECEIPT_EVIDENCE_INVALID')
  if(r.attemptId!==group[0]?.attemptId){
   finish();if(seen.has(r.attemptId)||output.at(-1)?.decision.status==='unresolved-no-replay')fail('PAIR_RECEIPT_EVIDENCE_INVALID')
   seen.add(r.attemptId);group=[]
  }
  if(r.terminalEventId!==undefined){if(terminals.has(r.terminalEventId))fail('PAIR_RECEIPT_EVIDENCE_INVALID');terminals.add(r.terminalEventId)}
  group.push(r)
 }
 finish();return Object.freeze(output)
}
export function receiptGeneration(snapshot){
 return createHash('sha256').update(JSON.stringify([snapshot.observation.storeIdentity,snapshot.decoded.envelope.headerSha256,snapshot.fileIdentity])).digest('hex')
}
export function projectReceiptSnapshot(qualifier,snapshot){
 const generation=receiptGeneration(snapshot)
 if(snapshot.decoded.initialPermission&&snapshot.decoded.initialPermission.generation!==generation)fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 for(const row of snapshot.decoded.nativeRows??[])if(row.generation!==generation)fail('PAIR_RECEIPT_EVIDENCE_INVALID')
 return projectReceiptRows(qualifier,snapshot.decoded.envelope,snapshot.decoded.receiptRows,generation,snapshot.revision)
}

/** V2 text only physical sequence, including strict source route and terminal content. */
export function validateProviderTextTimeline(envelope,events,rows,order){
 const route=envelope.engineBinding.routeRef
 for(const start of rows.filter(x=>x.entry.kind==='dispatch-intent')){
   const attempt=order.filter(x=>x.attemptId===start.attemptId)
   const native=attempt.filter(x=>x.kind==='native').map(x=>events[x.seq])
   const receipts=rows.filter(x=>x.attemptId===start.attemptId)
   const expected=['turn/start','user/message','step/start','assistant/message','step/end','turn/end']
   // Physical append batch may be partial/torn only in a failed commit; no later resume.
   if(native.length>6||native.some((e,i)=>e.type!==expected[i])||attempt[0]?.kind!=='receipt')fail('PAIR_SESSION_V2_TEXT_ONLY')
   const user=native[1],assistant=native[3]
   if(user&&(user.data.source.kind!=='user'||!uuid.test(user.data.source.rpcId??'')||user.data.content.length!==1||
     user.data.content[0].type!=='text'||!['FIXTURE:WARMUP','FIXTURE:HOLD'].includes(user.data.content[0].text)))fail('PAIR_SESSION_V2_TEXT_ONLY')
   if(assistant&&(assistant.data.message.source.kind!=='model'||assistant.data.message.source.provider!==route.provider||
     assistant.data.message.source.model!==route.model||assistant.data.message.role!=='assistant'||assistant.data.message.content.length!==1||assistant.data.message.content[0].type!=='text'||
     !Array.isArray(assistant.data.stream)||assistant.data.stream.length!==1||assistant.data.stream[0].type!=='text-chunks'||
     !Array.isArray(assistant.data.stream[0].texts)||assistant.data.stream[0].texts.join('')!==assistant.data.message.content[0].text))fail('PAIR_SESSION_V2_TEXT_ONLY')
   const terminal=receipts.at(-1)
   if(terminal.entry.kind==='terminal-committed'&&(native.length!==6||attempt.at(-1).kind!=='receipt'||
     !uuid.test(terminal.terminalEventId?.replace(/^fixture-sdk-/u,'')??'')||!terminal.terminalEventId.startsWith('fixture-sdk-')||
     assistant.data.message.content[0].text!==terminal.entry.finalContent||native[5].data.reason.kind!=='completed'))fail('PAIR_SESSION_V2_TEXT_ONLY')
 }
}

/** General text-only native receipt correlation. No fixture prompt restriction. */
export function validateGeneralProviderTextTimeline(envelope,events,rows,order){
 const contextLane=envelope.engineBinding.engineContractVersion===5;const seenContext=new Set()
 const route=envelope.engineBinding.routeRef, invalid=()=>fail(contextLane?'PAIR_SESSION_V5_CONTEXT_INVALID':'PAIR_SESSION_V3_TEXT_ONLY')
 for(const start of rows.filter(x=>x.entry.kind==='dispatch-intent')){
  const attempt=order.filter(x=>x.attemptId===start.attemptId)
  const native=attempt.filter(x=>x.kind==='native').map(x=>events[x.seq])
  const receipts=rows.filter(x=>x.attemptId===start.attemptId)
  const expected=['turn/start','user/message','step/start','assistant/message','step/end','turn/end']
  if(contextLane){
   const context=[];while(native[2]?.type==='user/message'){const e=native.splice(2,1)[0];if(e.surfaceOp!=='append'||!isNativeContextMessage(e.data)||seenContext.has(e.data.id))invalid();seenContext.add(e.data.id);context.push(e.data)}
   try{nativeAdditionalContext(context)}catch{invalid()}
  }
  if(native.length>6||native.some((e,i)=>e.type!==expected[i])||attempt[0]?.kind!=='receipt'||receipts.length>2)invalid()
  const user=native[1],assistant=native[3]
  if(user&&(user.data.id!=='host-input-'+start.attemptId||user.data.role!=='user'||user.data.source.kind!=='user'||!uuid.test(user.data.source.rpcId??'')||
    user.data.content.length!==1||user.data.content[0].type!=='text'||!isGeneralProviderText(user.data.content[0].text)))invalid()
  if(assistant&&(assistant.data.message.source.kind!=='model'||assistant.data.message.source.provider!==route.provider||
    assistant.data.message.source.model!==route.model||assistant.data.message.role!=='assistant'||!uuid.test(assistant.data.message.id)||
    assistant.data.message.content.length!==1||assistant.data.message.content[0].type!=='text'||!isGeneralProviderText(assistant.data.message.content[0].text)||
    !Array.isArray(assistant.data.stream)||assistant.data.stream.length!==1||assistant.data.stream[0].type!=='text-chunks'||
    !Array.isArray(assistant.data.stream[0].texts)||assistant.data.stream[0].texts.some(x=>typeof x!=='string')||
    assistant.data.stream[0].texts.join('')!==assistant.data.message.content[0].text))invalid()
  const terminal=receipts.at(-1)
  if(terminal.entry.kind==='terminal-committed'&&(native.length!==6||attempt.at(-1).kind!=='receipt'||receipts.length!==2||
    !terminal.terminalEventId?.startsWith('sdk-')||!uuid.test(terminal.terminalEventId.slice(4))||
    assistant.data.message.content[0].text!==terminal.entry.finalContent||native[5].data.reason.kind!=='completed'||contextLane&&!hash(terminal.entry.transformedSha256)))invalid()
 }
}


export function validateNativeSystemTimeline(envelope,events,rows,order){
 const route=envelope.engineBinding.routeRef,invalid=()=>fail('PAIR_SESSION_V6_SYSTEM_INVALID'),seen=new Set(),priorSystem=[]
 for(const start of rows.filter(x=>x.entry.kind==='dispatch-intent')){
  const attempt=order.filter(x=>x.attemptId===start.attemptId),native=attempt.filter(x=>x.kind==='native').map(x=>events[x.seq]),receipts=rows.filter(x=>x.attemptId===start.attemptId)
  if(attempt[0]?.kind!=='receipt'||receipts.length>2)invalid()
  const committed=receipts.at(-1)?.entry.kind==='terminal-committed';let n=0;const take=type=>{if(n===native.length){if(committed)invalid();return undefined;}const event=native[n++];if(event.type!==type)invalid();return event}
  if(!take('turn/start'))continue
  if(!take('step/start'))continue
  while(native[n]?.type==='system/message'){const e=native[n++];if(!isNativeSystemEvent(e))invalid();priorSystem.push(e)}
  const user=take('user/message');if(!user)continue
  if(user.data.id!=='host-input-'+start.attemptId||user.data.role!=='user'||user.data.source.kind!=='user'||!uuid.test(user.data.source.rpcId??'')||user.data.content.length!==1||user.data.content[0].type!=='text'||!isGeneralProviderText(user.data.content[0].text))invalid()
  const context=[];while(native[n]?.type==='user/message'){const e=native[n++];if(e.surfaceOp!=='append'||!isNativeContextMessage(e.data,true)||seen.has(e.data.id))invalid();seen.add(e.data.id);context.push(e.data)}
  try{nativeAdditionalContext(context,true)}catch{invalid()}
  const assistant=take('assistant/message');if(assistant&&(assistant.data.message.source.kind!=='model'||assistant.data.message.source.provider!==route.provider||assistant.data.message.source.model!==route.model||assistant.data.message.role!=='assistant'||!uuid.test(assistant.data.message.id)||assistant.data.message.content.length!==1||assistant.data.message.content[0].type!=='text'||!isGeneralProviderText(assistant.data.message.content[0].text)||assistant.data.stream?.length!==1||assistant.data.stream[0].type!=='text-chunks'||assistant.data.stream[0].texts?.join('')!==assistant.data.message.content[0].text))invalid()
  const endStep=take('step/end'),endTurn=take('turn/end');if(n!==native.length)invalid()
  const terminal=receipts.at(-1);if(terminal.entry.kind==='terminal-committed'){
   if(!assistant||!endStep||!endTurn||attempt.at(-1).kind!=='receipt'||receipts.length!==2||!terminal.terminalEventId?.startsWith('sdk-')||!uuid.test(terminal.terminalEventId.slice(4))||assistant.data.message.content[0].text!==terminal.entry.finalContent||endTurn.data.reason.kind!=='completed'||!hash(terminal.entry.transformedSha256))invalid()
   try{if(nativeSystemPolicyFromEvents(priorSystem).sha256!==terminal.entry.systemPolicySha256)invalid()}catch{invalid()}
  }
 }
}

// V4: closed route-bound native tool grammar. All names/arguments originate
// from exact host-scoped definitions and SDK events at admission. This
// validator grants nothing; it only rejects contradictory durable prefixes.
// The SDK's own completion event is observed, not claimed to be HTTP delivery.
const sdkToolName=/^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/u
const toolArgs=value=>{
 if(typeof value!=='string'||value.length>maxText)return false
 try{const args=JSON.parse(value);return args!==null&&typeof args==='object'&&!Array.isArray(args)}catch{return false}
}
export function isGeneralToolNativeEvent(event,allowError=false){
 const d=event?.data
 if(event?.type==='assistant/message'){
  const c=d?.message?.content,s=d?.stream
  return c?.length===1&&c[0].type==='tool-call'&&sdkToolName.test(c[0].name??'')&&opaque(c[0].id)&&toolArgs(c[0].arguments)&&
   s?.length===1&&s[0].type==='tool-call-chunks'&&s[0].name===c[0].name&&s[0].id===c[0].id&&Array.isArray(s[0].args)&&s[0].args.join('')===c[0].arguments
 }
 if(event?.type==='tool/call')return sdkToolName.test(d?.name??'')&&opaque(d.callId)&&toolArgs(d.arguments)
 if(event?.type==='tool/result'){
  const m=d?.message
  return m?.role==='tool'&&m.source?.kind==='tool'&&opaque(m.toolCallId)&&m.source.callId===m.toolCallId&&(m.isError===false||allowError&&m.isError===true&&d.error?.code==='FS_NOT_FOUND'&&typeof d.error.name==='string'&&d.error.name.length>0)&&
   m.content?.length===1&&m.content[0].type==='text'&&text(m.content[0].text)&&event.sourceEventSeqs?.length===1
 }
 return false
}
export function isGeneralApprovalNativeEvent(event){
 const d=event?.data
 if(event?.surfaceOp!==undefined||event?.sourceEventSeqs!==undefined)return false
 if(event?.type==='approval/asked')return uuid.test(d?.id??'')&&sdkToolName.test(d.toolName??'')&&opaque(d.callId)&&(d.reason===undefined||typeof d.reason==='string')
 if(event?.type==='approval/decided')return uuid.test(d?.id??'')&&['allowed-once','rejected','cancelled','unavailable'].includes(d.outcome)
 return false
}
export function validateGeneralProviderToolTimeline(envelope,events,rows,order){
 const errors=envelope.engineBinding.engineContractVersion===8,system=[7,8].includes(envelope.engineBinding.engineContractVersion),route=envelope.engineBinding.routeRef,invalid=()=>fail(system?'PAIR_SESSION_V7_SYSTEM_TOOL_TIMELINE_INVALID':'PAIR_SESSION_V4_TOOL_TIMELINE_INVALID'),systemEvents=[],seenContext=new Set(),seenHook=new Set()
 const seenApprovals=new Set(),seenSdkEvents=new Set()
 for(const start of rows.filter(x=>x.entry.kind==='dispatch-intent')){
  const receipts=rows.filter(x=>x.attemptId===start.attemptId)
  const attempt=order.filter(x=>x.attemptId===start.attemptId).map(x=>x.kind==='native'?events[x.seq]:receipts.find(y=>y.entry.seq===x.seq)?.entry)
  let index=0,turn,step=1
  const calls=new Set(),nextKind=()=>attempt[index]?.type??attempt[index]?.kind
  const take=(kind,predicate=()=>true)=>{
   if(index===attempt.length){if(system&&receipts.at(-1)?.entry.kind==='terminal-committed')invalid();return undefined}
   const value=attempt[index++]
   if((value?.type??value?.kind)!==kind||!predicate(value))invalid()
   return value
  }
  const samePosition=e=>e.data.turn===turn&&e.data.step===step
  const source=m=>m?.role==='assistant'&&uuid.test(m.id??'')&&m.source?.kind==='model'&&m.source.provider===route.provider&&m.source.model===route.model
  if(!take('dispatch-intent'))invalid()
  const began=take('turn/start',e=>Number.isSafeInteger(e.data.turn)&&e.data.turn>0);if(!began)continue
  turn=began.data.turn
  const contexts=()=>{const list=[];while(nextKind()==='user/message'){const e=take('user/message',e=>e.surfaceOp==='append'&&isNativeContextMessage(e.data,true)&&!seenContext.has(e.data.id));seenContext.add(e.data.id);list.push(e.data)}try{return nativeAdditionalContext(list,true)}catch{invalid()}}
  if(system){if(!take('step/start',samePosition))continue;while(nextKind()==='system/message')systemEvents.push(take('system/message',isNativeSystemEvent))}
  if(!take('user/message',e=>e.data.id==='host-input-'+start.attemptId&&e.data.role==='user'&&e.data.source.kind==='user'&&uuid.test(e.data.source.rpcId??'')&&e.data.content.length===1&&e.data.content[0].type==='text'&&isGeneralProviderText(e.data.content[0].text)))continue
  if(system)contexts();else if(!take('step/start',samePosition))continue
  while(index<attempt.length){
   const assistant=take('assistant/message',e=>samePosition(e)&&source(e.data.message))
   if(!assistant)break
   const message=assistant.data.message, content=message.content
   if(content.length===1&&content[0].type==='text'){
    if(!isGeneralProviderText(content[0].text)||assistant.data.stream?.length!==1||assistant.data.stream[0].type!=='text-chunks'||assistant.data.stream[0].texts?.join('')!==content[0].text)invalid()
    if(!take('step/end',samePosition))break
    if(!take('turn/end',e=>e.data.turn===turn&&e.data.reason.kind==='completed'))break
    if(!take('terminal-committed',e=>e.finalContent===content[0].text&&(!system||hash(e.transformedSha256)&&nativeSystemPolicyFromEvents(systemEvents).sha256===e.systemPolicySha256)))break
    if(index!==attempt.length)invalid()
    break
   }
   if(!isGeneralToolNativeEvent(assistant)||calls.has(content[0].id))invalid()
   const c=content[0];calls.add(c.id)
   const call=take('tool/call',e=>samePosition(e)&&isGeneralToolNativeEvent(e)&&e.data.callId===c.id&&e.data.name===c.name&&e.data.arguments===c.arguments)
   if(!call||!take('tool-intent',e=>e.callId===c.id))break
   if(nextKind()==='approval/asked'){
    const asked=take('approval/asked',e=>isGeneralApprovalNativeEvent(e)&&e.data.callId===c.id&&e.data.toolName===c.name&&!seenApprovals.has(e.data.id))
    seenApprovals.add(asked.data.id)
    const decided=take('approval/decided',e=>isGeneralApprovalNativeEvent(e)&&e.data.id===asked.data.id)
    if(!decided)break
    if(decided.data.outcome!=='allowed-once'){if(index!==attempt.length)invalid();break}
   }
   const failed=errors&&nextKind()==='tool-error-receipt'
   const full=take(failed?'tool-error-receipt':'tool-full-receipt',e=>e.callId===c.id&&(failed?e.errorCode==='FS_NOT_FOUND':e.content===e.detailedContent));if(!full)break
   if(!take('tool/result',e=>samePosition(e)&&isGeneralToolNativeEvent(e,failed)&&e.data.message.isError===failed&&(failed?e.data.error.code===full.errorCode:!errors||e.data.error===undefined)&&e.data.message.toolCallId===c.id&&e.sourceEventSeqs[0]===call.seq&&e.data.message.content[0].text===full.content))break
   if(!take('step/end',samePosition))break
   step++
   if(!take('step/start',samePosition))break
   const nextContext=system?contexts():''
   if(failed&&nextContext){if(index!==attempt.length)invalid();break}
   if(!take('tool-authorized',e=>e.callId===c.id))break
   const observed=take(failed?'tool-error-observed':'tool-result-observed',e=>e.callId===c.id&&uuid.test(e.sdkEventId??'')&&!seenSdkEvents.has(e.sdkEventId)&&(failed?e.errorCode===full.errorCode&&createHash('sha256').update(full.content).digest('hex')===e.transformedResultSha256:!system||uuid.test(e.hookEventId??'')&&!seenHook.has(e.hookEventId)&&createHash('sha256').update(nativeToolResultWithContext(full.content,c.name,nextContext)).digest('hex')===e.transformedResultSha256))
   if(!observed)break
   seenSdkEvents.add(observed.sdkEventId);if(system&&!failed)seenHook.add(observed.hookEventId)
  }
 }
}
