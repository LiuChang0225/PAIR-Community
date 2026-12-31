// Candidate pure projection: callers MUST acquire the existing Session authority's
// verified immutable snapshot under its lease before invoking. No authority is
// created here. Neither this result nor a native event grants execution rights.
import {createHash} from 'node:crypto'
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x) &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null)
const exact = (x, keys) => record(x) && Object.keys(x).length === keys.length &&
  keys.every(k => Object.hasOwn(x, k))
const opaque = x => typeof x === 'string' && x.length > 0 && x.length <= 256 &&
  !/[\x00-\x20\x7f]/u.test(x)
const text = x => typeof x === 'string' && x.length > 0
const sameBinding = (x, y) => ['sessionId','engineId','engineContractVersion','recoveryId'].every(k => x[k] === y[k])
const binding = x => exact(x,['sessionId','engineId','engineContractVersion','recoveryId']) &&
  opaque(x.sessionId) && x.engineId === 'copilot-sdk' && x.engineContractVersion === 1 && opaque(x.recoveryId)
const result = (status, reason) => Object.freeze({status, reason, replayAllowed: false})
const invalid = () => result('unresolved-no-replay','invalid-or-contradictory-evidence')
const unresolved = reason => result('unresolved-no-replay',reason)

/**
 * Evaluate one host attempt from an immutable, already validated journal
 * projection and the exact correlated native observations. Native reports
 * never supply missing host evidence. SDK IDs alone cannot scope an attempt:
 * the host projector must correlate each observation to its attempt.
 */
export function reconcileReceipts(expected, host, native, parsePreviewBinding) {
  const version=expected?.binding?.engineContractVersion,preview=version===2||version===3||version===4||version===5||version===6||version===7||version===8,toolsAllowed=version===4||version===7||version===8||!preview
  const checkedBinding=x=>{
    if(!preview)return binding(x)
    if(typeof parsePreviewBinding!=='function'||!exact(x,['sessionId','engineId','engineContractVersion','recoveryId','routeRef'])||!opaque(x.sessionId))return false
    try{const {sessionId,...value}=x;return parsePreviewBinding(value).engineContractVersion===version}catch{return false}
  }
  const equalBinding=(x,y)=>!preview?sameBinding(x,y):x.sessionId===y.sessionId&&JSON.stringify(parsePreviewBinding(Object.fromEntries(Object.entries(x).filter(([k])=>k!=='sessionId'))))===JSON.stringify(parsePreviewBinding(Object.fromEntries(Object.entries(y).filter(([k])=>k!=='sessionId'))))

  if (!exact(expected,['binding','generation','attemptId','revision']) ||
      !checkedBinding(expected.binding) || !opaque(expected.generation) || !opaque(expected.attemptId) || !opaque(expected.revision))
    return invalid()
  const matches = x => checkedBinding(x.binding) && equalBinding(x.binding,expected.binding) &&
    x.generation === expected.generation && x.attemptId === expected.attemptId && x.revision === expected.revision
  if (!exact(host,['binding','generation','attemptId','revision','entries']) ||
      !matches(host) || !Array.isArray(host.entries) ||
      !exact(native,['binding','generation','attemptId','revision','state','events']) ||
      !matches(native) || !['found','not-found','unavailable'].includes(native.state) ||
      !Array.isArray(native.events) || (native.state !== 'found' && native.events.length)) return invalid()

  let dispatched=false, noSend=false, terminal=false
  const tools=new Map()
  for (let i=0;i<host.entries.length;i++) {
    const e=host.entries[i]
    if (!toolsAllowed&&!['dispatch-intent','terminal-committed'].includes(e?.kind))return invalid()
    if (!record(e) || e.seq !== i+1 || terminal || noSend) return invalid()
    if (e.kind === 'no-send-confirmed') {
      // This positive entry must originate from verified host dispatch boundary,
      // not missing SDK events or missing journal entries.
      if (!exact(e,['seq','kind']) || dispatched || i!==0) return invalid()
      noSend=true
    } else if (e.kind === 'dispatch-intent') {
      if (!exact(e,['seq','kind']) || dispatched || i!==0) return invalid()
      dispatched=true
    } else if (e.kind === 'tool-intent') {
      if (!exact(e,['seq','kind','callId']) || !dispatched || !opaque(e.callId) || tools.has(e.callId))
        return invalid()
      tools.set(e.callId,{stage:0})
    } else if (e.kind === 'tool-full-receipt') {
      if (!exact(e,['seq','kind','callId','content','detailedContent']) || !text(e.content) ||
          !text(e.detailedContent) || tools.get(e.callId)?.stage!==0) return invalid()
      tools.set(e.callId,{stage:1,content:e.content,detailedContent:e.detailedContent})
    } else if (e.kind === 'tool-error-receipt') {
      if(version!==8||!exact(e,['seq','kind','callId','content','errorCode'])||!text(e.content)||e.errorCode!=='FS_NOT_FOUND'||tools.get(e.callId)?.stage!==0)return invalid()
      tools.set(e.callId,{stage:1,content:e.content,errorCode:e.errorCode})
    } else if (e.kind === 'tool-authorized') {
      const t=tools.get(e.callId)
      if (!exact(e,['seq','kind','callId']) || t?.stage!==1) return invalid()
      t.stage=2
    } else if (e.kind === 'tool-result-observed') {
      const t=tools.get(e.callId)
      if(![4,7,8].includes(version)||!exact(e,['seq','kind','callId','sdkEventId',...[7,8].includes(version)?['hookEventId','transformedResultSha256']:[]])||[7,8].includes(version)&&(!opaque(e.hookEventId)||!/^[0-9a-f]{64}$/u.test(e.transformedResultSha256??''))||!opaque(e.sdkEventId)||t?.stage!==2||t.errorCode!==undefined||[...tools.values()].some(x=>x.sdkEventId===e.sdkEventId))return invalid()
      t.stage=3;t.sdkEventId=e.sdkEventId;if([7,8].includes(version))t.transformedResultSha256=e.transformedResultSha256
    } else if(e.kind==='tool-error-observed'){
      const t=tools.get(e.callId)
      if(version!==8||!exact(e,['seq','kind','callId','sdkEventId','errorCode','transformedResultSha256'])||!opaque(e.sdkEventId)||t?.stage!==2||t.errorCode!==e.errorCode||e.errorCode!=='FS_NOT_FOUND'||createHash('sha256').update(t.content).digest('hex')!==e.transformedResultSha256||[...tools.values()].some(x=>x.sdkEventId===e.sdkEventId))return invalid()
      t.stage=3;t.sdkEventId=e.sdkEventId;t.transformedResultSha256=e.transformedResultSha256
    } else if (e.kind === 'tool-result-dispatched') {
      if([4,7,8].includes(version))return invalid()
      const t=tools.get(e.callId)
      if (!exact(e,['seq','kind','callId']) || t?.stage!==2) return invalid()
      t.stage=3
    } else if (e.kind === 'terminal-committed') {
      if (!exact(e,['seq','kind','finalContent',...[5,6,7,8].includes(version)?['transformedSha256',...version>=6?['systemPolicySha256']:[]]:[]])||[5,6,7,8].includes(version)&&!/^[0-9a-f]{64}$/u.test(e.transformedSha256??'')||version>=6&&!/^[0-9a-f]{64}$/u.test(e.systemPolicySha256??'') || !text(e.finalContent) || !dispatched ||
          [...tools.values()].some(t=>t.stage!==3)) return invalid()
      terminal=true
    } else return invalid()
  }

  const ids=new Set(), starts=new Set(), completions=new Set()
  let nativeTerminal=false
  for (const e of native.events) {
    if(!toolsAllowed&&e?.kind!=='assistant.turn_end')return invalid()
    if (!record(e) || !opaque(e.eventId) || ids.has(e.eventId) || nativeTerminal || !dispatched || noSend)
      return invalid()
    ids.add(e.eventId)
    if (e.kind==='tool.execution_start') {
      if (!exact(e,['eventId','kind','callId']) || !tools.has(e.callId) || starts.has(e.callId)) return invalid()
      starts.add(e.callId)
    } else if (e.kind==='tool.execution_complete') {
      const t=tools.get(e.callId)
      const failed=version===8&&t?.errorCode!==undefined
      if (!exact(e,['eventId','kind','callId','success','content','detailedContent',...failed?['errorCode']:[]]) || e.success===failed || typeof e.success!=='boolean' ||
          !starts.has(e.callId) || completions.has(e.callId) || !t || t.stage<2 || ([7,8].includes(version)?typeof e.content!=='string'||createHash('sha256').update(e.content).digest('hex')!==t.transformedResultSha256:e.content!==t.content) ||
          (failed?e.errorCode!==t.errorCode||e.detailedContent!==null:e.detailedContent!==null && e.detailedContent!==t.detailedContent)) return invalid()
      completions.add(e.callId)
    } else if (e.kind==='assistant.turn_end') {
      if (!exact(e,['eventId','kind'])) return invalid()
      nativeTerminal=true
    } else return invalid()
  }
  if (terminal) return result('complete','authoritative-host-terminal')
  if (noSend) return result('not-started-confirmed','authoritative-host-no-send')
  return unresolved(dispatched?'missing-host-terminal':'missing-positive-dispatch-evidence')
}
