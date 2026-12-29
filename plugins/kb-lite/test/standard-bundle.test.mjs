import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,cp,mkdir,link,realpath,stat,writeFile,lstat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {supportsKc147,standardStatusRoute} from '../host/standard-plugin.mjs'
const p=Object.freeze({PyYAML:'6.0.3',pypdf:'7.2.0','python-docx':'1.2.0','python-pptx':'1.0.2',openpyxl:'3.1.5'})
const ok=(deps={},other={})=>supportsKc147({pythonPath:process.execPath,pythonVersion:'3.13.2',manifestSha256:'a'.repeat(64),...other,workspaceDependencies:{pythonDistributions:{...p,...deps}}})
test('versioned shared-toolbox contract honors KC 1.4.7 upstream core and extract extras',()=>{
  assert.ok(ok());assert.equal(ok({PyYAML:undefined}),false);assert.equal(ok({pypdf:'6.21.4'}),false)
  assert.equal(ok({pypdf:'8.0.0'}),false);assert.equal(ok({pypdf:'7.1.99'}),false);assert.equal(ok({pypdf:'7.2.0rc1'}),false)
  assert.equal(ok({'python-pptx':'0.6.20'}),false);assert.ok(ok({'python-pptx':'0.6.21'}));assert.equal(ok({}, {pythonVersion:'3.9.20'}),false)
  const physical={...p,pyyaml:p.PyYAML};delete physical.PyYAML
 assert.equal(supportsKc147({pythonPath:process.execPath,pythonVersion:'3.14.11',manifestSha256:'a'.repeat(64),workspaceDependencies:{pythonDistributions:physical}}),true)
 assert.equal(ok({pyyaml:'5.4.1'}),false)
 assert.equal(ok({}, {manifestSha256:null}),false);assert.equal(ok({}, {pythonPath:'python'}),false)
})
test('standard dependency status admits only the real interactive owner on loopback and never mutates',()=>{
 const ctx={webServer:{getOrigin:()=>'http://127.0.0.1:58334'}}
 const route=standardStatusRoute(ctx,()=>({ready:false,reason:'KC_SHARED_DOCUMENT_TOOLBOX_REQUIRED'}))
 assert.equal(route.auth,'required'); const req={method:'GET',headers:{host:'127.0.0.1:58334'},url:route.path}
 const peer={principal:{kind:'owner'},interactions:'answer',ctx:{},signal:new AbortController().signal}
 function call(a,b){let status,body;route.handler(a,{writeHead:s=>status=s,end:x=>body=JSON.parse(x)},b);return {status,body}}
 assert.equal(call(req,peer).status,200);assert.equal(call({...req,method:'POST'},peer).status,405)
 assert.equal(call(req,{...peer,principal:{kind:'guest'}}).status,403)
 assert.equal(call({...req,headers:{host:'unrelated.invalid'}},peer).status,403)
 assert.equal(call(req,{...peer,signal:AbortSignal.abort()}).status,403)
})
test('shipping tgz is reproducible and contains the exact upstream Git roster, including dotfiles and modes',async t=>{
 const root=fileURLToPath(new URL('..',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'pair-kb-bundle-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const py=process.env.PAIR_KC_PYTHON??(process.platform==='win32'?'python':'python3')
 function run(args){const r=spawnSync(py,args,{encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr||r.error?.message);return r.stdout}
 const build=()=>JSON.parse(run(['-I','-B',join(root,'scripts/pack-standard.py'),'--out',dir]))
 const a=build();assert.deepEqual(build(),a)
 const lock=JSON.parse(await readFile(join(root,'runtime/kc-original-source-lock.json'))),pkg=JSON.parse(await readFile(join(root,'package.json')))
 assert.equal(a.files,new Set(['package.json',...pkg.files]).size)
 assert.deepEqual(pkg.dsh.bundle,{patch:'./cordis.patch.yml'})
 const patch=await readFile(join(root,'cordis.patch.yml'),'utf8')
 assert.match(patch,/id: '@pair\/kb-lite:library'/)
 assert.match(patch,/name: '@pair\/kb-lite'\s+config:\s+standardBundle: true/)
 assert.doesNotMatch(patch,/name: '@pair\/kb-lite\//)
 const proof=JSON.parse(run(['-I','-B','-c',`import hashlib,json,tarfile,sys
with tarfile.open(sys.argv[1]) as t:
 data={m.name[8:]:m for m in t}; roster=json.load(t.extractfile(data["runtime/kc-original-source-lock.json"]))["files"]
 for name,exp in roster.items():
  m=data["vendor/knowledge-compiler/"+name]
  assert m.isfile() and m.mode==int(exp["mode"][-3:],8) and hashlib.sha256(t.extractfile(m).read()).hexdigest()==exp["sha256"]
 print(json.dumps({"files":len(roster),"all":len(data),"dotfile":"vendor/knowledge-compiler/.gitignore" in data}))`,a.file]))
 assert.deepEqual(proof,{files:Object.keys(lock.files).length,all:a.files,dotfile:true})
})

test('pnpm hardlinked public KC source is materialized, SHA locked and independent; private vault protections unchanged',{skip:process.platform!=='darwin'},async t=>{
 const {prepareStandardKcSource}=await import('../host/standard-kc-source.mjs')
 const tmp=await realpath(await mkdtemp(join(tmpdir(),'kb-pnpm-source-')));t.after(()=>rm(tmp,{recursive:true,force:true}))
 const donor=fileURLToPath(new URL('../vendor/knowledge-compiler',import.meta.url)),copy=join(tmp,'vendor'),data=join(tmp,'private')
 await cp(donor,copy,{recursive:true});await mkdir(data,{mode:0o700})
 const direct=await prepareStandardKcSource({sourceRoot:copy,dataRoot:data});assert.equal(direct.copied,false);await direct.dispose()
 const rel='scripts/mcp_stdio.py',path=join(copy,rel)
 await link(path,join(tmp,'package-store-member'))
 const staged=await prepareStandardKcSource({sourceRoot:copy,dataRoot:data});assert.equal(staged.copied,true)
 const local=join(staged.root,rel);assert.equal((await stat(local)).nlink,1);assert.notEqual((await stat(local)).ino,(await stat(path)).ino)
 assert.deepEqual(await readFile(local),await readFile(path))
 // A killed helper leaves no cleanup callback. Another live host reaps only
 // its pristine, dead, bucket-identified program copy. Unknown user material
 // under an otherwise valid private bucket never becomes a deletion target.
 const impl=new URL('../host/standard-kc-source.mjs',import.meta.url).href
 const killHelper=()=>{const c=spawnSync(process.execPath,['--input-type=module','-e',
  "import fs from 'node:fs';const {prepareStandardKcSource}=await import(process.argv[1]);const stage=await prepareStandardKcSource({sourceRoot:process.argv[2],dataRoot:process.argv[3]});fs.writeSync(1,stage.root);process.kill(process.pid,'SIGKILL')",impl,copy,data],
  {encoding:'utf8',timeout:12000});assert.equal(c.signal,'SIGKILL',c.stderr);return c.stdout}
 const unknown=killHelper();await writeFile(join(unknown,'untouched-local-item'),'must remain')
 const stale=killHelper(),again=await prepareStandardKcSource({sourceRoot:copy,dataRoot:data})
 await assert.rejects(lstat(stale),{code:'ENOENT'})
 assert.equal(await readFile(join(unknown,'untouched-local-item'),'utf8'),'must remain')
 assert.equal((await stat(local)).nlink,1);await writeFile(join(again.root,'preserve-on-clean-stop'),'not an upstream program');await again.dispose();assert.equal(await readFile(join(again.root,'preserve-on-clean-stop'),'utf8'),'not an upstream program');await staged.dispose();await assert.rejects(lstat(staged.root),{code:'ENOENT'})
 await writeFile(path,'tampered distribution');await assert.rejects(prepareStandardKcSource({sourceRoot:copy,dataRoot:data}),/KC_STANDARD_SOURCE_UNAVAILABLE/)
})
