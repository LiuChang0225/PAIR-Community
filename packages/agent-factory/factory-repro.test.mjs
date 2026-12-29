/** Real pinned-bundler regression; no installed PAIR, credentials, or runtime launch. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const here = await realpath(fileURLToPath(new URL('.', import.meta.url)))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const json = async path => JSON.parse(await readFile(path, 'utf8'))
const reviewed = [
  ['base', undefined, (await json(join(here, 'factory-inputs.lock.json'))).expectedFactorySha256],
  ['Mac release variant', 'mac-web-20261215',
    (await json(join(here, 'variants', 'darwin', 'factory-variant.lock.json'))).expectedFactorySha256],
]

test('both RC1 factory variants reproduce their pinned Pi 1.12 digest even with an unrelated parent tsconfig', async t => {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'pair-factory-repro-'))
  t.after(() => rm(root, { recursive:true, force:true }))
  const compiler = await realpath(process.env.PAIR_FACTORY_TEST_ESBUILD ?? join(here, 'build-deps', 'esbuild'))
  const pi = await realpath(process.env.PAIR_FACTORY_TEST_PI ?? join(here, 'build-deps', 'pi'))
  const roots = {}
  for (const [key, name] of [['clean','ordinary temp'], ['legacy','legacy config parent']]) {
    const parent = join(root,name)
    roots[key] = join(parent,'temp with space')
    await mkdir(roots[key],{recursive:true})
    // The clean case deliberately masks any config outside this disposable test.
    await writeFile(join(parent,'tsconfig.json'),JSON.stringify(key==='legacy'
      ? { compilerOptions:{target:'es2017', useDefineForClassFields:false} }
      : { compilerOptions:{} }))
  }

  for (const [label, variant, expected] of reviewed) {
    await t.test(label, async () => {
      const outputs = []
      for (const [key, temp] of Object.entries(roots)) {
        const out = join(root, key+'-'+(variant ?? 'base'))
        const env = { ...process.env, TMPDIR:temp, TEMP:temp, TMP:temp }
        const result = spawnSync(process.execPath,[
          join(here,'build-factory.mjs'), '--compiler-dir',compiler,'--pi-dir',pi,
          '--out',out,...(variant?['--variant',variant]:[]),
        ],{cwd:temp,env,encoding:'utf8',windowsHide:true})
        if(result.error) throw result.error
        assert.equal(result.status,0,result.stderr)
        const bytes = await readFile(join(out,'index.mjs'))
        assert.equal(digest(bytes),expected)
        const receipt = await json(join(out,'factory-build.verified.json'))
        assert.equal(receipt.factorySha256,expected)
        assert.equal(receipt.esbuild,'0.25.12')
        assert.equal(receipt.bundledPiSources,6)
        assert.equal(receipt.piAgentCore,'1.12.0')
        assert.equal(receipt.piAiExternal,'1.12.0')
        assert.equal(receipt.piSchema,'1.12.0')
        assert.equal(receipt.piTelemetry,'1.12.0')
        assert.equal(receipt.piAgentCoreSource,'145f6b3a1f9239e82e587ad60a17290227ae1b55')
        assert.equal(receipt.hostAbi.dshCommit,'a27af8b2726eccfcbdbffc1c79b5100248bb81bc')
        assert.deepEqual(receipt.hostAbi.versions,{cordis:'4.3.0',schemastery:'3.21.0'})
        assert.equal(receipt.launched,false)
        outputs.push(bytes)
      }
      assert.deepEqual(outputs[0],outputs[1])
    })
  }
})
