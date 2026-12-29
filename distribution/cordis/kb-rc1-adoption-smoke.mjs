// Historical real RC1 registry -> current unified registry storage test.
// Only synthetic local documents; no production data, model, UI or Windows claim.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, realpathSync, mkdirSync, writeFileSync, readFileSync, readdirSync, lstatSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath,pathToFileURL } from 'node:url'
import { createRegistry } from '../../plugins/kb-lite/core/registry.mjs'
import { createProfileLibraryRegistry } from '../../plugins/kb-lite/host/profile-library-registry.mjs'
const root=realpathSync(mkdtempSync(join(tmpdir(),'pair-kb-rc1-adoption-')))
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..')
const revision='f070eed9dc42081f9ad5c7f30ebc56a0287ceac2'
const [pythonInput,receiptInput]=process.argv.slice(2)
assert.ok(pythonInput&&receiptInput)
const python=realpathSync(pythonInput)
const currentUpstream=join(repo,'plugins/kb-lite/vendor/knowledge-compiler')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const roster=path=>{
 const files=[]
 const walk=d=>{
  for(const child of readdirSync(d,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   const p=join(d,child.name);assert.ok(!child.isSymbolicLink())
   if(child.isDirectory())walk(p)
   else {assert.ok(lstatSync(p).isFile());files.push([relative(path,p),sha(readFileSync(p))])}
  }
 }
 walk(path);return files
}
let legacy,base
try {
  const historical=join(root,'historical'),dataRoot=join(root,'data')
  mkdirSync(historical,{mode:0o700});mkdirSync(dataRoot,{mode:0o700})
  assert.equal(execFileSync('git',['rev-parse',revision],{cwd:repo,encoding:'utf8'}).trim(),revision)
  const archive=execFileSync('git',['archive','--format=tar',revision,'plugins/kb-lite'],{cwd:repo,maxBuffer:40*1024*1024})
  execFileSync('/usr/bin/tar',['-xf','-','-C',historical],{input:archive})
  const old=join(historical,'plugins/kb-lite')
  const {createRegistry:createOld}=await import(pathToFileURL(join(old,'core/registry.mjs')).href)
  legacy=await createOld({dataRoot,python,upstream:join(old,'vendor/knowledge-compiler')})
  const principal='local-profile-owner',project='fixture-rc1-workspace',vaultId='kb_rc1_existing',guard=()=>true
  const source='A synthetic RC1 document. Fixture only.\n'
  const document=join(root,'rc1-original.md');writeFileSync(document,source)
  const vault=await legacy.createVault({vaultId,label:'RC1 fixture',principal,project,kcCanonical:true,guard})
  const imported=await vault.importFile({authorizedPath:document,fileName:'rc1-original.md',guard})
  const before=await vault.getState({guard})
  assert.equal(before.documents.length,1)
  await legacy.closeKcOutputs();legacy=undefined
  const vaultRoot=join(dataRoot,'vaults',vaultId)
  const beforeFiles=roster(vaultRoot),beforePointer=readFileSync(join(vaultRoot,'CURRENT'))
  base=await createRegistry({dataRoot,python,upstream:currentUpstream})
  let unified=await createProfileLibraryRegistry({base,dataRoot})
  const owner={principal,guard}, scoped={...owner,vaultId,project}
  assert.equal((await unified.listOwnedVaults(owner)).length,0)
  await assert.rejects(unified.getOwnedVault({...owner,vaultId}))
  assert.deepEqual((await unified.listLegacyVaults({...owner,project})).map(r=>r.vaultId),[vaultId])
  await assert.rejects(unified.previewLegacy({...scoped,project:'wrong-workspace'}))
  const review=await unified.previewLegacy(scoped)
  assert.equal(review.source.commitSha256,before.commitSha256)
  await assert.rejects(unified.adoptLegacy({...scoped,confirmed:true,reviewDigest:'0'.repeat(64),commitBoundary:commit=>commit()}))
  const adopted=await unified.adoptLegacy({...scoped,confirmed:true,reviewDigest:review.reviewDigest,commitBoundary:commit=>commit()})
  assert.equal(adopted.adopted,true);assert.equal(adopted.vaultId,vaultId)
  const after=await (await unified.getOwnedVault({...owner,vaultId})).getState({guard})
  assert.equal(after.commitSha256,before.commitSha256);assert.deepEqual(after.documents,before.documents)
  assert.deepEqual(roster(vaultRoot),beforeFiles);assert.deepEqual(readFileSync(join(vaultRoot,'CURRENT')),beforePointer)
  await base.closeKcOutputs()
  base=await createRegistry({dataRoot,python,upstream:currentUpstream})
  unified=await createProfileLibraryRegistry({base,dataRoot})
  assert.deepEqual((await unified.listOwnedVaults(owner)).map(r=>r.vaultId),[vaultId])
  assert.equal((await unified.listLegacyVaults({...owner,project})).length,0)
  const reopened=await (await unified.getOwnedVault({...owner,vaultId})).getState({guard})
  assert.equal(reopened.commitSha256,before.commitSha256)
  assert.deepEqual(reopened.documents,before.documents)
  assert.deepEqual(roster(vaultRoot),beforeFiles)
  const receipt={scope:'Mac actual historical RC1 source registry writing synthetic KC canonical vault, current unified storage API adoption, no live profile or Windows/UI claim',historicalRevision:revision,
    historicalRegistrySha256:sha(readFileSync(join(old,'core/registry.mjs'))),currentRegistrySha256:sha(readFileSync(join(repo,'plugins/kb-lite/core/registry.mjs'))),
    upstream:'historical pinned KC -> current pinned KC 1.4.7',documents:1,sourceSha256:sha(source),vaultFiles:beforeFiles.length,
    sameVaultId:true,sameCommit:true,sameDocumentVersions:true,unchangedVaultFiles:true,explicitApprovalRequired:true,wrongWorkspaceRejected:true,staleReviewRejected:true,coldReopenPersisted:true}
  writeFileSync(resolve(receiptInput),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt,null,2))
}finally{await legacy?.closeKcOutputs();await base?.closeKcOutputs();rmSync(root,{recursive:true,force:true})}
