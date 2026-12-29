// Pin the already composed PAIR 0.4 RC1 native package, not stock or a sealed install.
// Does not alter donor files; generated candidate only.
import {readFile,mkdir,writeFile,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import ts from 'typescript';
const [donorArg,targetArg]=process.argv.slice(2);
if(!donorArg||!targetArg)throw Error('Usage: stage-native-azure-shared-rc1.mjs PINNED_COMPOSED_SOURCE NEW_PATH');
const donor=await realpath(donorArg),target=resolve(targetArg);
if(target===donor||target.startsWith(donor+'/'))throw Error('Do not write inside donor');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const pins={
 'native-dsh.mjs':'fe916439572cf60dd2c349c328b4d0cce8cf144248a4ad583b9b1f71a20974db',
 'package.json':'8cb9b9edd7118e02faedb5639bb2170b81ffe2a0481f52566bc61996286619c6',
 'dsh-provider-signin.mjs':'8455607bfe8905052fc0241e4c3d4f8b2ef5c0d763cd30b9d8ae71ff91a6f0ec',
 'provider-connection-test.mjs':'75427ac129932277e19b2deff98eafbcbe3dabea31c064165c288d45dc8bafee',
 'qwen-asr.mjs':'444d0e26c160f99b3212a195254ba0f6854628eade54dc06225bc6d8c3b7ae8f',
 'model-discovery.mjs':'d83d47f98b312cd9f117716badd059c2fc2d6c1b2e6245c3798c5f2052d03017',
 'dsh-azure-native.mjs':'b989b40bd7ad9632a0b9fda7fe59d800b9243ea23744155c347cd63387501f9a',
 'azure-auth.mjs':'2970fd75a25620a59041a7bbb5db17c56c9994e00b49f5d985e6e1334d7457b7',
 'provider-account-remotes.mjs':'a77243fc4a9b1d610b1f8166a74605c21565dc67ef9c97f09dce73aae5020acb',
 'provider-account-wire.mjs':'c88206f04b3e5bb29da54a6301f731bf8c38f79edd1c6758523f922cbcbacfd6',
};
const files=new Map();
for(const [name,hash] of Object.entries(pins)){const bytes=await readFile(join(donor,name));if(sha(bytes)!==hash)throw Error('Unreviewed source '+name);files.set(name,bytes);}
let native=files.get('native-dsh.mjs').toString();
const patch=(a,b)=>{if(native.split(a).length!==2)throw Error('Native RC1 anchor drift '+a);native=native.replace(a,()=>b)};
patch('import { accountRemote } from "./provider-account-wire.mjs";','import { accountRemote } from "./provider-account-wire.mjs";\nimport { nativeAzureSetupBridge } from "./native-azure-setup-bridge.mjs";');
patch('loginMode: z.union(["browser", "device-code"]).default("device-code")','loginMode: z.union(["browser", "device-code"]).default("browser"),\n    resource: z.const("https://ai.azure.com"),\n    subscriptionId: z.string(),\n    entraAccount: z.union([z.object({tenantId:z.string(),clientId:z.string(),user:z.string(),accountFingerprint:z.string(),subscriptionId:z.string()})])');
patch('const pairConnectionChecks = new Set();','const pairConnectionChecks = new Set();\n    const pairAzureSetup = nativeAzureSetupBridge({settings: () => ctx.get("settings"),settingsNs,tokenManager:azureSso,signal:accountLifetime.signal});\n    authorized.provide("pairNativeAzureSetup",pairAzureSetup);\n    authorized.on("dispose",()=>pairAzureSetup.clear());');
patch('        }});\n    });\n\t});\n\tlet directory;','        }});\n    }, pairAzureSetup);\n\t});\n\tlet directory;');
files.set('native-dsh.mjs',native);
const source=name=>readFile(new URL('../src/'+name,import.meta.url),'utf8');
for(const name of ['azure-setup-flow.mjs','azure-arm-discovery.mjs','azure-cli-guided-login.mjs','native-azure-setup-bridge.mjs','dsh-azure-native.mjs'])
 files.set(name,await source(name));
for(const name of ['provider-account-wire.mjs','azure-setup-wire.mjs'])files.set(name,await source('native-dsh-auth/'+name));
for(const name of ['provider-account-remotes','azure-auth']){
 const result=ts.transpileModule(await source('native-dsh-auth/'+name+'.ts'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
 if(result.diagnostics?.length)throw Error('TS diagnostic '+name);
 files.set(name+'.mjs',result.outputText);
}
await mkdir(target,{mode:0o700});
for(const [name,bytes] of files)await writeFile(join(target,name),bytes,{flag:'wx'});
await writeFile(join(target,'source-receipt.json'),JSON.stringify({donor:pins,files:Object.fromEntries([...files].map(([name,value])=>[name,sha(value)]))},null,2)+'\n',{flag:'wx'});
console.log('Pinned composed RC1 Azure shared setup candidate generated.');
