import test from 'node:test';
import assert from 'node:assert/strict';
import {azureNativeProfile,azureOpenAiEndpoint} from '../src/dsh-azure-native.mjs';

test('Azure Bearer routes accept resource endpoints, not credential-forwarding URLs',()=>{
  const base='https://resource.openai.azure.com';
  assert.equal(azureOpenAiEndpoint(base),base+'/openai/v1');
  assert.equal(azureOpenAiEndpoint(base+'/openai/v1/'),base+'/openai/v1');
  for (const bad of ['http://resource.openai.azure.com','https://resource.openai.azure.com.evil.test',
    'https://resource.openai.azure.com@evil.test','https://evil.test','https://resource.openai.azure.com/redirect',
    'https://resource.openai.azure.com/openai/v1?api-version=old']) {
    assert.throws(()=>azureOpenAiEndpoint(bad),/PAIR_AZURE_ENDPOINT_INVALID/);
  }
  const config={baseURL:base,azureSso:{tenantId:'tenant',clientId:'app'}};
  assert.equal(azureNativeProfile(config).api,'openai-responses');
  for (const bad of [{apiKeyEnv:'KEY'},{headers:{'API-Key':'sample'}},{api:'openai-completions'},{azureSso:{clientId:'app'}}]) {
    assert.throws(()=>azureNativeProfile({...config,...bad}),/PAIR_AZURE_REQUIRES_ENTRA_SSO/);
  }
});
