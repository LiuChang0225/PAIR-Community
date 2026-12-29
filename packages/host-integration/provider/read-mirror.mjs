import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import { join, resolve, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const directory=fileURLToPath(new URL('./',import.meta.url))
const root=fileURLToPath(new URL('./verified-source-mirror/',import.meta.url))
const readJson=async path=>JSON.parse(await readFile(path,'utf8'))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const lock=await readJson(join(directory,'source.lock.json'))
const ui=await readJson(join(directory,'ui-inputs.lock.json'))
export const expectedMirrorFiles=Object.freeze({...lock.providerInputs,...ui})
for(const p of Object.keys(ui))if(Object.hasOwn(lock.providerInputs,p))assert.equal(ui[p],lock.providerInputs[p],'Host/UI input digest mismatch')

function safePath(path){
  assert(typeof path==='string' && /^src\/[a-zA-Z0-9_.\/-]+$/u.test(path) && !path.split('/').some(p=>!p||p==='.'||p==='..'||p.toLowerCase()==='.git'),'Invalid private Provider source path')
}
export async function readVerifiedProviderMirror({revision,files,mirrorRoot=root}){
  assert.equal(lock.localCandidate,false,'Mirror may not replace local-only Provider candidate')
  assert.equal(lock.providerRevision,lock.uiRevision,'Provider host and UI revisions differ')
  assert.equal(revision,lock.providerRevision,'Provider mirror revision stale')
  assert(Array.isArray(files)&&files.length&&files.every(f=>Object.hasOwn(expectedMirrorFiles,f)),'Only locked Provider inputs may be read from mirror')
  const folder=resolve(mirrorRoot), info=await lstat(folder)
  assert(info.isDirectory()&&!info.isSymbolicLink(),'Provider mirror must be a physical directory')
  const physical=await realpath(folder)
  const pathFor=async name=>{
    const candidate=join(physical,...name.split('/')), rel=relative(physical,candidate)
    assert(rel&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep),'Provider mirror path escaped')
    const stat=await lstat(candidate)
    assert(stat.isFile()&&!stat.isSymbolicLink(),'Provider mirror input must be physical')
    assert.equal(await realpath(candidate),candidate,'Provider mirror input escaped through link')
    return candidate
  }
  const manifest=await readJson(await pathFor('mirror.json'))
  assert.equal(manifest.schema,'pair-community-provider-source/v1')
  assert.equal(manifest.repository,'LiuChang0225/PAIR-Community')
  assert.equal(manifest.revision,revision,'Provider mirror revision stale')
  assert.equal(manifest.private,false)
  assert.equal(manifest.license,'MIT')
  assert.equal(manifest.sourcePackageVersion,'0.3.0-rc.2')
  assert.equal(manifest.scope,'12 source files; verify the full inventory against the pinned revisions and host/UI source locks')
  const expected=Object.keys(expectedMirrorFiles).sort()
  assert.equal(expected.length,12,'Provider inputs changed; review mirror scope and refresh explicitly')
  assert.deepEqual(manifest.files.map(x=>x.path),expected,'Provider mirror inventory mismatch')
  const actual=[]
  async function walk(dir,prefix=''){
    for(const e of await readdir(dir,{withFileTypes:true})){
      const name=prefix+e.name
      assert(!e.isSymbolicLink(),'Provider mirror contains a link')
      if(e.isDirectory())await walk(join(dir,e.name),name+'/')
      else {assert(e.isFile(),'Provider mirror contains non-file');actual.push(name)}
    }
  }
  await walk(physical)
  assert.deepEqual(actual.sort(),[...expected,'mirror.json'].sort(),'Provider mirror contains unexpected/missing files')
  const data=Object.create(null)
  for(const entry of manifest.files){
    safePath(entry.path)
    assert.equal(entry.sha256,expectedMirrorFiles[entry.path],'Provider mirror manifest differs from source lock')
    const bytes=await readFile(await pathFor(entry.path))
    assert.equal(bytes.length,entry.bytes,'Provider mirror length mismatch')
    assert.equal(sha(bytes),expectedMirrorFiles[entry.path],'Provider mirror bytes differ from source lock')
    if(files.includes(entry.path))data[entry.path]=bytes
  }
  return data
}
