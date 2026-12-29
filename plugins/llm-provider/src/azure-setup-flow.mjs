// Owner-bound, in-memory setup drafts. No settings or durable credential writes.
// Only the trusted adapter can finalize a saved route; browser receives metadata.
import {randomUUID,createHash} from 'node:crypto';
import {AzureCliAuth,azureCliScope,azureCliCredentialOptions,azureCliSelection,azureOpenAiEndpoint,classifyAzureCliFailure} from './dsh-azure-native.mjs';
import {AzureCliGuidedLogin} from './azure-cli-guided-login.mjs';
import {AzureArmReader} from './azure-arm-discovery.mjs';

export const ARM_SCOPE='https://management.azure.com/.default';
export const INFERENCE_SCOPE=azureCliScope;
const guid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
const userRE=/^[^\s@]{1,160}@[^\s@]{1,160}$/u;
const fail=reason=>Error('PAIR_AZURE_SETUP_'+reason);
// CLI presents a legacy coarse reason vocabulary. Normalize to the same
// bounded, non-secret error contract accepted by both setup wire surfaces.
export function setupCliOutcomeReason(reason) {
 const code=({
  busy:'BUSY',timeout:'TIMEOUT','not-installed':'CLI_NOT_INSTALLED',unavailable:'CLI_UNAVAILABLE',
  'signed-out':'REAUTH_REQUIRED','signed-out-or-unavailable':'CLI_UNAVAILABLE','reauth-required':'REAUTH_REQUIRED',
  'unsupported-account':'UNSUPPORTED_ACCOUNT','manual-login-required':'MANUAL_LOGIN_REQUIRED',
  'organization-policy-rejected':'POLICY_REJECTED','authentication-rejected':'AUTHENTICATION_REJECTED',
  'unknown-login-result':'UNAVAILABLE',
 })[reason];
 return code?'PAIR_AZURE_SETUP_'+code:undefined;
}

const reasonOf=error=>{
  if (/^PAIR_AZURE_(?:SETUP|ARM)_[A-Z_]+$/u.test(error?.message??''))return error.message;
  const diagnostic=String(error?.message??'').slice(0,8192);
  if (/AADSTS(?:65001|65004|90094)|consent_required|access_denied/i.test(diagnostic))return 'PAIR_AZURE_SETUP_CONSENT_REQUIRED';
  if (/AADSTS5300[0-9]/i.test(diagnostic))return 'PAIR_AZURE_SETUP_POLICY_REJECTED';
  if(classifyAzureCliFailure(error)==='reauth-required'||error?.name==='AuthenticationRequiredError')return 'PAIR_AZURE_SETUP_REAUTH_REQUIRED';
  return 'PAIR_AZURE_SETUP_UNAVAILABLE';
};
function identity(input){
  if(input?.authMode==='azure-cli')return {authMode:'azure-cli',loginMode:input.loginMode==='device-code'?'device-code':'browser'};
  if(input?.authMode!=='entra'||typeof input.tenantId!=='string'||typeof input.clientId!=='string'||!guid.test(input.tenantId)||!guid.test(input.clientId))throw fail('REGISTRATION_REQUIRED');
  return {authMode:'entra',tenantId:input.tenantId.toLowerCase(),clientId:input.clientId.toLowerCase(),loginMode:input.loginMode==='device-code'?'device-code':'browser'};
}
const bounded=signal=>AbortSignal.any([AbortSignal.timeout(60000),...(signal?[signal]:[])]);
const live=token=>typeof token?.token==='string'&&/^[-._~+/=a-z0-9]+$/iu.test(token.token)&&Number.isFinite(token.expiresOnTimestamp)&&token.expiresOnTimestamp>Date.now()+30000;
const canonical=obj=>JSON.stringify(Object.keys(obj??{}).sort().map(k=>[k,typeof obj[k]==='object'&&obj[k]!==null?canonical(obj[k]):obj[k]]));
const equal=(a,b)=>canonical(a)===canonical(b);
// Keep the SDK home account identifier host-private; stable public binding is a one-way fingerprint.
export function entraAccountFingerprint(tenantId,clientId,homeAccountId){
  return createHash('sha256').update(JSON.stringify([tenantId.toLowerCase(),clientId.toLowerCase(),homeAccountId])).digest('hex');
}
function recordIdentity(record,request){
  if(!record||String(record.tenantId).toLowerCase()!==request.tenantId||String(record.clientId).toLowerCase()!==request.clientId||
    !userRE.test(record.username??'')||typeof record.homeAccountId!=='string'||!record.homeAccountId||record.homeAccountId.length>512)throw fail('ACCOUNT_CHANGED');
  return {public:{tenantId:request.tenantId,user:record.username.toLowerCase()},home:record.homeAccountId};
}
async function defaultEntra(input,notify){
  const sdk=await import('@azure/identity');
  const options={tenantId:input.tenantId,clientId:input.clientId,disableAutomaticAuthentication:true};
  const credential=input.loginMode==='device-code'?new sdk.DeviceCodeCredential({...options,userPromptCallback:info=>{
    if(/^[A-Z0-9-]{4,18}$/u.test(info.userCode))notify({kind:'device',provider:'azure',label:'Azure OpenAI',url:'https://microsoft.com/devicelogin',code:info.userCode});
  }}):new sdk.InteractiveBrowserCredential(options);
  return {credential,serialize:sdk.serializeAuthenticationRecord};
}
export class AzureSetupFlow {
  constructor({cli=new AzureCliAuth(),cliLogin=new AzureCliGuidedLogin({auth:cli}),arm=new AzureArmReader(),entra=defaultEntra,ttlMs=15*60*1000}={}){
    this.cli=cli;this.cliLogin=cliLogin;this.arm=arm;this.entra=entra;this.ttlMs=ttlMs;this.drafts=new Map();this.active=new Set();this.lifetime=new AbortController();
  }
  prune(){for(const [key,value] of this.drafts)if(value.expires<=Date.now()&&!value.consuming)this.drafts.delete(key)}
  add(owner,data){
    this.lifetime.signal.throwIfAborted();this.prune();for(const [key,value] of this.drafts)if(value.owner===owner){if(value.consuming)throw fail('BUSY');this.drafts.delete(key);}
    if(this.drafts.size>=64)throw fail('BUSY');
    const session=randomUUID();this.drafts.set(session,{...data,owner,expires:Date.now()+this.ttlMs});return session;
  }
  get(key,owner,confirmed=false){
    this.lifetime.signal.throwIfAborted();this.prune();const row=this.drafts.get(key);
    if(!row||row.owner!==owner||(confirmed&&!row.confirmed))throw fail('STALE');
    return row;
  }
  async probe(input,owner,signal){
    const request=identity(input);signal=AbortSignal.any([this.lifetime.signal,...(signal?[signal]:[])]);signal.throwIfAborted();
    if(request.authMode==='entra')return {state:'signed-out'};
    const result=await this.cli.probe(signal);signal?.throwIfAborted();
    if(result.kind!=='ready')return {state:result.kind};
    const session=this.add(owner,{request,account:result.account});return {state:'ready',session,account:result.account};
  }
  async *login(input,owner,requestSignal){
    const request=identity(input);
    if(this.active.has(owner)){yield {kind:'outcome',status:'failed',reason:'PAIR_AZURE_SETUP_BUSY'};return}
    this.active.add(owner);
    const stop=new AbortController(),deadline=AbortSignal.timeout(300000),signal=AbortSignal.any([stop.signal,deadline,this.lifetime.signal,...(requestSignal?[requestSignal]:[])]);
    let wake=Promise.withResolvers(),events=[],done=false,result;
    const notify=e=>{if(!signal.aborted){events.push(e);wake.resolve()}};
    const task=(async()=>{
      if(request.authMode==='azure-cli'){
        for await(const event of this.cliLogin.login(request.loginMode==='device-code'?'device':'browser',signal)){
          if(event.kind==='outcome'){
            if(event.status!=='authorized'){const reason=setupCliOutcomeReason(event.reason);return {kind:'outcome',status:event.status,...reason?{reason}:{}};}
            const detected=await this.probe(request,owner,signal);
            if(detected.state!=='ready')throw fail('ACCOUNT_CHANGED');
            notify({kind:'candidate',session:detected.session,account:detected.account});return {kind:'outcome',status:'authorized'};
          }
          notify(event.kind==='waiting'?{kind:'progress',method:request.loginMode}:event);
        }
        throw fail('UNAVAILABLE');
      }
      const {credential,serialize}=await this.entra(request,notify);
      const acquire=async(scope)=>{
        signal.throwIfAborted();
        const record=await credential.authenticate(scope,{abortSignal:signal});
        signal.throwIfAborted();const account=recordIdentity(record,request);
        const token=await credential.getToken(scope,{abortSignal:signal});
        if(!live(token))throw fail('REAUTH_REQUIRED');
        return {record,account,token};
      };
      const inference=await acquire(INFERENCE_SCOPE);
      let management,discoveryError;
      try{
        // Request second audience explicitly. Verify it is the very same SDK
        // account, not a browser account selected while obtaining ARM consent.
        notify({kind:'progress',method:request.loginMode});
        management=await acquire(ARM_SCOPE);
        if(inference.account.home!==management.account.home||!equal(inference.account.public,management.account.public))throw fail('ACCOUNT_CHANGED');
      }catch(error){signal.throwIfAborted();if(error?.message==='PAIR_AZURE_SETUP_ACCOUNT_CHANGED')throw error;discoveryError=reasonOf(error);management=undefined}
      const account=inference.account.public,record=serialize(inference.record);
      if(typeof record!=='string'||record.length>16384)throw fail('UNAVAILABLE');
      signal.throwIfAborted();const session=this.add(owner,{request,account,home:inference.account.home,inference:inference.token,authenticationRecord:record,management:management?.token,discoveryError});
      notify({kind:'candidate',session,account});return {kind:'outcome',status:'authorized'};
    })().then(r=>{result=r},e=>{result={kind:'outcome',status:signal.aborted?'cancelled':'failed',reason:reasonOf(e)}}).finally(()=>{done=true;wake.resolve()});
    const onAbort=()=>wake.resolve();signal.addEventListener('abort',onAbort,{once:true});
    try{
      yield {kind:'progress',method:request.loginMode};
      while(!signal.aborted){if(events.length){yield events.shift();continue}if(done){yield result;return}wake=Promise.withResolvers();await wake.promise}
      yield {kind:'outcome',status:'cancelled'};
    }finally{stop.abort();signal.removeEventListener('abort',onAbort);this.active.delete(owner);void task}
  }
  async current(row,signal){
    signal?.throwIfAborted();
    if(row.request.authMode==='azure-cli'){
      const options={authMode:'azure-cli',tenantId:row.account.tenantId,cliAccount:row.account};
      if(!azureCliSelection(options)||!await this.cli.status(options,signal))throw fail('ACCOUNT_CHANGED');
      return options;
    }
    if(!live(row.inference))throw fail('REAUTH_REQUIRED');
    return {authMode:'entra',tenantId:row.request.tenantId,clientId:row.request.clientId,loginMode:row.request.loginMode,resource:'https://ai.azure.com',entraAccount:{tenantId:row.request.tenantId,clientId:row.request.clientId,user:row.account.user,accountFingerprint:entraAccountFingerprint(row.request.tenantId,row.request.clientId,row.home)}};
  }
  async armToken(row,signal){
    const options=await this.current(row,signal);
    if(row.request.authMode==='azure-cli'){
      try{const credential=await this.cli.createCredential(azureCliCredentialOptions(row.account));const token=await credential.getToken(ARM_SCOPE,{abortSignal:signal});
        if(!live(token))throw fail('REAUTH_REQUIRED');await this.current(row,signal);return token.token;
      }catch(error){throw Error(reasonOf(error))}
    }
    if(!live(row.management))throw Error(row.discoveryError??'PAIR_AZURE_SETUP_CONSENT_REQUIRED');
    return row.management.token;
  }
  async confirm(session,account,owner,signal){
    signal=bounded(signal);const row=this.get(session,owner);
    if(row.confirming)throw fail('BUSY');
    if(row.confirmed||!equal(account,row.account))throw fail('ACCOUNT_CHANGED');
    row.confirming=true;
    try{
      await this.current(row,signal);
      if(this.get(session,owner)!==row)throw fail('STALE');
      let subscriptions=[],discoveryError=row.discoveryError;
      if(row.request.authMode==='azure-cli'){
        if(row.account.subscriptionId)subscriptions=[{id:row.account.subscriptionId,name:row.account.subscriptionId}];
        else discoveryError='PAIR_AZURE_ARM_SUBSCRIPTION_REQUIRED';
      }else try{subscriptions=await this.arm.subscriptions(await this.armToken(row,signal),signal,row.request.tenantId)}
        catch(error){signal.throwIfAborted();discoveryError=reasonOf(error)}
      // Confirmation publishes binding and subscriptions in one synchronous
      // transition; a pending confirm is never usable by stage or discovery.
      await this.current(row,signal);signal.throwIfAborted();
      if(this.get(session,owner)!==row||row.confirmed)throw fail('STALE');
      row.subscriptions=structuredClone(subscriptions);row.confirmed=true;
      return {binding:session,subscriptions:structuredClone(subscriptions),...discoveryError?{discoveryError}:{}};
    }finally{row.confirming=false}
  }
  selection(row,sub){
    if(typeof sub!=='string'||!guid.test(sub)||!row.subscriptions?.some(s=>s.id===sub.toLowerCase()))throw fail('SUBSCRIPTION_REQUIRED');
    return sub.toLowerCase();
  }
  async resources(binding,subscriptionId,owner,signal){
    const active=bounded(signal),row=this.get(binding,owner,true),sub=this.selection(row,subscriptionId),token=await this.armToken(row,active);
    const result=await this.arm.resources(sub,token,active);await this.current(row,active);if(this.get(binding,owner,true)!==row)throw fail('STALE');return result;
  }
  async deployments(binding,subscriptionId,endpoint,owner,signal){
    const active=bounded(signal),row=this.get(binding,owner,true),sub=this.selection(row,subscriptionId),token=await this.armToken(row,active);
    const result=await this.arm.deployments(sub,endpoint,token,active);await this.current(row,active);if(this.get(binding,owner,true)!==row)throw fail('STALE');return result;
  }
  async stage(binding,subscriptionId,endpoint,owner,signal){
    signal=bounded(signal);const row=this.get(binding,owner,true);
    if(row.consuming||row.staging)throw fail('BUSY');
    row.staging=true;
    try{
      const azureSso=await this.current(row,signal);signal.throwIfAborted();
      if(this.get(binding,owner,true)!==row)throw fail('STALE');
      if(row.consuming)throw fail('BUSY');
      if(subscriptionId!==undefined&&subscriptionId!==''){const sub=this.selection(row,subscriptionId);if(azureSso.authMode==='entra')azureSso.entraAccount.subscriptionId=sub;}
      const baseURL=azureOpenAiEndpoint(endpoint),ticket=randomUUID();
      row.staged={ticket,azureSso:structuredClone(azureSso),baseURL};return {azureSso:structuredClone(azureSso),ticket};
    }finally{row.staging=false}
  }
  async consume(ticket,owner,signal,operation){
    this.prune();const [key,row]=[...this.drafts].find(([,r])=>r.owner===owner&&r.staged?.ticket===ticket)??[];
    if(!row||row.consuming||row.staging)throw fail('STALE');
    const staged=row.staged;
    row.consuming=true;
    try{
      const identity=await this.current(row,signal);
      signal?.throwIfAborted();
      const sub=staged.azureSso.entraAccount?.subscriptionId;
      if(sub!==undefined){this.selection(row,sub);identity.entraAccount.subscriptionId=sub}
      if(this.get(key,owner,true)!==row||row.staged!==staged||staged.ticket!==ticket||!equal(identity,staged.azureSso))throw fail('STALE');
      // Callback is trusted host adapter, never bound directly to RPC. Adapter
      // fences expected settings revision and confirms route identity before commit.
      const result=await operation({...structuredClone(staged),inferenceToken:row.inference?{...row.inference}:undefined,authenticationRecord:row.authenticationRecord});
      this.drafts.delete(key);return result;
    }finally{row.consuming=false}
  }
  async finalize(ticket,owner,expectedAzureSso,signal,expectedEndpoint){
    return this.consume(ticket,owner,signal,async staged=>{
      if(!equal(staged.azureSso,expectedAzureSso)||expectedEndpoint===undefined||azureOpenAiEndpoint(expectedEndpoint)!==staged.baseURL)throw fail('STALE');
      return staged.inferenceToken?{inferenceToken:staged.inferenceToken,authenticationRecord:staged.authenticationRecord}:undefined;
    });
  }
  cancel(binding,owner){const key=this.drafts.has(binding)?binding:[...this.drafts].find(([,r])=>r.owner===owner&&r.staged?.ticket===binding)?.[0];const row=this.drafts.get(key);if(row?.owner===owner&&!row.consuming)this.drafts.delete(key)}
  clear(){this.lifetime.abort();this.drafts.clear()}
}
