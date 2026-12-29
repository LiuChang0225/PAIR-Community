// Explicit, read-only model discovery. Never used by inference selection.
// Only fixed documented model-list endpoints, no arbitrary redirect or key spill.
const goList='https://opencode.ai/inference/go/v1/models';
const goRoutes=Object.freeze({
  'chat-completions':['openai-completions','https://opencode.ai/inference/go/openai/v1'],
  responses:['openai-responses','https://opencode.ai/inference/go/openai/v1'],
  messages:['anthropic-messages','https://opencode.ai/inference/go/anthropic/v1'],
  'generate-content':['google-generative-ai','https://opencode.ai/inference/go/google/v1'],
});
const idPattern=/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,159}$/u;
const tokenPattern=/^[\x21-\x7e]{1,8192}$/u;
const fail=code=>Error('PAIR_DISCOVERY_'+code);
const cap=v=>Number.isSafeInteger(v)&&v>0?v:undefined;
const str=v=>typeof v==='string'&&v.length>0&&v.length<=256&&!/[\p{Cc}\p{Cf}]/u.test(v)?v:undefined;
const strip=v=>typeof v==='string'?v.replace(/\/+$/u,''):undefined;
const soundOnly=id=>/(?:^|[-_/])(?:asr|tts|embedding|rerank|transcription|realtime)(?:[-_/]|$)/iu.test(id);
const signalOf=signal=>signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000);
const frozenResult=(source,scope,models,unclassified=0)=>Object.freeze({
  source,scope,fetchedAt:new Date().toISOString(),cache:'none',models:Object.freeze(models.map(Object.freeze)),unclassified,
});
async function json(transport,url,key,signal){
  signal.throwIfAborted();
  if(key!==undefined&&!tokenPattern.test(key))throw fail('CREDENTIAL_INVALID');
  let response;
  try{response=await transport(url,{method:'GET',redirect:'error',cache:'no-store',signal,headers:{accept:'application/json',...(key===undefined?{}:{authorization:'Bearer '+key})}});}
  catch{signal.throwIfAborted();throw fail('UNREACHABLE');}
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw fail('HTTP_'+response.status);}
  if(!response.body)throw fail('RESPONSE_INVALID');
  const reader=response.body.getReader();const chunks=[];let n=0;
  try{for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>4*1024*1024)throw fail('RESPONSE_TOO_LARGE');chunks.push(value);}}
  finally{await reader.cancel().catch(()=>{});}
  signal.throwIfAborted();
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('RESPONSE_INVALID');}
}
function inputModalities(rows,upper=false){
  if(!Array.isArray(rows))return;
  const types=rows.map(x=>typeof x==='string'?x.toLowerCase():'');
  if(!types.includes('text'))return;
  return Object.freeze(['text',...(types.some(x=>x==='image'||x.startsWith('image/'))?['image']:[])]);
}
function selected(row, id, protocol, baseURL, input, context, output, extras={}){
  return {id,name:str(row.name)??id,api:protocol,baseURL,inputModalities:input,
    ...(cap(context)?{contextWindow:context}:{}),...(cap(output)?{maxTokens:output}:{}),...extras};
}
function unique(models){
  const seen=new Set();return models.filter(row=>{if(seen.has(row.id))return false;seen.add(row.id);return true;});
}
export async function discoverGoModels({transport=globalThis.fetch,getApiKey,signal}={}){
  signal=signalOf(signal);
  // Explicit authenticated mode never silently falls back to public.
  const key=getApiKey===undefined?undefined:await getApiKey(signal);
  if(getApiKey!==undefined&&typeof key!=='string')throw fail('CREDENTIAL_REQUIRED');
  const body=await json(transport,goList,key,signal);
  if(!Array.isArray(body?.data))throw fail('RESPONSE_INVALID');
  let unclassified=0;const models=[];
  for(const row of body.data){
    if(typeof row?.id!=='string'||!idPattern.test(row.id))continue;
    if(row.type===undefined){unclassified++;continue;}
    if(row.type!=='chat'||soundOnly(row.id))continue;
    const input=inputModalities(row.modalities?.input);
    const outputs=row.modalities?.output;
    if(!input||!Array.isArray(outputs)||!outputs.includes('text')){unclassified++;continue;}
    const entries=Object.entries(row.api??{});
    if(entries.length!==1){unclassified++;continue;}
    const [kind,route]=entries[0],mapped=Object.hasOwn(goRoutes,kind)?goRoutes[kind]:undefined;
    if(!mapped||typeof route?.base_url!=='string'||strip(route.base_url)!==mapped[1]){unclassified++;continue;}
    models.push(selected(row,row.id,mapped[0],mapped[1],input,row.limit?.context,row.limit?.output,{
      family:str(row.family),tools:row.capabilities?.tools?.supported===true,
      reasoning:row.capabilities?.reasoning?.supported===true,
    }));
  }
  if(body.data.length&&models.length===0&&unclassified)throw fail('METADATA_REQUIRED');
  return Object.freeze({...frozenResult('opencode-go-official',key===undefined?'public-catalog':'workspace-catalog',unique(models),unclassified),entitlement:'not-checked'});
}
// DSH route profile may omit baseURL when using the built-in provider.
// The explicit stored route and draft must agree; no credential read occurs
// until the route/protocol is restricted to OpenCode Go's fixed endpoints.
const approvedGoBases=new Set([...Object.values(goRoutes).map(([,base])=>base),
  'https://opencode.ai/inference/go/anthropic',
  'https://opencode.ai/inference/go/google/v1beta']);
function checkedGoRoute(value){
  if(value===undefined)return undefined;
  if(typeof value!=='string'||!approvedGoBases.has(strip(value)))throw fail('SCOPE');
  return strip(value);
}
export async function discoverScopedGoModels({request,stored,resolveNativeKey,transport=globalThis.fetch,signal}={}){
  if(request?.provider!=='opencode-go')throw fail('SCOPE');
  const draftBase=checkedGoRoute(request.baseURL),savedBase=checkedGoRoute(stored?.baseURL);
  if(draftBase&&savedBase&&draftBase!==savedBase)throw fail('SCOPE');
  if(request.api!==undefined&&!Object.values(goRoutes).some(([api])=>api===request.api))throw fail('SCOPE');
  const activeBase=draftBase??savedBase;
  if(activeBase&&request.api!==undefined){
    const allowed=Object.values(goRoutes).some(([api,base])=>api===request.api&&base===activeBase)||
      activeBase==='https://opencode.ai/inference/go/anthropic'&&request.api==='anthropic-messages'||
      activeBase==='https://opencode.ai/inference/go/google/v1beta'&&request.api==='google-generative-ai';
    if(!allowed)throw fail('SCOPE');
  }
  // A custom auth header is a distinct credential path, not authorization
  // to use a different named/environment key for this account catalog.
  if(Object.keys(stored?.headers??{}).some(name=>/^(authorization|api-key|x-api-key)$/iu.test(name)))throw fail('CREDENTIAL_REQUIRED');
  signal=signalOf(signal);
  let key=request.apiKey;
  if(key===undefined&&stored!==undefined){
    try{
      key=await stored.resolveApiKey?.();
      // The named resolver returns undefined only for no named reference.
      // Its configured-missing failure is not permission to use another key.
      if(key===undefined&&resolveNativeKey)key=await resolveNativeKey(signal);
    }catch{signal.throwIfAborted();throw fail('CREDENTIAL_REQUIRED');}
  }
  signal.throwIfAborted();
  return discoverGoModels({transport,signal,...key===undefined?{}:{getApiKey:async()=>key}});
}
export function qwenWorkspaceBase(value){
  if(typeof value!=='string')throw fail('WORKSPACE_REQUIRED');
  let url;try{url=new URL(value);}catch{throw fail('SCOPE');}
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.search||url.hash||!['/compatible-mode/v1','/compatible-mode/v1/'].includes(url.pathname))throw fail('SCOPE');
  if(url.hostname==='dashscope.aliyuncs.com')throw fail('WORKSPACE_REQUIRED');
  if(!/^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/u.test(url.hostname))throw fail('SCOPE');
  return url.origin+'/compatible-mode/v1';
}
export async function discoverQwenModels({baseURL,storedBaseURL,apiKey,getApiKey,transport=globalThis.fetch,signal,pageSize=20}={}){
  signal=signalOf(signal);const base=qwenWorkspaceBase(baseURL);
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100)throw fail('PAGINATION_INVALID');
  let same=false;try{same=qwenWorkspaceBase(storedBaseURL)===base;}catch{}
  // Only typed one-shot key, or the exact same saved workspace's approved resolver.
  const key=apiKey!==undefined?apiKey:same&&getApiKey?await getApiKey(signal):undefined;
  if(typeof key!=='string'||!key)throw fail('CREDENTIAL_REQUIRED');
  let total;const models=[];let unclassified=0,received=0;
  for(let page=1;page<=100;page++){
    const u=new URL('/api/v1/models',base);u.searchParams.set('page_no',String(page));u.searchParams.set('page_size',String(pageSize));
    u.searchParams.append('capabilities','TG');u.searchParams.append('capabilities','Reasoning');u.searchParams.append('capabilities','VU');
    u.searchParams.append('supports','inference');
    const body=await json(transport,u.toString(),key,signal),out=body?.output;
    if(body?.success!==true||!Array.isArray(out?.models)||!Number.isSafeInteger(out.total)||out.total<0||out.page_no!==page||out.page_size!==pageSize||out.models.length>pageSize||total!==undefined&&out.total!==total)throw fail('PAGINATION_INVALID');
    total=out.total;received+=out.models.length;
    if(received>total||received<total&&out.models.length!==pageSize)throw fail('PAGINATION_INVALID');
    for(const row of out.models){
      if(typeof row?.model!=='string'||!idPattern.test(row.model)||soundOnly(row.model))continue;
      // The server is filtered to conversational model capabilities. If it
      // returns explicit conflicting capability metadata, never adopt that row.
      if(Array.isArray(row.capabilities)&&!row.capabilities.some(c=>['TG','Reasoning','VU'].includes(c)))continue;
      const input=inputModalities(row.inference_metadata?.request_modality);
      if(!input||!Array.isArray(row.inference_metadata?.response_modality)||!row.inference_metadata.response_modality.includes('Text')){unclassified++;continue;}
      models.push(selected(row,row.model,'openai-completions',base,input,row.model_info?.context_window,row.model_info?.max_output_tokens,{
        family:str(row.provider),tools:Array.isArray(row.features)&&row.features.includes('function-calling'),
        reasoning:Array.isArray(row.capabilities)&&row.capabilities.includes('Reasoning'),
      }));
    }
    if(received===total)return frozenResult('bailian-workspace-official','authenticated-workspace',unique(models),unclassified);
  }
  throw fail('PAGINATION_LIMIT');
}
// DSH upstream model rows currently cannot carry per-model protocol/baseURL.
// Only admit exact existing matching specs, or explicit matching route API
// and URL. Retain unsupported descriptors for richer consumers, never guess.
export function projectDshModels(result,{provider,known=new Map(),api,baseURL}={}){
  const models=[],unsupported=[];
  for(const row of result.models){
    const base=known.get(row.id);
    const routeMatches=provider==='qwen-bailian' ? (api===undefined||api===row.api)&&(!baseURL||strip(baseURL)===row.baseURL) :
      (api??base?.api)===row.api&&strip(baseURL??base?.baseUrl)===row.baseURL;
    if(!routeMatches){unsupported.push(row);continue;}
    const {id,name,contextWindow,maxTokens,inputModalities}=row;
    models.push({id,name,...contextWindow===undefined?{}:{contextWindow},...maxTokens===undefined?{}:{maxTokens},inputModalities});
  }
  return Object.freeze({models,unsupported,source:result.source,scope:result.scope,fetchedAt:result.fetchedAt});
}

// The pinned Pi OAuth provider's own refresh already reads account /models.
// Use its normal credential-store lock; never invoke login or policy enable.
function copilotHost(value){
  if(value===undefined||value==='')return 'github.com';
  if(typeof value!=='string')return;
  const match=/^(?:https:\/\/)?(github\.com|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ghe\.com)\/?$/iu.exec(value.trim());
  return match?.[1].toLowerCase();
}
export async function discoverCopilotModels({store,oauth,known=new Map(),expectedHost,signal}={}){
  signal=signalOf(signal);let freshIds;
  if(typeof store?.modify!=='function'||typeof oauth?.refresh!=='function')throw fail('COPILOT_REFRESH_UNAVAILABLE');
  try{await store.modify('github-copilot',async current=>{
    signal.throwIfAborted();
    if(current?.type!=='oauth'||typeof current.refresh!=='string'||!current.refresh)throw fail('SIGNIN_REQUIRED');
    const configuredHost=copilotHost(expectedHost),grantHost=copilotHost(current.enterpriseUrl);
    if(!configuredHost||grantHost!==configuredHost)throw fail('COPILOT_ACCOUNT_HOST_MISMATCH');
    let next;
    try{next=await oauth.refresh(current,signal);}catch{signal.throwIfAborted();throw fail('COPILOT_REFRESH_UNAVAILABLE');}
    signal.throwIfAborted();
    if(next?.type!=='oauth'||next.refresh!==current.refresh||next.enterpriseUrl!==current.enterpriseUrl||
       typeof next.access!=='string'||!next.access||!Number.isFinite(next.expires)||next.expires<=Date.now()||
       !Array.isArray(next.availableModelIds)||!next.availableModelIds.every(id=>typeof id==='string'&&idPattern.test(id)))throw fail('COPILOT_CATALOG_INVALID');
    freshIds=[...new Set(next.availableModelIds)];return next;
  });}catch(error){
    signal.throwIfAborted();
    if(error instanceof Error&&/^PAIR_DISCOVERY_[A-Z_]+$/u.test(error.message))throw error;
    throw fail('COPILOT_REFRESH_UNAVAILABLE');
  }
  if(!freshIds)throw fail('COPILOT_REFRESH_UNAVAILABLE');
  const models=[],unsupported=[];
  for(const id of freshIds){
    if(soundOnly(id))continue;
    const m=known.get(id);
    if(!m||!['openai-completions','openai-responses','anthropic-messages'].includes(m.api)||!Array.isArray(m.input)||!m.input.includes('text')){unsupported.push(id);continue;}
    models.push(selected(m,id,m.api,m.baseUrl,Object.freeze([...m.input]),m.contextWindow,m.maxTokens));
  }
  return Object.freeze({...frozenResult('pi-copilot-account-refresh','authenticated-account',models),unsupported:Object.freeze(unsupported)});
}
