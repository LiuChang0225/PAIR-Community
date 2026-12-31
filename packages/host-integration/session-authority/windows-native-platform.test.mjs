/** Real Windows x64 local-NTFS qualification. Do not run on an existing
 * installed profile. Mac skip is not Windows acceptance or migration proof. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,realpath,readFile,writeFile,link,symlink,rename,lstat} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {release as osRelease} from 'node:os'
import {once} from 'node:events'
import {openWindowsProfileAuthority} from '@pair/session-authority/windows-native'
const native=process.platform==='win32'&&process.arch==='x64'
const build=native?Number(osRelease().split('.')[2]):0
const supported=native&&build>=26100
const parent=process.env.PAIR_WINDOWS_NATIVE_TEST_ROOT
const stageName='.pair-metadata-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.tmp'
const finalName='.pair-session-metadata-v5.intent.json'
const code=code=>({name:'WindowsAuthorityError',code})
async function scratch(){
 assert(parent,'existing isolated qualification root required')
 return realpath(await mkdtemp(join(parent,'ntfs-profile-')))
}
async function readExact(scope,file){
 const h=scope.openRead(file)
 try{
  const a=h.stat(),bytes=Buffer.alloc(Number(a.size)+1);let offset=0
  while(offset<bytes.length){const {bytesRead}=await h.read(bytes,offset,bytes.length-offset,offset);if(!bytesRead)break;offset+=bytesRead}
  const b=h.stat();assert.equal(offset,Number(a.size));assert.deepEqual([a.identity,a.size,a.mtimeNs,a.ctimeNs],[b.identity,b.size,b.mtimeNs,b.ctimeNs])
  return {identity:a.identity,bytes:bytes.subarray(0,offset)}
 }finally{await h.close()}
}
async function publishObserved(scope,stage,destination,label){
 try{return await scope.publishNew(stage,destination)}
 catch(error){
  // Fixed synthetic test label and bounded diagnostic, never a filename,
  // handle or arbitrary exception string. Preserve the original failure.
  if(error.publicationDiagnostic)console.log(JSON.stringify({publication:label,code:error.code,...error.publicationDiagnostic}))
  throw error
 }
}
async function writeAll(h,bytes,position=0){
 let offset=0
 while(offset<bytes.length){const {bytesWritten}=await h.write(bytes,offset,bytes.length-offset,position+offset);assert(bytesWritten>0);offset+=bytesWritten}
 await h.sync()
}
async function spawnChild(root,kind){
 const module=import.meta.resolve('@pair/session-authority/windows-native')
 const script=`
 import {openWindowsProfileAuthority} from ${JSON.stringify(module)};
 import {join} from 'node:path';
 const [root,kind]=process.argv.slice(1);
 try {
  const scope=await openWindowsProfileAuthority(root);
  if(kind==='crash-stage'||kind==='crash-published'){
   const file=scope.createStage(join(root,${JSON.stringify(stageName)}));
   await file.write(Buffer.from('synthetic exact bytes'),0,21,0);await file.sync();
   const id=kind==='crash-published'?(await scope.publishNew(file,join(root,${JSON.stringify(finalName)}))).identity:file.stat().identity;
   process.stdout.write('READY '+id+'\\n');setInterval(()=>{},1000);
  }else {await scope.close();process.stdout.write('ACQUIRED\\n')}
 }catch(error){process.stdout.write((error.code||'UNKNOWN')+'\\n');process.exitCode=2}
 `
 const child=spawn(process.execPath,['--input-type=module','-e',script,root,kind],{
  cwd:root,env:{PATH:process.env.PATH||'',SystemRoot:process.env.SystemRoot||'',TEMP:parent,TMP:parent,HOME:parent,USERPROFILE:parent},windowsHide:true,stdio:['ignore','pipe','pipe']
 })
 const result=once(child,'close')
 let out='',error=''
 child.stdout.on('data',x=>{out+=x.toString()})
 child.stderr.on('data',x=>{error+=x.toString()})
 const wait=async()=>{
  const end=Date.now()+10_000
  while(Date.now()<end){if(out.includes('\n'))return out.trim();if(child.exitCode!==null)break;await new Promise(r=>setTimeout(r,20))}
  throw Error('PAIR_WIN_CHILD_NOT_READY '+error.slice(0,200))
 }
 return {child,result,wait}
}
test('actual older Windows x64 reports typed directory capability unavailable, no lock file created',{skip:!native||supported},async()=>{
 const root=await scratch()
 await assert.rejects(openWindowsProfileAuthority(root),code('PAIR_WIN_DIRECTORY_API_UNQUALIFIED'))
 await assert.rejects(lstat(join(root,'.pair-session-metadata-v5.lock')),{code:'ENOENT'})
})
async function adversarialStageRename(root,stage){
 const script=`
 import {rename,unlink,writeFile} from 'node:fs/promises';
 import {join,dirname} from 'node:path';
 const [root,stage]=process.argv.slice(1),denied=[];
 for(const [name,attempt] of [['renameSameParent',()=>rename(stage,join(dirname(stage),'stolen-stage-same-parent'))],['rename',()=>rename(stage,join(root,'stolen-stage'))],['unlink',()=>unlink(stage)],['write',()=>writeFile(stage,'foreign')]]){
  try{await attempt();process.stdout.write('UNSAFE:'+name+'\\n');process.exit(3)}catch{denied.push(name)}
 }
 process.stdout.write('DENIED:'+denied.join(',')+'\\n');
 `
 const child=spawn(process.execPath,['--input-type=module','-e',script,root,stage],{cwd:root,windowsHide:true,
  env:{PATH:process.env.PATH||'',SystemRoot:process.env.SystemRoot||'',TEMP:parent,TMP:parent,HOME:parent,USERPROFILE:parent},stdio:['ignore','pipe','pipe']})
 let out='';child.stdout.on('data',x=>{out+=x.toString()})
 const end=once(child,'close'),timer=setTimeout(()=>child.kill(),10_000)
 try{assert.equal((await end)[0],0);assert.equal(out.trim(),'DENIED:renameSameParent,rename,unlink,write')}
 finally{clearTimeout(timer);if(child.exitCode===null)child.kill()}
}
test('actual NTFS profile lease across processes, ancestor pin, no reparse or hard link, exact physical file identity', {skip:!supported,timeout:30_000},async()=>{
 const root=await scratch(),outside=await scratch()
 const docs=join(root,'docs');await mkdir(docs);const file=join(docs,'file.jsonl');await writeFile(file,'original')
 await writeFile(join(outside,'outside.jsonl'),'outside bytes')
 const junction=join(root,'junction');await symlink(outside,junction,'junction')
 const hard=join(root,'hard-source');await writeFile(hard,'same');await link(hard,join(root,'hard-alias'))
 const scope=await openWindowsProfileAuthority(root)
 try{
  assert.match(scope.rootIdentity,/^\d+:\d+$/)
  const peer=await spawnChild(root,'lock-only');try{assert.equal(await peer.wait(),'PAIR_WIN_LEASE_BUSY');assert.equal((await peer.result)[0],2)}
  finally{if(peer.child.exitCode===null)peer.child.kill()}
  assert.throws(()=>scope.openRead(join(junction,'outside.jsonl')),code('PAIR_WIN_PATH_UNQUALIFIED'))
  assert.throws(()=>scope.openRead(hard),code('PAIR_WIN_FILE_ID_UNQUALIFIED'))
  // Actual different-owner stage tokens and arbitrary caller objects cannot
  // authorize any native rename, even with a valid destination in this root.
  const foreign=await openWindowsProfileAuthority(outside)
  try{
   const foreignStage=foreign.createStage(join(outside,stageName))
   try{
    await writeAll(foreignStage,Buffer.from('foreign stage'))
    const id=foreignStage.stat().identity
    await assert.rejects(scope.publishNew(foreignStage,join(root,finalName)),code('PAIR_WIN_PUBLICATION_UNQUALIFIED'))
    await assert.rejects(scope.publishNew({},join(root,finalName)),code('PAIR_WIN_FILE_AUTHORITY_REQUIRED'))
    assert.equal(foreignStage.stat().identity,id);scope.assertCurrent();foreign.assertCurrent()
   }finally{await foreignStage.close()}
  }finally{await foreign.close()}
  assert.equal(await readFile(join(outside,stageName),'utf8'),'foreign stage')
  await assert.rejects(lstat(join(root,finalName)),{code:'ENOENT'})
  const bound=join(root,'sessions-v5','bound');await scope.ensureDirectory(bound)
  await rename(bound,join(root,'sessions-v5','previous-bound'));await mkdir(bound)
  assert.throws(()=>scope.createStage(join(bound,'.pair-v5-publish-'+randomUUID())),code('PAIR_WIN_STORAGE_CHANGED'))
  const h=scope.openRead(file)
  try{
   await assert.rejects(rename(docs,join(root,'renamed')))
   await assert.rejects(scope.close(),code('PAIR_WIN_LEASE_IN_USE'))
   const stat=h.stat();assert.equal(stat.nlink,1n);assert(stat.isFile())
   const bytes=Buffer.alloc(8);assert.equal((await h.read(bytes,0,8,0)).bytesRead,8);assert.equal(bytes.toString(),'original')
  }finally{await h.close()}
 }finally{await scope.close()}
 const after=await openWindowsProfileAuthority(root);assert.equal(after.rootIdentity,scope.rootIdentity);await after.close()
 assert.equal(await readFile(join(outside,'outside.jsonl'),'utf8'),'outside bytes')
 assert.equal(await readFile(file,'utf8'),'original')
})
test('actual NTFS metadata and V5 staged same-handle publish/append, native V4 zstd bytes retained, original Win32 session lease reused', {skip:!supported,timeout:30_000},async()=>{
 const root=await scratch()
 const {Context}=await import('@deepseek-ai/cordis')
 const {buildSessionHeader,SessionSeq}=await import('@deepseek-ai/dsh-session')
 const {default:SessionStore}=await import('@deepseek-ai/dsh-session-store')
 const {default:PersistedSessionData}=await import('@deepseek-ai/dsh-session-data-persisted')
 const Jsonl=await import('@deepseek-ai/dsh-session-persistence-jsonl')
 const {SessionWriteLease,LEASE_FILENAME,eventLines}=Jsonl
 const {encodeV5Header}=await import('@pair/session-authority')
 const {decodeV5Body,openV5BodyStore}=await import('@pair/session-authority/body')
 const {acquireMetadataLease}=await import('@pair/session-metadata')
 const oldId='session-'+randomUUID(),ctx=new Context()
 let oldPath,oldBytes
 try{
  await ctx.plugin(SessionStore);await ctx.plugin(PersistedSessionData);await ctx.plugin(Jsonl,{root:join(root,'sessions')})
  const writer=await ctx.sessionPersistence.create(buildSessionHeader(oldId))
  try{await writer.append([{type:'turn/start',seq:SessionSeq(0),time:1,data:{turn:1}}]);await writer.flush()}finally{await writer.close()}
  oldPath=await realpath((await ctx.sessionPersistence.stat(oldId)).location.path)
  assert(oldPath.endsWith('.jsonl.zstd'))
  oldBytes=await readFile(oldPath)
 }finally{await ctx.fiber.dispose()}
 const scope=await openWindowsProfileAuthority(root)
 let committed
 try{
  const before=await readExact(scope,oldPath);assert.deepEqual(before.bytes,oldBytes)
  assert.throws(()=>scope.openWrite(oldPath),code('PAIR_WIN_LEGACY_READ_ONLY'))
  await scope.ensureDirectory(join(root,'sessions-v5','project','session-dir'))
  const sessionDir=join(root,'sessions-v5','project','session-dir'),sid='session-'+randomUUID()
  // The genuine Win32 writer lease is a named semaphore, not session.lock.
  const lease=await SessionWriteLease.acquire(sessionDir,sid)
  try{
   await assert.rejects(SessionWriteLease.acquire(sessionDir,sid))
   await assert.rejects(lstat(join(sessionDir,LEASE_FILENAME)),{code:'ENOENT'})
   const header=encodeV5Header(buildSessionHeader(sid),{engineId:'pi',engineContractVersion:1,recoveryId:randomUUID()})
   const final=join(sessionDir,'session-v5.jsonl'),stagePath=join(sessionDir,'.pair-v5-publish-'+randomUUID()),stage=scope.createStage(stagePath)
   try{
    // No native publication until flushed and within the very same held
    // physical parent; these refusals leave the stage and owner usable.
    const staged=stage.stat().identity
    await assert.rejects(scope.publishNew(stage,final),code('PAIR_WIN_PUBLICATION_UNQUALIFIED'))
    await writeAll(stage,header)
    await assert.rejects(scope.publishNew(stage,join(root,finalName)),code('PAIR_WIN_PUBLICATION_UNQUALIFIED'))
    assert.equal(stage.stat().identity,staged);scope.assertCurrent()
    await adversarialStageRename(root,stagePath);assert.equal(stage.stat().identity,staged)
    committed=await publishObserved(scope,stage,final,'nested-v5');assert.equal(committed.identity,staged)
    assert.equal(committed.kind,'published-held-handle-process-observed')
    await assert.rejects(scope.publishNew(stage,final),code('PAIR_WIN_PUBLICATION_UNQUALIFIED'))
    await assert.rejects(stage.write(Buffer.from('x'),0,1,0),code('PAIR_WIN_FILE_READ_ONLY'))
   }finally{await stage.close()}
   const append=scope.openWrite(final)
   const events=[{type:'turn/start',seq:SessionSeq(0),time:1,data:{turn:1}},{type:'turn/end',seq:SessionSeq(1),time:2,data:{turn:1,reason:{kind:'completed'}}}]
   const rows=Buffer.from(eventLines(events)+'\n')
   try{
    assert.equal(append.stat().identity,committed.identity)
    await writeAll(append,rows,header.length)
    // Simulate a torn tail before commit: recover to known complete bytes,
    // without a second path writer or reinterpreting old physical V4.
    await writeAll(append,Buffer.from('torn'),header.length+rows.length)
    await append.truncate(header.length+rows.length);await append.sync()
   }finally{await append.close()}
   const durable=await readExact(scope,final)
   assert.equal(durable.identity,committed.identity)
   assert.deepEqual(decodeV5Body(durable.bytes,sid).events,events)
  }finally{await lease.release()}
  const metadata=scope.createStage(join(root,'.pair-metadata-'+randomUUID()+'.tmp'))
  try{
   await writeAll(metadata,Buffer.from('{"candidate":true}\n'))
   await publishObserved(scope,metadata,join(root,finalName),'root-marker')
  }finally{await metadata.close()}
  assert.equal((await readExact(scope,join(root,finalName))).bytes.toString(),'{"candidate":true}\n')
  assert.deepEqual((await readExact(scope,oldPath)).bytes,oldBytes)
 }finally{await scope.close()}
 // Source qualification is not product activation. Both old production gates
 // still refuse Windows until this entire native authority is qualified.
 await assert.rejects(acquireMetadataLease(root),{code:'PAIR_METADATA_PLATFORM_UNQUALIFIED'})
 await assert.rejects(openV5BodyStore({profileRoot:root,legacyPersistenceId:'unused',backend:'jsonl',compression:'none'}),{code:'PAIR_SESSION_PLATFORM_UNQUALIFIED'})
 assert.deepEqual(await readFile(oldPath),oldBytes)
})
test('actual NTFS no-replace and uncertain outcome blocks further writes; actual process death cold reacquires existing lock', {skip:!supported,timeout:40_000},async()=>{
 const root=await scratch()
 await writeFile(join(root,finalName),'existing')
 const scope=await openWindowsProfileAuthority(root),stage=scope.createStage(join(root,stageName))
 try{
  await writeAll(stage,Buffer.from('replacement'))
  await assert.rejects(publishObserved(scope,stage,join(root,finalName),'existing-marker'),error=>{
   assert.equal(error.code,'PAIR_WIN_DESTINATION_EXISTS')
   assert.equal(error.name,'WindowsAuthorityError')
   assert.equal(error.publicationDiagnostic?.stage,'nt-set-rename-info')
   assert.equal(error.publicationDiagnostic?.cause,'PAIR_WIN_DESTINATION_EXISTS')
   assert.equal(error.publicationDiagnostic?.ntStatus,0xc0000035)
   assert.equal(error.publicationDiagnostic?.win32Error,null)
   return true
  })
  assert.throws(()=>scope.assertCurrent(),code('PAIR_WIN_AUTHORITY_REQUIRED'))
  await assert.rejects(scope.publishNew(stage,join(root,finalName)),code('PAIR_WIN_FILE_AUTHORITY_REQUIRED'))
  await assert.rejects(stage.write(Buffer.from('x'),0,1,0),code('PAIR_WIN_FILE_AUTHORITY_REQUIRED'))
 }finally{await stage.close();await scope.close()}
 assert.equal(await readFile(join(root,finalName),'utf8'),'existing')
 assert.equal(await readFile(join(root,stageName),'utf8'),'replacement')
 for(const kind of ['crash-stage','crash-published']){
  const r=await scratch(),peer=await spawnChild(r,kind)
  let expected
  try{const line=await peer.wait();assert.match(line,/^READY \d+:\d+$/);expected=line.slice(6);assert(peer.child.kill());await peer.result}
  finally{if(peer.child.exitCode===null)peer.child.kill()}
  const cold=await openWindowsProfileAuthority(r)
  try{
   if(kind==='crash-stage'){
    await assert.rejects(lstat(join(r,finalName)),{code:'ENOENT'})
    const observed=await readExact(cold,join(r,stageName));assert.equal(observed.identity,expected);assert.equal(observed.bytes.toString(),'synthetic exact bytes')
   }else{
    const observed=await readExact(cold,join(r,finalName));assert.equal(observed.identity,expected);assert.equal(observed.bytes.toString(),'synthetic exact bytes')
   }
  }finally{await cold.close()}
 }
})
