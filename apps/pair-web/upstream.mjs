// Native PAIR Web 0.3 source dependency. All writes belong to the new build tree.
// The installed Desktop app, old PAIR bundles and a machine-wide pnpm are not inputs.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { materializeVendorSource,verifyVendoredCheckout } from './upstream/vendor-source.mjs';
import {verifyCanonicalWorkspaceLock} from '../../packages/host-integration/canonical-native-sources/compose.mjs';

export const upstreamLock = Object.freeze({
  tag: 'dsh-v0.4.0-rc.1',
  repository: 'https://github.com/deepseek-ai/deepseek-harness.git',
  commit: 'a27af8b2726eccfcbdbffc1c79b5100248bb81bc',
  tree: '432f09ce4b1e2da2c51a6e1c567bf2046d992018',
  entryCount: 26562,
  treeModes: Object.freeze({'100644':26530,'100755':19,'120000':13}),
  packageVersion: '0.4.0-rc.1',
  node: '24.22.3',
  pnpm: '11.28.5',
  pnpmLockSha256: '88b40220178458517c960c51cecaa731983d906430e1f2ea82c61036cf7425e0',
  // This candidate is verified from the official Git tag and complete Git tree.
  // The acquisition archive is provenance only: three EOL-altered archive
  // entries were rejected in favour of the original verified Git blobs.
  // Ordinary build never consumes a source archive.
  officialTagArchiveSha256: null,
});
const moduleDir = dirname(fileURLToPath(import.meta.url));
const marker = '.pair-upstream-origin.json';

async function exists(p) {
  try { await access(p); return true; }
  catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}
async function digest(path) {
  const h = createHash('sha256');
  for await (const data of createReadStream(path)) h.update(data);
  return h.digest('hex');
}
function run(command, args, { cwd, env = process.env, capture = false, description } = {}) {
  return new Promise((done, reject) => {
    const child = spawn(command, args, { cwd, env, shell: false, windowsHide: true,
      stdio: capture ? ['ignore','pipe','inherit'] : 'inherit' });
    let out = '';
    if (capture) child.stdout.on('data', b => { out += b; });
    child.once('error', e => reject(new Error((description || command) + ': ' + e.message)));
    child.once('close', (code, signal) => code === 0 ? done(out.trim()) :
      reject(new Error((description || command) + ' exited ' + (signal || code) +
        '. See the first error above; do not use a different tag or ignore the lockfile.')));
  });
}
function checkedPath(root, upstream) {
  if (!root || !upstream || !isAbsolute(upstream)) throw new Error('A fresh, absolute upstream build directory is required.');
  const p = resolve(upstream);
  if (p === resolve(root) || dirname(p) === p) throw new Error('The developer build directory cannot replace the PAIR checkout or filesystem root.');
  return p;
}
function assertNode() {
  if (process.versions.node !== upstreamLock.node) throw new Error('PAIR Web 0.3 build baseline requires Node ' +
    upstreamLock.node + ' (selected ' + process.versions.node + '). Install/select the normal Node distribution for your OS first.');
}
export async function verifyUpstreamInputs(upstream,{canonicalSourceOnly=false}={}) {
  const p = JSON.parse(await readFile(join(upstream,'package.json'),'utf8'));
  if (p.name !== '@deepseek-ai/dsh-root' || p.version !== upstreamLock.packageVersion || p.packageManager !== 'pnpm@' + upstreamLock.pnpm ||
      (!canonicalSourceOnly&&await digest(join(upstream,'pnpm-lock.yaml')) !== upstreamLock.pnpmLockSha256)) {
    throw new Error('The DSH workspace/lock does not match the reviewed PAIR Web 0.3 baseline.');
  }
  if(canonicalSourceOnly)return verifyCanonicalWorkspaceLock({upstream});
}
async function getNpmCli() {
  const n = dirname(process.execPath);
  // Linux/macOS official Node uses ../lib/node_modules; Windows uses node_modules next to node.exe.
  for (const candidate of [join(n,'../lib/node_modules/npm/bin/npm-cli.js'),
      join(n,'node_modules/npm/bin/npm-cli.js')]) if (await exists(candidate)) return candidate;
  throw new Error('npm CLI not found next to the selected Node installation. Use an official Node ' +
    upstreamLock.node + ' installation with npm; no global pnpm install is required.');
}
async function materialize(root,upstream) {
  await mkdir(dirname(upstream),{recursive:true});
  if (await exists(upstream)) {
    const p = await lstat(upstream);
    if (!p.isDirectory() || p.isSymbolicLink()) throw new Error('Refusing non-directory or linked source build destination: ' + upstream);
    if ((await readdir(upstream)).length) {
      if (!await exists(join(upstream,marker))) {
        throw new Error('Refusing to overwrite or adopt a nonempty directory: ' + upstream + '. Choose a fresh source build directory.');
      }
      const saved=JSON.parse(await readFile(join(upstream,marker),'utf8'));
      if(saved.source!=='vendored-git-tree'||saved.commit!==upstreamLock.commit||saved.tree!==upstreamLock.tree||saved.lock!==upstreamLock.pnpmLockSha256)
        throw Error('Unrecognized or old DSH source receipt; prepare in a fresh build directory.');
      await verifyVendoredCheckout(upstream,upstreamLock);
      await verifyUpstreamInputs(upstream);
      return;
    }
  } else {await mkdir(upstream,{mode:0o700});}
  if(process.env.PAIR_WEB_DSH_ARCHIVE)throw Error('The DSH archive override is not used by the committed vendored source; remove PAIR_WEB_DSH_ARCHIVE.');
  console.log('[PAIR Web] Materializing the verified local DSH source tree '+upstreamLock.commit.slice(0,12)+'…');
  await materializeVendorSource(root,upstream,upstreamLock);
  await verifyUpstreamInputs(upstream);
  await writeFile(join(upstream,marker),JSON.stringify({source:'vendored-git-tree',commit:upstreamLock.commit,tree:upstreamLock.tree,lock:upstreamLock.pnpmLockSha256})+'\n',{flag:'wx',mode:0o600});
}
function buildEnv() {
  // These variables become public browser build values upstream. Do not let caller
  // credentials, arbitrary release labels or private DSH_CLIENT_ settings become assets.
  const env = {...process.env};
  for (const k of Object.keys(env)) if (/^DSH_CLIENT_|^DSH_BUILD_CLIENT_PROFILE$/i.test(k)) delete env[k];
  env.DSH_CLIENT_COMMIT_HASH = upstreamLock.commit;
  env.CI = 'true'; // child workspace must not install hooks into the calling repo
  return env;
}

/** Materialize source without installing dependencies or touching a profile (useful for audit). */
export async function prepareUpstreamSource({root, upstream}) {
  assertNode();
  upstream = checkedPath(root,upstream);
  await materialize(root,upstream);
  return upstream;
}

// npm and pnpm also open outbound Node connections. Prefer the IPv4 result on
// Mac for retryable dual-stack connection trouble observed against npmjs.org;
// keep family auto-selection enabled and scope it to these build processes.
// Registry, TLS, signatures, frozen lock and trust policies remain unchanged.
export function registryNodeArgs(platform = process.platform) {
  return platform === 'darwin' ? ['--dns-result-order=ipv4first','--network-family-autoselection-attempt-timeout=1000'] : [];
}

/** Materialize the authoritative local source, then install host-specific deps under its immutable lock.
 * No PAIR patches are applied in this phase. No per-user runtime/profile is opened.
 */
export async function prepareUpstream({root, upstream}) {
  upstream = await prepareUpstreamSource({root,upstream});
  // Generate a private tools directory in the generated tree, not a global npm/pnpm prefix.
  // Placing it outside the pnpm workspace avoids accidental discovery as an upstream package.
  const tools = await mkdtemp(join(dirname(upstream),'.pair-web-build-tools-'));
  const bootstrap = join(moduleDir,'../../dependencies/pnpm-bootstrap');
  const env = buildEnv();
  try {
    for (const name of ['package.json','package-lock.json']) await copyFile(join(bootstrap,name),join(tools,name));
    // The bootstrap contains exactly one JS tool, no native dependencies. Its lifecycle
    // scripts are not needed. The actual DSH workspace install below DOES run its reviewed hooks.
    const npmArgs = [...registryNodeArgs(),await getNpmCli(),'ci','--omit=dev','--no-audit','--no-fund','--ignore-scripts'];
    const offline = process.env.PAIR_WEB_OFFLINE === '1';
    if (offline) npmArgs.push('--offline');
    console.log('[PAIR Web] Preparing pinned pnpm '+upstreamLock.pnpm+'…');
    await run(process.execPath,npmArgs,{cwd:tools,env,description:'Install integrity-pinned pnpm build tool'});
    const pnpm = join(tools,'node_modules','pnpm','bin','pnpm.cjs');
    if (await run(process.execPath,[pnpm,'--version'],{cwd:upstream,env,capture:true}) !== upstreamLock.pnpm) throw new Error('Unexpected pnpm version.');
    const args = [...registryNodeArgs(),pnpm];
    if (process.env.PAIR_WEB_PNPM_STORE) args.push('--store-dir',resolve(process.env.PAIR_WEB_PNPM_STORE));
    args.push('install','--frozen-lockfile');
    if (offline) args.push('--offline');
    console.log('[PAIR Web] Installing DSH dependencies with the frozen lock…');
    await run(process.execPath,args,{cwd:upstream,env,description:'DSH workspace frozen install'});
  } finally {
    // Only this invocation's mkdtemp path. Never delete upstream sources, parent directories or profiles.
    await rm(tools,{recursive:true,force:true});
  }
  await verifyUpstreamInputs(upstream);
  return upstream;
}

/** Refresh the exact canonical local source-owner edges using the same
 * integrity-pinned pnpm and complete frozen workspace. No registry version or
 * dependency-policy overrides; existing dependencies remain in the store. */
export async function refreshCanonicalNativeWorkspace({root,upstream}) {
  assertNode();upstream=checkedPath(root,upstream);
  await verifyCanonicalWorkspaceLock({upstream,linked:false});
  const pnpm=join(upstream,'node_modules','pnpm','bin','pnpm.cjs'),env=buildEnv();
  if(await run(process.execPath,[pnpm,'--version'],{cwd:upstream,env,capture:true})!==upstreamLock.pnpm)throw new Error('Unexpected pnpm version.');
  const args=[...registryNodeArgs(),pnpm];
  if(process.env.PAIR_WEB_PNPM_STORE)args.push('--store-dir',resolve(process.env.PAIR_WEB_PNPM_STORE));
  args.push('install','--frozen-lockfile');
  if(process.env.PAIR_WEB_OFFLINE==='1')args.push('--offline');
  await run(process.execPath,args,{cwd:upstream,env,description:'Canonical native workspace frozen install'});
  return verifyCanonicalWorkspaceLock({upstream});
}

/** After PAIR source patches are applied, build the native host and Web workspace from source. */
export async function buildUpstream({root, upstream,canonicalSourceOnly=false}) {
  assertNode();
  upstream = checkedPath(root,upstream);
  await verifyUpstreamInputs(upstream,{canonicalSourceOnly});
  const pnpm = join(upstream,'node_modules','pnpm','bin','pnpm.cjs');
  if (!await exists(pnpm)) throw new Error('Missing pinned workspace pnpm; complete prepareUpstream before building.');
  const env = buildEnv();
  console.log('[PAIR Web] Compiling the native Cordis host and Web assets…');
  await run(process.execPath,[pnpm,'run','build:artifacts','--serial','--stage-dsh-docs'],{
    cwd:upstream,env,description:'DSH native/Web artifact build'});
  for (const name of ['apps/cli/lib/bin.js','apps/web/dist/index.html','packages/bundle/web-app/lib/index.js']) {
    if (!await exists(join(upstream,name))) throw new Error('Upstream build reported success but required file is missing: ' + name);
  }
  return upstream;
}
