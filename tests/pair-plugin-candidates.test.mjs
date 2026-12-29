import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, realpath, rm, symlink, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifyArtifact } from '../scripts/pair-plugin-candidates.mjs'
test('verify an exact local candidate; reject different bytes and alternate path (no install or publishing)',async t=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'pair-plugin-candidate-')))
 t.after(()=>rm(dir,{force:true,recursive:true}))
 const b=Buffer.from('synthetic bytes'), path=join(dir,'demo.tgz'), row={id:'demo',name:'@pair/demo',version:'1.0.0',archive:'demo.tgz',bytes:b.length,sha256:createHash('sha256').update(b).digest('hex'),scope:'test only'}
 await writeFile(path,b)
 assert.equal((await verifyArtifact(row,path)).sha256,row.sha256)
 await writeFile(path,Buffer.from('different bytes longer'))
 await assert.rejects(verifyArtifact(row,path),/byte count/)
 await writeFile(path,Buffer.alloc(b.length))
 await assert.rejects(verifyArtifact(row,path),/digest/)
 await writeFile(path,b)
 await assert.rejects(verifyArtifact(row,join(dir,'other.tgz')),/name/)
 const link=join(dir,'link');await symlink(dir,link)
 await assert.rejects(verifyArtifact(row,join(link,'demo.tgz')),/physical/)
})
test('historic roster is verifiable from the reviewed, redacted identity extract without private Git ancestry',async()=>{
 const root=new URL('../',import.meta.url)
 const roster=JSON.parse(await readFile(new URL('distribution/cordis/reviewed-candidates.json',root)))
 const bytes=await readFile(new URL('distribution/cordis/historical-artifact-identities.json',root))
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'55ea34deb42c7ab908dac7ae902b66df3a67b198b09d722592a99ce0f706d52f')
 const history=JSON.parse(bytes)
 assert.equal(roster.hostBaseline,'a828d361535b1af8d79fafa9a3bd8d615443c5be')
 assert.equal(roster.components.length,5); assert.equal(new Set(roster.components.map(x=>x.name)).size,5)
 assert.match(roster.scope,/no combined RC3 release/);assert.equal(history.schema,'pair.historical-identity-extract/v1')
 assert.deepEqual(Object.keys(history.components).sort(),roster.components.map(x=>x.id).sort())
 for(const row of roster.components){
  const original=history.components[row.id]
  assert.match(row.source,/^[a-f0-9]{40}$/);assert.match(row.sha256,/^[a-f0-9]{64}$/)
  assert.match(original.manifestBlob,/^[a-f0-9]{40}$/);assert.match(original.receiptSha256,/^[a-f0-9]{64}$/)
  assert.match(row.sourceManifest,/^[a-zA-Z0-9/@._-]+$/);assert.equal(typeof row.scope,'string')
  assert.equal(row.receipt,'distribution/cordis/historical-artifact-identities.json')
  assert.equal(original.source,row.source);assert.equal(original.manifestPath,row.sourceManifest)
  assert.equal(original.sourceName,row.name);assert.equal(original.sourceVersion,row.sourceVersion)
  assert.equal(JSON.parse(await readFile(new URL(row.manifest,root))).name,row.name)
  for(const key of ['archive','version','bytes','sha256'])assert.equal(original[key],row[key],row.id+':'+key)
  if(['meeting-notes','skill-center'].includes(row.id))assert.equal(original.macProfileLocal,true)
  assert(!row.archive.includes('/'))
 }
})
// Optional maintainer-only lineage validation. Public CI never receives private history.
test('original source manifests match exact Git blobs when a local lineage repository is explicitly supplied',
 {skip:!process.env.PAIR_HISTORICAL_SOURCE_REPOSITORY},async()=>{
 const history=JSON.parse(await readFile(new URL('../distribution/cordis/historical-artifact-identities.json',import.meta.url)))
 for(const row of Object.values(history.components)){
  const cwd=process.env.PAIR_HISTORICAL_SOURCE_REPOSITORY, revision=row.source+':'+row.manifestPath
  const actual=execFileSync('git',['show',revision],{cwd})
  assert.equal(createHash('sha1').update('blob '+actual.length+'\0').update(actual).digest('hex'),row.manifestBlob)
  assert.equal(JSON.parse(actual).name,row.sourceName);assert.equal(JSON.parse(actual).version,row.sourceVersion)
 }
})
