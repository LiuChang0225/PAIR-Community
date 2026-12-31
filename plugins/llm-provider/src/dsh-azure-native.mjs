import {spawn,execFile} from 'node:child_process';
import {win32} from 'node:path';
const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const personalTenant = '9188040d-6c67-4c5b-b112-36a304b66dad';
export const azureCliScope = 'https://ai.azure.com/.default';
const validGuid = value => typeof value==='string' && guid.test(value);
// Diagnose only allowlisted Azure CLI messages; never forward the original
// command output, exceptions, tokens, or the details of the tenant/session.
export function classifyAzureCliFailure(error) {
  const diagnostic=[error?.stderr,error?.message].filter(v=>typeof v==='string')
    .map(v=>v.slice(0,16384)).join('\n');
  if (/\bAADSTS(?:50076|50079|50158|70043|700082|700084|700081)\b/i.test(diagnostic) ||
      /\b(?:interaction_required|login_required)\b/i.test(diagnostic))return 'reauth-required';
  if (/please run\s+['"`]?az login\b/i.test(diagnostic) ||
      /(?:run|execute)\s+['"`]az login['"`]\s+to (?:login|log in|authenticate)/i.test(diagnostic))return 'signed-out';
  if (/No module named ['"]azure(?:[.'"]|$)|(?:ModuleNotFoundError|ImportError):/i.test(diagnostic))return 'unavailable';
  return undefined;
}
// Internal, non-serializing proof of token-preflight failures. Only errors
// created by this module carry a diagnostic. Never classify arbitrary error
// messages as a provider result or expose raw SDK exception details.
const tokenFailures=new WeakMap(), hostFailures=new WeakMap();
function tokenFailure(reason,message) {
  const error=Error(message); tokenFailures.set(error,reason); return error;
}
const tokenDiagnostic=error=>{
  const explicit=classifyAzureCliFailure(error);
  if(explicit==='signed-out'||explicit==='reauth-required'||error?.name==='AuthenticationRequiredError')return 'reauth-required';
  if([403].includes(error?.statusCode??error?.status))return 'forbidden';
  if(['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','TIMEOUT'].includes(error?.code)||error?.name==='TimeoutError')return 'timeout';
  if(['ECONNREFUSED','ECONNRESET','ENOTFOUND','EAI_AGAIN','UND_ERR_SOCKET','NETWORK_ERROR','TRANSPORT'].includes(error?.code))return 'network';
  return 'credential-unavailable';
};
export function azureCliHostFailure(error,LlmError) {
  const reason=tokenFailures.get(error)??'credential-unavailable';
  const [message,code]={
    'reauth-required':['Azure CLI requires renewed sign-in.','ACCOUNT_SIGN_IN_REQUIRED'],
    'credential-missing':['Confirm the selected Azure CLI organization account in Models.','MISSING_CREDENTIAL'],
    'credential-unavailable':['Azure CLI credential could not be obtained.','UNKNOWN'],
    forbidden:['Azure CLI token acquisition was denied.','HTTP_403'],
    timeout:['Azure CLI token acquisition timed out.','TIMEOUT'],
    network:['Azure CLI token acquisition encountered a network failure.','TRANSPORT']
  }[reason];
  const result=new LlmError(message,code);
  hostFailures.set(result,reason); return result;
}
export function azureCliConnectionDiagnostic(error){return hostFailures.get(error);}
const userName = value => typeof value==='string' && /^[^\s@]{1,160}@[^\s@]{1,160}$/u.test(value);

// Use only the existing official CLI and its normal account/token commands.
// Fixed scope, GUID-only selectors, no login or fallback; never log command
// output. SDK 4.13.1 reads the same official command but loses process errors
// and does not cancel the shell. Own this bounded child instead.
const systemRoot=()=>process.env.SystemRoot||process.env.SYSTEMROOT||'C:\\Windows';
const cliCall=(kind,choice,platform=process.platform)=>{
  const args=kind==='account'?['account','show','--output','json','--only-show-errors']:
    kind==='version'?['version','--output','json','--only-show-errors']:
    kind==='locate'?undefined:
    kind==='token'&&validGuid(choice?.subscription??choice?.tenantId)&&!(choice.subscription&&choice.tenantId)?
      ['account','get-access-token','--output','json','--only-show-errors','--resource','https://ai.azure.com',
        choice.subscription?'--subscription':'--tenant',choice.subscription??choice.tenantId]:null;
  if(args===null)throw Error('PAIR_AZURE_CLI_INVOCATION_INVALID');
  if(platform==='win32'){
    const root=systemRoot();
    // cmd.exe is necessary for the official CLI's .cmd/.bat distribution.
    // The command consists only of the fixed literals above and a strict GUID.
    return args?{file:win32.join(root,'System32','cmd.exe'),args:['/d','/s','/c','az '+args.join(' ')],cwd:root,detached:false}:
      {file:win32.join(root,'System32','where.exe'),args:['az'],cwd:root,detached:false};
  }
  return args?{file:'az',args,cwd:'/bin',detached:true}:
    {file:'/bin/sh',args:['-c','command -v az'],cwd:'/bin',detached:true};
};
async function terminateOwned(child,detached){
  if(child.exitCode!==null||child.signalCode!==null||!Number.isSafeInteger(child.pid)||child.pid<=0)return;
  if(process.platform==='win32'){
    await new Promise((resolve,reject)=>execFile(win32.join(systemRoot(),'System32','taskkill.exe'),['/pid',String(child.pid),'/T','/F'],
      {timeout:5000,windowsHide:true},error=>{
        if(!error||child.exitCode!==null||child.signalCode!==null)resolve();
        else reject(Error('PAIR_AZURE_CLI_STOP_UNCONFIRMED'));
      }));
  }else if(detached){
    try{process.kill(-child.pid,'SIGKILL');}catch(e){if(e?.code!=='ESRCH')throw Error('PAIR_AZURE_CLI_STOP_UNCONFIRMED');}
  }else child.kill('SIGKILL');
}
const boundedError=(code,stderr)=>Object.assign(Error('PAIR_AZURE_CLI_PROCESS_FAILED'),{code,...stderr?{stderr}:{}});
const uncertainStops=new Set();
export function runAzureCliProcess(kind,{choice,signal,timeoutMs=kind==='token'?15000:10000,spawnChild=spawn,terminate=terminateOwned}={}){
  signal?.throwIfAborted();
  if(uncertainStops.size)throw Error('PAIR_AZURE_CLI_STOP_UNCONFIRMED');
  const inv=cliCall(kind,choice);
  return new Promise((resolve,reject)=>{
    let child;
    try{child=spawnChild(inv.file,inv.args,{cwd:inv.cwd,detached:inv.detached,stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});}
    catch{return reject(boundedError('CREDENTIAL_UNAVAILABLE'));}
    let closed=false,settled=false,stopping=false,stopCode,stopDone=false,stdout='',stderr='',cleanupTimer;
    const finish=(error,value)=>{
      if(settled)return;
      settled=true;clearTimeout(timer);clearTimeout(cleanupTimer);signal?.removeEventListener('abort',abort);
      error?reject(error):resolve(value);
    };
    const stop=code=>{
      if(stopping||settled)return;
      stopping=true;stopCode=code;
      clearTimeout(timer);stdout='';stderr='';
      // Do not report success or release the owned invocation until the child
      // closes AND the requested tree termination has completed.
      const unconfirmed=()=>{if(!closed)uncertainStops.add(child);finish(boundedError('CREDENTIAL_UNAVAILABLE'));};
      cleanupTimer=setTimeout(unconfirmed,6500);
      Promise.resolve().then(()=>terminate(child,inv.detached)).then(()=>{
        stopDone=true;if(closed)finish(boundedError(stopCode));
      },unconfirmed);
    };
    const abort=()=>stop('ABORTED');
    const timer=setTimeout(()=>stop('ETIMEDOUT'),timeoutMs);
    signal?.addEventListener('abort',abort,{once:true});
    for(const [stream,which] of [[child.stdout,'stdout'],[child.stderr,'stderr']]){
      if(!stream)continue;
      stream.setEncoding('utf8');
      stream.on('data',chunk=>{
        if(stopping||settled)return;
        if(which==='stdout'){
          stdout+=chunk;if(Buffer.byteLength(stdout)>128*1024)stop('CREDENTIAL_UNAVAILABLE');
        }else stderr=(stderr+chunk).slice(-16384);
      });
      stream.on('error',()=>stop('CREDENTIAL_UNAVAILABLE'));
    }
    child.once('error',error=>{
      if(!stopping)finish(boundedError(error?.code==='ENOENT'?'ENOENT':'CREDENTIAL_UNAVAILABLE'));
    });
    child.once('close',code=>{
      closed=true;uncertainStops.delete(child);
      if(stopping){if(stopDone)finish(boundedError(stopCode));return;}
      if(code===0)finish(null,stdout);else finish(boundedError(code,stderr));
    });
    if(signal?.aborted)abort();
  });
}
const defaultCliRunner=(kind,signal)=>runAzureCliProcess(kind,{signal});
const defaultCredential=async choice=>({
  async getToken(scope,{abortSignal}={}){
    if(scope!==azureCliScope)throw Error('PAIR_AZURE_CLI_SCOPE_INVALID');
    const raw=JSON.parse(await runAzureCliProcess('token',{choice,signal:abortSignal}));
    // Official CLI >=2.54 returns UTC epoch seconds; match SDK fallback.
    const expires=Number.parseInt(raw.expires_on,10);
    return {token:raw.accessToken,expiresOnTimestamp:Number.isFinite(expires)?expires*1000:new Date(raw.expiresOn).getTime()};
  }
});
export function azureCliAccount(raw) {
  const tenantId = typeof raw?.tenantId==='string' ? raw.tenantId.toLowerCase() : '';
  const home = typeof raw?.homeTenantId==='string' ? raw.homeTenantId.toLowerCase() : '';
  if (!validGuid(tenantId) || tenantId===personalTenant || home===personalTenant || raw?.environmentName!=='AzureCloud' ||
      raw?.user?.type!=='user' || !userName(raw.user.name) || !validGuid(raw.id)) return undefined;
  const selection={tenantId,user:raw.user.name.toLowerCase()};
  // Azure CLI tenant-only accounts expose a synthetic subscription equal to the
  // tenant ID; omit subscription only for that explicit tenant-level identity.
  if (raw.id.toLowerCase()!==tenantId) selection.subscriptionId=raw.id.toLowerCase();
  return selection;
}
export function azureCliSelection(options) {
  const cli=options?.cliAccount;
  if (options?.authMode!=='azure-cli' || !validGuid(options.tenantId) || !validGuid(cli?.tenantId) ||
      options.tenantId.toLowerCase()!==cli.tenantId.toLowerCase() || cli.tenantId.toLowerCase()===personalTenant ||
      !userName(cli.user) || (cli.subscriptionId!==undefined && !validGuid(cli.subscriptionId))) return undefined;
  return {tenantId:cli.tenantId.toLowerCase(),user:cli.user.toLowerCase(),
    ...(cli.subscriptionId===undefined?{}:{subscriptionId:cli.subscriptionId.toLowerCase()})};
}
const sameAccount=(a,b)=>a?.tenantId===b.tenantId && a?.user===b.user && a?.subscriptionId===b.subscriptionId;
// CLI versions that support subscription+tenant separately reject the two
// simultaneously in get-access-token. Pin subscription when present (which
// identifies its tenant); for tenant-level accounts use only the tenant.
export const azureCliCredentialOptions=selection=>({
  ...(selection.subscriptionId?{subscription:selection.subscriptionId}:{tenantId:selection.tenantId}),processTimeoutInMs:15000});
// A single instance belongs to the provider route. No timer refresh, plaintext
// persistence or cross-account fallback. Keep expiry margin and live identity
// probes: caching token work is not caching authorization.
const accountKey=choice=>JSON.stringify([choice.tenantId,choice.user,choice.subscriptionId??null,azureCliScope,'AzureCloud']);
const accountFailure=(status,changed=false)=>{
  const reason=status.reason==='signed-out'||status.reason==='reauth-required'?'reauth-required':
    status.state==='missing'?'credential-missing':
    ['timeout','network'].includes(status.reason)?status.reason:'credential-unavailable';
  return tokenFailure(reason,changed&&status.state==='missing'?'PAIR_AZURE_CLI_ACCOUNT_CHANGED':
    reason==='reauth-required'?'PAIR_AZURE_CLI_REAUTH_REQUIRED':reason==='credential-missing'?'PAIR_AZURE_CLI_ACCOUNT_REQUIRES_CONFIRMATION':'PAIR_AZURE_CLI_TOKEN_UNAVAILABLE');
};
const uncertainty=(error,typed)=>({kind:'unavailable',...typed&&['timeout','network'].includes(tokenDiagnostic(error))?{reason:tokenDiagnostic(error)}:{}});
export class AzureCliAuth {
  #generation=0;#cached;#flight;
  constructor({runner=defaultCliRunner,createCredential=defaultCredential,now=Date.now}={}) {
    this.runner=runner;this.createCredential=createCredential;this.now=now;
  }
  invalidate() {
    this.#generation++;
    this.#cached=undefined;
    this.#flight?.controller.abort();
  }
  invalidateRejectedToken(token) {
    // A late 401 from an older stream must not discard a newer refreshed
    // credential. Model RBAC 403 is not a token-expiry signal.
    if(typeof token==='string'&&this.#cached?.token===token)this.invalidate();
  }
  async probe(signal,{typed=false}={}) {
    signal?.throwIfAborted();
    try {
      const raw=JSON.parse(await this.runner('account',signal));
      signal?.throwIfAborted();
      const account=azureCliAccount(raw);
      return account?{kind:'ready',account}:{kind:'unsupported-account'};
    } catch(error) {
      signal?.throwIfAborted();
      if(error instanceof SyntaxError || error?.killed || error?.code==='ETIMEDOUT' || tokenDiagnostic(error)==='network')return uncertainty(error,typed);
      try {
        await this.runner('version',signal);signal?.throwIfAborted();
        return {kind:classifyAzureCliFailure(error)??'signed-out-or-unavailable'};
      } catch(versionError) {
        signal?.throwIfAborted();
        if([127,9009,'ENOENT'].includes(versionError?.code))return {kind:'not-installed'};
        if(versionError?.killed||['ETIMEDOUT','ABORTED'].includes(versionError?.code))return uncertainty(versionError,typed);
        try {await this.runner('locate',signal);signal?.throwIfAborted();return {kind:'unavailable'};}
        catch(locateError){signal?.throwIfAborted();return [1,127,9009,'ENOENT'].includes(locateError?.code)?{kind:'not-installed'}:uncertainty(locateError,typed);}
      }
    }
  }
  async #readAccountStatus(options,signal) {
    const choice=azureCliSelection(options);
    if(!choice)return {state:'missing',reason:'not-confirmed'};
    const probe=await this.probe(signal,{typed:true});
    if(probe.kind==='ready')return sameAccount(probe.account,choice)?
      {state:'matched',reason:'account-matched'}:{state:'missing',reason:'account-changed'};
    if(['signed-out','reauth-required','unsupported-account','not-installed'].includes(probe.kind))return {state:'missing',reason:probe.kind};
    return {state:'unknown',reason:probe.reason??'credential-unavailable'};
  }
  async accountStatus(options,signal) {
    const generation=this.#generation,status=await this.#readAccountStatus(options,signal);
    signal?.throwIfAborted();
    if(generation===this.#generation&&status.state==='missing')this.invalidate();
    return status;
  }
  // Legacy non-canonical callers may still require a Boolean. Canonical uses
  // the explicit tri-state for both presentation and model catalogue.
  async status(options,signal) {return (await this.accountStatus(options,signal)).state==='matched';}
  async assertConfirmed(options,signal) {
    const generation=this.#generation,status=await this.#readAccountStatus(options,signal);
    signal?.throwIfAborted();
    if(status.state!=='matched'){if(generation===this.#generation)this.invalidate();throw accountFailure(status);}
    return azureCliSelection(options);
  }
  #fresh(entry){return entry&&entry.generation===this.#generation&&entry.expiresOnTimestamp>this.now()+30000;}
  #checkGeneration(generation,signal) {
    signal?.throwIfAborted();
    if(generation!==this.#generation)throw tokenFailure('credential-unavailable','PAIR_AZURE_CLI_ACCOUNT_CHANGED');
  }
  async #obtain(options,choice,flight){
    const signal=flight.controller.signal,key=flight.key,generation=flight.generation;
    let token;
    try{
      const credential=await this.createCredential(azureCliCredentialOptions(choice));
      signal.throwIfAborted();
      token=await credential.getToken(azureCliScope,{abortSignal:signal});
    } catch(error){
      signal.throwIfAborted();
      const reason=tokenDiagnostic(error);
      throw tokenFailure(reason,reason==='reauth-required'?'PAIR_AZURE_CLI_REAUTH_REQUIRED':'PAIR_AZURE_CLI_TOKEN_UNAVAILABLE');
    }
    this.#checkGeneration(generation,signal);
    if(typeof token?.token!=='string'||!token.token||!Number.isFinite(token.expiresOnTimestamp)||token.expiresOnTimestamp<=this.now()+30000)
      throw tokenFailure('credential-unavailable','PAIR_AZURE_CLI_TOKEN_UNAVAILABLE');
    // This probe must begin AFTER token acquisition. Do not share pre/post.
    const after=await this.#readAccountStatus(options,signal);
    this.#checkGeneration(generation,signal);
    if(after.state!=='matched')throw accountFailure(after,true);
    const entry={key,generation,token:token.token,expiresOnTimestamp:token.expiresOnTimestamp};
    if(!this.#fresh(entry))throw tokenFailure('credential-unavailable','PAIR_AZURE_CLI_TOKEN_UNAVAILABLE');
    this.#cached=entry;
    return entry;
  }
  async #join(flight,signal){
    flight.waiters++;
    let notify;
    try{
      signal?.throwIfAborted();
      if(!signal)return await flight.promise;
      const cancelled=new Promise((_,reject)=>{notify=()=>reject(signal.reason);signal.addEventListener('abort',notify,{once:true});if(signal.aborted)notify();});
      return await Promise.race([flight.promise,cancelled]);
    }finally{
      if(notify)signal.removeEventListener('abort',notify);
      if(--flight.waiters===0&&!flight.settled){
        flight.controller.abort();
        // Retain the flight until its owned process has settled. New calls may
        // not launch another child while cancelled work is still unwinding.
        await flight.promise.catch(()=>{});
      }
    }
  }
  async getToken(options,signal) {
    const generation=this.#generation;
    // Every caller, including a warm-cache or coalesced caller, verifies the
    // configured identity against the CURRENT local CLI account.
    let choice;
    try{choice=await this.assertConfirmed(options,signal);}
    catch(error){
      signal?.throwIfAborted();
      if(generation===this.#generation)this.invalidate();
      throw error;
    }
    this.#checkGeneration(generation,signal);
    const key=accountKey(choice),cached=this.#cached;
    if(cached?.key===key&&this.#fresh(cached))return cached.token;
    if(this.#flight?.key!==key||this.#flight?.generation!==generation||this.#flight?.controller.signal.aborted){
      // A new route/account must not join an older identity's in-flight work.
      if(this.#flight){
        this.#flight.controller.abort();await this.#flight.promise.catch(()=>{});
        this.#checkGeneration(generation,signal);
        return this.getToken(options,signal);
      }
      const flight={key,generation,waiters:0,settled:false,controller:new AbortController()};
      this.#cached=undefined;this.#flight=flight;
      const snapshot={authMode:'azure-cli',tenantId:choice.tenantId,cliAccount:choice};
      flight.promise=Promise.resolve().then(()=>this.#obtain(snapshot,choice,flight)).finally(()=>{
        flight.settled=true;if(this.#flight===flight)this.#flight=undefined;
      });
    }
    const entry=await this.#join(this.#flight,signal);
    this.#checkGeneration(generation,signal);
    if(!this.#fresh(entry))throw tokenFailure('credential-unavailable','PAIR_AZURE_CLI_TOKEN_UNAVAILABLE');
    return entry.token;
  }
}

const publicAzureHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.(?:openai\.azure\.com|services\.ai\.azure\.com)$/u;

export function azureOpenAiEndpoint(input) {
  if (typeof input !== 'string') throw new Error('PAIR_AZURE_ENDPOINT_REQUIRED');
  const url = new URL(input);
  if (url.protocol !== 'https:' || !publicAzureHost.test(url.hostname) || url.port || url.username ||
      url.password || url.search || url.hash || !['/','/openai/v1','/openai/v1/'].includes(url.pathname)) {
    throw new Error('PAIR_AZURE_ENDPOINT_INVALID');
  }
  return url.origin + '/openai/v1';
}

export function azureNativeProfile(configured) {
  const azure = configured.azureSso;
  const identityValid = azure?.authMode==='azure-cli' ? Boolean(azureCliSelection(azure)) :
    (azure?.authMode===undefined || azure?.authMode==='entra') && azure?.tenantId && azure?.clientId;
  if (!identityValid || configured.apiKeyEnv ||
      (configured.api && configured.api !== 'openai-responses') ||
      Object.keys(configured.headers ?? {}).some(key => /^(authorization|api-key|x-api-key)$/i.test(key))) {
    throw new Error('PAIR_AZURE_REQUIRES_ENTRA_SSO');
  }
  return {...configured, baseURL:azureOpenAiEndpoint(configured.baseURL), api:'openai-responses'};
}
