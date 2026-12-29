import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeAzureDeploymentRows} from '../cordis-bundle/client/azure-model-merge.mjs';
import {setupCliOutcomeReason} from '../src/azure-setup-flow.mjs';

test('shared standalone editor appends actual deployment IDs, preserves any existing native fields',()=>{
 const existing=[{id:'alias',name:'User override',contextWindow:1234,input:['image','text'],reasoningEfforts:false,compat:{supportsStrictTools:false}}];
 const updates=mergeAzureDeploymentRows(existing,[{id:'alias',modelName:'DO NOT OVERRIDE'},{id:'new-deployment',modelName:'gpt-test'}],['alias','manual-model']);
 assert.deepEqual(updates,[existing[0],{id:'new-deployment',name:'gpt-test'},{id:'manual-model'}]);
 assert.strictEqual(updates[0],existing[0]);assert.equal(existing.length,1);
});
test('malformed or empty model selection fails closed; no guessed input/capacity metadata',()=>{
 assert.throws(()=>mergeAzureDeploymentRows([],[],[]),/INVALID_MODELS/);
 assert.throws(()=>mergeAzureDeploymentRows([{id:'duplicate'},{id:'duplicate'}],[],[]),/INVALID_MODELS/);
 assert.throws(()=>mergeAzureDeploymentRows([],[],['bad\n']),/INVALID_MODELS/);
 assert.deepEqual(mergeAzureDeploymentRows([], [{id:'custom-deploy',modelName:'model'}],[]), [{id:'custom-deploy',name:'model'}]);
});
test('CLI auth outcome errors map to strict shared wire reason; never raw messages',()=>{
 assert.equal(setupCliOutcomeReason('organization-policy-rejected'),'PAIR_AZURE_SETUP_POLICY_REJECTED');
 assert.equal(setupCliOutcomeReason('not-installed'),'PAIR_AZURE_SETUP_CLI_NOT_INSTALLED');
 assert.equal(setupCliOutcomeReason('manual-login-required'),'PAIR_AZURE_SETUP_MANUAL_LOGIN_REQUIRED');
 assert.equal(setupCliOutcomeReason('reauth-required'),'PAIR_AZURE_SETUP_REAUTH_REQUIRED');
 assert.equal(setupCliOutcomeReason('AADSTS raw unexpected secret'),undefined);
});
