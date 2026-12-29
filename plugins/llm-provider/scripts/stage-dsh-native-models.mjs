import {execFileSync} from 'node:child_process';
import {cp, copyFile, mkdir, realpath, symlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [modulesArg,outArg,...extra]=process.argv.slice(2);
const withReact=extra.length===1&&extra[0]==='--with-react';
if (!modulesArg || !outArg || (extra.length&&!withReact))
  throw Error('Usage: node scripts/stage-dsh-native-models.mjs PINNED_NODE_MODULES NEW_OUTPUT [--with-react]');
const modules=await realpath(modulesArg);
const output=resolve(outArg);
const parent=await realpath(resolve(output,'..'));
if (parent===modules || parent.startsWith(modules+'/')) throw Error('Output cannot live inside the pinned dependencies');
const adapter=join(modules,'@deepseek-ai/dsh-llm-pi-ai');
const stock=join(modules,'@deepseek-ai/dsh-client-ui-settings-models');
const native=join(output,'entry'), models=join(output,'models');
function run(script,args){
  execFileSync(process.execPath,[fileURLToPath(new URL(script,import.meta.url)),...args],{stdio:'inherit'});
}
await mkdir(output,{mode:0o700});
run('./build-dsh-native-entry.mjs',[adapter,native,stock]);
await cp(join(stock,'src'),join(models,'src'),{recursive:true,errorOnExist:true,force:false});
await copyFile(join(stock,'package.json'),join(models,'package.json'));
await symlink(modules,join(models,'node_modules'),'dir');
for (const file of ['ModelListEditor.tsx','ProviderEditor.tsx','ProviderAccountControl.tsx','ModelsSection.tsx','locales.ts','operations.ts','provider-account-wire.mjs','azure-setup-wire.mjs'])
  await copyFile(join(native,file),join(models,'src/client',file));
run('./package-dsh-native-models.mjs',[stock,models,join(modules,'.bin/esbuild'),join(output,'loader')]);

// Installable Cordis package payload, not the staging editor sources.
const payload=join(output,'packages','@pair','llm-provider');
await mkdir(payload,{recursive:true});
for(const file of ['package.json','native-dsh.mjs','azure-auth.mjs','dsh-azure-native.mjs','dsh-provider-signin.mjs','model-discovery.mjs',
  'provider-account-remotes.mjs','provider-account-wire.mjs','azure-setup-wire.mjs','native-azure-setup-bridge.mjs','azure-setup-flow.mjs','azure-arm-discovery.mjs','azure-cli-guided-login.mjs','provider-connection-test.mjs','qwen-asr.mjs']) {
  await copyFile(join(native,file),join(payload,file));
}

if(withReact) run('./package-dsh-react-models.mjs',[modules,models,join(output,'react'),join(modules,'.bin/esbuild')]);
