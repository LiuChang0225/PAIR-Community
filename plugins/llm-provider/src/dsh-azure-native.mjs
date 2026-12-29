import {exec} from 'node:child_process';
import {promisify} from 'node:util';

const run = promisify(exec);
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

// `az` is the existing local Microsoft CLI, never downloaded or installed by PAIR.
// Match the SDK safe working directory and launch only fixed literal commands;
// no profile value is interpolated into the shell, no stdout/error is logged.
const defaultCliRunner = async (kind, signal) => {
  const cwd = process.platform === 'win32' ? (process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows') : '/bin';
  const command = kind==='account' ? 'az account show --output json --only-show-errors' :
    kind==='version' ? 'az version --output json --only-show-errors' :
    process.platform==='win32' ? 'where.exe az' : 'command -v az';
  return (await run(command, {cwd,signal,timeout:10000,maxBuffer:128*1024,windowsHide:true})).stdout;
};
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
const defaultCredential=async options=>{
  const {AzureCliCredential}=await import('@azure/identity');
  return new AzureCliCredential(options);
};
export class AzureCliAuth {
  constructor({runner=defaultCliRunner,createCredential=defaultCredential}={}) {
    this.runner=runner;this.createCredential=createCredential;
  }
  async probe(signal) {
    signal?.throwIfAborted();
    try {
      const raw=JSON.parse(await this.runner('account',signal));
      signal?.throwIfAborted();
      const account=azureCliAccount(raw);
      return account?{kind:'ready',account}:{kind:'unsupported-account'};
    } catch(error) {
      signal?.throwIfAborted();
      // A malformed response/timeout is not an absent CLI or sign-out.
      if(error instanceof SyntaxError || error?.killed || error?.code==='ETIMEDOUT')return {kind:'unavailable'};
      try {
        await this.runner('version',signal);signal?.throwIfAborted();
        // CLI is installed; avoid exposing its raw errors or guessing what failed.
        return {kind:classifyAzureCliFailure(error)??'signed-out-or-unavailable'};
      } catch(versionError) {
        signal?.throwIfAborted();
        if([127,9009,'ENOENT'].includes(versionError?.code))return {kind:'not-installed'};
        try {await this.runner('locate',signal);signal?.throwIfAborted();return {kind:'unavailable'};}
        catch(locateError){signal?.throwIfAborted();return [1,127,9009,'ENOENT'].includes(locateError?.code)?{kind:'not-installed'}:{kind:'unavailable'};}
      }
    }
  }
  async status(options,signal) {
    const choice=azureCliSelection(options);
    if(!choice)return false;
    const probe=await this.probe(signal);
    return probe.kind==='ready' && sameAccount(probe.account,choice);
  }
  async assertConfirmed(options,signal) {
    const choice=azureCliSelection(options);
    if(!choice)throw tokenFailure('credential-missing','PAIR_AZURE_CLI_ACCOUNT_REQUIRES_CONFIRMATION');
    const probe=await this.probe(signal);
    if(probe.kind==='signed-out'||probe.kind==='reauth-required')
      throw tokenFailure('reauth-required','PAIR_AZURE_CLI_REAUTH_REQUIRED');
    if(probe.kind==='ready'&&sameAccount(probe.account,choice))return choice;
    if(probe.kind==='ready'||probe.kind==='unsupported-account'||probe.kind==='not-installed')
      throw tokenFailure('credential-missing','PAIR_AZURE_CLI_ACCOUNT_REQUIRES_CONFIRMATION');
    throw tokenFailure('credential-unavailable','PAIR_AZURE_CLI_TOKEN_UNAVAILABLE');
  }
  async getToken(options,signal) {
    const choice=await this.assertConfirmed(options,signal);
    signal?.throwIfAborted();
    let token;
    try {
      // An explicit credential, bound to the selected tenant/subscription; no
      // DefaultAzureCredential or interactive fallbacks; no persisted token.
      const credential=await this.createCredential(azureCliCredentialOptions(choice));
      signal?.throwIfAborted();
      token=await credential.getToken(azureCliScope,{abortSignal:signal});
    } catch(error) {
      signal?.throwIfAborted();
      const diagnostic=tokenDiagnostic(error);
      throw tokenFailure(diagnostic,diagnostic==='reauth-required'?'PAIR_AZURE_CLI_REAUTH_REQUIRED':'PAIR_AZURE_CLI_TOKEN_UNAVAILABLE');
    }
    signal?.throwIfAborted();
    if(typeof token?.token!=='string'||!token.token||!Number.isFinite(token.expiresOnTimestamp)||token.expiresOnTimestamp<=Date.now()+30000)
      throw tokenFailure('credential-unavailable','PAIR_AZURE_CLI_TOKEN_UNAVAILABLE');
    if(!await this.status(options,signal))throw tokenFailure('credential-unavailable','PAIR_AZURE_CLI_ACCOUNT_CHANGED');
    signal?.throwIfAborted();
    return token.token;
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
