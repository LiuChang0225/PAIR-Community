import {execFileSync} from 'node:child_process';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [modules,models,output,esbuild,...extra]=process.argv.slice(2).map(p=>resolve(p));
if(!modules||!models||!output||!esbuild||extra.length)throw Error('Usage: package-dsh-react-models.mjs PINNED_MODULES STAGED_MODELS NEW_OUTPUT ESBUILD');
const source=join(models,'src/client');
const packageDir=name=>join(modules,'@deepseek-ai',name);
const pinned=['dsh-client-ui-settings-models','dsh-client-ui-primitives','dsh-client-ui-theme','dsh-client-ui-settings'];
for(const name of pinned){
  const metadata=JSON.parse(await readFile(join(packageDir(name),'package.json'),'utf8'));
  if(metadata.name!=='@deepseek-ai/'+name||metadata.version!=='0.2.3-alpha.4'||metadata.license!=='MIT')
    throw Error('PAIR_MODELS_REACT_DONOR_MISMATCH: '+name);
}
const own=name=>fileURLToPath(new URL('../src/react/'+name,import.meta.url));
await mkdir(output,{recursive:true});
await copyFile(own('ModelsSettings.tsx'),join(source,'pair-provider-models.tsx'));
await copyFile(own('portable-clsx.ts'),join(source,'pair-portable-clsx.ts'));
await copyFile(own('index.d.ts'),join(output,'index.d.ts'));
await writeFile(join(output,'styles.d.ts'),'export {};\n',{flag:'wx'});
const primitive=join(packageDir('dsh-client-ui-primitives'),'src/client');
const theme=join(packageDir('dsh-client-ui-theme'),'src');
const always=(name,path)=>`export { ${name} } from ${JSON.stringify(join(primitive,path))};`;
const explicitExports=[
  'AnimatedRows','Button','Checkbox','Modal','SegmentedControl','Switch','Tooltip',
].map(name=>always(name,name+'.tsx')).concat([
  always('useRowDragPreview','useRowDragPreview.ts'),
  always('IconChevronDownOutlineRegular,IconChevronRightOutlineRegular,IconDragDotsFillRegular,IconTrashOutlineRegular,IconEditOutlineRegular,IconPlusOutlineRegular,ICON_SYMBOLS','icons/index.tsx'),
]);
const primitiveEntry=join(source,'pair-portable-primitives.ts');
await writeFile(primitiveEntry,explicitExports.join('\n')+'\n',{flag:'wx'});
await writeFile(join(source,'pair-provider-icons.ts'),`import {useEffect} from 'react';
import {installIconSprite} from ${JSON.stringify(join(theme,'client/icon-sprite.ts'))};
export function useProviderIcons(){
  useEffect(()=>{
    if(document.querySelector('[data-dsh-icon-sprite]'))return;
    let dispose:(()=>void)|undefined;
    installIconSprite({effect(fn:()=>()=>void){dispose=fn()},on(){}} as Parameters<typeof installIconSprite>[0],undefined);
    return ()=>dispose?.();
  },[]);
}
`,{flag:'wx'});
const tokens=(await readFile(join(theme,'styles/design-platform.css'),'utf8'))
  .replaceAll('body[data-ds-dark-theme]',"body:is([data-ds-dark-theme], html[data-theme='dark'] body)")
  .replace(/\bbody(?!\)\s*\{)/g,'body:has([data-pair-models-root])');
const css=join(source,'pair-portable-theme.css');
await writeFile(css,tokens,{flag:'wx'});
const schemaDonor=join(packageDir('dsh-client-ui-settings'),'src/client/schema.ts');
let schema=await readFile(schemaDonor,'utf8');
const schemaClass=`export class SettingsSchemaService extends Service {
  /** @param ctx - providing ui-settings context. */
  constructor(ctx: Context) {
    super(ctx, 'settingsSchema')
  }`;
if(schema.split(schemaClass).length!==2)throw Error('PAIR_MODELS_SCHEMA_DONOR_CHANGED');
schema=schema.replace("import { Service } from '@deepseek-ai/cordis'\n",'')
  .replace("import type { Context } from '@deepseek-ai/cordis'\n",'')
  .replace(schemaClass,'class PortableSettingsSchema {')
  +"\nexport function createProviderModelsSchema(){return new PortableSettingsSchema()}\n";
await writeFile(join(source,'pair-portable-schema.ts'),schema,{flag:'wx'});
const entry=join(source,'pair-provider-react.ts');
await writeFile(entry,`import './pair-portable-theme.css'; export { ProviderModelsSettings } from './pair-provider-models.tsx';\nexport {createProviderModelsSchema} from './pair-portable-schema.ts';\n`,{flag:'wx'});
const unusedStore=join(source,'pair-cordis-store-not-used.ts');
await writeFile(unusedStore,`export function createSnapshotStore(){throw Error('PAIR_REACT_CORDIS_STORE_UNREACHABLE')}`,{flag:'wx'});
const meta=join(models,'react-bundle-meta.json');
execFileSync(esbuild,[entry,'--bundle','--platform=browser','--format=esm','--jsx=automatic','--minify','--legal-comments=inline',
  '--external:react','--external:react-dom','--external:react/jsx-runtime',
  '--alias:@deepseek-ai/dsh-client-store='+unusedStore,
  '--alias:@deepseek-ai/dsh-client-ui-primitives/client='+primitiveEntry,
  '--alias:clsx='+join(source,'pair-portable-clsx.ts'),'--outfile='+join(output,'index.mjs'),'--metafile='+meta],
  {cwd:models,stdio:'inherit'});
const graph=JSON.parse(await readFile(meta,'utf8'));
const client=Object.entries(graph.outputs).find(([path])=>path.endsWith('index.mjs'))?.[1];
if(!client?.exports.includes('ProviderModelsSettings')||!client.exports.includes('createProviderModelsSchema')||(await readFile(join(output,'index.mjs'),'utf8')).includes('PAIR_REACT_CORDIS_STORE_UNREACHABLE')||client.imports.some(item=>
  item.external&&!['react','react/jsx-runtime','react-dom'].includes(item.path)))
  throw Error('PAIR_MODELS_REACT_HOST_DEPENDENCY_LEAK');
const notices=[];
for(const name of [...pinned,'schemastery'])notices.push(name+' (MIT)\n'+await readFile(join(packageDir(name),'LICENSE'),'utf8'));
await writeFile(join(output,'THIRD-PARTY-NOTICES.txt'),notices.join('\n\n'),{flag:'wx'});
