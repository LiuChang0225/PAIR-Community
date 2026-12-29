import {mkdir,readFile,writeFile} from 'node:fs/promises';
import ts from 'typescript';
import {join,resolve} from 'node:path';
import {composeDshModelsEditor,composeDshModelsOperations,composeDshModelsSection,composeDshModelsLocales} from '../src/dsh-native-models-editor.mjs';
import {composeDshNativeProvider} from '../src/dsh-native-source.mjs';
import {composeDshLiveDiscovery,composeDshLiveModelListEditor} from '../src/dsh-live-discovery.mjs';

const [donorArg,outArg,modelsArg] = process.argv.slice(2);
if (!donorArg || !outArg) throw new Error('Expected the pinned DSH adapter and a new PAIR staging directory');
const donor = resolve(donorArg), out = resolve(outArg);
if (out === donor || out.startsWith(donor + '/')) throw new Error('Do not write inside the upstream adapter');
const pkg = JSON.parse(await readFile(join(donor,'package.json'),'utf8'));
if (pkg.name !== '@deepseek-ai/dsh-llm-pi-ai') throw new Error('Not the native DSH model adapter');
const entry = composeDshLiveDiscovery(composeDshNativeProvider(await readFile(join(donor,'lib/index.js'),'utf8'), pkg.version),pkg.version);
await mkdir(out);
await writeFile(join(out,'native-dsh.mjs'),entry,{flag:'wx'});
const hostAuth = await readFile(new URL('../src/native-dsh-auth/azure-auth.ts',import.meta.url),'utf8');
await writeFile(join(out,'azure-auth.mjs'),ts.transpileModule(hostAuth,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText,{flag:'wx'});
const providerRemotes = await readFile(new URL('../src/native-dsh-auth/provider-account-remotes.ts',import.meta.url),'utf8');
for(const file of ['azure-setup-flow.mjs','azure-arm-discovery.mjs','azure-cli-guided-login.mjs','native-azure-setup-bridge.mjs'])
 await writeFile(join(out,file),await readFile(new URL('../src/'+file,import.meta.url)),{flag:'wx'});
await writeFile(join(out,'azure-setup-wire.mjs'),await readFile(new URL('../src/native-dsh-auth/azure-setup-wire.mjs',import.meta.url),'utf8'),{flag:'wx'});
await writeFile(join(out,'provider-account-wire.mjs'),await readFile(new URL('../src/native-dsh-auth/provider-account-wire.mjs',import.meta.url),'utf8'),{flag:'wx'});
await writeFile(join(out,'provider-account-remotes.mjs'),ts.transpileModule(providerRemotes,{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}
}).outputText,{flag:'wx'});
await writeFile(join(out,'dsh-provider-signin.mjs'),await readFile(new URL('../src/dsh-provider-signin.mjs',import.meta.url)),{flag:'wx'});
await writeFile(join(out,'provider-connection-test.mjs'),await readFile(new URL('../src/provider-connection-test.mjs',import.meta.url)),{flag:'wx'});
await writeFile(join(out,'dsh-azure-native.mjs'),await readFile(new URL('../src/dsh-azure-native.mjs',import.meta.url)),{flag:'wx'});
await writeFile(join(out,'model-discovery.mjs'),await readFile(new URL('../src/model-discovery.mjs',import.meta.url)),{flag:'wx'});
await writeFile(join(out,'qwen-asr.mjs'),await readFile(new URL('../src/qwen-asr.mjs',import.meta.url)),{flag:'wx'});
await writeFile(join(out,'package.json'),JSON.stringify({name:'@pair/llm-provider',private:true,type:'module',
  version:'0.1.1',dependencies:{'@azure/identity':'4.13.1'},exports:{'./native-dsh':'./native-dsh.mjs'}},null,2)+'\n',{flag:'wx'});

if (modelsArg) {
  const models = resolve(modelsArg);
  const identity = JSON.parse(await readFile(join(models,'package.json'),'utf8'));
  if (identity.name !== '@deepseek-ai/dsh-client-ui-settings-models') throw new Error('Not the native DSH Models package');
  const list=composeDshLiveModelListEditor(await readFile(join(models,'src/client/ModelListEditor.tsx'),'utf8'),identity.version);
  await writeFile(join(out,'ModelListEditor.tsx'),list,{flag:'wx'});
  const file = 'src/client/ProviderEditor.tsx';
  const editor = composeDshModelsEditor(await readFile(join(models,file),'utf8'),identity.version);
  const checked = ts.transpileModule(editor,{fileName:file,reportDiagnostics:true,
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}});
  if (checked.diagnostics?.length) throw new Error(ts.flattenDiagnosticMessageText(checked.diagnostics[0].messageText,' '));
  await writeFile(join(out,'ProviderEditor.tsx'),editor,{flag:'wx'});
  const ops=composeDshModelsOperations(await readFile(join(models,'src/client/operations.ts'),'utf8'),identity.version);
  await writeFile(join(out,'operations.ts'),ops,{flag:'wx'});
  const section = composeDshModelsSection(await readFile(join(models,'src/client/ModelsSection.tsx'),'utf8'),identity.version);
  await writeFile(join(out,'ModelsSection.tsx'),section,{flag:'wx'});
  const locale = composeDshModelsLocales(await readFile(join(models,'src/client/locales.ts'),'utf8'),identity.version);
  await writeFile(join(out,'locales.ts'),locale,{flag:'wx'});
  await writeFile(join(out,'ProviderAccountControl.tsx'),await readFile(new URL('../src/native-dsh-auth/ProviderAccountControl.tsx',import.meta.url),'utf8'),{flag:'wx'});
}
