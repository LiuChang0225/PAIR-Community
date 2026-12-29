// Synthetic tests only. Never used in production packaging. The preloader
// permits this mock only in marked, isolated, no-user-data QA processes.
import fs from 'node:fs';
import path from 'node:path';
const dir=process.env.PAIR_AZURE_QA_ROOT;
if(!dir||!fs.existsSync(path.join(dir,'.pair-provider-test-fixture')))throw Error('Synthetic fixture only');
const log=x=>fs.appendFileSync(path.join(dir,'shared-azure-counters'),x+'\n');
const INFERENCE='https://ai.azure.com/.default',ARM='https://management.azure.com/.default';
function token(scope) {const name=scope===ARM?'arm':scope===INFERENCE?'inference':undefined;if(!name)throw Error('Unexpected fixture audience');log('token:'+name);return {token:'synthetic-'+name+'-only',expiresOnTimestamp:Date.now()+60*60*1000};}
export class AuthenticationRequiredError extends Error{}
export class AzureCliCredential{constructor(options){this.options=options;}async getToken(scope,{abortSignal}={}){abortSignal?.throwIfAborted();if(scope===ARM&&process.env.PAIR_AZURE_QA_MODE==='arm-denied')throw new Error('AADSTS65001: synthetic consent required');return token(scope);}}
export class InteractiveBrowserCredential{
 constructor(options){this.options=options;}
 async authenticate(scope,{abortSignal}={}){
  abortSignal?.throwIfAborted();if(scope!==ARM&&scope!==INFERENCE)throw Error('Unexpected fixture audience');
  log('authenticate:'+(scope===ARM?'arm':'inference'));
  if(scope===ARM&&process.env.PAIR_AZURE_QA_MODE==='arm-denied')throw Error('AADSTS65001: synthetic consent required');
  return {version:'1.0',authority:'https://login.microsoftonline.com',tenantId:this.options.tenantId,clientId:this.options.clientId,username:'engineer@example.invalid',homeAccountId:'synthetic-fixture-home'};
 }
 async getToken(scope,{abortSignal}={}){abortSignal?.throwIfAborted();return token(scope);}
}
export class DeviceCodeCredential extends InteractiveBrowserCredential {}
export const serializeAuthenticationRecord=r=>JSON.stringify(r);
export const deserializeAuthenticationRecord=r=>JSON.parse(r);
