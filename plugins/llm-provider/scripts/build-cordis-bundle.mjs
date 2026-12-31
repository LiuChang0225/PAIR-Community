// Builds the off-line, profile-installable work area against an explicitly named,
// already built RC.1 SDK. No package installation, host edits or cloud access.
import {createRequire} from 'node:module';
import {resolve,join,dirname,relative,isAbsolute,sep} from 'node:path';
import {readFile,writeFile,mkdir,cp,stat,mkdtemp,readdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'..'), sdk=process.env.DSH_BUILD_WORKSPACE;
if(!sdk||!isAbsolute(sdk))throw Error('Set DSH_BUILD_WORKSPACE to the built, pinned DSH 0.4.0-rc.1 workspace (read only).');
const dist=resolve(repo,'dist/cordis');await mkdir(dist,{recursive:true});const stage=await mkdtemp(join(dist,'stage-'));
const d=join(stage,'dist');await mkdir(d);
const manifest=await json(join(repo,'cordis-bundle/package.json'));
const ds=await json(join(sdk,'packages/typert/protocol/package.json'));if(ds.version!=='0.4.0-rc.1')throw Error('DSH SDK mismatch');
const pm=join(sdk,'node_modules/.pnpm'),esdir=join(pm,'esbuild@0.28.2/node_modules/esbuild'),zd=join(pm,'zod@4.6.6/node_modules/zod');
const azurePkg=process.env.AZURE_IDENTITY_PACKAGE??join(sdk,'node_modules/@pair/llm-provider/node_modules/@azure/identity');
if((await json(join(azurePkg,'package.json'))).version!=='4.13.1')throw Error('Incompatible Azure SDK');
const require=createRequire(import.meta.url),{build}=require(esdir),info=join(sdk,'packages/typert/protocol/src/remote-info.ts');
const common={absWorkingDir:repo,bundle:true,logLevel:'silent',metafile:true,legalComments:'eof',charset:'utf8',
  alias:{'zod':join(zd,'index.js'),'@deepseek-ai/dsh-typert-protocol/remote-info':info},
  define:{'process.env.NODE_ENV':'"production"'}};
// The pinned Pi catalog supplies capability hints only; it must never add a deployment.
const piPkg=process.env.PI_AI_PACKAGE??join(sdk,'node_modules/@pair/llm-provider/node_modules/@earendil-works/pi-ai');
if((await json(join(piPkg,'package.json'))).version!=='1.12.0')throw Error('Incompatible Pi catalog');
const {AZURE_MODELS}=await import(pathToFileURL(join(piPkg,'dist/providers/azure.models.js')).href);
const catalog=Object.values(AZURE_MODELS).filter(m=>m.type==='chat'&&m.provider==='azure'&&m.api==='azure-openai-responses')
 .map(m=>[m.id,{input:m.input,contextWindow:m.contextWindow,maxTokens:m.maxTokens}]);
await writeFile(join(d,'catalog.json'),JSON.stringify(catalog));
const h=await build({...common,platform:'node',target:'node22',format:'esm',minifyWhitespace:true,entryPoints:['cordis-bundle/host/plugin.ts'],alias:{...common.alias,'pair-build:azure-catalog':join(d,'catalog.json')},external:['@deepseek-ai/dsh-typert-protocol','@azure/identity'],outfile:join(d,'plugin.mjs')}); // The full offline archive already owns this pinned SDK; do not embed a second copy.
const c=await build({...common,platform:'browser',target:'es2022',format:'cjs',minify:true,entryPoints:['cordis-bundle/client/mount.jsx'],external:['react','react-dom','@deepseek-ai/dsh-client-ui-primitives/client'],write:false,
  jsx:'transform',jsxFactory:'React.createElement',jsxFragment:'React.Fragment'});
await writeFile(join(d,'client.js'),'window.__ModuleLoader__.load({id:'+JSON.stringify(manifest.name)+',meta:()=>({}),factory(require){const module={exports:{}};const exports=module.exports;\n'+c.outputFiles[0].text+'\nreturn module.exports;}});');
for(const f of ['package.json','cordis.patch.yml','locale','README.md'])await cp(join(repo,'cordis-bundle',f),join(stage,f),{recursive:true});
const licenses=new Map();
async function owner(input){if(input.startsWith('azure-cli-sdk:'))return;
 let dir=dirname(resolve(repo,input));
 for(;;){const f=join(dir,'package.json');let p;try{p=await json(f)}catch{}
   if(p?.name){
     if(dir===repo||dir.startsWith(join(repo,'cordis-bundle'))||dir.startsWith(dist))return;
     const key=p.name+'@'+p.version;if(licenses.has(key))return;
     const names=await readdir(dir);let l=names.find(n=>/^licen[sc]e(\.md|\.txt)?$/i.test(n));
     let content=l?await readFile(join(dir,l),'utf8'):null;
     if(!content&&/\/dist\/(esm|commonjs)$/u.test(dir)){
       const top=resolve(dir,'../..'),manifest=await json(join(top,'package.json'));
       if(manifest.name===p.name&&manifest.version===p.version){
         const filename=(await readdir(top)).find(n=>/^licen[sc]e(\.md|\.txt)?$/i.test(n));
         if(filename)content=await readFile(join(top,filename),'utf8');
       }
     }
     if(!content&&dir.startsWith(join(sdk,'packages/'))){
       for(const name of ['LICENSE','LICENSE.md'])try{content=await readFile(join(sdk,name),'utf8');break}catch{}
     }
     if(!content&&p.name==='@earendil-works/pi-ai'&&p.version==='1.12.0'){
       const bytes=await readFile(join(repo,'cordis-bundle/licenses/PI-v1.12.0-MIT.txt'));
       const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
       if(blob!=='84a048b9045e3c033b64f816af23a8cfde001e06')throw Error('Pi official notice mismatch');
       content=bytes.toString('utf8');
     }
     if(!content)throw Error('Redistribution notice missing: '+key);
     licenses.set(key,content);return;
   }const up=dirname(dir);if(up===dir)return;dir=up;
 }}
await owner(join(piPkg,'dist/providers/azure.models.js'));
for(const f of new Set([...Object.keys(h.metafile.inputs),...Object.keys(c.metafile.inputs)]))await owner(f);
await writeFile(join(stage,'THIRD-PARTY-NOTICES.txt'),[...licenses].sort(([a],[b])=>a.localeCompare(b)).map(([n,s])=>n+'\n'+s).join('\n\n'));
const donor=process.env.PAIR_DONOR_PACKAGE??join(sdk,'node_modules/@pair/llm-provider');
const expectedShared=await json(join(repo,'cordis-bundle/adapter/shared-azure-donor-lock.json'));
if(createHash('sha256').update(await readFile(join(donor,'native-dsh.mjs'))).digest('hex')!==expectedShared['native-dsh.mjs']) throw Error('SHARED_AZURE_DONOR_REQUIRED: supply the reviewed RC1 shared setup source candidate');
execFileSync(process.execPath,[join(repo,'scripts/build-cordis-adapter.mjs'),donor,join(stage,'adapter')],{cwd:repo,encoding:'utf8',env:{...process.env,PAIR_PROVIDER_BUILD_ADDON_ONLY:'1'}});
execFileSync(process.execPath,[join(repo,'scripts/stage-cordis-adapter-runtime.mjs'),donor,stage],{cwd:repo,encoding:'utf8'});
// Archive the actual compiler input and generated output provenance without
// absolute development paths. No private profile, token or transport result.
const digest=b=>createHash('sha256').update(b).digest('hex');
const prefix=(a,b)=>{const r=relative(a,b);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)};
const sources=[];
for(const f of [...new Set([...Object.keys(h.metafile.inputs),...Object.keys(c.metafile.inputs)])].sort()){
  const full=resolve(repo,f);
  const [kind,path]=prefix(stage,full)?['generated',relative(stage,full)]:prefix(repo,full)?['provider-source',relative(repo,full)]:prefix(sdk,full)?['pinned-sdk',relative(sdk,full)]:[];
  if(!kind||!path)throw Error('BUNDLE_BUILD_INPUT_OUTSIDE_APPROVED_ROOTS');
  sources.push({kind,path:path.split(sep).join('/'),sha256:digest(await readFile(full))});
}
sources.sort((a,b)=>{const x=a.kind+'/'+a.path,y=b.kind+'/'+b.path;return x<y?-1:x>y?1:0});
const outputs={};for(const file of ['dist/plugin.mjs','dist/client.js','dist/catalog.json','package.json','cordis.patch.yml','THIRD-PARTY-NOTICES.txt','adapter/adapter-receipt.json','adapter/runtime-receipt.json'])outputs[file]=digest(await readFile(join(stage,file)));
const buildReceipt={schema:1,kind:'maintained-addon-source-build',builder:{node:process.versions.node,esbuild:(await json(join(esdir,'package.json'))).version,hostSdk:ds.version},inputs:sources,outputs};
await writeFile(join(stage,'adapter','source-build-receipt.json'),JSON.stringify(buildReceipt,null,2)+'\n',{flag:'wx'});

const packed=JSON.parse(execFileSync('npm',['pack','--json','--ignore-scripts','--pack-destination',dist],{cwd:stage,encoding:'utf8',maxBuffer:16*1024*1024}))[0];
const tgz=join(dist,packed.filename),sha=createHash('sha256').update(await readFile(tgz)).digest('hex');
console.log(JSON.stringify({name:manifest.name,version:manifest.version,bytes:packed.size,sha256:sha,archive:tgz,stage,licenseComponents:licenses.size}));
async function json(p){return JSON.parse(await readFile(p,'utf8'))}
