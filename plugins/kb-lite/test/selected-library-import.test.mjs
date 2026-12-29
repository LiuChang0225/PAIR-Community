import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {createRegistry} from '../core/registry.mjs'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
import {createNativeKcDirectoryGrants} from '../host/native-kc-directory.mjs'
import {runOriginalKc} from '../runtime/kc-original-runner.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex')
test('selected existing KC library: original marker, Unicode note, large binary and empty folders survive private import and exact approval; no write to source',async t=>{
 const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
 assert.ok(python&&upstream,'Use the packaged shared Python and exact pinned KC.')
 const qa=process.env.PAIR_TEST_SCRATCH||tmpdir(),root=await realpath(await mkdtemp(join(qa,'pair-kc-selected-import-')))
 let r,grants,pending
 t.after(async()=>{try{await pending?.dispose();await r?.closeKcOutputs();grants?.close()}finally{await rm(root,{recursive:true,force:true})}})
 const dataRoot=join(root,'data'),src=join(root,'原有 KC Ω'),tempRoot=join(root,'private')
 await Promise.all([dataRoot,src,tempRoot].map(p=>mkdir(p)))
 const init=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:src,command:'vault-init',options:{},grant:{writeStage:true}})
 assert.equal(init.ok,true);await init.dispose?.()
 const note='---\ntitle: Calibration\ndescription: Test fixture\ntype: concept\nsources: [raw/量具.bin]\n---\n# 标定曲线\n\nOrdinary original Wiki.\n'
 await writeFile(join(src,'wiki','concepts','测量.md'),note)
 const source=Buffer.alloc(9*1024*1024,0x38)
 await writeFile(join(src,'raw','量具.bin'),source)
 await mkdir(join(src,'raw','空目录'));await mkdir(join(src,'.git'));await writeFile(join(src,'.git','fixture'),'not library data')
 const sourceSnapshot=()=>readCanonicalTree(src,{excludeGit:true})
 const before=canonicalDigest(await sourceSnapshot()),controller=new AbortController(),guard=()=>true
 grants=createNativeKcDirectoryGrants({getPicker:()=>({kind:'native',pick:async()=>src}),signal:controller.signal,importRuntime:{python,tempRoot}})
 const issuance={scope:'synthetic-project/task',kind:'import-vault',taskSignal:controller.signal,guard}
 const selected=await grants.pick(issuance);assert.equal(selected.directoryLabel,'原有 KC Ω')
 const pin=await grants.take({...issuance,directoryReceiptId:selected.directoryReceiptId})
 await assert.rejects(grants.take({...issuance,directoryReceiptId:selected.directoryReceiptId}),{code:'KC_DIRECTORY_GRANT_REQUIRED'})
 r=await createRegistry({dataRoot,python,upstream})
 const scope={principal:'import-owner',project:'import-project',guard}
 pending=await r.prepareNewLibrary({kind:'import',label:'复制的知识库',ownerTask:'task',authorizedDirectory:pin,...scope})
 assert.equal((await r.listVaults(scope)).length,0);assert.equal(pending.preview.canApprove,true)
 assert.equal(canonicalDigest(await sourceSnapshot()),before)
 const ack=await pending.approve({reviewDigest:pending.preview.reviewDigest,guard,commitBoundary:commit=>commit()})
 assert.equal(ack.committed,true);if(process.platform==='win32')assert.ok(ack.warnings.includes('DIRECTORY_SYNC_UNCONFIRMED'))
 const v=await r.getVault({...scope,vaultId:ack.vaultId}),view=await v.publishedView({guard})
 assert.equal((await v.getState({guard})).kcBound,false)
 const copied=await readCanonicalTree(view.root)
 assert.equal(canonicalDigest(copied),before);assert.ok(copied.directories.includes('raw/空目录'));assert.ok(!copied.directories.includes('.git'))
 assert.equal(hash(await readFile(join(view.root,'raw','量具.bin'))),hash(source))
 assert.equal(await readFile(join(view.root,'wiki','concepts','测量.md'),'utf8'),note)
 assert.equal(canonicalDigest(await sourceSnapshot()),before);assert.equal(await readFile(join(src,'.git','fixture'),'utf8'),'not library data')
})

test('whole-library member mapping keeps ordinary KC binary assets, hidden data and empty folders, not Wiki preview filters',()=>{
 const python=process.env.PAIR_KC_PYTHON;assert.ok(python)
 const runtime=fileURLToPath(new URL('../runtime',import.meta.url))
 const program=[
  'from importlib.util import spec_from_file_location,module_from_spec',
  'from pathlib import Path',
  'import json,sys',
  'def load(name,file):',
  ' s=spec_from_file_location(name,Path(sys.argv[1])/file);m=module_from_spec(s);s.loader.exec_module(m);return m',
  'copy=load("pair_tree","kc-tree-copy.py"); win=load("pair_import","win_import_stage.py")',
  'seen=set();excluded=[]',
  'def names(parent, entries):',
  ' rows=[(n,a,"fixture-id") for n,a in entries]',
  ' return [rel for *_,rel in win.import_names(rows,parent,seen,excluded,copy.part_ok,copy.INCOMPLETE)]',
  'paths=names((),[(".git",16),(".obsidian",16),("raw",16),("index.md",0)])',
  'paths+=names((".obsidian",),[("app.json",0)])',
  'paths+=names(("raw",),[("测量 Ω.bin",0),("空目录",16)])',
  'print(json.dumps([paths,excluded]))',
 ].join('\n')
 const result=spawnSync(python,['-I','-B','-X','utf8','-c',program,runtime],{encoding:'utf8',timeout:10000,windowsHide:true})
 assert.equal(result.status,0,result.stderr||result.error?.message)
 assert.deepEqual(JSON.parse(result.stdout),[['.obsidian','raw','index.md','.obsidian/app.json','raw/测量 Ω.bin','raw/空目录'],['.git']])
})
