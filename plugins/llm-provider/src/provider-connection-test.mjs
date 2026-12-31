import {azureCliConnectionDiagnostic} from './dsh-azure-native.mjs';
/** Explicit, scoped connection check. Never expose request content, token, raw errors or output. */
export const connectionTestPrompt='Reply with OK.';
export const connectionTestTimeoutMs=45000;
export const connectionReasons=Object.freeze(['passed','credential-missing','credential-unavailable','reauth-required','model-unavailable','unauthorized','forbidden','auth-failed','rate-limited','quota-exhausted','billing-required','timeout','network','server-error','invalid-request','incomplete-response','cancelled','busy','unsupported','unknown-error']);
// Current native PAIR Copilot route supports only github.com. Stock pi-ai stores
// public grants with enterpriseUrl omitted. Do not spend against a stale enterprise grant.
export function publicCopilotConnectionGrant(host,record){
  if(host!==undefined&&(typeof host!=='string'||!['','github.com'].includes(host.trim().toLowerCase())))return 'unknown';
  if(record?.kind!=='grant'||record.payload?.type!=='oauth')return 'missing';
  return record.payload.enterpriseUrl===undefined?'configured':'unknown';
}
export async function assertCopilotConnectionGrant(readGrant,signal){
  const state=await readGrant();
  signal.throwIfAborted();
  if(state!=='configured')throw {code:state==='missing'?'MISSING_CREDENTIAL':'CREDENTIAL_UNAVAILABLE'};
}
const knownStatus=x=>Number.isInteger(x)&&x>=400&&x<=599?x:undefined;
const classify=(error)=>{
  // Only typed fields leave the adapter. Raw body/message may contain a token or URL.
  // RC4 LlmError carries the response facts in .failure, aligned to the
  // live error's own code. As with a terminal finish chunk, expose only the
  // checked status and our enum, never message, requestId, or cause.
  const own=(value,key)=>{
    try {const d=Object.getOwnPropertyDescriptor(value,key);return d&&'value' in d?d.value:undefined;}
    catch{return undefined;}
  };
  const read=(value,key)=>{try{return value?.[key];}catch{return undefined;}};
  const rawCode=read(error,'code');
  const code=typeof rawCode==='string'?rawCode.toUpperCase():'';
  const nested=own(error,'failure');
  const nestedStatus=typeof rawCode==='string'&&own(nested,'code')===rawCode?knownStatus(own(nested,'status')):undefined;
  const codeStatus=/^HTTP_[45]\d\d$/.test(code)?Number(code.slice(5)):undefined;
  const status=knownStatus(read(error,'status'))??knownStatus(read(error,'statusCode'))??knownStatus(read(error,'httpStatus'))??nestedStatus??codeStatus;
  const result=(reason,transport=status===undefined?'unknown':'reachable')=>({reason,transport,...status===undefined?{}:{httpStatus:status}});
  // RC4's native LlmFailure uses QUOTA and ACCOUNT_QUOTA, not only
  // the common SDK aliases. The explicit provider code is more informative
  // than a generic 429 (or 403). A bare 429 never proves credits are exhausted.
  if(['QUOTA','ACCOUNT_QUOTA','QUOTA_EXCEEDED','INSUFFICIENT_QUOTA','BILLING_HARD_LIMIT_REACHED'].includes(code))return result('quota-exhausted');
  if(status===402)return result('billing-required');
  if(status===401)return result('unauthorized');
  if(status===403)return result('forbidden');
  if(status===404||['MODEL_NOT_FOUND','UNKNOWN_MODEL','INVALID_MODEL','DEPLOYMENT_NOT_FOUND','MODEL_NOT_SUPPORTED','MODEL_UNSUPPORTED','PAIR_PROVIDER_MODEL_NOT_ALLOWED'].includes(code))return result('model-unavailable');
  if(status===429||code==='RATE_LIMIT'||code==='RATE_LIMIT_EXCEEDED')return result('rate-limited');
  if(['MISSING_CREDENTIAL','SIGNIN_REQUIRED','ACCOUNT_SIGN_IN_REQUIRED','PAIR_PROVIDER_NOT_READY'].includes(code))return result('credential-missing');
  if(code==='CREDENTIAL_UNAVAILABLE')return result('credential-unavailable');
  if(['AUTH','INVALID_CREDENTIAL','ACCOUNT_TOKEN_INVALID'].includes(code))return result('auth-failed');
  if(code==='TIMEOUT'||code==='ETIMEDOUT'||code==='UND_ERR_CONNECT_TIMEOUT'||code==='UND_ERR_HEADERS_TIMEOUT'||status===408||status===504)return result('timeout',status===undefined?'unreachable':'reachable');
  if(['TRANSPORT','NETWORK_ERROR','ECONNREFUSED','ECONNRESET','ENOTFOUND','EAI_AGAIN','UND_ERR_SOCKET'].includes(code))return result('network',status===undefined?'unreachable':'reachable');
  if(status>=500||code==='SERVER')return result('server-error');
  if(status===400||code==='INVALID_REQUEST'||code==='INVALID_CONFIG'||code==='UNSUPPORTED_OPTION')return result('invalid-request');
  if(code==='CLIENT_UPGRADE_REQUIRED')return result('unsupported');
  if(code==='ABORTED'||read(error,'name')==='AbortError')return result('cancelled');
  if(code==='EMPTY_RESPONSE'||code==='STREAM_CLOSED')return result('incomplete-response');
  return result('unknown-error');
};
export function connectionResult(reason,{credential='unknown',transport='unknown',status,started=Date.now(),model}={}){
  const now=Date.now();return {credential,transport,model:model??(reason==='passed'?'passed':(['credential-missing','credential-unavailable','reauth-required','busy','cancelled','unsupported'].includes(reason)?'not-tested':'failed')),reason,
    ...(status===undefined?{}:{httpStatus:status}),checkedAt:new Date(now).toISOString(),elapsedMs:Math.max(0,now-started)};
}
const incomplete=()=>({code:'EMPTY_RESPONSE'});
export async function consumeConnectionStream(stream,signal,format='native'){
  let text=false;
  for await(const event of stream){
    signal.throwIfAborted();
    if(event?.type==='text-delta'&&typeof event.text==='string'&&event.text.length>0)text=true;
    if(format==='native'&&event?.type==='finish'){
      const reason=event.reason;
      if(reason?.kind==='error'||reason?.kind==='aborted')throw reason.failure??{code:reason.kind==='aborted'?'ABORTED':'PI_AI_ERROR'};
      if(text&&['stop','max-tokens'].includes(reason?.kind))return;
      throw incomplete();
    }
    if(format==='standalone'&&event?.type==='done'){
      if(text&&['stop','length'].includes(event.reason))return;
      throw incomplete();
    }
    // Tests never request tools or side effects; do not interpret model content.
    if(event?.type==='tool-call'||event?.type==='tool-call-delta')throw incomplete();
  }
  throw incomplete();
}
/** localCheck is local readiness only; invoke conducts one explicit selected-model test. */
export async function testProviderConnection({localCheck,invoke,signal,timeoutMs=connectionTestTimeoutMs,onSettled,canonicalDiagnostics=false}={}){
  const started=Date.now();let credential='unknown',phase='local';
  const timer=AbortSignal.timeout(timeoutMs),stop=new AbortController();
  const active=AbortSignal.any([timer,stop.signal,...signal?[signal]:[]]);
  const result=(reason,transport='unknown',status)=>connectionResult(reason,{credential,transport,status,started});
  let listener;
  // Once the invoke phase starts, a timeout/cancel interrupts the verification
  // attempt. It neither proves inference reached the server nor means testing
  // was never attempted. Keep the legacy result shape for older runtimes.
  const cancelled=()=>connectionResult(signal?.aborted?'cancelled':'timeout',{credential,transport:'unknown',
    model:canonicalDiagnostics&&phase==='model'?'interrupted':'not-tested',started});
  const abort=new Promise(resolve=>{listener=()=>resolve(cancelled());if(active.aborted)listener();else active.addEventListener('abort',listener,{once:true});});
  const work=(async()=>{
    try{
      active.throwIfAborted();
      const local=await localCheck(active);active.throwIfAborted();
      if(!['configured','missing','unknown'].includes(local))return result('credential-unavailable');
      credential=local;
      if(credential!=='configured')return result(credential==='missing'?'credential-missing':'credential-unavailable');
      phase='model';await invoke(active);active.throwIfAborted();return result('passed','reachable');
    }catch(error){
      if(active.aborted)return cancelled();
      const tokenDiagnostic=azureCliConnectionDiagnostic(error);
      if(tokenDiagnostic){
        credential=tokenDiagnostic==='credential-missing'?'missing':'unknown';
        // Identity-service transport is not model-endpoint transport.
        return {...connectionResult(tokenDiagnostic,{credential,model:'not-tested',started}),...canonicalDiagnostics?{authSource:'azure-cli'}:{}};
      }
      const {reason,transport,httpStatus}=classify(error);
      if(phase==='local'){
        if(reason==='credential-missing'){credential='missing';return result(reason);}
        if(['forbidden','unauthorized','auth-failed','timeout','network','cancelled'].includes(reason))
          return connectionResult(reason,{credential,model:'not-tested',started});
        return result('credential-unavailable');
      }
      // A grant can disappear/change after the local preflight. Report the
      // current known credential condition rather than contradicting it with
      // the earlier snapshot's "configured" state.
      if(reason==='credential-missing')credential='missing';
      if(reason==='credential-unavailable')credential='unknown';
      return result(reason,transport,httpStatus);
    }finally{onSettled?.();}
  })();
  try{return await Promise.race([work,abort]);}
  finally{active.removeEventListener('abort',listener);stop.abort();}
}
