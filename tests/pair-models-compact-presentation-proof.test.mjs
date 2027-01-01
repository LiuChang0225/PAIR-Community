import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {applyLockedPatch} from '../apps/pair-web/composition.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const previous='onboarding-visible-owner', proof='models-compact-presentation-proof'
const patches=join(root,'patches/dsh')
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const lock=async name=>JSON.parse(await readFile(join(patches,name+'.lock.json'),'utf8'))
const patch=async (dir,name,entries)=>applyLockedPatch(dir,join(patches,name+'.patch'),entries)

test('Models geometry proof is an isolated exact post-onboarding Settings-owner overlay',async t=>{
  // Only the twelve tiny involved source files; never read or modify a user
  // profile or a prepared runtime. The prior overlay remains byte-exact.
  const dir=await mkdtemp(join(tmpdir(),'pair-models-compact-proof-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const prior=await lock(previous),next=await lock(proof)
  const ts='packages/client/ui-settings-general/src/client/SettingsRoot.tsx'
  const css='packages/client/ui-settings-general/src/client/SettingsRoot.module.css'
  assert.deepEqual(Object.keys(next).sort(),[css,ts].sort())
  assert.equal(next[ts][0],prior[ts][1])
  const paths=new Set([...Object.keys(prior),...Object.keys(next)])
  for(const rel of paths) {
    const data=await readFile(join(root,'vendor/dsh',rel)),dst=join(dir,rel)
    assert.equal(digest(data), (prior[rel]??next[rel])[0],rel)
    await mkdir(dirname(dst),{recursive:true})
    await writeFile(dst,data,{flag:'wx'})
  }
  const read=rel=>readFile(join(dir,rel))
  const observe=async rel=>digest(await read(rel))
  await patch(dir,previous,prior)
  for(const [rel,[before]] of Object.entries(next))assert.equal(await observe(rel),before)
  const beforeTs=(await read(ts)).toString(),beforeCss=(await read(css)).toString()
  const originalOnboarding=new Map(await Promise.all(Object.keys(prior).map(async p=>[p,await observe(p)])))
  await patch(dir,proof,next)
  await patch(dir,proof,next)
  const afterTs=(await read(ts)).toString(),afterCss=(await read(css)).toString()
  const marker=" data-settings-presentation={active === 'models' ? 'models-compact' : undefined}"
  assert.equal(afterTs.replace(marker,''),beforeTs,'only visible registered section marker changes')
  assert.match(afterCss,/@media \(min-width: 768px\) \{\s+\.panel\[data-shortcut-modal='settings'\]\[data-settings-presentation='models-compact'\]/)
  const added=afterCss.slice(afterCss.indexOf('/* Models is one compact'),afterCss.indexOf('/* Browsers below 768px'))
  assert.equal(afterCss.replace(added,''),beforeCss,'retain all original non-Models and narrow rules')
  assert.match(added,/width: 640px;\s+height: min\(640px,/)
  assert.match(added,/'nav nav'\s+'options options'/)
  assert.match(added,/overflow-x: auto;/)
  for(const [rel,h] of originalOnboarding)if(rel!==ts)assert.equal(await observe(rel),h,'onboarding owner unchanged '+rel)
  // The earlier source lock must refuse the final third state: the proof
  // cannot silently be inserted into production composition. A unified owner
  // source lock migration is deliberately a later separately reviewed task.
  await assert.rejects(patch(dir,previous,prior),/differs from its lock/)
  for(const [rel,[,after]] of Object.entries(next))assert.equal(await observe(rel),after)
  const changed=Buffer.concat([await read(css),Buffer.from('\n/* test-only tamper */\n')])
  await writeFile(join(dir,css),changed)
  await assert.rejects(patch(dir,proof,next),/differs from its lock/)
  assert.equal(await observe(css),digest(changed),'refusal must not overwrite tampered input')
  assert.equal(await observe(ts),next[ts][1])
})
