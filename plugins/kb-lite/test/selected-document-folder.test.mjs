import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createRegistry} from '../core/registry.mjs'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
import {createNativeKcDirectoryGrants} from '../host/native-kc-directory.mjs'
const hash=buf=>createHash('sha256').update(buf).digest('hex')

test('selected document folder: ordinary native batch import keeps Word/PDF and same-name nested sources intact; review before registration, no forced extraction',async t=>{
 const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
 assert.ok(python&&upstream,'Use the actual PAIR shared interpreter and pinned KC.')
 const root=await realpath(await mkdtemp(join(process.env.PAIR_TEST_SCRATCH||tmpdir(),'pair-document-batch-')))
 let grants,r
 t.after(async()=>{try{grants?.close();await r?.closeKcOutputs()}finally{await rm(root,{recursive:true,force:true})}})
 const docs=join(root,'项目原件'),data=join(root,'data'),tempRoot=join(root,'private')
 await Promise.all([docs,data,tempRoot].map(p=>mkdir(p)));await Promise.all(['A','B'].map(n=>mkdir(join(docs,n))))
 await writeFile(join(docs,'A','same.csv'),'name,value\nA,BEARING-A\n');await writeFile(join(docs,'B','same.csv'),'name,value\nB,BEARING-B\n')
 const made=spawnSync(python,['-I','-B','-X','utf8','-c','from docx import Document; from pypdf import PdfWriter; import sys; d=Document(); d.add_paragraph("ordinary synthetic source"); d.save(sys.argv[1]); p=PdfWriter(); p.add_blank_page(width=72,height=72); p.write(sys.argv[2])',join(docs,'说明.docx'),join(docs,'图纸.pdf')],{encoding:'utf8',timeout:20000,windowsHide:true})
 assert.equal(made.status,0,made.stderr||made.error?.message)
 const beforeOriginal=canonicalDigest(await readCanonicalTree(docs)),task=new AbortController(),guard=()=>true,boundary=commit=>commit()
 let chosen=docs
 grants=createNativeKcDirectoryGrants({getPicker:()=>({kind:'native',pick:async()=>chosen}),signal:task.signal,importRuntime:{python,tempRoot}})
 const issuance={scope:'synthetic-project/task',kind:'ingest-directory',taskSignal:task.signal,guard}
 const taken=await grants.pick(issuance),id=taken.directoryReceiptId
 await assert.rejects(grants.take({...issuance,kind:'export-vault',directoryReceiptId:id}),{code:'KC_DIRECTORY_GRANT_REQUIRED'})
 const pin=await grants.take({...issuance,directoryReceiptId:id})
 await assert.rejects(grants.take({...issuance,directoryReceiptId:id}),{code:'KC_DIRECTORY_GRANT_REQUIRED'})
 if(process.platform==='win32'){assert.ok(pin.kcDocumentSelection.windows);assert.equal(pin.kcExportSelection,undefined);assert.equal(pin.kcImportSelection,undefined)}
 r=await createRegistry({dataRoot:data,python,upstream})
 const owner='batch-owner',vault=await r.createVault({principal:owner,project:'batch-project',label:'测试',kcCanonical:true,guard,commitBoundary:boundary})
 const start=await vault.publishedView({guard}),startState=canonicalDigest(await readCanonicalTree(start.root))
 const draft=await vault.prepareKcOperation({operation:{kind:'ingest-directory'},authorizedDirectory:pin,expectedSnapshotId:start.snapshotId,ownerTask:'task',guard})
 const admitted=draft.kcOperation.admittedSources
 assert.deepEqual(admitted.map(x=>x.relativeSource).sort(),['A/same.csv','B/same.csv','图纸.pdf','说明.docx'].sort())
 assert.equal(new Set(admitted.map(x=>x.rawPath)).size,4);assert.equal(canonicalDigest(await readCanonicalTree(start.root)),startState)
 const preview=await vault.previewDraft({draftId:draft.draftId,guard});assert.equal(preview.canApprove,true)
 assert.equal((await vault.publishedView({guard})).snapshotId,start.snapshotId)
 const ok=await vault.approveDraft({draftId:draft.draftId,reviewDigest:preview.reviewDigest,reviewer:owner,guard,commitBoundary:boundary})
 assert.equal(ok.committed,true)
 const selected=await vault.publishedView({guard}),files=await readCanonicalTree(selected.root),old=await readCanonicalTree(start.root)
 assert.deepEqual(files.files.filter(f=>!old.files.some(prev=>prev.path===f.path)).map(f=>f.path).sort(),admitted.map(f=>f.rawPath).sort())
 for(const f of admitted){const source=await readFile(join(docs,...f.relativeSource.split('/'))),stored=await readFile(join(selected.root,...f.rawPath.split('/')));assert.equal(f.sha256,hash(source));assert.equal(hash(stored),f.sha256)}
 assert.equal(canonicalDigest(await readCanonicalTree(docs)),beforeOriginal)
 // Extraction remains an explicit subsequent, ordinary original KC action. It is not part of registration.
 const a=admitted.find(f=>f.relativeSource==='A/same.csv')
 const extraction=await vault.prepareKcOperation({operation:{kind:'cli',command:'vault-extract',options:{ref:a.rawPath}},guard})
 const next=await vault.previewDraft({draftId:extraction.draftId,guard});assert.equal(next.canApprove,true)
 assert.equal((await vault.publishedView({guard})).snapshotId,selected.snapshotId)
 await vault.approveDraft({draftId:extraction.draftId,reviewDigest:next.reviewDigest,reviewer:owner,guard,commitBoundary:boundary})
 const derived=await vault.publishedView({guard})
 assert.match(await readFile(join(derived.root,...a.rawPath.replace(/\.csv$/,'.md').split('/')),'utf8'),/BEARING-A/)
 assert.equal(canonicalDigest(await readCanonicalTree(docs)),beforeOriginal)
 chosen=join(root,'空目录');await mkdir(chosen)
 const emptyPick=await grants.pick(issuance),emptyGrant=await grants.take({...issuance,directoryReceiptId:emptyPick.directoryReceiptId})
 await assert.rejects(vault.prepareKcOperation({operation:{kind:'ingest-directory'},authorizedDirectory:emptyGrant,guard}),{code:'KC_DIRECTORY_NO_SOURCE_FILES'})
 assert.equal((await vault.publishedView({guard})).snapshotId,derived.snapshotId)
})
