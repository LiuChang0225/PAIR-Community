import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createRegistry} from '../core/registry.mjs'
import {canonicalDir} from '../core/common.mjs'
import {runOriginalKc} from '../runtime/kc-original-runner.mjs'
import {canonicalDigest,readCanonicalTree} from '../core/kc-parity-vault.mjs'
const python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM
const principal='qa-person',project='qa-project',guard=()=>true,ownerTask='qa-task'
const scope={principal,project,guard,ownerTask},commitBoundary=fn=>fn()
test('unpublished, cancellable admission of an existing KC library; physical copy and bind have distinct semantics', {skip:!python||!upstream},async t=>{
 const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pair-first-use-')))
 t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const dataRoot=join(root,'data'),source=join(root,'vault'),invalid=join(root,'ordinary')
 await Promise.all([dataRoot,source,invalid].map(x=>fs.mkdir(x)))
 const r=await createRegistry({dataRoot,python,upstream});t.after(()=>r.closeKcOutputs())
 const baseline=await runOriginalKc({kcRoot:upstream,pythonPath:python,stageRoot:source,command:'vault-init',options:{},grant:{writeStage:true}})
 assert.equal(baseline.ok,true);await baseline.dispose?.()
 await fs.writeFile(join(source,'raw','original.txt'),'Synthetic first-use evidence.\n')
 await fs.writeFile(join(source,'wiki','concepts','index.MD'),'---\ntitle: A real nested page\ntype: concept\ndescription: Synthetic evidence.\nsources: [raw/original.txt]\n---\n# A real nested page\n')
 const pin=await canonicalDir(source),before=canonicalDigest(await readCanonicalTree(source)),list=()=>r.listVaults(scope)
 const prepare=(kind,authorizedDirectory=pin)=>r.prepareNewLibrary({...scope,authorizedDirectory,kind,label:'Synthetic '+kind})
 await assert.rejects(prepare('import',await canonicalDir(invalid)),{code:'KC_VAULT_LAYOUT_INVALID'})
 assert.equal((await list()).length,0);assert.deepEqual(await fs.readdir(join(dataRoot,'vaults')),[])
 const cancelled=await prepare('import');assert.ok(cancelled.preview.canApprove,JSON.stringify(cancelled.preview.findings))
 assert.equal((await list()).length,0);await cancelled.dispose();assert.deepEqual(await fs.readdir(join(dataRoot,'vaults')),[])
 const copy=await prepare('import');await assert.rejects(copy.approve({reviewDigest:'wrong',guard,commitBoundary}),{code:'APPROVAL_STALE'})
 assert.equal((await list()).length,0)
 const yes=await copy.approve({reviewDigest:copy.preview.reviewDigest,guard,commitBoundary})
 assert.equal(yes.committed,true);await copy.dispose()
 const cv=await r.getVault({...scope,vaultId:copy.vaultId}),cs=await cv.overview({guard})
 assert.equal(cs.rawCount,1);assert.equal(cs.pageCount,1);assert.equal(cs.kcBound,false);assert.equal(cs.templateLabel,'General Wiki');assert.ok(Number.isFinite(Date.parse(cs.updatedAt)))
 const bound=await prepare('bind');assert.equal((await list()).length,1)
 await bound.approve({reviewDigest:bound.preview.reviewDigest,guard,commitBoundary});await bound.dispose()
 assert.equal((await list()).length,2);assert.equal(canonicalDigest(await readCanonicalTree(source)),before)
 const bv=await r.getVault({...scope,vaultId:bound.vaultId});assert.equal((await bv.overview({guard})).kcBound,true)
 await assert.rejects(prepare('bind'),{code:'KC_SHARE_KNOWN_BOUND_WRITER'})
 await fs.rename(source,source+'-moved')
 assert.equal((await cv.overview({guard})).rawCount,1)
 await assert.rejects(bv.overview({guard}))
 assert.equal((await list()).length,2)
 const native=await r.createVault({...scope,label:'Empty native',kcCanonical:true})
 const zero=await native.overview({guard});assert.equal(zero.rawCount,0);assert.equal(zero.pageCount,0)
})
