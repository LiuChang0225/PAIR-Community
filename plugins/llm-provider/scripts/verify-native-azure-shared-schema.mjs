// Pass an isolated generated donor with its own pinned runtime dependencies.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const candidate=process.argv[2];if(!candidate)throw Error('Expected generated isolated native-dsh.mjs');
const {Config}=await import(pathToFileURL(resolve(candidate)));
const profile=Config.dict.providers.inner;
const tenantId='11111111-1111-1111-1111-111111111111',clientId='22222222-2222-2222-2222-222222222222';
for(const identity of [{tenantId,clientId},{tenantId,clientId,loginMode:'device-code'},{authMode:'azure-cli',tenantId,cliAccount:{tenantId,user:'a@b.invalid'}}]){
 const parsed=profile({azureSso:structuredClone(identity)}).azureSso;
 assert(!Object.hasOwn(parsed,'resource'));assert(!Object.hasOwn(parsed,'entraAccount'));
 if(identity.loginMode)assert.equal(parsed.loginMode,identity.loginMode)
}
const guided={authMode:'entra',tenantId,clientId,resource:'https://ai.azure.com',entraAccount:{tenantId,clientId,user:'abc@example.invalid',accountFingerprint:'1'.repeat(64),subscriptionId:tenantId}};
const parsed=profile({azureSso:structuredClone(guided)}).azureSso;
assert.equal(parsed.resource,guided.resource);assert.deepEqual(parsed.entraAccount,guided.entraAccount);
console.log('Actual Schemastery schema preserves legacy identity and guided fields.');
