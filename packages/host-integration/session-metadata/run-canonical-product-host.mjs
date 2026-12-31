/** Native core source qualification only: literal product source rows/manifests
 * and actual existing native packages. Never copy a full application/profile. */
import assert from 'node:assert/strict'
import {mkdir,writeFile,copyFile,realpath,lstat} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {canonicalProductHostPlan,stageCanonicalProductHost} from '../../../apps/pair-web/canonical-product-host.mjs'
import {linkDir} from '../../../apps/pair-web/composition.mjs'
const source=fileURLToPath(new URL('../../../',import.meta.url))
const [work,donor,compiler,pi,nativeModules]=process.argv.slice(2)
assert.equal(process.platform,'darwin')
assert.equal(process.versions.node,'24.22.3')
for(const path of [work,donor,compiler,pi,nativeModules])assert.equal(await realpath(path),path)
const upstream=join(work,'upstream')
for(const path of ['apps/cli/src','apps/cli/lib','packages/bundle/base','packages/bundle/sdk-minimal','node_modules','test'])await mkdir(join(upstream,path),{recursive:true})
for(const file of ['pnpm-workspace.yaml','apps/cli/src/args.ts','apps/cli/lib/bin.js']){
 assert((await lstat(join(donor,file))).isFile());await copyFile(join(donor,file),join(upstream,file))
}
for(const name of ['@deepseek-ai','zod'])await linkDir(join(nativeModules,name),join(upstream,'node_modules',name))
await linkDir(join(pi,'node_modules/@earendil-works'),join(upstream,'node_modules/@earendil-works'))
const plan=await canonicalProductHostPlan()
for(const [dir,patch,pkg] of [['packages/bundle/base',plan.priorBasePatch,plan.priorBaseSource],['packages/bundle/sdk-minimal',plan.priorSdkPatch,plan.priorSdkSource]]){
 await writeFile(join(upstream,dir,'cordis.patch.yml'),patch,{flag:'wx'})
 await writeFile(join(upstream,dir,'package.json'),JSON.stringify(pkg),{flag:'wx'})
}
await writeFile(join(upstream,'apps/cli/package.json'),JSON.stringify(plan.priorProductSource),{flag:'wx'})
const receipt=await stageCanonicalProductHost({upstream,work,compiler,pi})
console.log(JSON.stringify(receipt))
for(const [from,to] of [
 ['packages/host-integration/session-metadata/product-host.test.mjs','product-host.test.mjs'],
 ['vendor/dsh/packages/core/agent-loop/tests/mock-adapter.ts','mock-adapter.ts'],
 ['plugins/copilot-kernel-runtime/index.mjs','optional-runtime-source.mjs'],
])await copyFile(join(source,from),join(upstream,'test',to))
const fixtures=join(work,'fixtures');await mkdir(fixtures,{mode:0o700})
const run=spawnSync(process.execPath,['--experimental-transform-types','--test',join(upstream,'test/product-host.test.mjs')],{
 cwd:upstream,env:{PATH:process.env.PATH||'',PAIR_PRODUCT_HOST_TEST_ROOT:fixtures},stdio:'inherit'
})
if(run.error)throw run.error
assert.equal(run.status,0)
