// Turn the pinned, overlaid Models package into the desktop/Web module-loader
// artifact expected by DSH. Only a fresh output directory is written.
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import vm from 'node:vm';

const [stockArg, stagedArg, esbuild, outArg] = process.argv.slice(2);
if (!stockArg || !stagedArg || !esbuild || !outArg) throw Error('Expected pinned stock Models, overlaid Models sources, esbuild, and a new output directory');
const stock=await realpath(stockArg),stage=await realpath(stagedArg),out=resolve(outArg);
const moduleID='@deepseek-ai/dsh-client-ui-settings-models';
if(stock===stage || out===stock || out.startsWith(stock+'/') || out===stage || out.startsWith(stage+'/'))
  throw Error('Stock and staged sources must stay intact');
const pkg=JSON.parse(await readFile(join(stock,'package.json'),'utf8'));
const stagedPkg=JSON.parse(await readFile(join(stage,'package.json'),'utf8'));
if (pkg.name!==moduleID || pkg.version!=='0.2.3-alpha.4' || stagedPkg.name!==moduleID || stagedPkg.version!==pkg.version)
  throw Error('Unsupported DSH Models baseline');
const stockArtifact=await readFile(join(stock,'lib/client.js'),'utf8');
const externals=[...new Set([...stockArtifact.matchAll(/\brequire\([`"']([^`"']+)[`"']\)/g)].map(match=>match[1]))].sort();
if(externals.join(',')!=='@deepseek-ai/dsh-client-store,@deepseek-ai/dsh-client-ui-primitives/client,react,react/jsx-runtime')
  throw Error('Unexpected upstream loader dependencies');
const tmp=await mkdtemp(join(tmpdir(),'pair-models-loader.'));
try {
  const bundle=join(tmp,'client.cjs'),meta=join(tmp,'meta.json');
  execFileSync(esbuild,['src/client/index.ts','--bundle','--platform=browser','--format=cjs','--jsx=automatic',
    '--minify','--legal-comments=inline',...externals.map(x=>'--external:'+x),'--outfile='+bundle,'--metafile='+meta],
    {cwd:stage,stdio:'pipe'});
  const sources=JSON.parse(await readFile(meta,'utf8')).inputs;
  if(!Object.hasOwn(sources,'src/client/ProviderAccountControl.tsx') ||
    !Object.hasOwn(sources,'src/client/provider-account-wire.mjs')) throw Error('Provider account UI or wire not in the bundle');
  const css=await readFile(join(tmp,'client.css'),'utf8');
  const js=await readFile(bundle,'utf8');
  const artifact='window.__ModuleLoader__.load({id:'+JSON.stringify(moduleID)+
    ',factory:require=>{const module={exports:{}};let exports=module.exports;\n'+js+
    '\nreturn module.exports},meta:()=>({stylesheets:{"pair-models.css":{text:()=>'+JSON.stringify(css)+'}}})});\n';
  // Check the actual emitted envelope, without running a browser or accepting account credentials.
  let registered;
  vm.runInNewContext(artifact,{window:{__ModuleLoader__:{load(value){registered=value}}}},{timeout:1000});
  if(registered?.id!==moduleID || typeof registered.factory!=='function' ||
     registered.meta().stylesheets['pair-models.css'].text()!==css || !css.includes('--dsw-'))
    throw Error('Invalid DSH module loader artifact');
  await mkdir(out);
  await writeFile(join(out,'client.js'),artifact,{flag:'wx'});
  console.log('Packaged native DSH Models module with its inline loader stylesheet');
} finally {
  await rm(tmp,{recursive:true,force:true});
}
