import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {windowsUpdateMetadataNames,createWindowsUpdateMetadataPublication,createWindowsUpdateMetadataProbe} from './windows-update-publication.mjs'
const nonce='12345678-1234-4234-8234-123456789abc'
test('native updater publication has precisely two closed metadata destinations',()=>{
 const root='C:\\PAIR-QA\\update-publication\\profile'
 assert.deepEqual(windowsUpdateMetadataNames(root,'intent',nonce),{parent:root+'\\.enterprise-update-qualification',leaf:'intent.json',
  stage:'.pair-update-intent-'+nonce+'.partial',backup:'.pair-update-intent-'+nonce+'.prior',prefix:'.pair-update-intent-'})
 assert.deepEqual(windowsUpdateMetadataNames(root,'high-water',nonce),{parent:root,leaf:'high-water.json',
  stage:'.pair-update-high-water-'+nonce+'.partial',backup:'.pair-update-high-water-'+nonce+'.prior',prefix:'.pair-update-high-water-'})
 for(const bad of ['C:\\PAIR-QA\\update-publication','C:\\PAIR-QA\\..\\profile','C:\\PAIR-QA\\a.\\profile','C:\\PAIR-QA\\NUL\\profile','\\\\server\\share\\profile','C:/PAIR-QA/profile','C:\\PAIR-QA\\profile\\'])
  assert.throws(()=>windowsUpdateMetadataNames(bad,'intent',nonce))
 for(const bad of ['file','../intent','intent.json','high-water.json','profile','channel'])assert.throws(()=>windowsUpdateMetadataNames(root,bad,nonce))
 assert.throws(()=>windowsUpdateMetadataNames(root,'intent','../other'))
})
test('unsupported platform cannot create native updater writer or probe', {skip:process.platform==='win32'},()=>{
 assert.throws(()=>createWindowsUpdateMetadataPublication({}),{code:'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED'})
 assert.throws(()=>createWindowsUpdateMetadataProbe({assertOwnerHeld(){assert.fail('no owner call')}}),{code:'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED'})
})

// Win32 FILE_DISPOSITION_INFO contains one BOOLEAN, not the four-byte BOOL.
// The class-4 call must supply exactly the actual buffer's length.
test('native backup disposition uses exactly its allocated BOOLEAN ABI size',()=>{
 const source=readFileSync(new URL('./windows-update-publication.mjs',import.meta.url),'utf8')
 assert.match(source,/const disposition=Buffer\.from\(\[1\]\)\s+if\(!k\.setInfo\(oldHandle,4,disposition,disposition\.length\)\)/)
})

// Actual native Windows comparison 52950790349: strict parent share-read
// refused MoveFileExW with 32, leaf share-read/write succeeded without delete
// share. No other ancestor or file sharing policy changes.
test('native path publication shares write only on the exact destination parent',()=>{
 const source=readFileSync(new URL('./windows-update-publication.mjs',import.meta.url),'utf8')
 assert.match(source,/READ_SHARE=1,WRITE_SHARE=2,DELETE_SHARE=4/)
 assert.match(source,/const handle=open\(current,ACCESS_READ,current===n\.parent\?READ_SHARE\|WRITE_SHARE:READ_SHARE,DIRECTORY\),identity=observe\(k,handle,current,true\)/)
 assert.match(source,/oldHandle=open\(destination,\(ACCESS_READ\|DELETE\)>>>0,READ_SHARE\|DELETE_SHARE\)/)
 assert.match(source,/stageHandle=open\(stage,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH\)/)
 assert.match(source,/finalHandle=open\(destination,ACCESS_WRITE,READ_SHARE,WRITE_THROUGH\)/)
})

import {createHash} from 'node:crypto'
import {createWindowsUpdateRevisionLedger,createWindowsUpdateRevisionPublication,windowsUpdateRevisionDirectory,requireWindowsUpdateRevisionPublication} from './windows-update-publication.mjs'
const h=b=>createHash('sha256').update(b).digest('hex'),raw=x=>Buffer.from(JSON.stringify(x))
const scope={productId:'pair-canonical-windows-qualification',channel:'canonical-native-sealed',platform:'win32',arch:'x64'}
const high=n=>raw({...scope,sequence:n,channelSha256:h('channel'+n),releaseSha256:h('release'+n)})
const intent=(n,phase)=>raw({schema:2,kind:'PAIR-startup-candidate-qualification',phase,target:{sequence:n,releaseSha256:h('release'+n)}})
const admitted={originDigest:h('explicit fixture origin'),genesisHighWaterSha256:h(high(1))}
function revisionFixture({fault}={}){
 const files=new Map(),writes=[],deleted=[];let id=0
 const clone=x=>({...x,raw:Buffer.from(x.raw),identity:{...x.identity}})
 const io={transaction(fn){return fn({
  list:()=>[...files.keys()],
  read(name){assert(files.has(name));return clone(files.get(name))},
  create(name,bytes){assert(!files.has(name));fault?.('before-create',name,files)
   const x={raw:Buffer.from(bytes),identity:{id:String(++id),volume:'1',size:String(bytes.length)},security:h('exact ACL')}
   files.set(name,x);writes.push(name);fault?.('after-create',name,files);return clone(x)},
  retireMarker(expected){const n='publication.pending.json';assert.deepEqual(files.get(n),expected);fault?.('before-retire',n,files)
   files.delete(n);deleted.push(n);fault?.('after-retire',n,files)}
 })}}
 const open=(fresh=false,binding=admitted)=>createWindowsUpdateRevisionLedger(io,binding,{freshAdmission:fresh})
 return {files,writes,deleted,open}
}
test('V2 one explicitly admitted genesis and one combined raw-role CAS head, unchanged wire intent digest',()=>{
 const f=revisionFixture(),store=f.open(true)
 assert.throws(()=>f.open().inspect(),{code:'PAIR_UPDATE_WIN_REVISION_ORIGIN'})
 assert.throws(()=>f.open().admitFresh(high(1)),{code:'PAIR_UPDATE_WIN_REVISION_ORIGIN'})
 const a=store.admitFresh(high(1));assert.equal(a.generation,1);assert(a.highWater.equals(high(1)));assert.equal(a.intent,null)
 assert.throws(()=>store.admitFresh(high(1)),{code:'PAIR_UPDATE_WIN_REVISION_ORIGIN'})
 const initial=new Map(f.files),b=store.publish('high-water',high(2),h(high(1)),a.snapshotStamp)
 assert.equal(b.digest,h(high(2)));assert.equal(b.snapshot.generation,2)
 assert.throws(()=>store.publish('intent',intent(2,'preparing'),null,a.snapshotStamp),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
 const c=store.publish('intent',intent(2,'preparing'),null,b.snapshot.snapshotStamp)
 assert.equal(c.digest,h(intent(2,'preparing')));assert.notEqual(c.digest,c.snapshot.revisionDigest)
 const d=store.publish('intent',intent(2,'live-staged'),c.digest,c.snapshot.snapshotStamp)
 assert.equal(d.snapshot.generation,4);assert(d.snapshot.highWater.equals(high(2)))
 const e=store.publish('intent',intent(2,'rollback-verified'),d.digest,d.snapshot.snapshotStamp)
 const final=store.publish('intent',intent(2,'rolled-back'),e.digest,e.snapshot.snapshotStamp)
 assert.deepEqual(f.open().inspect(),final.snapshot);assert(final.snapshot.highWater.equals(high(2)))
 for(const [name,witness] of initial)assert.deepEqual(f.files.get(name),witness)
 assert(f.deleted.every(n=>n==='publication.pending.json'))
 assert.equal(f.files.size,1+2*6)
 assert.throws(()=>store.publish('high-water',high(1),h(high(2)),final.snapshot.snapshotStamp),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
})
test('V2 raw-head adapter cannot change role with stale combined inventory, lower head, or foreign intent target; idempotence has no write',()=>{
 const f=revisionFixture(),s=f.open(true),a=s.admitFresh(high(1))
 const none=f.writes.length
 assert.throws(()=>s.publish('intent',intent(2,'preparing'),null,a.snapshotStamp),{code:'PAIR_UPDATE_WIN_REVISION_INVALID'})
 assert.throws(()=>s.publish('high-water',high(1),h(high(1)),h('foreign')), {code:'PAIR_UPDATE_STARTUP_CONFLICT'})
 assert.equal(s.publish('high-water',high(1),h(high(1)),a.snapshotStamp).snapshot.snapshotStamp,a.snapshotStamp)
 assert.equal(f.writes.length,none)
 const b=s.publish('high-water',high(5),h(high(1)),a.snapshotStamp)
 assert.throws(()=>s.publish('high-water',high(2),h(high(5)),b.snapshot.snapshotStamp),{code:'PAIR_UPDATE_ROLLBACK'})
 // A physical identity change even with identical bytes invalidates the
 // previously witnessed combined snapshot, not just the role's raw digest.
 f.files.get('revision-0001-commit.json').identity.id='different'
 assert.throws(()=>s.publish('intent',intent(5,'preparing'),null,b.snapshot.snapshotStamp),{code:'PAIR_UPDATE_STARTUP_CONFLICT'})
})
test('V2 unknown after native publication/readback before acknowledgment retains marker; cold refuses instead of accepting valid newest or older state',()=>{
 for(const failAt of ['pending','commit','retire']){
  let enabled=false
  const f=revisionFixture({fault(point,name){if(!enabled)return
   if(failAt==='retire'?point==='before-retire':point==='after-create'&&name==='revision-0002-'+failAt+'.json')throw Object.assign(Error('controlled interruption'),{code:'EIO'})}})
  const s=f.open(true),a=s.admitFresh(high(1)),prior=new Map(f.files)
  enabled=true
  assert.throws(()=>s.publish('high-water',high(2),h(high(1)),a.snapshotStamp),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
  assert(f.files.has('publication.pending.json'))
  assert.throws(()=>f.open().inspect(),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
  assert.throws(()=>s.inspect(),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
  for(const [name,witness] of prior)assert.deepEqual(f.files.get(name),witness)
 }
})
test('V2 death after exact marker retirement is readback-committed but never install permission',()=>{
 let enabled=false
 const f=revisionFixture({fault(point){if(enabled&&point==='after-retire')throw Object.assign(Error('controlled loss of ack'),{code:'EIO'})}})
 const s=f.open(true),a=s.admitFresh(high(1));enabled=true
 assert.throws(()=>s.publish('high-water',high(2),h(high(1)),a.snapshotStamp),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
 assert(!f.files.has('publication.pending.json'))
 assert(f.open().inspect().highWater.equals(high(2)))
 assert.throws(()=>s.inspect(),{code:'PAIR_UPDATE_WIN_PUBLICATION_UNKNOWN'})
})
test('V2 missing genesis, origin, gap, changed latest or residue refuse; cold cannot reinitialize admitted store',()=>{
 for(const kind of ['genesis','origin','gap','latest','residue']){
  const f=revisionFixture(),s=f.open(true),a=s.admitFresh(high(1))
  s.publish('high-water',high(2),h(high(1)),a.snapshotStamp)
  if(kind==='genesis'){f.files.delete('revision-0001-pending.json');f.files.delete('revision-0001-commit.json')}
  if(kind==='origin')f.files.delete('origin.json')
  if(kind==='gap')f.files.delete('revision-0001-pending.json')
  if(kind==='latest')f.files.get('revision-0002-commit.json').raw=raw({invalid:true})
  if(kind==='residue')f.files.set('.pair-revision-x.partial',f.files.get('origin.json'))
  assert.throws(()=>f.open().inspect())
  assert.throws(()=>f.open().admitFresh(high(1)),{code:'PAIR_UPDATE_WIN_REVISION_ORIGIN'})
  assert.throws(()=>s.admitFresh(high(1)),{code:'PAIR_UPDATE_WIN_REVISION_ORIGIN'})
 }
})
test('V2 native source uses explicit fixture-only owner boundary, only fixed no-overwrite creation/marker retirement, original owner authority',()=>{
 assert.equal(windowsUpdateRevisionDirectory,'.pair-update-metadata-v2')
 const source=readFileSync(new URL('./windows-update-publication.mjs',import.meta.url),'utf8'),native=source.slice(source.indexOf('function makeWindowsRevisionIO'))
 assert.match(native,/k\.move\(extended\(stage\),extended\(destination\),8\)/)
 assert.match(native,/path\.join\(parent,revisionMarker\)/)
 assert.match(native,/k\.setInfo\(h,4,disposition,disposition\.length\)/)
 assert.match(native,/current\.raw\.equals\(expected\.raw\)/)
 assert.match(native,/same\(fresh.identity,final.identity\)/)
 assert.doesNotMatch(native,/k\.replace\(|SetSecurityInfo|SetNamedSecurityInfo|unlinkSync/)
 assert.match(native,/consumeFreshAdmission\(\);checkOwner\(\)/)
 assert.match(native,/authority\.revision===true/)
 assert.match(native,/PAIR-C-R/);assert.match(native,/process\.env\.PAIR_CANONICAL_WINDOWS_UPDATE_FIXTURE==='1'/)
 assert.match(source,/export function createWindowsUpdateMetadataPublication\(\)\{[\s\S]*?fail\('PAIR_UPDATE_WIN_REVISION_ORIGIN'\)/)
 assert.match(source,/authority\.revision!==true/)
 if(process.platform!=='win32'){
  assert.throws(()=>createWindowsUpdateRevisionPublication({},admitted),{code:'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED'})
  assert.throws(()=>requireWindowsUpdateRevisionPublication({},'/tmp/profile'),{code:'PAIR_UPDATE_WIN_PLATFORM_UNQUALIFIED'})
 }
})
