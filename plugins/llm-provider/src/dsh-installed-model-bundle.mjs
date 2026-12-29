import { lstat, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { composeDshModelBundle, pairNativeProviderPackage } from './dsh-bundle-composition.mjs';

// Resolve at assembly/launch time, never embed a workstation-specific path in
// the distributed source. Cordis resolves bare names relative to its own realm.
export async function composeInstalledDshModelBundle(stock, runtimeRoot) {
  const root=await realpath(runtimeRoot);
  const installed=join(root,'node_modules','@pair','llm-provider');
  const entry=join(installed,'native-dsh.mjs');
  const manifest=join(installed,'package.json');
  for (const path of [installed,entry,manifest]) {
    if(await realpath(path)!==path)throw Error('PAIR_PROVIDER_INSTALL_NOT_LOCAL');
  }
  if(!(await lstat(entry)).isFile()||!(await lstat(manifest)).isFile())throw Error('PAIR_PROVIDER_INSTALL_INVALID');
  const meta=JSON.parse(await readFile(manifest,'utf8'));
  if(meta.name!=='@pair/llm-provider'||meta.exports?.['./native-dsh']!=='./native-dsh.mjs')
    throw Error('PAIR_PROVIDER_INSTALL_INVALID');
  const source=composeDshModelBundle(stock,{primary:true});
  const literal=`name: '${pairNativeProviderPackage}'`;
  if(source.split(literal).length!==2)throw Error('PAIR_PROVIDER_ENTRY_MISSING');
  return source.replace(literal,()=>`name: '${pathToFileURL(entry).href.replaceAll("'","%27")}'`);
}
