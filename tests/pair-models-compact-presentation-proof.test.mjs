import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {mkdtemp,mkdir,readFile,writeFile,rm,realpath} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {applyLockedPatch} from '../apps/pair-web/composition.mjs'
const root=await realpath(fileURLToPath(new URL('../',import.meta.url)))
const patch=join(root,'patches/dsh/onboarding-visible-owner.patch')
const lock=JSON.parse(await readFile(join(root,'patches/dsh/onboarding-visible-owner.lock.json')))
const ts='packages/client/ui-settings-general/src/client/SettingsRoot.tsx', css='packages/client/ui-settings-general/src/client/SettingsRoot.module.css'
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
test('compact Models and visible onboarding use a single idempotent native Settings owner',async t=>{
 const stage=await mkdtemp(join(await realpath(tmpdir()),'pair-settings-owner-'));t.after(()=>rm(stage,{recursive:true,force:true}))
 for(const [rel,[before]] of Object.entries(lock)){const bytes=await readFile(join(root,'vendor/dsh',rel));assert.equal(digest(bytes),before,rel);await mkdir(dirname(join(stage,rel)),{recursive:true});await writeFile(join(stage,rel),bytes)}
 await applyLockedPatch(stage,patch,lock);await applyLockedPatch(stage,patch,lock)
 for(const [rel,[,after]] of Object.entries(lock))assert.equal(digest(await readFile(join(stage,rel))),after,rel)
 const body=await readFile(join(stage,ts),'utf8'),styles=await readFile(join(stage,css),'utf8')
 assert.equal(digest(body.replace(" data-settings-presentation={active === 'models' ? 'models-compact' : undefined}",'')),'6997ce6207213e7cbf33b8b7724870398175d5831027049d4a013a394f64190f','exact prior onboarding owner semantics')
 const added=styles.slice(styles.indexOf('/* Models is one compact'),styles.indexOf('/* Browsers below 768px'))
 assert.equal(digest(styles.replace(added,'')),lock[css][0],'stock non-Models and narrow layout retained')
 assert.match(added,/width: 640px;\s+height: min\(640px,/);assert.match(added,/'nav nav'\s+'options options'/);assert.match(added,/overflow-x: auto;/)
 const tampered=Buffer.concat([await readFile(join(stage,css)),Buffer.from('\n/* test-only tamper */\n')]);await writeFile(join(stage,css),tampered)
 await assert.rejects(applyLockedPatch(stage,patch,lock),/differs from its lock/);assert.equal(digest(await readFile(join(stage,css))),digest(tampered));assert.equal(digest(await readFile(join(stage,ts))),lock[ts][1])
})
