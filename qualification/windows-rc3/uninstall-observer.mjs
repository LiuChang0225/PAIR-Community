// Qualification only. Fixed categories; no child output, exception text,
// paths, URLs, tokens or profile contents are ever put in the receipt.
export const uninstallSteps=Object.freeze(['profile-snapshot','selection-refusal','selection-refusal-integrity','server','open-page','plan-ready','confirm','start','terminal-heading','terminal-receipt','terminal-contract','close','browser-check','runtime-removed','shortcut-removed','pointer-removed','profile-preserved','runtime-marker','private-fixture'])
const reasons=new Set(['already running or installing','setup-required','checksum mismatch','synced or invalid local path','stop-unconfirmed','unowned-launch-file','repair-path-occupied','insufficient-space','timeout','integrity-failure','matching-source-required','selection-changed','uninstall-partial','local-runtime-or-policy','local-operation-failed'])
const exits=new Set(['refused','partial','unsettled-module','unexpected-success','other-nonzero','abnormal','unobserved'])
const states=new Set(['completed','failed','running','idle','unobserved'])
export function summarizeUninstallFailure(x){
 if(!x||!uninstallSteps.includes(x.step))return null
 return {step:x.step,...(x.status!==undefined?{status:states.has(x.status)?x.status:'unobserved'}:{}),
  ...(x.reason!==undefined?{reason:reasons.has(x.reason)?x.reason:'unclassified'}:{}),
  ...(x.phase!==undefined?{phase:['verify','remove'].includes(x.phase)?x.phase:'unobserved'}:{}),
  ...(x.exit!==undefined?{exit:exits.has(x.exit)?x.exit:'unobserved'}:{}),
  ...(x.resultPresent!==undefined?{resultPresent:x.resultPresent===true}:{})}
}
export function observeUninstallCliRefusal(outcome,output){
 const exit=outcome?.error||outcome?.signal?'abnormal':outcome?.code===0?'unexpected-success':outcome?.code===1?'refused':outcome?.code===2?'partial':outcome?.code===13?'unsettled-module':Number.isSafeInteger(outcome?.code)?'other-nonzero':'unobserved'
 if(typeof output!=='string'||Buffer.byteLength(output)>65536)return {exit,reason:'unclassified',resultPresent:false}
 const lines=output.split(/\r?\n/),diagnostics=lines.filter(x=>x.startsWith('PAIR_DIAGNOSTIC=')).map(x=>x.slice('PAIR_DIAGNOSTIC='.length))
 const reason=diagnostics.length===1&&reasons.has(diagnostics[0])?diagnostics[0]:'unclassified'
 return {exit,reason,resultPresent:lines.some(x=>x.startsWith('PAIR_UNINSTALL_RESULT='))}
}
