import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

const root=fileURLToPath(new URL('..',import.meta.url))
const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))

test('native plugin pack is an explicit source-only file allowlist even with generated artifacts present',{timeout:30000},()=>{
  const scratch=process.env.PAIR_TEST_SCRATCH||tmpdir()
  mkdirSync(scratch,{recursive:true})
  const work=mkdtempSync(join(scratch,'native-pack-source-'))
  try{
    // Reproduce developer-tree npm behavior without touching actual source or caches.
    for(const file of ['package.json','README.md','NOTICE','cordis.patch.yml','vendor','host','client','core','runtime','docs','scripts','skills','.gitignore']){
      cpSync(join(root,file),join(work,file),{recursive:true})
    }
    const generated=['runtime/__pycache__/read_adapter.cpython-313.pyc','runtime/.cache/tmp.json','runtime/local-secret-example.txt','client/.cache/tmp.js','core/build/unused.mjs','docs/interfaces/generated.tmp','skills/pair-kb-lite/__pycache__/helper.pyc']
    for(const file of generated){mkdirSync(dirname(join(work,file)),{recursive:true});writeFileSync(join(work,file),'synthetic generated file; not product source')}
    const npm=process.platform==='win32'?'npm.cmd':'npm'
    const result=spawnSync(npm,['pack','--dry-run','--json','--ignore-scripts','--offline','--cache',join(work,'.npm-cache')],{cwd:work,encoding:'utf8',timeout:25000,shell:process.platform==='win32'})
    assert.equal(result.status,0,result.stderr||result.error?.message)
    const actual=JSON.parse(result.stdout)[0].files.map(x=>x.path).sort()
    for(const file of generated)assert.ok(!actual.includes(file),file+' unexpectedly in native package')
    assert.deepEqual(actual,[...new Set(['package.json',...pkg.files])].filter(p=>p!=='vendor/knowledge-compiler/.gitignore').sort(),'npm-packlist intentionally omits KC .gitignore; the release packer must preserve it');
    for(const file of ['host/win-external-connector.mjs','runtime/win_external_stdio.py','runtime/win_external_pipe.py']){
      assert.ok(actual.includes(file),'Private Windows connector source missing from staged roster')
      assert.ok(!Object.values(pkg.exports).includes('./'+file),'Private Windows connector must not be a public package export')
    }
  }finally{rmSync(work,{recursive:true,force:true})}
})
