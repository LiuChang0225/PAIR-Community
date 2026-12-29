// Read-only Azure management-plane discovery for an explicitly confirmed CLI
// subscription. The caller must be an authorized local owner. No inference,
// credential storage, interactive login, user-defined management URL or redirects.
import {azureCliCredentialOptions,azureCliSelection,azureOpenAiEndpoint,classifyAzureCliFailure} from './dsh-azure-native.mjs';

const origin='https://management.azure.com';
const apiVersion='2024-10-01';
const scope=origin+'/.default';
const maxBytes=4*1024*1024;
const maxPages=32;
const maxRows=8192;
class ArmError extends Error {}
const fail=code=>new ArmError('PAIR_AZURE_ARM_'+code);
const field=(value,max=256)=>typeof value==='string'&&value.length<=max&&value.trim()===value&&value.length>0&&!/[\x00-\x1f\x7f]/u.test(value)?value:undefined;
const segment=value=>typeof value==='string'&&/^[a-z0-9_.()-]{1,90}$/iu.test(value)&&value!=='.'&&value!=='..';
const collection=sub=>'/subscriptions/'+sub+'/providers/Microsoft.CognitiveServices/accounts';
const resourcePattern=/^\/subscriptions\/([^/]+)\/resourceGroups\/([^/]+)\/providers\/Microsoft\.CognitiveServices\/accounts\/([^/]+)$/iu;
function accountOption(row,sub) {
  if(row?.kind!=='OpenAI'||typeof row.id!=='string')return;
  const match=resourcePattern.exec(row.id);
  if(!match||match[1].toLowerCase()!==sub||!segment(match[2])||!segment(match[3]))return;
  if(row.name!==match[3])return;
  let endpoint;try{endpoint=azureOpenAiEndpoint(row.properties?.endpoint);}catch{return;}
  return {name:match[3],resourceGroup:match[2],location:field(row.location,100)??'',endpoint,kind:'OpenAI'};
}
function deploymentOption(row) {
  if(row?.properties?.provisioningState!=='Succeeded'||row.properties.capabilities?.responses!=='true'&&row.properties.capabilities?.responses!==true)return;
  const id=field(row.name,128), model=field(row?.properties?.model?.name,128);
  if(!id||!model)return;
  // Preserve the deployed request id; leave unknown model capacities and
  // modalities absent rather than writing invented values or text-only overrides.
  const version=field(row.properties.model.version,100);
  return {id,name:model,modelName:model,...version?{modelVersion:version}:{}};
}
function checkedURL(pathOrURL,path,version=apiVersion) {
  let u;try{u=new URL(pathOrURL,origin);}catch{throw fail('PAGE_SCOPE');}
  if(u.origin!==origin||u.username||u.password||u.hash||u.pathname.toLowerCase()!==path.toLowerCase()||
     u.searchParams.getAll('api-version').length!==1||u.searchParams.get('api-version')!==version)throw fail('PAGE_SCOPE');
  return u;
}
async function readJSON(response,signal) {
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw fail(response.status===403?'FORBIDDEN':response.status===401?'AUTH_REQUIRED':'UNAVAILABLE');}
  if(!response.body)throw fail('RESPONSE_INVALID');
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes)throw fail('RESPONSE_TOO_LARGE');chunks.push(value);}}
  finally{await reader.cancel().catch(()=>{});}
  signal.throwIfAborted();
  let parsed;try{parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('RESPONSE_INVALID');}
  if(!Array.isArray(parsed?.value))throw fail('RESPONSE_INVALID');
  return parsed;
}
async function pages(transport,path,token,signal,requestMs,version=apiVersion) {
  let next=path+'?api-version='+version;
  const all=[],seen=new Set();
  for(let page=0;next;page++){
    signal.throwIfAborted();
    if(page>=maxPages)throw fail('PAGE_LIMIT');
    const url=checkedURL(next,path,version);
    if(seen.has(url.href))throw fail('PAGE_LIMIT');seen.add(url.href);
    const request=AbortSignal.timeout(requestMs),bounded=AbortSignal.any([signal,request]);let body;
    try{const response=await transport(url,{method:'GET',redirect:'error',cache:'no-store',signal:bounded,headers:{accept:'application/json',authorization:'Bearer '+token}});body=await readJSON(response,bounded);}
    catch(e){signal.throwIfAborted();if(request.aborted)throw fail('TIMEOUT');if(e instanceof ArmError)throw e;throw fail('UNAVAILABLE');}
    if(body.value.length>maxRows-all.length)throw fail('ROW_LIMIT');
    for(const row of body.value)all.push(row);
    if(body.nextLink!==undefined&&body.nextLink!==null&&typeof body.nextLink!=='string')throw fail('RESPONSE_INVALID');
    next=body.nextLink||undefined;
  }
  return all;
}
function unique(rows,key) {
  const seen=new Set();for(const row of rows){const id=key(row);if(seen.has(id))throw fail('AMBIGUOUS');seen.add(id);}return rows;
}

export class AzureArmDiscovery {
  constructor({auth,transport=globalThis.fetch,timeoutMs=60000,requestMs=15000}={}) {
    if(!auth||typeof auth.status!=='function'||typeof auth.createCredential!=='function')throw fail('AUTH_REQUIRED');
    this.auth=auth;this.transport=transport;this.timeoutMs=timeoutMs;this.requestMs=requestMs;
  }
  async run(options,signal,operation) {
    const choice=azureCliSelection(options);
    if(!choice?.subscriptionId)throw fail('SUBSCRIPTION_REQUIRED');
    const timeout=AbortSignal.timeout(this.timeoutMs);
    const bounded=signal?AbortSignal.any([timeout,signal]):timeout;
    try{
      bounded.throwIfAborted();
      if(!await this.auth.status(options,bounded))throw fail('ACCOUNT_REQUIRES_CONFIRMATION');
      let token;
      try{
        const credential=await this.auth.createCredential(azureCliCredentialOptions(choice));
        bounded.throwIfAborted();
        token=await credential.getToken(scope,{abortSignal:bounded});
      }catch(e){bounded.throwIfAborted();
        const explicit=classifyAzureCliFailure(e);
        if(e?.name==='AuthenticationRequiredError'||explicit==='signed-out'||explicit==='reauth-required')throw fail('AUTH_REQUIRED');
        throw fail('UNAVAILABLE');
      }
      bounded.throwIfAborted();
      if(typeof token?.token!=='string'||!token.token||!/^[-._~+/=a-z0-9]+$/iu.test(token.token)||!Number.isFinite(token.expiresOnTimestamp)||token.expiresOnTimestamp<=Date.now()+30000)throw fail('AUTH_REQUIRED');
      if(!await this.auth.status(options,bounded))throw fail('ACCOUNT_CHANGED');
      const result=await operation(choice.subscriptionId,token.token,bounded);
      if(!await this.auth.status(options,bounded))throw fail('ACCOUNT_CHANGED');
      bounded.throwIfAborted();return result;
    }catch(error){signal?.throwIfAborted();if(timeout.aborted)throw fail('TIMEOUT');if(error instanceof ArmError)throw error;throw fail('UNAVAILABLE');}
  }
  async resources(options,signal) {
    return this.run(options,signal,async(sub,token,s)=>unique((await pages(this.transport,collection(sub),token,s,this.requestMs)).map(row=>accountOption(row,sub)).filter(Boolean),row=>row.endpoint));
  }
  async deployments(options,{baseURL,signal}={}) {
    let endpoint;
    if(baseURL!==undefined&&baseURL!==''){try{endpoint=azureOpenAiEndpoint(baseURL);}catch{throw fail('RESOURCE_REQUIRED');}}
    return this.run(options,signal,async(sub,token,s)=>{
      const accounts=unique((await pages(this.transport,collection(sub),token,s,this.requestMs)).map(row=>accountOption(row,sub)).filter(Boolean),row=>row.endpoint);
      const account=endpoint?accounts.find(row=>row.endpoint===endpoint):accounts.length===1?accounts[0]:undefined;
      if(!account)throw fail('RESOURCE_REQUIRED');
      const path='/subscriptions/'+sub+'/resourceGroups/'+encodeURIComponent(account.resourceGroup)+'/providers/Microsoft.CognitiveServices/accounts/'+encodeURIComponent(account.name)+'/deployments';
      const models=unique((await pages(this.transport,path,token,s,this.requestMs)).map(deploymentOption).filter(Boolean),row=>row.id);
      return {endpoint:account.endpoint,models};
    });
  }
}

// A host-only request surface for an already-bound credential. No caller-defined
// host, redirect, API version, token audience, or raw HTTP response leaves this module.
const subscriptionVersion='2022-12-01';
const subGuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
export class AzureArmReader {
  constructor({transport=globalThis.fetch,requestMs=15000}={}){this.transport=transport;this.requestMs=requestMs}
  async subscriptions(token,signal,tenantId){
    const rows=await pages(this.transport,'/subscriptions',token,signal,this.requestMs,subscriptionVersion);
    return unique(rows.flatMap(row=>{
      const id=field(row?.subscriptionId,36),name=field(row?.displayName);
      if(!id||!subGuid.test(id)||row?.state!=='Enabled'||!name||tenantId!==undefined&&String(row?.tenantId).toLowerCase()!==tenantId.toLowerCase())return [];
      return [{id:id.toLowerCase(),name}];
    }),row=>row.id);
  }
  async resources(subscriptionId,token,signal){
    if(!subGuid.test(subscriptionId))throw fail('SUBSCRIPTION_REQUIRED');
    const sub=subscriptionId.toLowerCase();
    return unique((await pages(this.transport,collection(sub),token,signal,this.requestMs)).map(row=>accountOption(row,sub)).filter(Boolean),row=>row.endpoint);
  }
  async deployments(subscriptionId,endpoint,token,signal){
    const sub=subscriptionId.toLowerCase();
    let address;try{address=azureOpenAiEndpoint(endpoint)}catch{throw fail('RESOURCE_REQUIRED')}
    const account=(await this.resources(sub,token,signal)).find(row=>row.endpoint===address);
    if(!account)throw fail('RESOURCE_REQUIRED');
    const path='/subscriptions/'+sub+'/resourceGroups/'+encodeURIComponent(account.resourceGroup)+'/providers/Microsoft.CognitiveServices/accounts/'+encodeURIComponent(account.name)+'/deployments';
    return {endpoint:address,models:unique((await pages(this.transport,path,token,signal,this.requestMs)).map(deploymentOption).filter(Boolean),row=>row.id)};
  }
}
