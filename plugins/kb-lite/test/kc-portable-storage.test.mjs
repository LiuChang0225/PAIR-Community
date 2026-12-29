import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { atomicWrite, syncDir } from '../core/common.mjs'

test('CURRENT publication: replacement is visible on reopen; report parent flush separately', async t => {
  const root = await mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT ?? tmpdir(), '提交 reopen '))
  t.after(() => rm(root, { recursive: true, force: true }))
  const parentFlushed = await syncDir(root)
  // The candidate does not have a qualified Windows parent flush. Even successful POSIX
  // fsync is not a claim this test interrupted device power.
  assert.equal(parentFlushed, process.platform !== 'win32')
  for (const manifestId of ['before', 'after']) {
    const bytes = Buffer.from(JSON.stringify({ manifestId }) + '\n')
    const receipt = await atomicWrite(join(root, 'CURRENT'), bytes)
    assert.equal(receipt.committed, true)
    assert.deepEqual(await readFile(join(root, 'CURRENT')), bytes)
    assert.deepEqual(receipt.warnings, parentFlushed ? [] : ['COMMIT_DURABILITY_UNCONFIRMED'])
  }
  assert.deepEqual(await readdir(root), ['CURRENT'])
})

test('original KC process maps Windows scratch, profile, and Git config inside the private job', async () => {
  // Path construction only; this test is not a Windows process run or a qualification.
  const { originalJobEnvironment } = await import('../runtime/kc-original-runner.mjs')
  const cwd = String.raw`D:\PAIR 试验\任务`
  const vault = String.raw`D:\PAIR 试验\库`
  const systemRoot = String.raw`C:\Windows`
  const env = originalJobEnvironment({tmp:cwd,vault}, 'win32', {SystemRoot:systemRoot, USERPROFILE:'personal', PATH:'global', SHARED_SECRET:'private'})
  assert.equal(env.SystemRoot,systemRoot)
  for(const k of ['HOME','USERPROFILE'])assert.equal(env[k],cwd)
  for(const k of ['TMP','TEMP','TMPDIR'])assert.equal(env[k],cwd+'\\tmp')
  assert.equal(env.LOCALAPPDATA,cwd+'\\data')
  assert.equal(env.APPDATA,cwd+'\\config')
  assert.equal(env.GIT_CONFIG_GLOBAL,cwd+'\\empty.gitconfig')
  assert.equal(env.KC_VAULT_PATH,vault)
  assert.equal(env.OKF_PATTERNS_PATH,cwd+'\\empty-shared')
  assert.equal(env.PATH,undefined)
  assert.equal(env.SHARED_SECRET,undefined)
})

test('the complete original source and its executable-mode provenance match the pinned upstream Git tree', async () => {
  const {execFileSync}=await import('node:child_process')
  const {fileURLToPath}=await import('node:url')
  const {createHash}=await import('node:crypto')
  const root=fileURLToPath(new URL('../../../',import.meta.url))
  const src='plugins/kb-lite/vendor/knowledge-compiler'
  const tree='97027392376cfc639fc09b6a0ef3d6e7b0e77d05'
  // Verified independently from the GitHub Git commit API for the locked release.
  assert.equal(execFileSync('git',['rev-parse','HEAD:'+src],{cwd:root,encoding:'utf8'}).trim(),tree)
  const lockBytes=await readFile(new URL('../runtime/kc-original-source-lock.json',import.meta.url))
  const lock=JSON.parse(lockBytes)
  const {inspectOriginalKc}=await import('../runtime/kc-original-runner.mjs')
  const actual=await inspectOriginalKc()
  assert.deepEqual(actual.sourceProvenance,{
    kind:'git-tree-and-physical-bytes/v1',upstreamCommit:'d79386923d6ada7de9c1deb3a5ae93e5a688bd59',
    upstreamTree:tree,sourceLockSha256:'ea3dcc0314a4ac96717b54008452b72d5dd78b394b9fa6656f5aa82cb006875a',
    rosterSha256:'80478ba7fe165d85a38f4a08d463049f1bd3e9da5e673f13a38c82b369cf5910',fileCount:165
  })
  assert.equal(lock.commit,'d79386923d6ada7de9c1deb3a5ae93e5a688bd59')
  const records=execFileSync('git',['ls-tree','-rz',tree],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean)
  assert.equal(records.length,165)
  assert.equal(Object.keys(lock.files).length,records.length)
  for(const item of records){
    const [header,file]=item.split('\t')
    const [mode,type,blobOid]=header.split(' ')
    const record=lock.files[file]
    const bytes=await readFile(join(root,src,file))
    assert.equal(type,'blob',file)
    assert.equal(record.type,'file',file)
    assert.equal(record.mode,mode,file)
    assert.equal(record.bytes,bytes.length,file)
    assert.equal(record.sha256,createHash('sha256').update(bytes).digest('hex'),file)
    assert.equal(blobOid,createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),file)
  }
})

test('original KC returns a non-ASCII note unchanged through a private job, not the user profile', {skip:!process.env.PAIR_KC_PYTHON && 'requires the qualified shared runtime'}, async t => {
  const {runOriginalKc}=await import('../runtime/kc-original-runner.mjs')
  const {mkdir,writeFile}=await import('node:fs/promises')
  const base=await mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT ?? tmpdir(),'本地 资料 '))
  t.after(()=>rm(base,{recursive:true,force:true}))
  const vault=join(base,'测试 知识库')
  await mkdir(vault,{mode:0o700})
  const run=(command,options,grant={})=>runOriginalKc({stageRoot:vault,pythonPath:process.env.PAIR_KC_PYTHON,command,options,grant})
  assert.equal((await run('vault-init',{},{writeStage:true})).exitCode,0)
  const rel='wiki/concepts/增量 样件.md',source='---\ntitle: 增量样件\ntype: concept\nsources: [raw/资料.md]\n---\n\n# 热处理\n\n试件标记：Ω‑B 中文。\n'
  await writeFile(join(vault,rel),source)
  const r=await run('mcp',{method:'tools/call',params:{name:'kc_read_note',arguments:{path:rel}}})
  assert.equal(r.exitCode,0,r.stderr)
  assert.equal(r.data.result.isError ?? false,false)
  assert.ok(r.data.result.content.some(x=>x.type==='text' && x.text.includes('试件标记：Ω‑B 中文。')))
  assert.deepEqual(await readdir(base),['测试 知识库'])
})
