import {readFile, writeFile} from 'node:fs/promises';
import {composeInstalledDshModelBundle} from '../src/dsh-installed-model-bundle.mjs';

const [stockPath, runtimeRoot, outputPath, ...extra]=process.argv.slice(2);
if (!stockPath || !runtimeRoot || !outputPath || extra.length)
  throw Error('Usage: node scripts/compose-dsh-installed-models.mjs STOCK_PATCH RUNTIME_ROOT NEW_PATCH');
const source=await composeInstalledDshModelBundle(await readFile(stockPath,'utf8'),runtimeRoot);
await writeFile(outputPath,source,{flag:'wx',mode:0o600});
