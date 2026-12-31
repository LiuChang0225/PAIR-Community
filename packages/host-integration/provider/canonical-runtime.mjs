// Canonical mode: one PAIR-owned runtime adapter, not the independent add-on.
// This derivative begins with the exact already-verified RC2 native output.
import {createHash} from 'node:crypto';
import {readFile,lstat,realpath} from 'node:fs/promises';
import {resolve,join,relative} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {portSignin} from './port-native.mjs';
const here=fileURLToPath(new URL('.',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
export const canonicalLock=JSON.parse(await readFile(join(here,'canonical.lock.json')));
const check=(name,bytes,expected)=>{if(sha(bytes)!==expected)throw Error('Canonical provider source/output mismatch: '+name);return bytes};
async function sourceFile(root,name,expected){
 const path=join(root,name),stat=await lstat(path);
 if(!stat.isFile()||stat.isSymbolicLink()||await realpath(path)!==path)throw Error('Nonphysical canonical provider source: '+name);
 return check(name,await readFile(path),expected)
}
export async function canonicalNativeDelta(input){
 let native=check('RC2 canonical adapter',input,canonicalLock.legacyNativeSha256).toString();
 const patch=(old,next)=>{if(native.split(old).length!==2)throw Error('Canonical RC1 source anchor drift');native=native.replace(old,()=>next)};
 patch('import { accountRemote } from "./provider-account-wire.mjs";','import { accountRemote } from "./provider-account-wire.mjs";\nimport { nativeAzureSetupBridge } from "./native-azure-setup-bridge.mjs";');
 patch('loginMode: z.union(["browser", "device-code"]).default("device-code")','loginMode: z.union(["browser", "device-code"]).default("browser"),\n    resource: z.const("https://ai.azure.com"),\n    subscriptionId: z.string(),\n    entraAccount: z.union([z.object({tenantId:z.string(),clientId:z.string(),user:z.string(),accountFingerprint:z.string(),subscriptionId:z.string()})])');
 patch('const pairConnectionChecks = new Set();','const pairConnectionChecks = new Set();\n    const pairAzureSetup = nativeAzureSetupBridge({settings: () => ctx.get("settings"),settingsNs,tokenManager:azureSso,signal:accountLifetime.signal});\n    authorized.provide("pairNativeAzureSetup",pairAzureSetup);\n    authorized.on("dispose",()=>pairAzureSetup.clear());');
 patch('        }});\n    });\n\t});\n\tlet directory;','        }});\n    }, pairAzureSetup);\n\t});\n\tlet directory;');
 const seam=await sourceFile(resolve(here,'../../../plugins/llm-provider'),'src/canonical-auth-170.mjs',canonicalLock.authSeamSha256);
 const {canonicalAzureAuthSeam}=await import('data:text/javascript;base64,'+seam.toString('base64'));
 return check('canonical adapter',canonicalAzureAuthSeam(native),canonicalLock.output['native-dsh.mjs']);
}
export async function renderCanonicalProvider({root,upstream,legacy,monorepoProvider=join(root,'plugins','llm-provider')}){
 const provider=await realpath(monorepoProvider);
 const inputs={};
 for(const [name,digest] of Object.entries(canonicalLock.sourceInputs))inputs[name]=await sourceFile(provider,name,digest);
 const result={...legacy,'native-dsh.mjs':await canonicalNativeDelta(legacy['native-dsh.mjs'])};
 const ts=createRequire(join(upstream,'package.json'))('typescript');
 for(const [name,bytes] of Object.entries(inputs)){
  const outputName=name.split('/').at(-1).replace(/\.ts$/,'.mjs');
  if(name.endsWith('.ts')){
    const emitted=ts.transpileModule(bytes.toString(),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,newLine:ts.NewLineKind.LineFeed},reportDiagnostics:true});
    if(emitted.diagnostics?.length)throw Error('Canonical provider TypeScript conversion failed: '+name);
    result[outputName]=emitted.outputText;
  }else result[outputName]=name==='src/dsh-provider-signin.mjs'?portSignin(bytes.toString()):bytes;
 }
 for(const [outputName,asset] of Object.entries({'package.json':'canonical-package.json','cordis.patch.yml':'canonical-cordis.patch.yml','THIRD-PARTY-NOTICES.txt':'canonical-notices.txt'}))
  result[outputName]=await readFile(join(here,asset));
 if(Object.keys(result).sort().join()!==Object.keys(canonicalLock.output).sort().join())throw Error('Canonical provider output set drift');
 for(const [name,bytes] of Object.entries(result))check(name,bytes,canonicalLock.output[name]);
 return result;
}
