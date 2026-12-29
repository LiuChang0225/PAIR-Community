import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const [typescriptArg,stagingDirectory]=process.argv.slice(2);
if(!typescriptArg||!stagingDirectory)throw Error('Usage: node verify-dsh-azure-auth.mjs TYPESCRIPT STAGING_DIR');
const ts=(await import(pathToFileURL(resolve(typescriptArg)))).default;
const source=readFileSync(new URL('../src/native-dsh-auth/azure-auth.ts',import.meta.url),'utf8');
const result=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.deepEqual(result.diagnostics,[]);
const native=join(resolve(stagingDirectory),'azure-auth-check.mjs');
writeFileSync(native,result.outputText);
const {AzureTokenManager,azureScope}=await import(pathToFileURL(native));
assert.equal(azureScope(),'https://cognitiveservices.azure.com/.default');
const requests=[];
const manager=new AzureTokenManager(()=>undefined,async(options,notify)=>({getToken:async(scope)=>{
  requests.push([options.tenantId,scope]);
  notify?.({kind:'notice'});
  return {token:'fixture-'+options.tenantId,expiresOnTimestamp:Date.now()+1_000_000};
}}));
try {
  assert.deepEqual(await manager.status({}),{authorized:false});
  for(const tenantId of ['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222']){
    const events=[];
    for await(const event of manager.login({tenantId},new AbortController().signal))events.push(event);
    assert.deepEqual(events,[{kind:'notice'},{kind:'authorized'}]);
  }
  assert.equal(requests.length,2);
  assert.notEqual(requests[0][0],requests[1][0]);
} finally {manager.dispose();}
console.log('PASS original PAIR Azure credential manager and tenant isolation; SDK identity mocked.');

// Confirmed Entra identity must remain host-only and account-specific across restart.
const tenantId='11111111-1111-1111-1111-111111111111',clientId='22222222-2222-2222-2222-222222222222';
const homeAccountId='fixture-home',user='fixture@example.invalid';
const record={tenantId,clientId,homeAccountId,username:user};
const accountFingerprint=createHash('sha256').update(JSON.stringify([tenantId,clientId,homeAccountId])).digest('hex');
const options={tenantId,clientId,resource:'https://ai.azure.com',entraAccount:{tenantId,clientId,user,accountFingerprint}};
const store=new Map();
const credentials=()=>({readRecord:async key=>store.get(key),modifyRecord:async(key,modify)=>{const next=await modify(store.get(key));if(next!==undefined)store.set(key,next);return store.get(key)}});
const noBrowser=()=>{throw Error('No SDK or interactive sign-in allowed from saved-token read');};
const grant={token:'fake-inference-token',expiresOnTimestamp:Date.now()+900000,authenticationRecord:JSON.stringify(record)};
const one=new AzureTokenManager(credentials,noBrowser);
await one.adoptConfirmed(options,grant);
assert.equal(await one.getSaved(options),grant.token);
await one.dispose();
const afterRestart=new AzureTokenManager(credentials,noBrowser);
assert.equal(await afterRestart.getSaved(options),grant.token);
const altered={...options,entraAccount:{...options.entraAccount,accountFingerprint:'b'.repeat(64)}};
await assert.rejects(afterRestart.getSaved(altered),/Complete Azure sign-in/);
await assert.rejects(afterRestart.adoptConfirmed(altered,grant),/Confirmed Azure account changed/);
await assert.rejects(afterRestart.adoptConfirmed(options,{...grant,expiresOnTimestamp:Date.now()+299000}),/credential unavailable/);
for(const [k,v] of store){store.set(k,{...v,payload:{...v.payload,expiresOnTimestamp:Date.now()+299000}})}
assert.equal((await afterRestart.status(options)).authorized,false);
await assert.rejects(afterRestart.getSaved(options),/Complete Azure sign-in/);
await afterRestart.dispose();
console.log('PASS confirmed account-scoped inference token adoption, restart, identity mismatch, near-expiry fail closed; no SDK login.');
