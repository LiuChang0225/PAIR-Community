import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const installFlags = ['--offline', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund', '--no-bin-links'];
const archiveReference = 'file:provider.tgz';
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const writeJson = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + '\n');

export function runNpm(args, cwd, options = {}) {
  const cli = process.env.npm_execpath;
  return cli
    ? execFileSync(process.execPath, [cli, ...args], { cwd, ...options })
    : execFileSync('npm', args, { cwd, ...options });
}

export function packProvider(source, destination) {
  const [packed] = JSON.parse(runNpm(['pack', '--offline', '--ignore-scripts', '--json',
    '--pack-destination', destination], source));
  return join(destination, packed.filename);
}

/** Start with the source lock, then let npm prune and reclassify its existing entries offline. */
export async function installPackedProvider({
  source, archive, consumer, name, extraDependencies = [],
}) {
  const pkg = await readJson(join(source, 'package.json'));
  const sourceLock = await readJson(join(source, 'package-lock.json'));
  const providerPath = 'node_modules/' + pkg.name;
  assert.equal(sourceLock.lockfileVersion, 3);
  assert.deepEqual(pkg.dependencies, sourceLock.packages[''].dependencies);

  const dependencies = { [pkg.name]: archiveReference };
  for (const dependency of extraDependencies) {
    const locked = sourceLock.packages['node_modules/' + dependency];
    assert.ok(locked && pkg.devDependencies?.[dependency] === locked.version,
      'Missing exact lock entry for ' + dependency);
    dependencies[dependency] = locked.version;
  }
  const manifest = { name, version: '0.0.0', private: true, type: 'module', dependencies };
  const integrity = 'sha512-' + createHash('sha512').update(await readFile(archive)).digest('base64');
  const providerRecord = { version: pkg.version, resolved: archiveReference, integrity, dependencies: pkg.dependencies,
    peerDependencies: pkg.peerDependencies, peerDependenciesMeta: pkg.peerDependenciesMeta, engines: pkg.engines };
  await mkdir(consumer);
  await copyFile(archive, join(consumer, 'provider.tgz'));
  await writeJson(join(consumer, 'package.json'), manifest);
  await writeJson(join(consumer, 'package-lock.json'), {
    name, version: manifest.version, lockfileVersion: sourceLock.lockfileVersion, requires: true,
    packages: {
      ...sourceLock.packages, '': { name, version: manifest.version, dependencies }, [providerPath]: providerRecord,
    },
  });
  runNpm(['install', '--package-lock-only', ...installFlags], consumer, { stdio: 'inherit' });

  const { packages } = await readJson(join(consumer, 'package-lock.json'));
  for (const [path, actual] of Object.entries(packages)) {
    if (!path) continue;
    const expected = path === providerPath ? providerRecord : sourceLock.packages[path];
    assert.ok(expected, 'Consumer contains an unlocked dependency: ' + path);
    for (const field of ['version', 'resolved', 'integrity']) {
      assert.equal(actual[field], expected[field], 'Consumer lock changed ' + path + ' ' + field);
    }
  }
  for (const dependency of Object.keys(dependencies)) {
    assert.ok(packages['node_modules/' + dependency], 'Consumer lock omitted ' + dependency);
  }
  runNpm(['ci', ...installFlags], consumer, { stdio: 'inherit' });
}
