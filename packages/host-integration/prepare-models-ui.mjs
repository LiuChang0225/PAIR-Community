// Rebuild the PAIR 0.3 Models screen from editable upstream/Provider inputs.
// This is a development composition, not a Mac bundle or the separate Go-Test candidate.
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,lstat,realpath} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readProviderSources} from './build-provider.mjs';
import {upstreamLock} from '../../apps/pair-web/upstream.mjs';
import {portLiveDiscovery} from './provider/port-native.mjs';

const srcDir=fileURLToPath(new URL('./models-ui/',import.meta.url));
const sourcePin=JSON.parse(await readFile(new URL('./provider/source.lock.json',import.meta.url),'utf8'));
const revision=sourcePin.uiRevision,version=upstreamLock.packageVersion;
const stock={
  'ModelListEditor.tsx':'b159eba56bbeaf81e5b2958c4d481e38193b9938bcdb9950e5787271d99816cf',
  'ModelsSection.tsx':'2f0d4f3acff958c9c9fbec739776753748fcaf432a79afe0163333b3c4523e49',
  'ProviderEditor.tsx':'b052468db1603d1023a0f22320ad23ceb7352a2ba51b421f7b9d0bc4e7fa80ad',
  'operations.ts':'111efcf8715babbdb92fa9f45477521c3197f138ecd7d9c6b4f9bc001d9d4e73',
  'locales.ts':'0d64b7d6bc9f4371e711019a6d9ec0bc6238588790e018b202703d260bae3f35'
};
const providerPins=JSON.parse(await readFile(new URL('./provider/ui-inputs.lock.json',import.meta.url),'utf8'));
const hash=s=>createHash('sha256').update(s).digest('hex');
const utf8=async p=>(await readFile(p,'utf8')).replaceAll('\r\n','\n');
function assert(v,why){if(!v)throw Error('PAIR Models 0.3: '+why)}
function one(s,before,after){assert(s.split(before).length===2,'unexpected native source around '+String(before).slice(0,45));return s.replace(before,()=>after)}
function portion(s,a,b,newText){const i=s.indexOf(a);const j=s.indexOf(b,i);assert(i>=0&&j>i&&s.indexOf(a,i+1)===-1,'native source structure changed');return s.slice(0,i)+newText+s.slice(j)}
function addTranslations(s,translations) {
  const keys=['pairSignedOut','pairChecking','pairUnknown','pairUnbound'];
  for(const [locale,words] of Object.entries(translations)) {
    assert(words.length===keys.length,'bad translations');
    const declare=new RegExp('^export const '+locale+'(?:\\s*:[^\\n]*)? = \\{','m');
    const m=declare.exec(s);
    assert(m,'missing locale '+locale);
    s=s.slice(0,m.index)+s.slice(m.index).replace(declare,match=>match+'\n'+keys.map((k,i)=>'  '+k+': '+JSON.stringify(words[i])+',').join('\n'));
  }
  return s;
}
async function brandArtwork() {
  const p=await utf8(join(srcDir,'model-provider-logos.patch'));
  assert(hash(p)==='054b80c882e8328821d2a48611e4147644d165a587102c45bd2999cf1a89e462','logo patch differs');
  const match=/^\+\+\+ b\/src\/client\/ProviderBrandMark\.tsx\n@@ [^\n]+\n([\s\S]*)$/m.exec(p);
  assert(match,'missing versioned logo source');
  const rows=match[1].trimEnd().split('\n');assert(rows.every(x=>x.startsWith('+')),'not a source addition');
  const out=rows.map(x=>x.slice(1)).join('\n')+'\n';
  assert(hash(out)==='b4f1857cb5fa769073eee99f0230ac100a29abab014b529420878b95e264a3a0','logo source mismatch');
  return out;
}
const keys=Object.keys(stock);
const clientBuildConfig={
  stock:'c91c9bf731f1ab5e640dd8c40df1b6eeada805eef7f713bc1d09f832f6be395a',
  prepared:'5ee7c49d9cbed9320c106aca9983221b7741e6f0204beb1a669dd45e6b19d9de'
};
export async function composeModelsUI(inputs,sourceFiles){
  for(const [n,digest] of Object.entries(providerPins))assert(hash(inputs[n])===digest,'private source mismatch: '+n);
  for(const n of keys)assert(hash(sourceFiles[n])===stock[n],'unsupported official source: '+n);
  // Provider's reviewed source template targets the same native model-store/editor interfaces.
  // Port its four explicit version guards, after pinning every actual target input above.
  const kernel=inputs['src/dsh-native-models-editor.mjs'].toString();
  assert(kernel.split('0.2.3-alpha.4').length===5,'provider transformer changed');
  const code=kernel.replaceAll('0.2.3-alpha.4',version);
  const m=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  let list=m.composeDshModelsSection(sourceFiles['ModelsSection.tsx'],version);
  let editor=m.composeDshModelsEditor(sourceFiles['ProviderEditor.tsx'],version);
  const locale=m.composeDshModelsLocales(sourceFiles['locales.ts'],version);
  const ops=m.composeDshModelsOperations(sourceFiles['operations.ts'],version);
  const css="import styles from './ModelsSection.module.css'";
  list=one(list,css,"import { PairAccountBadge, pairKeyStatus } from './PairProviderStatus.tsx'\nimport { ProviderBrandMark } from './ProviderBrandMark.tsx'\n"+css);
  list=portion(list,'          const credentialConfigured = row.credential?.configured === true','          return (\n            <li key={row.entry.provider}',"          const badge = pairKeyStatus(row)\n          const credentialConfigured = badge === 'configured'\n          const credentialMissing = badge === 'missing'\n");
  list=one(list,"                  <span className={styles['rowName']}>{row.entry.displayName}</span>","                  <ProviderBrandMark provider={row.entry.provider} />\n                  <span className={styles['rowName']}>{row.entry.displayName}</span>");
  list=portion(list,'                  {/* The store keeps the account row','                  {credentialConfigured',[
    "                  {!open && (row.entry.provider === 'github-copilot' || row.entry.provider === 'azure') &&",
    "                    <PairAccountBadge provider={row.entry.provider} operations={operations.accounts} revision={namespace.revision} t={t} />}",
    "                  {(badge === 'unknown' || badge === 'unbound') &&",
    "                    <span className={styles['rowTag']}>{t(badge === 'unbound' ? 'pairUnbound' : 'pairUnknown')}</span>}",
    ""].join('\n'));
  list=one(list,"<span className={styles['fieldLabel']}>{t('provider')}</span>\n                      <select","<span className={styles['fieldLabel']}><ProviderBrandMark provider={draft.target.provider} compact />{t('provider')}</span>\n                      <select");
  editor=one(editor,css,"import { ProviderBrandMark } from './ProviderBrandMark.tsx'\nimport { CopilotEnterpriseFields } from './CopilotEnterpriseFields.tsx'\n"+css);
  editor=one(editor,"            <span className={styles['editorTitle']}>{props.displayName}</span>","            <ProviderBrandMark provider={props.provider} />\n            <span className={styles['editorTitle']}>{props.displayName}</span>");
  editor=one(editor,"        {(pairAzure || props.provider === 'github-copilot') && props.operations.accounts &&",[
    "        {props.provider === 'github-copilot' && !props.credentialOnly && props.operations.accounts &&",
    "          <CopilotEnterpriseFields disabled={disabled}",
    "            read={key => schema.getPath(draft, ['githubCopilot',key]) ?? schema.getPath(fallback, ['githubCopilot',key])}",
    "            update={(key,value) => setDraft(current => schema.setPath(current, ['githubCopilot',key], value))} />}",
    "        {(pairAzure || props.provider === 'github-copilot') && props.operations.accounts &&"].join('\n'));
  const {composeDshLiveModelListEditor}=await import('data:text/javascript;base64,'+
    Buffer.from(portLiveDiscovery(inputs['src/dsh-live-discovery.mjs'].toString())).toString('base64'));
  const staticBytes=await utf8(join(srcDir,'static-catalog.json'));
  assert(hash(staticBytes)==='a20b430793552e435e001f55b37f3030b950ca447393d04ec7a6816fce0131ad','static model metadata digest mismatch');
  const staticMetadata=JSON.parse(staticBytes);
  assert(staticMetadata.piVersion==='1.12.0' && staticMetadata.source==='@earendil-works/pi-ai/providers/all#getBuiltinModels','wrong static model metadata version');
  const generated={'ModelsSection.tsx':list,'ProviderEditor.tsx':editor,'operations.ts':ops,
    'ModelListEditor.tsx':composeDshLiveModelListEditor(sourceFiles['ModelListEditor.tsx'],version,staticMetadata.catalogs),
    'locales.ts':addTranslations(locale,JSON.parse(await utf8(join(srcDir,'translations.json')))),
    'ProviderAccountControl.tsx':inputs['src/native-dsh-auth/ProviderAccountControl.tsx'],
    // The generated standalone artifact originally resolved this transitive dependency
    // via the assembled release's flat node_modules. In the pinned pnpm source tree,
    // import the same pure TypeScript module directly; do not assume hoisting.
    'provider-account-wire.mjs':one(inputs['src/native-dsh-auth/provider-account-wire.mjs'].toString(),
      "'@deepseek-ai/dsh-typert-protocol/remote-info'", "'../../../../typert/protocol/src/remote-info.ts'"),
    'ProviderBrandMark.tsx':await brandArtwork()};
  for(const f of ['PairProviderStatus.tsx','CopilotEnterpriseFields.tsx','provider-account-wire.d.mts'])generated[f]=await utf8(join(srcDir,f));
  return generated;
}
export async function prepareModelsUI({upstream,providerSource}){
  const u=await realpath(upstream);
  const dir=join(u,'packages','client','ui-settings-models'), dst=join(dir,'src','client');
  assert(await realpath(dst)===dst,'target must be an ordinary source directory');
  const info=JSON.parse(await utf8(join(dir,'package.json')));
  assert(info.name==='@deepseek-ai/dsh-client-ui-settings-models'&&info.version===version,'unsupported native Models package');
  const receiptPath=join(u,'.pair-source-deps','models-ui.json');
  const expected=JSON.parse(await utf8(join(srcDir,'outputs.json')));
  const configPath=join(dir,'tsdown.config.ts');
  assert((await lstat(configPath)).isFile() && await realpath(configPath)===configPath,'Client bundle config must be an ordinary file');
  const configDigest=hash(await utf8(configPath));
  assert(configDigest===clientBuildConfig.stock || configDigest===clientBuildConfig.prepared,'unsupported native Client bundle config');
  const config=await utf8(join(srcDir,'tsdown.config.ts'));
  assert(hash(config)===clientBuildConfig.prepared,'unexpected generated Client bundle config');
  const installed=async()=>{for(const [f,h] of Object.entries(expected)){try{if(hash(await readFile(join(dst,f)))!==h)return false}catch(e){if(e.code==='ENOENT')return false;throw e}}return true};
  const sourceReady=await installed();
  if(sourceReady && configDigest===clientBuildConfig.prepared)
    return {package:info.name,revision,source:'reviewed source overlay',alreadyPrepared:true};
  if(!sourceReady) {
    const inputs=await readProviderSources({upstream:u,revision,files:Object.keys(providerPins),providerSource});
    const sourceFiles=Object.fromEntries(await Promise.all(keys.map(async f=>[f,await utf8(join(dst,f))])));
    const out=await composeModelsUI(inputs,sourceFiles);
    for(const [f,bytes] of Object.entries(out)){
      assert(hash(bytes)===expected[f],'unexpected generated source '+f);
      if(!(f in stock)){
        try {await lstat(join(dst,f));throw Error('PAIR Models: refusing to overwrite '+f)} catch(e){if(e.code!=='ENOENT')throw e}
      }
    }
    for(const [f,bytes] of Object.entries(out))await writeFile(join(dst,f),bytes,{flag:f in stock?'w':'wx'});
  }
  if(configDigest===clientBuildConfig.stock)await writeFile(configPath,config);
  await mkdir(dirname(receiptPath),{recursive:true});
  await writeFile(receiptPath,JSON.stringify({package:info.name,version,revision,source:'editable-development-overlay',
    files:expected,clientBuildConfig:clientBuildConfig.prepared},null,2)+'\n');
  return {package:info.name,revision,source:'reviewed source overlay',alreadyPrepared:false};
}
