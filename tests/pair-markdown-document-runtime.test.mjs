import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {verifyDocumentBundle} from '../apps/pair-web/markdown-document-runtime.mjs'

const files=['index.ts','markdown/MarkdownText.tsx','markdown/render.tsx'].map(p=>'packages/client/ui-primitives/src/client/'+p)
const sha=t=>createHash('sha256').update(t).digest('hex')
const lock=Object.fromEntries(files.map((p,i)=>[p,[sha('before:'+i),sha('candidate:'+i)]]))
const map=()=>({version:3,sources:files.map(f=>'../../../'+f),sourcesContent:files.map((_,i)=>'candidate:'+i)})
const sealed=JSON.stringify({...map(),sourcesContent:files.map((_,i)=>'before:'+i)})
const bundle='exports.MarkdownDocumentV1 = MarkdownText;'
test('accept exactly one candidate native source-map member for each of the three locked sources',()=>{
  assert.doesNotThrow(()=>verifyDocumentBundle(bundle,JSON.stringify(map()),lock,sealed))
  for(const makeBad of [m=>{m.sourcesContent[1]='donor'},m=>{m.sources=m.sources.map(x=>x.replace('packages/client','wrong/client'))},m=>{m.sources.push(m.sources[0]);m.sourcesContent.push(m.sourcesContent[0])}]){
    const m=map();makeBad(m);assert.throws(()=>verifyDocumentBundle(bundle,JSON.stringify(m),lock,sealed),/source/)
  }
  const oldMap=JSON.parse(sealed),candidate=map()
  for(const m of [oldMap,candidate]){m.sources.push('../../../other.ts');m.sourcesContent.push('unchanged')}
  assert.doesNotThrow(()=>verifyDocumentBundle(bundle,JSON.stringify(candidate),lock,JSON.stringify(oldMap)))
  candidate.sourcesContent[3]='foreign'
  assert.throws(()=>verifyDocumentBundle(bundle,JSON.stringify(candidate),lock,JSON.stringify(oldMap)),/Unreviewed change/)
})
test('reject the old host bundle, mismatched locks and unreviewed source-roster expansion',()=>{
  assert.throws(()=>verifyDocumentBundle('exports.MarkdownText=MarkdownText',JSON.stringify(map()),lock,sealed),/export/)
  assert.throws(()=>verifyDocumentBundle(bundle,JSON.stringify(map()),{...lock,[files[0]]:[lock[files[0]][0],lock[files[0]][0]]},sealed),/lock/)
  assert.throws(()=>verifyDocumentBundle(bundle,JSON.stringify(map()),{...lock,'else.ts':[sha('a'),sha('b')]},sealed),/roster/)
})

// The direct source cohort must accept only all-pristine or all-exact
// outputs; the sealed Mac consumer supplies an explicitly selected archive.
test('direct document source composition preserves the complete reviewed cohort and refuses drift',async t=>{
  const {applyMarkdownDocumentSources,readMarkdownDocumentSources}=await import('../packages/host-integration/markdown-document/compose.mjs')
  const {mkdir,mkdtemp,readFile,realpath,rm,writeFile,unlink,symlink,link,copyFile}=await import('node:fs/promises')
  const {dirname,join}=await import('node:path')
  const {tmpdir}=await import('node:os')
  const {fileURLToPath}=await import('node:url')
  const source=await realpath(fileURLToPath(new URL('../',import.meta.url)))
  const scratch=await mkdtemp(join(await realpath(process.env.PAIR_UI_PATCH_TEST_SCRATCH??tmpdir()),'pair-document-direct-'))
  t.after(()=>rm(scratch,{recursive:true,force:true}))
  const {rows}=await readMarkdownDocumentSources()
  assert.equal(rows.length,3)
  const targets=rows.map(row=>join(scratch,row.target))
  const pristine=await Promise.all(rows.map(row=>readFile(join(source,'vendor/dsh',row.target))))
  for(const [i,path] of targets.entries()){await mkdir(dirname(path),{recursive:true});await writeFile(path,pristine[i])}
  const fingerprint=async()=>Promise.all(targets.map(path=>readFile(path)))
  const baseline=await fingerprint()
  await writeFile(targets[1],rows[1].body)
  const mixed=await fingerprint()
  await assert.rejects(applyMarkdownDocumentSources(scratch),/differs from locked input/)
  assert.deepEqual(await fingerprint(),mixed)
  await writeFile(targets[1],pristine[1])
  await writeFile(targets[2],'unknown')
  const unknown=await fingerprint()
  await assert.rejects(applyMarkdownDocumentSources(scratch),/differs from locked input/)
  assert.deepEqual(await fingerprint(),unknown)
  await writeFile(targets[2],pristine[2])
  assert.deepEqual(await fingerprint(),baseline)
  assert.deepEqual(await applyMarkdownDocumentSources(scratch),{changed:true,files:3})
  assert.deepEqual(await fingerprint(),rows.map(row=>row.body))
  assert.deepEqual(await applyMarkdownDocumentSources(scratch),{changed:false,files:3})
  if(process.platform!=='win32'){
    const target=targets[0],external=join(scratch,'outside-target')
    await writeFile(external,rows[0].body);await unlink(target);await symlink(external,target)
    await assert.rejects(applyMarkdownDocumentSources(scratch),/not physical/)
    assert.deepEqual(await readFile(external),rows[0].body)
    await unlink(target);await link(external,target)
    await assert.rejects(applyMarkdownDocumentSources(scratch),/not physical/)
    assert.deepEqual(await readFile(external),rows[0].body)
  }
  await assert.rejects(applyMarkdownDocumentSources(join(source,'vendor/dsh')),/separate physical build tree/)
  const archive=join(scratch,'source-archive'),second=join(scratch,'external-stage'),direct='packages/host-integration/markdown-document'
  const copy=async(rel)=>{const path=join(archive,rel);await mkdir(dirname(path),{recursive:true});await copyFile(join(source,rel),path)}
  await copy(direct+'/source-lock.json');await copy(direct+'/UPSTREAM-LICENSE.txt');await copy('vendor/dsh/LICENSE')
  for(const [i,row] of rows.entries()){
    await copy('vendor/dsh/'+row.target)
    await copy(direct+'/'+row.target.slice('packages/client/ui-primitives/'.length))
    await mkdir(dirname(join(second,row.target)),{recursive:true});await writeFile(join(second,row.target),pristine[i])
  }
  assert.deepEqual(await applyMarkdownDocumentSources(second,{sourceRoot:archive}),{changed:true,files:3})
  const archivePath=join(archive,direct,rows[0].target.slice('packages/client/ui-primitives/'.length))
  await writeFile(archivePath,'unreviewed source archive')
  await assert.rejects(applyMarkdownDocumentSources(second,{sourceRoot:archive}),/source pin mismatch/)
  for(const row of rows)assert.deepEqual(await readFile(join(second,row.target)),row.body)
})
