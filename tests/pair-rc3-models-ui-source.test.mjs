import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, realpath, cp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {prepareRc3ModelsUI,rc3ModelUIHashes} from '../packages/host-integration/prepare-rc3-models-ui.mjs'
const donor=process.env.PAIR_RC3_MODELS_RC2_SOURCE
const rel='packages/client/ui-settings-models/src/client'
async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-rc3-ui-')))
 t.after(()=>rm(root,{recursive:true,force:true}))
 await mkdir(join(root,'packages/client/ui-settings-models/src'),{recursive:true})
 await mkdir(join(root,'apps/cli/src'),{recursive:true})
 await cp(join(donor,rel),join(root,rel),{recursive:true})
 await cp(join(donor,'pnpm-workspace.yaml'),join(root,'pnpm-workspace.yaml'))
 await cp(join(donor,'apps/cli/src/args.ts'),join(root,'apps/cli/src/args.ts'))
 execFileSync('git',['init','--quiet'],{cwd:root})
 execFileSync('git',['config','--local','core.autocrlf','true'],{cwd:root})
 return root
}
test('canonical Models UI locked roster includes shared wire and original native controls',()=>{
 assert.equal(Object.keys(rc3ModelUIHashes).length,16)
 for(const name of ['ProviderEditor.tsx','ModelsSection.tsx','operations.ts','AzureSetupControl.tsx','azure-setup-wire.mjs','provider-account-wire.d.mts','ModelsSection.module.css']){
  assert.match(rc3ModelUIHashes[name],/^[a-f0-9]{64}$/)
 }
})
test('actual RC2 composed source: check-only, V4+shared Azure source apply, exact repeated hashes',{skip:!donor},async t=>{
 const root=await fixture(t)
 assert.equal(prepareRc3ModelsUI({upstream:root,check:true}).phase,'rc2')
 const done=prepareRc3ModelsUI({upstream:root})
 assert.equal(done.changed,true)
 assert.deepEqual(done.files,rc3ModelUIHashes)
 assert.equal(prepareRc3ModelsUI({upstream:root}).changed,false)
})
test('reject altered source and protected runtime marker, with no changes to existing or missing members',{skip:!donor},async t=>{
 const root=await fixture(t),path=join(root,rel,'ModelsSection.tsx'),before=await readFile(path)
 const altered=Buffer.concat([before,Buffer.from('\n// unknown candidate\n')])
 await writeFile(path,altered)
 assert.throws(()=>prepareRc3ModelsUI({upstream:root}),/Unknown or mixed/)
 assert.deepEqual(await readFile(path),altered)
 await writeFile(path,before)
 await writeFile(join(root,'pair-runtime-prototype.json'),'{}')
 assert.throws(()=>prepareRc3ModelsUI({upstream:root}),/sealed runtime/)
 assert.deepEqual(await readFile(path),before)
})
