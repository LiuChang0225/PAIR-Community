import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { assertSelectedStandardProfileOwner } from '../apps/pair-web/standard-profile-authority.mjs'
function fixture(t) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-owner-fixture-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const profileDir=join(root,'profile'), name='@pair/kb-lite',version='0.1.0-rc.1'
  const pkgDir=join(profileDir,'node_modules','.pnpm','kb','node_modules','@pair','kb-lite')
  mkdirSync(join(pkgDir,'host'),{recursive:true})
  mkdirSync(join(profileDir,'node_modules','@pair'),{recursive:true});symlinkSync(pkgDir,join(profileDir,'node_modules','@pair','kb-lite'))
  const manifest={name,version,dsh:{bundle:{patch:'./cordis.patch.yml'}}}
  writeFileSync(join(pkgDir,'package.json'),JSON.stringify(manifest))
  writeFileSync(join(pkgDir,'cordis.patch.yml'),'[]\n')
  const entryPath=join(pkgDir,'host','index.mjs');writeFileSync(entryPath,'export {}\n')
  const entry={name,version,packageDir:pkgDir,scope:'profile'}
  const binding={name,bundleDir:pkgDir}
  const resolution={profileDir,entries:[],bundlePlugins:[],localPackageNames:[name]}
  const selected={name,version,dir:pkgDir,manifest}
  const pluginPackages={resolution,packageOf:()=>selected}
  const profileContext={dir:profileDir,startedBundles:[name]}
  const input={pluginPackages,profileContext,name,expectedVersion:version,entryUrl:pathToFileURL(entryPath).href,relativeEntry:'host/index.mjs'}
  return {root,pkgDir,entryPath,entry,binding,resolution,selected,input,profileContext}
}
test('matching actual package directory/binding/module metadata is necessary ownership evidence',t=>{
  const f=fixture(t),owner=assertSelectedStandardProfileOwner(f.input)
  assert.equal(owner.packageDir,f.pkgDir);assert.equal(owner.scope,'profile');assert.ok(Object.isFrozen(owner))
})
test('installation-first alias and duplicate mapping are refused',t=>{
  const f=fixture(t);f.entry.scope='installation';f.resolution.entries.push(f.entry)
  assert.throws(()=>assertSelectedStandardProfileOwner(f.input),/installation alias/)
  f.entry.scope='profile';f.resolution.entries.push({...f.entry})
  assert.throws(()=>assertSelectedStandardProfileOwner(f.input),/installation alias/)
})
test('disabled bundle, stale selection, and different executing entry refused',t=>{
  const f=fixture(t);f.profileContext.startedBundles=[]
  assert.throws(()=>assertSelectedStandardProfileOwner(f.input),/not a started bundle/)
  f.profileContext.startedBundles=[f.input.name];f.selected.version='0.0.9'
  assert.throws(()=>assertSelectedStandardProfileOwner(f.input),/different owner/)
  f.selected.version=f.input.expectedVersion
  f.input.entryUrl=pathToFileURL(join(f.pkgDir,'package.json')).href
  assert.throws(()=>assertSelectedStandardProfileOwner(f.input),/executing module differs/)
})
test('profile link reaching external module is not private stored owner',t=>{
  const f=fixture(t);const outside=join(f.root,'outside')
  mkdirSync(outside);rmSync(join(f.profileContext.dir,'node_modules','@pair','kb-lite'));symlinkSync(outside,join(f.profileContext.dir,'node_modules','@pair','kb-lite'))
  assert.throws(()=>assertSelectedStandardProfileOwner(f.input),/outside the profile/)
})
test('symlink inside package entry refused',t=>{
  const f=fixture(t);const outside=join(f.root,'outside.mjs')
  writeFileSync(outside,'export {}');rmSync(f.entryPath);symlinkSync(outside,f.entryPath)
  assert.throws(()=>assertSelectedStandardProfileOwner(f.input),/ordinary physical file/)
})
