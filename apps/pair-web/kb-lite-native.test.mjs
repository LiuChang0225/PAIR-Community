import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,rm,writeFile,realpath} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {stageKcLiteNativePlugin,verifyKcLiteNativeStage,KC_REVISION,KB_LITE_NAME} from './kb-lite-native.mjs'
const root=fileURLToPath(new URL('../../',import.meta.url))
test('official native Lite source stage carries exact complete KC vendor and no generated data',{timeout:30000},async()=>{
 const dir=await mkdtemp(join(await realpath(process.env.PAIR_TEST_SCRATCH||tmpdir()),'pair-kc-stage-'))
 try{
  const stage=join(dir,'plugin')
  const receipt=await stageKcLiteNativePlugin({root,upstream:dir,outDir:stage,expose:false})
  assert.equal(receipt.component,KB_LITE_NAME)
  assert.equal(receipt.revision,KC_REVISION)
  assert.ok(receipt.files>165)
  const pkg=JSON.parse(await readFile(join(stage,'package.json'),'utf8'))
  assert.equal(pkg.exports['.'],'./host/pair-native-plugin.mjs')
  assert.equal(pkg.repository.directory,'plugins/kb-lite')
  // Native profile observation and the Windows connector transport remain
  // private staged sources, not public exports or activation capabilities.
  // Preserve exact source bytes and the complete original 165-member roster.
  const privateSources=['host/windows-profile-storage.mjs','docs/interfaces/windows-profile-storage.md',
   'host/win-external-connector.mjs','runtime/win_external_stdio.py','runtime/win_external_pipe.py',
   'host/profile-library-registry.mjs','host/managed-library-workspace.mjs']
  assert.equal(receipt.files,[...new Set(['package.json',...pkg.files])].filter(x=>!x.startsWith('vendor/knowledge-compiler')).length+165)
  for(const rel of privateSources){
    assert.ok(pkg.files.includes(rel))
    assert.ok(!Object.values(pkg.exports).includes('./'+rel))
    assert.deepEqual(await readFile(join(stage,rel)),await readFile(join(root,'plugins/kb-lite',rel)))
  }
  assert.equal((await readFile(join(receipt.upstreamRoot,'LICENSE'))).toString(),(await readFile(join(root,'plugins/kb-lite/vendor/knowledge-compiler/LICENSE'))).toString())
  assert.equal((await readFile(join(receipt.upstreamRoot,'skills/vault-correct/SKILL.md'))).toString(),(await readFile(join(root,'plugins/kb-lite/vendor/knowledge-compiler/skills/vault-correct/SKILL.md'))).toString())
  assert.deepEqual(await verifyKcLiteNativeStage({sourceRoot:join(root,'plugins/kb-lite'),stagedRoot:stage}),receipt)
  // Resolve the actual staged ESM graph, not the repository implementation.
  // A newly imported but unlisted local module must break this smoke test.
  const stagedModule=await import(pathToFileURL(join(stage,pkg.exports['.'])).href)
  assert.equal(typeof stagedModule.apply,'function')
  const missing=join(stage,'host/managed-library-workspace.mjs'),original=await readFile(missing)
  await rm(missing);await assert.rejects(verifyKcLiteNativeStage({sourceRoot:join(root,'plugins/kb-lite'),stagedRoot:stage}),/unexpected or missing/)
  await writeFile(missing,original)
  assert.deepEqual(await verifyKcLiteNativeStage({sourceRoot:join(root,'plugins/kb-lite'),stagedRoot:stage}),receipt)
  await mkdir(join(stage,'runtime/__pycache__'))
  await writeFile(join(stage,'runtime/__pycache__/synthetic.pyc'),'do not ship')
  await assert.rejects(verifyKcLiteNativeStage({sourceRoot:join(root,'plugins/kb-lite'),stagedRoot:stage}),/unexpected or missing/)
 }finally{await rm(dir,{recursive:true,force:true})}
})
