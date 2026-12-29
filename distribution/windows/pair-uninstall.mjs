/** Local uninstall of the selected, exact, approved Windows runtime.
 * Never recursively delete a profile, runtime root, old version or unknown file.
 * This is not a tamper-proof transaction against a concurrent same-user writer.
 * The carrier's normal Stop + installation ownership lock serialize PAIR itself.
 */
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmdirSync, unlinkSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

const markerName='carrier-owner.json', pointerName='current.json', statusName='status.json', manifestName='pair-runtime-prototype.json'
const stableNames=new Set(['node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json','pair-carrier.mjs','Start.bat','Stop.bat','pair.ico','pair-install-web.mjs','pair-install-ui.html','Uninstall.bat','pair-uninstall.mjs','carrier.json'])
const localMinimum=['node.exe','NODE-LICENSE.txt','NODE-PROVENANCE.json','pair-carrier.mjs','pair-uninstall.mjs','pair-install-web.mjs','pair-install-ui.html','Uninstall.bat','pair.ico','carrier.json']
const pins=['pair','dsh','provider','node','platform','arch','manifestSha256','archiveSha256']
const same=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b
const below=(root,p)=>{const r=relative(root,p);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)}
const overlap=(a,b)=>same(a,b)||below(a,b)||below(b,a)
const hash=b=>createHash('sha256').update(b).digest('hex')
const digestPattern=/^[a-f0-9]{64}$/
function stat(p){try{return lstatSync(p,{bigint:true})}catch(e){if(e.code==='ENOENT')return null;throw e}}
function fingerprint(s){return [s.dev,s.ino,s.mode,s.size,s.mtimeNs,s.ctimeNs,s.birthtimeNs]}
function identity(s){return [s.dev,s.ino]}
function physicalFile(p){const s=stat(p);assert(s?.isFile()&&!s.isSymbolicLink()&&same(realpathSync(p),p),'Uninstall file identity is not physical');return s}
function physicalDir(p){const s=stat(p);assert(s?.isDirectory()&&!s.isSymbolicLink()&&same(realpathSync(p),p),'Uninstall directory identity is not physical');return s}
function readPhysical(p){
 const before=physicalFile(p),bytes=readFileSync(p)
 assert.deepEqual(fingerprint(physicalFile(p)),fingerprint(before),'Uninstall record changed while reading')
 return {bytes,stat:before}
}
function safeName(name){
 assert(typeof name==='string'&&name.length>0&&!name.startsWith('/')&&!name.includes('\\'),'Invalid uninstall inventory path')
 for(const part of name.split('/')){
   assert(part&&part!=='.'&&part!=='..'&&!/[<>:"|?*\u0000-\u001f]/.test(part)&&!/[ .]$/.test(part),'Unsafe uninstall inventory component')
   assert(!/^(?:con|conin\$|conout\$|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part),'Reserved Windows uninstall inventory path')
 }
 return name
}
function safePath(root,name){
 safeName(name);const p=resolve(root,name)
 assert(below(root,p),'Uninstall inventory escaped exact runtime')
 return p
}
function fileEntry(entry){
 assert(entry&&Number.isSafeInteger(entry.size)&&entry.size>=0&&digestPattern.test(entry.sha256),'Invalid uninstall file record')
 return entry
}
function junctionTarget(raw){
 // Same DOS path interpretation as the pinned runtime's Windows verifier.
 if(process.platform!=='win32')return resolve(raw)
 const plain=raw.startsWith('\\\\?\\')?raw.slice(4):raw.startsWith('\\??\\')?raw.slice(4):raw
 assert(/^[A-Za-z]:\\/.test(plain),'Non-local uninstall junction target')
 return resolve(plain)
}
async function fileSha(path){
 const digest=createHash('sha256')
 for await(const block of createReadStream(path))digest.update(block)
 return digest.digest('hex')
}
function assertPinnedRelease(release){
 assert(release?.platform==='win32'&&typeof release.arch==='string'&&typeof release.node==='string'&&
   typeof release.pair==='string'&&typeof release.provider==='string'&&typeof release.dsh==='string'&&
   typeof release.version==='string'&&/^[a-f0-9]{7,40}$/.test(release.version)&&
   digestPattern.test(release.manifestSha256)&&digestPattern.test(release.archiveSha256),'Exact approved uninstall release pins required')
}
function verifyTypedManifest(m,release,runtime){
 assert(m?.schema===1&&m.kind==='PAIR-Web-Pi-runtime-prototype','Unexpected uninstall manifest')
 for(const key of pins.slice(0,6))assert.equal(m[key],release[key],'Uninstall runtime release mismatch')
 for(const key of ['files','links','linkTypes'])assert(m[key]&&typeof m[key]==='object'&&!Array.isArray(m[key]),'Malformed uninstall inventory')
 assert(Object.keys(m.links).length===Object.keys(m.linkTypes).length,'Missing typed uninstall aliases')
 const leaf=new Map(), dirs=new Map(), files=[], aliases=[]
 const add=(name,type)=>{safeName(name);const key=name.toUpperCase()
   assert(!leaf.has(key),'Case-insensitive uninstall path collision')
   leaf.set(key,{name,type})
   const parts=name.split('/')
   for(let i=1;i<parts.length;i++){const path=parts.slice(0,i).join('/'),fold=path.toUpperCase()
     assert(!dirs.has(fold)||dirs.get(fold)===path,'Case-insensitive uninstall directory collision')
     dirs.set(fold,path)
   }
   if(process.platform==='win32')assert(safePath(runtime,name).length<=240,'Unsafe uninstall path length')
 }
 add(manifestName,'manifest')
 for(const [name,entry] of Object.entries(m.files)){
   add(name,'file');fileEntry(entry);files.push({name,entry})
 }
 for(const [name,target] of Object.entries(m.links)){
   add(name,'alias');safeName(target);aliases.push({name,target,type:m.linkTypes[name]})
 }
 for(const key of dirs.keys())assert(!leaf.has(key),'Uninstall leaf used as ancestor')
 for(const item of aliases){
   const {target,type,name}=item
   assert(type==='junction'||type==='copy','Unsupported uninstall alias type')
   assert(type==='junction'?dirs.get(target.toUpperCase())===target:Object.hasOwn(m.files,target),'Uninstall alias target is not retained inventory')
   assert(!target.startsWith(name+'/'),'Uninstall alias target cannot be a descendant')
 }
 assert(Object.hasOwn(m.files,'pair-runtime-prototype.mjs'),'Missing pinned runtime launcher record')
 return {leaf,dirs,files,aliases}
}
// Exact source envelope checked against the physical installed descriptor,
 // even for residual cleanup with no pointer. Matching runtime/version alone
 // does not identify an approved set of installer / uninstaller files.
function ownedEnvelope(base,pointer,expected){
 const pin=expected?.['carrier.json'],path=join(base,'carrier.json')
 assert(pin&&Number.isSafeInteger(pin.bytes)&&pin.bytes>=0&&digestPattern.test(pin.sha256),'Exact approved carrier descriptor pin required')
 if(!stat(path)){
   assert(!pointer&&![...stableNames].some(n=>stat(join(base,n))),'Missing installed carrier descriptor: matching approved package required')
   return null // Idempotent after external cleanup; no authority to touch even a shortcut.
 }
 const record=readPhysical(path)
 assert(record.bytes.length===pin.bytes&&hash(record.bytes)===pin.sha256,'Installed carrier descriptor checksum mismatch: matching approved package required')
 if(pointer)assert.equal(JSON.parse(pointer.bytes).carrierDescriptorSha256,pin.sha256,'Selected carrier descriptor checksum mismatch: matching approved package required')
 return record
}
function verifyPointer(base,record,release,carrierVersion,physicalPath,ownership){
 const {identity:communityIdentity,runtimeRootSelection,assertMarker}=ownership
 const p=JSON.parse(record.bytes)
 assert(p?.kind===communityIdentity.pointerKind&&p.carrierVersion===carrierVersion,'Use the approved package for the selected installation')
 for(const key of pins)assert.equal(p[key],release[key],'Use the approved package for the selected installation')
 assert(typeof p.runtimeRoot==='string'&&typeof p.runtime==='string'&&isAbsolute(p.runtimeRoot)&&isAbsolute(p.runtime),'Invalid uninstall pointer paths')
 assert(same(resolve(p.runtimeRoot),p.runtimeRoot)&&same(resolve(p.runtime),p.runtime),'Uninstall pointer paths are not canonical')
 // Preserve preflight overlap rejection before any path inspection, even
 // when a foreign path would also fail the Community namespace rule.
 assert(!overlap(p.runtimeRoot,join(base,'data'))&&!same(p.runtime,base)&&!below(p.runtime,base),'Uninstall runtime/profile overlap')
 if(process.platform==='win32')runtimeRootSelection(base,p.runtimeRoot)
 const root=physicalPath(p.runtimeRoot),runtime=physicalPath(p.runtime)
 assert(same(root,p.runtimeRoot)&&same(runtime,p.runtime)&&same(dirname(runtime),root),'Uninstall runtime is not a direct physical version child')
 assert(!overlap(root,join(base,'data'))&&!same(runtime,base)&&!below(runtime,base),'Uninstall runtime/profile overlap')
 assertMarker(join(root,communityIdentity.runtimeMarker),communityIdentity.runtimeKind,base,root)
 const name=basename(runtime),suffix=name.slice(release.version.length)
 assert(name===release.version||name.startsWith(release.version)&&/^-[a-f0-9]{4}$/.test(suffix),'Uninstall runtime is not the selected release version directory')
 physicalDir(root);physicalDir(runtime)
 const manifestRecord=readPhysical(join(runtime,manifestName))
 assert.equal(hash(manifestRecord.bytes),release.manifestSha256,'Uninstall manifest checksum mismatch')
 const m=JSON.parse(manifestRecord.bytes),inventory=verifyTypedManifest(m,release,runtime)
 assert.deepEqual(p.installVerification,{
   schema:1,policy:'full-install-verification',manifestSha256:release.manifestSha256,archiveSha256:release.archiveSha256,
   launcherSha256:m.files['pair-runtime-prototype.mjs'].sha256,files:inventory.files.length,aliases:inventory.aliases.length
 },'Uninstall requires the exact verified installation receipt')
 return {root,runtime,m,inventory,manifestRecord}
}
function assertNoPendingRecords(base){
 assert(!readdirSync(base).some(name=>/^\.pair-uninstall-record-[a-f0-9-]{36}\.json$/i.test(name)),
   'Previous uninstall incomplete; repair using the approved package and contact IT to assess retained uninstall records before retrying')
}
function assertUnchanged(p,expected,dir=false){
 const now=dir?physicalDir(p):physicalFile(p)
 assert.deepEqual(dir?identity(now):fingerprint(now),dir?identity(expected):fingerprint(expected),'Uninstall entry changed after preflight')
}
function strictAlias(runtime,m,item){
 const p=safePath(runtime,item.name),target=safePath(runtime,item.target)
 if(item.type==='junction'){
   physicalDir(target)
   const s=stat(p)
   assert(s?.isSymbolicLink(),'Uninstall junction is not an alias')
   // Native target is read from the link itself; no traversal into the alias.
   assert(same(junctionTarget(readlinkSync(p)),target)&&same(realpathSync(p),target),'Uninstall junction target mismatch')
   return s
 }
 return physicalFile(p)
}
async function auditRegular(path,entry){
 const before=physicalFile(path)
 assert.equal(before.size,BigInt(entry.size),'Uninstall file size differs from approved inventory')
 assert.equal(await fileSha(path),entry.sha256,'Uninstall file checksum differs from approved inventory')
 assertUnchanged(path,before)
 return before
}
function progressEmitter(callback,total,phase){
 let completed=0,last=performance.now()
 callback({phase,completed,total})
 return ()=>{
   completed++
   if(completed===total||performance.now()-last>=1000){last=performance.now();callback({phase,completed,total})}
 }
}
// Verify complete exact bytes before changing the selection. Only known
// manifest-derived physical directories are ever traversed. Unknown empty
// directories are deliberately preserved; unknown nonempty/file/link fails.
export async function prepareRuntimeUninstall(selected,onProgress=()=>{}){
 const {runtime,m,inventory,manifestRecord}=selected
 const dirs=new Map([['',physicalDir(runtime)]])
 for(const name of inventory.dirs.values())dirs.set(name,physicalDir(safePath(runtime,name)))
 const residual=[]
 for(const [name,dirStat] of dirs){
   const dir=name?safePath(runtime,name):runtime
   assertUnchanged(dir,dirStat,true)
   for(const entry of readdirSync(dir)){
     const key=name?name+'/'+entry:entry,leaf=inventory.leaf.get(key.toUpperCase()),expectedDir=inventory.dirs.get(key.toUpperCase())
     if(leaf){assert.equal(key,leaf.name,'Uninstall inventory case drift');continue}
     if(expectedDir){assert.equal(key,expectedDir,'Uninstall directory case drift');continue}
     const p=join(dir,entry),s=stat(p)
     assert(s?.isDirectory()&&!s.isSymbolicLink()&&same(realpathSync(p),p)&&readdirSync(p).length===0,'Unknown file, link or nonempty directory in selected runtime; uninstall stopped without deletion')
     residual.push(key)
   }
 }
 const progress=progressEmitter(onProgress,inventory.files.length+inventory.aliases.length,'verify')
 const entries=[
   ...inventory.aliases.map(item=>({...item,alias:true})),
   ...inventory.files.map(item=>({...item,alias:false}))
 ]
 const checked=new Array(entries.length);let index=0,failure
 await Promise.all(Array.from({length:8},async()=>{
   while(!failure){
     const i=index++
     if(i>=entries.length)return
     const item=entries[i]
     try{
       const path=safePath(runtime,item.name)
       const s=item.alias&&item.type==='junction'?strictAlias(runtime,m,item):await auditRegular(path,item.alias?m.files[item.target]:item.entry)
       checked[i]={...item,path,stat:s}
       progress()
     }catch(error){failure??=error}
   }
 }))
 if(failure)throw failure
 const finalManifest=readPhysical(join(runtime,manifestName))
 assert(finalManifest.bytes.equals(manifestRecord.bytes),'Uninstall pinned manifest drift')
 assert.deepEqual(fingerprint(finalManifest.stat),fingerprint(manifestRecord.stat),'Uninstall manifest identity drift')
 return {...selected,dirs,residual,checked}
}
function parentIdentity(plan,path){
 const p=dirname(path),name=same(p,plan.runtime)?'':relative(plan.runtime,p).split(sep).join('/')
 const expected=plan.dirs.get(name)
 assert(expected,'Uninstall entry parent was not in exact plan')
 assertUnchanged(p,expected,true)
}
function removeCheckedRuntime(plan,onProgress=()=>{}){
 let removed=0
 const progress=progressEmitter(onProgress,plan.checked.length+1,'remove')
 // Every junction and copied alias is removed before any of its targets.
 // unlinkSync removes an alias, not its target; never recursively remove.
 for(const item of plan.checked){
   parentIdentity(plan,item.path)
   if(item.alias&&item.type==='junction'){
     assert.deepEqual(fingerprint(strictAlias(plan.runtime,plan.m,item)),fingerprint(item.stat),'Uninstall junction changed after preflight')
   }else assertUnchanged(item.path,item.stat)
   unlinkSync(item.path);removed++;progress()
 }
 const mp=join(plan.runtime,manifestName)
 parentIdentity(plan,mp)
 assertUnchanged(mp,plan.manifestRecord.stat)
 assert.equal(hash(readFileSync(mp)),hash(plan.manifestRecord.bytes),'Uninstall manifest changed before removal')
 unlinkSync(mp);removed++;progress()
 // Only exact manifest ancestors, deepest first; retain unknown/ nonempty dirs.
 const residual=[...plan.residual]
 const dirs=[...plan.dirs.entries()].sort((a,b)=>b[0].split('/').length-a[0].split('/').length||b[0].length-a[0].length)
 for(const [name,s] of dirs){
   const p=name?safePath(plan.runtime,name):plan.runtime
   assertUnchanged(p,s,true)
   if(readdirSync(p).length!==0){if(!residual.includes(name||'.'))residual.push(name||'.');continue}
   if(name)parentIdentity(plan,p)
   rmdirSync(p) // never recursive
 }
 return {removedRuntimeFiles:removed,runtimeRemoved:!stat(plan.runtime),retainedRuntimeEntries:residual.length}
}
async function planStable(base,expected,localCarrier,retainStableFiles){
 assert(expected&&typeof expected==='object'&&!Array.isArray(expected),'Approved launcher hashes required')
 assert.deepEqual(Object.keys(expected).sort(),[...stableNames].sort(),'Exact approved stable launcher inventory required')
 const keep=new Set(retainStableFiles??[])
 for(const name of keep)assert(stableNames.has(name),'Unknown retained uninstall tool')
 if(localCarrier)for(const name of localMinimum)keep.add(name)
 else assert(keep.size===0,'External uninstall retain-list must be empty')
 const matched=[],retained=[],skipped=[]
 for(const [name,entry] of Object.entries(expected)){
   assert(stableNames.has(name),'Unknown approved stable file')
   assert(entry&&Number.isSafeInteger(entry.bytes)&&entry.bytes>=0&&digestPattern.test(entry.sha256),'Invalid approved launcher hash')
   const path=join(base,name),s=stat(path)
   if(!s)continue
   // Preserve mismatches rather than delete another application's file,
   // including stale installed carrier revisions or unrecognized links.
   try{
     const before=await auditRegular(path,{size:entry.bytes,sha256:entry.sha256})
     if(keep.has(name))retained.push(name)
     else matched.push({name,path,stat:before})
   }catch{skipped.push(name)}
 }
 for(const name of stableNames)if(!Object.hasOwn(expected,name)&&stat(join(base,name)))skipped.push(name)
 return {matched,retained,skipped}
}
/**
 * Hooks:
 * - physicalPath performs approved local/NTFS/non-synced ancestor validation,
 *   never creates directories. stop uses normal Stop receipt; lock is the
 *   existing carrier exclusive ownership lock. removeShortcut must verify
 *   target, arguments and working directory before deleting PAIR Community.lnk.
 * - ownership is the verified carrier's frozen exact validators, passed only
 *   after the sealed launcher snapshot (no reverse CLI import).
 * - expectedStableFiles is built from the approved carrier descriptor, not
 *   from current.json. localCarrier is true when the approved uninstall
 *   worker is executing its own installed Node; leave its tools intact.
 * No personal data removal option; original workspaces can be inside profile.
 */
export async function uninstallLocal({base,confirm,localCarrier=false,release,carrierVersion,expectedStableFiles,
 retainStableFiles=[],stop,lock,physicalPath,removeShortcut,onProgress=()=>{},expectedSelection,ownership}){
 assert(confirm===true,'Explicit uninstall confirmation required')
 // Only the exact verified carrier injects its existing owner validators.
 // No reverse import of a CLI awaiting this worker, and no alternate route.
 assert(ownership&&Object.isFrozen(ownership)&&ownership.identity&&Object.isFrozen(ownership.identity)&&typeof ownership.runtimeRootSelection==='function'&&typeof ownership.assertMarker==='function','Exact Community ownership validators required')
 const {identity:communityIdentity,assertMarker}=ownership
 assert(communityIdentity.ownerKind==='PAIR-Community-local-carrier'&&communityIdentity.pointerKind==='PAIR-Community-selected-runtime'&&communityIdentity.runtimeKind==='PAIR-Community-runtime-root'&&communityIdentity.runtimeMarker==='pair-community-runtime-owner.json','Exact Community ownership identity required')
 assert(typeof base==='string'&&isAbsolute(base)&&same(resolve(base),base),'Exact approved local PAIR base required')
 assertPinnedRelease(release)
 assert(typeof carrierVersion==='string'&&carrierVersion.length>0,'Exact approved carrier version required')
 assert(typeof physicalPath==='function'&&typeof stop==='function'&&typeof lock==='function'&&typeof removeShortcut==='function','Uninstall carrier ownership hooks required')
 assert(same(physicalPath(base),base),'Uninstall local base identity mismatch')
 assert(localCarrier||!below(base,realpathSync(process.execPath)),'Cannot remove the running installed Node or launcher tools')
 const baseStat=physicalDir(base),mp=join(base,markerName),marker=readPhysical(mp)
 assert.deepEqual(JSON.parse(marker.bytes),{kind:communityIdentity.ownerKind,schema:1},'Not an owned PAIR carrier base')
 assertMarker(mp,communityIdentity.ownerKind)
 const pp=join(base,pointerName),sp=join(base,statusName)
 assertNoPendingRecords(base)
 const original=stat(pp)?readPhysical(pp):null
 if(expectedSelection!==undefined){
   assert(expectedSelection==='none'||digestPattern.test(expectedSelection),'Invalid expected installation selection')
   assert((original?hash(original.bytes):'none')===expectedSelection,'Selected installation changed; confirm a fresh plan')
 }
 const envelope=ownedEnvelope(base,original,expectedStableFiles)
 if(!envelope){
   assert(!stat(sp),'Unconfirmed owner state: matching approved package required')
   return {uninstalled:true,alreadyUninstalled:true,retainedProfile:true,retainedOldVersions:true,
     removedRuntimeFiles:0,runtimeRemoved:false,retainedRuntimeEntries:0,removedStableFiles:[],retainedStableFiles:[],skippedStableFiles:[],shortcutRemoved:false}
 }
 if(original)verifyPointer(base,original,release,carrierVersion,physicalPath,ownership)
 // A malformed status link must not be used to dispatch a Stop request.
 if(stat(sp))physicalFile(sp)
 await stop(base)
 const unlock=await lock(base)
 let recordPath=null
 try{
   assert(!stat(sp),'Normal stop was not confirmed; uninstall refused')
   assertUnchanged(base,baseStat,true);assertUnchanged(mp,marker.stat)
   assertNoPendingRecords(base)
   const current=stat(pp)?readPhysical(pp):null
   assert(Boolean(current)===Boolean(original)&&(!current||current.bytes.equals(original.bytes)),'Selected installation changed during uninstall')
   const selectedEnvelope=ownedEnvelope(base,current,expectedStableFiles)
   assert(selectedEnvelope&&selectedEnvelope.bytes.equals(envelope.bytes),'Installed carrier descriptor changed during uninstall')
   assertUnchanged(join(base,'carrier.json'),envelope.stat)
   let plan=null
   if(current){
     assert.deepEqual(fingerprint(current.stat),fingerprint(original.stat),'Selected installation identity changed')
     plan=await prepareRuntimeUninstall(verifyPointer(base,current,release,carrierVersion,physicalPath,ownership),onProgress)
   }
   const stable=await planStable(base,expectedStableFiles,localCarrier,retainStableFiles)
   // Preflight complete before any destructive mutation. Selection is
   // atomically moved aside so a partial deletion never remains launchable.
   assertUnchanged(base,baseStat,true);assertUnchanged(mp,marker.stat)
   assert(!stat(sp),'PAIR became active during uninstall')
   assertNoPendingRecords(base)
   assertUnchanged(join(base,'carrier.json'),envelope.stat)
   if(current){
     assertUnchanged(pp,current.stat)
     assert(readFileSync(pp).equals(current.bytes),'Selected installation contents changed during uninstall')
     recordPath=join(base,'.pair-uninstall-record-'+randomUUID()+'.json')
     assert(!stat(recordPath),'Uninstall record already exists')
     renameSync(pp,recordPath)
   }
   const runtimeResult=plan?removeCheckedRuntime(plan,onProgress):{removedRuntimeFiles:0,runtimeRemoved:false,retainedRuntimeEntries:0}
   // Shortcut removal is independent; never delete unrelated shortcuts.
   let shortcutRemoved=false
   try{shortcutRemoved=(await removeShortcut(base))===true}catch{}
   const removedStableFiles=[],blockedStableFiles=[]
   // The descriptor is the authority for a later matched external retry.
   // Keep that receipt if even one stable removal was skipped (e.g. an
   // owned tool in use on Windows); never strand remaining tools by deleting it.
   const descriptor='carrier.json'
   const ordered=[...stable.matched.filter(i=>i.name!==descriptor),...stable.matched.filter(i=>i.name===descriptor)]
   for(const item of ordered){
     if(item.name===descriptor&&stable.skipped.length){stable.retained.push(item.name);continue}
     try{assertUnchanged(base,baseStat,true);assertUnchanged(item.path,item.stat);unlinkSync(item.path);removedStableFiles.push(item.name)}
     catch{stable.skipped.push(item.name);blockedStableFiles.push(item.name)}
   }
   if(recordPath){
     const record=readPhysical(recordPath)
     assert(record.bytes.equals(current.bytes),'Uninstall record changed; leaving residual record')
     unlinkSync(recordPath);recordPath=null
   }
   return {uninstalled:true,alreadyUninstalled:!current,retainedProfile:true,retainedOldVersions:true,
     ...runtimeResult,removedStableFiles,stableRemovalBlocked:blockedStableFiles.length>0,blockedStableFiles,retainedStableFiles:stable.retained,skippedStableFiles:[...new Set(stable.skipped)],shortcutRemoved}
 }catch(error){
   // A retained renamed pointer is diagnostic evidence only, not bootable.
   // No further paths are attempted after a destructive failure.
   if(recordPath){const partial=Error('Uninstall incomplete after selection was removed; personal data preserved. Repair with the approved package or contact IT.',{cause:error});partial.uninstallPartial=true;throw partial}
   throw error
 }finally{await unlock()}
}
