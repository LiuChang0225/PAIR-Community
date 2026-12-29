import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPackedProvider, packProvider, runNpm } from './lib/packed-consumer.mjs';

const [commit, target, ...extra] = process.argv.slice(2);
assert.ok(/^[a-f0-9]{40}$/.test(commit ?? '') && target && !extra.length,
  'Usage: node scripts/rebuild-provider-candidate.mjs EXACT_SOURCE_COMMIT NEW_OUTPUT_DIRECTORY');
const root = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(target);
const git = (args, options = {}) => execFileSync('git', args, { cwd: root, ...options });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(git(['rev-parse', '--verify', commit + '^{commit}'], { encoding: 'utf8' }).trim(), commit);
const tree = git(['rev-parse', commit + '^{tree}'], { encoding: 'utf8' }).trim();
const sourceArchive = git(['archive', '--format=tar', commit], { maxBuffer: 32 * 1024 * 1024 });
const recipes = ['scripts/rebuild-provider-candidate.mjs', 'scripts/lib/packed-consumer.mjs',
  'scripts/record-provider-candidate.py', 'scripts/verify-provider-approval.py'];
const recipe = createHash('sha256');
for (const path of recipes) recipe.update(path + '\0').update(await readFile(join(root, path))).update('\0');

await mkdir(output, { mode: 0o700 });
let scratch;
try {
  scratch = await mkdtemp(join(tmpdir(), 'pair-provider-candidate-'));
  execFileSync('tar', ['-xf', '-', '-C', scratch], { input: sourceArchive });
  const archive = packProvider(scratch, output);
  const stage = join(output, 'stage');
  await installPackedProvider({ source: scratch, archive, consumer: stage, name: 'pairnew-llm-provider-stage' });
  await unlink(join(stage, 'provider.tgz'));
  const python = (script, args) => execFileSync('python3', ['-I', '-B', join(root, 'scripts', script), ...args],
    { stdio: 'inherit' });
  python('record-provider-candidate.py', [scratch, output, archive, commit, tree, hash(sourceArchive),
    process.version, runNpm(['--version'], root, { encoding: 'utf8' }).trim(), recipe.digest('hex')]);
  python('verify-provider-approval.py', [join(output, 'provider-0.1.1-inputs.json'), output, stage]);
} catch (error) {
  await rm(output, { recursive: true, force: true });
  throw error;
} finally {
  if (scratch) await rm(scratch, { recursive: true, force: true });
}
