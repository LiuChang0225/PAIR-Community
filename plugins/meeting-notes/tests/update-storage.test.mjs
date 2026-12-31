/** Real local store, ordinary lifetime writer, actual Mac file+directory flush.
 * Windows native product admission intentionally cannot be granted from this
 * small unit test; combined installed product qualification is separate. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash, randomUUID} from 'node:crypto'
import {mkdtemp, realpath, readFile, writeFile, lstat, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {MeetingStore} from '../src/store.ts'
import {bindWindowsMeetingOwner, observeWindowsMeeting} from '../src/windows-update.ts'
const mac=process.platform==='darwin'&&process.arch==='arm64'
const config=dataDir=>({dataDir,maxRecords:10,maxRecordingSeconds:60,maxChunkBytes:65536,maxResultBytes:65536,requestTimeoutMs:5000})
const signal=()=>AbortSignal.timeout(5000)

test('ordinary native lifetime lock retains real committed metadata and PCM through update observation', {skip:!mac}, async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'pair-meeting-update-')))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const store=new MeetingStore(config(root)), id=randomUUID()
 const ready=Promise.withResolvers(),release=Promise.withResolvers()
 const held=store.exclusive(async()=>{
   await store.initialize();await store.create({id,title:'Synthetic local',provider:'local',mode:'microphone',language:'auto'})
   await store.append(id,0,new Uint8Array([1,2,3,4]));await store.change(id,r=>{r.phase='completed';r.transcription='failed'})
   ready.resolve();await release.promise
 })
 const writer=join(root,'writer.lock'),metadata=join(root,id+'.json'),audio=store.audioPath(id,0)
 try{
  await Promise.race([ready.promise,held])
  assert.equal(await readFile(writer,'utf8'),process.pid+'\n')
  const bytes=await readFile(metadata),pcm=await readFile(audio)
  assert.match(await store.flushForUpdate(signal()),/^[a-f0-9]{64}$/)
  assert.deepEqual(await readFile(metadata),bytes);assert.deepEqual(await readFile(audio),pcm)
  await writeFile(audio,new Uint8Array([4,3,2,1]))
  await assert.rejects(store.flushForUpdate(signal()),{code:'storage'})
  await writeFile(audio,pcm)
  assert.match(await store.flushForUpdate(signal()),/^[a-f0-9]{64}$/)
  assert.equal(await readFile(writer,'utf8'),process.pid+'\n')
 }finally{release.resolve();await held}
 await assert.rejects(lstat(writer),{code:'ENOENT'})
 const reopened=new MeetingStore(config(root));await reopened.initialize()
 assert.equal(reopened.get(id).phase,'completed')
 assert.equal(createHash('sha256').update(await readFile(audio)).digest('hex'),reopened.get(id).chunks[0].sha256)
})

test('non-Windows cannot manufacture native Win owner/flush by passing fixture fields', {skip:process.platform==='win32'}, async()=>{
 assert.throws(()=>bindWindowsMeetingOwner({get:()=>({})},'arbitrary'),{code:'storage'})
 await assert.rejects(observeWindowsMeeting({valid:()=>true,profileRoot:'arbitrary'},{
   mode:'released',pid:process.pid,writer:null,directories:[],files:[]
 },signal()),{code:'storage'})
})
