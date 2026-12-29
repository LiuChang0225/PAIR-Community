/** Resolve the generated workspace's exact approved pnpm, not a user's PATH. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstat,readFile,realpath} from 'node:fs/promises'
import {delimiter,dirname,isAbsolute,join,relative,resolve} from 'node:path'
import {upstreamLock} from './upstream.mjs'

// These are the exact independent official frozen-install bytes from the
// pnpm@11.28.5 package (both prior RC4 and RC1 verified registry/SRI inputs).
// Only the four executable entry files/manifest are checked during a normal
// developer source launch; the entire dependency admission remains frozen install.
export const ownedPnpmInputs=Object.freeze({
  'package.json':'2dd7bab34254562873ed6a748748f7259b727b143c2f8cca9966069cfdcae800',
  'bin/pnpm.cjs':'67b035e322203961795e8e34ca63a08c37a4386eda94107fb3d28f3246d882ad',
  'bin/pnpm.mjs':'ff3224d46b47fbb24a7e9fe15fededef7e00892d07d4e376b6762d4899906bfd',
  'dist/pnpm.mjs':'e3738fda08262f74611d7a1ffc11b3e87fa52b466c07eb73211d179ebcb98810',
})
const inside=(dir,file)=>{const p=relative(dir,file);return p!==''&&!isAbsolute(p)&&p!=='..'&&!p.startsWith('..'+(process.platform==='win32'?'\\':'/'))}
const physicalDirectory=async p=>{const dest=resolve(p);const st=await lstat(dest);assert(st.isDirectory()&&!st.isSymbolicLink()&&await realpath(dest)===dest,'Expected a physical prepared PAIR source build directory');return dest}
export async function ownedPackageManager({upstream,node=process.execPath,environment=process.env}){
  assert(isAbsolute(upstream)&&isAbsolute(node),'Expected absolute owned source launch paths')
  const root=await physicalDirectory(upstream),modules=await physicalDirectory(join(root,'node_modules'))
  const pkg=await realpath(join(modules,'pnpm'))
  assert(inside(modules,pkg),'Refusing a package manager outside the prepared dependency graph')
  await physicalDirectory(pkg)
  for(const [member,expected] of Object.entries(ownedPnpmInputs)){
    const file=join(pkg,member),info=await lstat(file)
    assert(info.isFile()&&!info.isSymbolicLink()&&await realpath(file)===file,'Nonphysical owned package manager member: '+member)
    assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),expected,'Pinned pnpm entry drift: '+member)
  }
  const manifest=JSON.parse(await readFile(join(pkg,'package.json'),'utf8'))
  assert.equal(manifest.name,'pnpm');assert.equal(manifest.version,upstreamLock.pnpm)
  // Use official launcher Node, not a shell/npm/Corepack/PATH lookup. The
  // application-owned environment affects only native package operations.
  const path=Object.entries(environment).find(([name])=>name.toUpperCase()==='PATH')?.[1]??''
  return {command:node,args:[join(pkg,'bin','pnpm.cjs')],env:{PATH:[dirname(node),path].filter(Boolean).join(delimiter)}}
}
