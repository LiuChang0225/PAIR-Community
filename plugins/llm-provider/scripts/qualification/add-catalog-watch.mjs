// Add a noninvasive catalog receipt to previously created synthetic fixtures only.
import fs from 'node:fs';import {join,resolve} from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';
const [run,typ]=process.argv.slice(2);
if(!fs.existsSync(join(run,'.pair-provider-test-fixture')) || !['stock','pair'].includes(typ))throw Error('protected synthetic fixture required');
const p=join(run,typ==='stock'?'dsh/profiles/pair-provider-fixture':'work/profile/profiles/web'),f=join(p,'cordis.patch.yml'),s=fs.readFileSync(f,'utf8');
if(!s.includes('fixture-qwen')||!s.includes('pair-provider-routes')||s.includes('pair-catalog-proof'))throw Error('unexpected synthetic state');
fs.copyFileSync(fileURLToPath(new URL('./verify-addon-catalog-fixture.mjs',import.meta.url)),join(p,'pair-catalog-proof.mjs'));
fs.appendFileSync(f,'- insert:\n    - id: pair-catalog-proof\n      name: ./pair-catalog-proof.mjs\n');
fs.writeFileSync(join(run,'before-install-addon.sha256'),createHash('sha256').update(fs.readFileSync(f)).digest('hex'));
