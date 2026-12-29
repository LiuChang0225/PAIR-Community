import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {join,dirname,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {WHEELS_PIN,standardPrivateRoot,createStandardToolboxRuntime} from '../host/standard-runtime.mjs'
const root=fileURLToPath(new URL('..',import.meta.url)),sums=x=>createHash('sha256').update(x).digest('hex'),run=promisify(execFile)
test('standard Cordis dependency bundles only versioned, licensed document wheel members; no interpreter',async()=>{
 const base=join(root,'vendor/standard-runtime'),lockBytes=await fs.readFile(join(base,'manifest.json'))
 assert.equal(sums(lockBytes),WHEELS_PIN);const lock=JSON.parse(lockBytes)
 assert.equal(Object.keys(lock.files).length,88)
 const licenses=Object.keys(lock.files).filter(p=>p.endsWith('/licenses/LICENSE'));assert.equal(licenses.length,2)
 assert.ok(Object.keys(lock.files).every(p=>!/(^|\/)(bin\/python|python\d+\.dll|python\.exe)$/i.test(p)))
 for(const [p,{size,sha256}] of Object.entries(lock.files)){const b=await fs.readFile(join(base,p));assert.equal(b.length,size);assert.equal(sums(b),sha256)}
 assert.equal(JSON.parse(await fs.readFile(join(root,'package.json'))).dsh.bundle.patch,'./cordis.patch.yml')
 assert.match(await fs.readFile(join(root,'cordis.patch.yml'),'utf8'),/name: '@pair\/document-processing'\s+config:\s+standardBundle: true/)
})
test('PAIR macOS qualified donor retains same physical host executable and gives independent versioned document tools',{skip:!process.env.PAIR_TEST_NATIVE_DOC_ANCHOR,timeout:80000},async t=>{
 const profile={installAnchor:process.env.PAIR_TEST_NATIVE_DOC_ANCHOR,home:await fs.realpath(await fs.mkdtemp(join(tmpdir(),'standard-toolbox-owner-')))}
 t.after(()=>fs.rm(profile.home,{recursive:true,force:true}))
 const req=createRequire(profile.installAnchor),{resolvePrimaryRuntime}=await import(pathToFileURL(req.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')).href)
 const r=await createStandardToolboxRuntime({profile,privateRoot:await standardPrivateRoot(profile),resolvePrimaryRuntime});t.after(()=>r.dispose())
 const v=await r.resolveVerified(),physical=await fs.realpath(v.pythonPath)
 assert.ok((await fs.lstat(v.pythonPath)).isSymbolicLink());assert.equal((await fs.stat(v.pythonPath)).ino,(await fs.stat(physical)).ino)
 assert.match(physical,/\/native\/document-processing\/dependencies\/python\/bin\/python3\.13$/)
 assert.equal(v.workspaceDependencies.pythonDistributions.pypdf,'7.2.0');assert.equal(v.workspaceDependencies.pythonDistributions.PyYAML,'6.0.3')
 const {stdout}=await run(v.pythonPath,['-I','-B','-c','import yaml,pypdf,io;d=pypdf.PdfWriter();d.add_blank_page(70,90);s=io.BytesIO();d.write(s);s.seek(0);assert len(pypdf.PdfReader(s).pages)==1;assert yaml.safe_load("p: true")=={"p": True};print("ok")']);assert.equal(stdout.trim(),'ok')
 // Normal document Skills are not required to know a magic -B switch. Run
 // twice without it, then reverify every pinned byte and the exact file roster.
 for(let i=0;i<2;i++){
  const {stdout}=await run(v.pythonPath,['-I','-c','import pypdf,yaml,sys;assert sys.dont_write_bytecode;print(pypdf.__version__)']);assert.equal(stdout.trim(),'7.2.0')
  assert.equal((await r.resolveVerified()).manifestSha256,v.manifestSha256)
 }
 // Reject a locally changed private scratch roster; do not publish readiness.
 const unexpected=join(v.workspaceDependencies.pythonPackages,'unexpected.txt');await fs.writeFile(unexpected,'no execution');await assert.rejects(r.resolveVerified());await fs.unlink(unexpected)
 assert.equal((await r.resolveVerified()).manifestSha256,v.manifestSha256);await r.dispose();await assert.rejects(fs.lstat(v.root));assert.ok((await fs.stat(physical)).isFile())
})
