// Exercise the actual generated canonical adapter under the pinned host in a
// disposable source workspace. Azure CLI and HTTP are fixtures; no local login
// cache or cloud account is read. Native Windows needs separate qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,mkdir,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
const candidate=process.env.PAIR_CANONICAL_NATIVE_170_STAGE;
test('source-built canonical model route retains configured model and reports token timeout, not missing', {skip:!candidate||process.platform==='win32',timeout:40000},async t=>{
 const fixture=await mkdtemp(join(tmpdir(),'pair-provider170-'));
 t.after(()=>rm(fixture,{recursive:true,force:true}));
 const tenantId='11111111-1111-1111-1111-111111111111',subscriptionId='22222222-2222-2222-2222-222222222222';
 const account={tenantId,id:subscriptionId,user:{type:'user',name:'synthetic@example.test'},environmentName:'AzureCloud'};
 const bin=join(fixture,'bin');await mkdir(bin);
 await writeFile(join(bin,'az'),`#!/bin/sh
case "$1 $2" in
 "account show") printf '%s\\n' '${JSON.stringify(account)}';;
 "account get-access-token") sleep 30;;
 *) exit 1;;
esac
`,{mode:0o700});
 const child=await run(process.execPath,['--input-type=module','-e',`
 import assert from 'node:assert/strict';
 import {Context} from '@deepseek-ai/cordis';
 import {LlmRuntime} from '@deepseek-ai/dsh-llm';
 import * as native from './native-dsh.mjs';
 import {accountRemote} from './provider-account-wire.mjs';
 const manifest=JSON.parse(await (await import('node:fs/promises')).readFile('./package.json','utf8'));
 assert.equal(manifest.name,'@pair/llm-provider-canonical');
 assert.equal(Object.keys(accountRemote.methods).filter(k=>k.includes('/azureSetup')).length,8);
 const ctx=new Context();ctx.plugin(LlmRuntime);
 ctx.provide('credentials',{resolve:async()=>undefined});
 await new Promise(resolve=>setImmediate(resolve));
 // Capture actual adapter registration. No mock auth method or standalone
 // addon adapter is substituted for the canonical module.
 const llm=ctx.get('llm'),register=llm.registerAdapter.bind(llm);
 let adapter;
 llm.registerAdapter=(routes,actual)=>{if(routes.includes('azure'))adapter=actual;return register(routes,actual);};
 const original=globalThis.fetch;
 let externalCalls=0;
 globalThis.fetch=async()=>{externalCalls++;throw Error('Network forbidden in fixture');};
 const identity={authMode:'azure-cli',tenantId:${JSON.stringify(tenantId)},cliAccount:{tenantId:${JSON.stringify(tenantId)},subscriptionId:${JSON.stringify(subscriptionId)},user:'synthetic@example.test'}};
 const provider=ctx.plugin(native,{providers:{azure:{baseURL:'https://synthetic.openai.azure.com/openai/v1',azureSso:identity,models:[{id:'fixture-deployment',input:['text'],contextWindow:8192}]}}});
 try{
   await new Promise(resolve=>setImmediate(resolve));
   assert.ok(adapter);
   assert.equal((await llm.listModels('azure'))[0].id,'fixture-deployment');
   // Call the exact credential seam mounted by native apply. It validates
   // the real currently configured profile before acquiring the token.
   const profile=adapter.current().profiles.get('azure');
   const started=Date.now();
   await assert.rejects(adapter.config.resolveApiKey('azure',profile,new AbortController().signal),error=>error.code==='TIMEOUT'&&!error.message.includes('account and tenant must'));
   assert(Date.now()-started>=14000);
   assert.equal((await llm.listModels('azure'))[0].id,'fixture-deployment');
   assert.equal(externalCalls,0);
   console.log('native canonical credential seam and saved catalog verified');
 }finally{globalThis.fetch=original;await provider.dispose();}
 `],{cwd:resolve(candidate),timeout:35000,maxBuffer:1024*1024,env:{...process.env,PATH:bin+':/usr/bin:/bin',AZURE_CONFIG_DIR:fixture}});
 assert.match(child.stdout,/native canonical credential seam and saved catalog verified/);
});
