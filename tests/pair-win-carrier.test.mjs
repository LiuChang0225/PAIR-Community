import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { artwork } from '../plugins/brand/scripts/render-signature.mjs'
import { manifestBudget, safeReadyUrl, release, validateVolume, validatePathProbeResponse, makeExitReceipt, stopOutcome, snapshotPayload, projectedRuntimeBudget, bundledNode, carrierVersion, validateNodeProof, privateNodeEnvironment } from '../distribution/windows/pair-carrier.mjs'

test('readiness only accepts exact authenticated IPv4 loopback URLs',()=>{
 assert.deepEqual(safeReadyUrl('http://127.0.0.1:49273/?token=abc_DEF-123'),{port:49273,url:'http://127.0.0.1:49273/?token=abc_DEF-123'})
 for(const value of ['https://127.0.0.1:1/?token=x','http://127.0.0.1:0/?token=x','http://127.0.0.1:65536/?token=x','http://127.0.0.1.evil:123/?token=x','http://127.0.0.1:123/?token=x&next=y','http://localhost:123/?token=x','http://127.0.0.1:123/?token=x\n','http://127.0.0.1:123/'])assert.throws(()=>safeReadyUrl(value))
})
test('pinned native runtime identity and ordinary Windows path budget',()=>{
 const m={kind:'PAIR-Web-Pi-runtime-prototype',...release,files:{'package/a':{}},links:{'deps/a':'package'}}
 assert.equal(manifestBudget(m,'C:\\Users\\Chang\\AppData\\Local\\PAIR\\r\\757e21c').aliases,1)
 assert.throws(()=>manifestBudget({...m,pair:'wrong'},'D:\\PAIR'),/identity/)
 assert.throws(()=>manifestBudget({...m,files:{'../escape':{}}},'D:\\PAIR'),/Unsafe/)
 assert.throws(()=>manifestBudget({...m,files:{['a'.repeat(239)]:{}}},'D:\\PAIR'),/pinned preflight/)
 assert.throws(()=>manifestBudget({...m,files:{['a'.repeat(212)]:{}}},'C:\\Users\\runneradmin\\AppData\\Local\\PAIR\\r\\757e21c'),/too long/)
})
test('PAIR desktop ICO has fifteen exact transparent native frames of the approved rounded B mark',()=>{
 const ico=readFileSync(new URL('../distribution/windows/pair.ico',import.meta.url))
 assert.equal(ico.readUInt16LE(0),0);assert.equal(ico.readUInt16LE(2),1)
 const frameHashes={
  16:'7d04cb7a005cee4b6f9d8be4e5692deef8f449d18836c60502a6941ac1f96561',
  20:'2854c13380675de345cc52838284db2b99a08c0cfbab88a38b2aa79e7bc0bd90',
  24:'484a8f25df2807c55b59e177e39e694ae10f4854369e20b1ebd42a2f7eeaccdc',
  30:'af77671469c0058820228834e126aec1547e2e79a05fbc696f750f5c26e7c2cc',
  32:'af530962e1f0a80b4462b9821f71284f85ea092a289f8984f013ff548b391c5b',
  36:'aebff7520462feb848d93582cad8b97995d4f41804dd79b182620d6cf3c009ff',
  40:'e4280622347edb7299b27751e04f0a1b8ff1fcd691e1c12c81e2db5c98f1d807',
  48:'c8282f77c92f6f9f34d37e3ea1dda856cbaf575c462749b28a6ac6ba44571789',
  60:'72af652b235c06486b5aa5baac9090a3d11fbbe177417df7a541d41a115ce184',
  64:'a74d057073feb198c6cb7d2d8c794d1e15375ab85bee17c244e2296c48dff18b',
  72:'184aacdd1bd3b6efd482cc3f52d2429fbd201379848974145b0d9db65dc8745a',
  80:'1cc4c213c7ca3bf51ac1d45e74353bed9e87579c6b2134d23a9f61705edd3ef8',
  96:'eaba84ed6c50484681ed8dbaaf1ec08e65abf309f23faa808de5a8a98c93e5b2',
  128:'0e908a880574f6928adb9f981d8cc1d7d7a60b23503b508abb47126b6e944c04',
  256:'144e0f93698642fb356bbf58cd899dbe79d4a1fbd4e035c147fe6073e0edf6e4'
 }
 assert.equal(createHash('sha256').update(ico).digest('hex'),'9c24415d9101f0e4e73e504346da770fbb91e62b8260741f0b5134c557d40e13')
 const sizes=[]
 assert.equal(ico.readUInt16LE(4),15)
 let expectedOffset=6+16*15
 for(let i=0;i<ico.readUInt16LE(4);i++){
   const off=6+i*16,n=ico[off]||256;assert.equal(ico[off+1]||256,n);sizes.push(n)
   const size=ico.readUInt32LE(off+8),offset=ico.readUInt32LE(off+12)
   assert.equal(offset,expectedOffset);assert(size>0&&offset+size<=ico.length)
   expectedOffset=offset+size
   assert.equal(ico.readUInt16LE(off+4),1)
   const png=ico.subarray(offset,offset+size)
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
   assert.equal(ico.readUInt16LE(off+6),32)
   assert.equal(png.readUInt32BE(16),n);assert.equal(png.readUInt32BE(20),n)
   assert.deepEqual([...png.subarray(24,29)],[8,6,0,0,0]) // RGBA8, non-interlaced
   const data=[]
   for(let p=8;p+12<=png.length;){
     const len=png.readUInt32BE(p)
     if(png.toString('ascii',p+4,p+8)==='IDAT')data.push(png.subarray(p+8,p+8+len))
     p+=12+len
   }
   // The first pixel of the first scanline has zero predictor for all PNG filters.
   const rows=inflateSync(Buffer.concat(data),{maxOutputLength:n*(1+4*n)})
   assert.equal(rows.length,n*(1+4*n))
   assert.equal(rows[4],0,'The desktop/wallpaper must show through')
   assert.equal(createHash('sha256').update(png).digest('hex'),frameHashes[n])
 }
 assert.deepEqual(sizes,[16,20,24,30,32,36,40,48,60,64,72,80,96,128,256])
 assert.equal(expectedOffset,ico.length)
})

test('shortcut artwork keeps the approved app framing, ink and optical cuts without its PWA tile',()=>{
 const plate='<rect width="1024" height="1024" fill="#FFFFFF"/>'
 for(const cut of ['micro','compact','master']){
   const app=artwork('app','light',cut),desktop=artwork('desktop','light',cut)
   assert(app.includes(plate));assert(!desktop.includes('<rect'))
   assert.equal(desktop,app.replace(plate,''))
 }
})

test('local Windows drive type and NTFS are required, mapped and network rejected',()=>{
 validateVolume('Fixed','NTFS');validateVolume('Removable','NTFS')
 for(const [type,fmt] of [['Network','NTFS'],['Unknown','NTFS'],['Fixed','exFAT'],['CDRom','CDFS']])assert.throws(()=>validateVolume(type,fmt),/local NTFS/)
})
test('stop success requires matching nonce and actual requested clean exit; receipt stores no URL/token',()=>{
 const nonce='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
 const good=makeExitReceipt(nonce,true,{code:0,signal:null,url:'http://127.0.0.1:1/?token=secret'})
 assert.equal(stopOutcome(good,nonce),'normal')
 assert.equal(good.hostDisposalMs,null)
 const measured=makeExitReceipt(nonce,true,{code:0,signal:null},false,450.2)
 assert.equal(measured.hostDisposalMs,450);assert.equal(stopOutcome(measured,nonce),'normal')
 for(const invalid of [NaN,-1,Infinity,null])assert.equal(makeExitReceipt(nonce,true,{code:0,signal:null},false,invalid).hostDisposalMs,null)
 assert.equal(makeExitReceipt(nonce,true,{code:1,signal:null},false,450).hostDisposalMs,null)
 assert.equal(makeExitReceipt(nonce,false,{code:0,signal:null},false,450).hostDisposalMs,null)
 assert.equal(makeExitReceipt(nonce,true,null,true,450).hostDisposalMs,null)
 assert(!JSON.stringify(good).includes('secret'))
 assert.equal(stopOutcome(good,'wrong'),'unknown')
 assert.equal(stopOutcome(null,nonce),'unknown')
 assert.equal(stopOutcome(makeExitReceipt(nonce,true,{code:1,signal:null}),nonce),'failed')
 const erroneousClose=makeExitReceipt(nonce,true,{code:0,signal:null,error:Error('IPC failed')},false,25,true)
 assert.equal(erroneousClose.normal,false);assert.equal(erroneousClose.cancelledDuringVerification,false);assert.equal(erroneousClose.hostDisposalMs,null)
 assert.equal(stopOutcome(erroneousClose,nonce),'failed')
 assert.equal(stopOutcome(makeExitReceipt(nonce,true,{code:null,signal:'SIGTERM'}),nonce),'failed')
 assert.equal(stopOutcome(makeExitReceipt(nonce,false,{code:0,signal:null}),nonce),'unknown')
 assert.equal(stopOutcome(makeExitReceipt(nonce,true,null,true),nonce),'cancelled')
})

test('synced source is copied once into owned local stage and never reread or deleted',async()=>{
 const root=mkdtempSync(join(tmpdir(),'pair-carrier-stage-')),base=join(root,'base'),source=join(root,'source.zip')
 mkdirSync(base);writeFileSync(source,'exact')
 const expected={archiveBytes:5,archiveSha256:createHash('sha256').update('exact').digest('hex')}
 const stage=await snapshotPayload(source,base,expected)
 writeFileSync(source,'other')
 assert.equal(readFileSync(stage.payload,'utf8'),'exact')
 stage.cleanup()
 assert.equal(readFileSync(source,'utf8'),'other')
 assert.deepEqual(readdirSync(base),[])
 await assert.rejects(snapshotPayload(source,base,expected),/checksum mismatch/)
 assert.deepEqual(readdirSync(base),[])
 assert.equal(readFileSync(source,'utf8'),'other')
})

test('ordinary default runtime path preflight reflects exact native manifest max before any setup writes',()=>{
 const standard=projectedRuntimeBudget('C:\\Users\\runneradmin\\AppData\\Local\\PAIR\\r')
 assert.equal(standard.maxVersionPath,27)
 assert.equal(standard.longestFull,262)
 assert.equal(standard.fits,false)
 assert.equal(projectedRuntimeBudget('D:\\PAIR').longestFull,228)
 assert.equal(projectedRuntimeBudget('D:\\PAIR').fits,true)
 assert.throws(()=>projectedRuntimeBudget('D:relative'),/absolute local/)
 assert.throws(()=>projectedRuntimeBudget('\\\\server\\share'),/absolute local/)
})

test('carrier fixed stage milestones and standard native ZIP extraction retain exact trust gates',()=>{
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 assert.match(source,/machineLog\('PAIR_STAGE='\+name\+' elapsed-ms='\+Math\.round\(performance\.now\(\)-stageClock\)\)/)
 assert.match(source,/machineLog\('PAIR_FAILURE_STAGE='\+lastStage,true\)/)
 for(const stage of ['path-preflight-start','path-prompt','path-selected','snapshot-start','snapshot-verified','manifest-verified','extract-start','extract-done','realize-start','realize-done','verify-start','verify-done','pointer-selected','install-done','host-verify-start','host-ready','browser-open-done','host-exit']){
  assert(source.includes("milestone('"+stage+"')")||stage==='host-verify-start'&&source.includes("scanName+'-start'")||stage==='browser-open-done'&&source.includes("milestone(ok?'browser-open-done':'browser-open-failed')"),stage)
 }
 const expand=source.slice(source.indexOf('function expandZip('),source.indexOf('function installShortcut('))
 assert.match(expand,/st\.isDirectory\(\).*st\.isSymbolicLink\(\).*realpathSync\(target\).*readdirSync\(target\)\.length===0/)
 assert.match(expand,/\[IO\.Compression\.ZipFile\]::ExtractToDirectory\(\$env:PAIR_PAYLOAD,\$env:PAIR_TARGET\)/)
 assert.doesNotMatch(expand,/Expand-Archive|-Force|overwriteFiles/)
 const setup=source.slice(source.indexOf('async function setup('),source.indexOf('function stopFile('))
 const trust=['await snapshotPayload','readZipManifest(payload)','manifestBudget(zipManifest,candidate)','mkdirSync(candidate','expandZip(payload,candidate)','verifyManifest(candidate),zipManifest','runtimeCommand(candidate,\'realize-win\')','Final installed manifest differs from immutable ZIP','installVerification:createInstallReceipt(zipManifest,release)','atomicJson(join(base,pointer),next)']
 let pos=-1;for(const anchor of trust){const n=setup.indexOf(anchor,pos+1);assert(n>pos,'Missing or reordered trust gate '+anchor);pos=n}
 assert.equal([...setup.matchAll(/runtimeCommand\(candidate,'verify'\)/g)].length,1)
 assert(setup.indexOf("runtimeCommand(candidate,'verify')")<setup.indexOf("milestone('existing-verify-done')"))
 assert(setup.indexOf("runtimeCommand(candidate,'realize-win')")<setup.indexOf("milestone('realize-done')"))
 assert(setup.indexOf("for(const name of [...stableFiles,'carrier.json'])")<setup.indexOf('installVerification:createInstallReceipt'))

 assert.match(source,/assert\.equal\(await fileSha\(payload\),expected\.archiveSha256/)
 assert.match(source,/assert\.equal\(sha\(bytes\),release\.manifestSha256/)
})


test('combined local metadata probe requires actual NTFS local volume and complete physical path response',()=>{
 validatePathProbeResponse('PAIR_VOLUME=Fixed|NTFS\r\nPAIR_LOCAL_PATH_OK\r\n')
 validatePathProbeResponse('PAIR_VOLUME=Removable|NTFS\nPAIR_LOCAL_PATH_OK')
 for(const value of ['PAIR_VOLUME=Network|NTFS\nPAIR_LOCAL_PATH_OK','PAIR_VOLUME=Fixed|exFAT\nPAIR_LOCAL_PATH_OK','PAIR_VOLUME=Fixed|NTFS','PAIR_VOLUME=Fixed|NTFS\nPAIR_LOCAL_PATH_OK\nextra','PAIR_LOCAL_PATH_OK','PAIR_VOLUME=Fixed|NTFS\nPAIR_LOCAL_PATH_OK\nPAIR_LOCAL_PATH_OK'])assert.throws(()=>validatePathProbeResponse(value))
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 const metadata=source.slice(source.indexOf('function assertLocalPath('),source.indexOf('function atomicJson('))
 assert.match(metadata,/\[IO\.DriveInfo\]::new/)
 assert.match(metadata,/\[IO\.File\]::GetAttributes/)
 assert.match(metadata,/0x441400/)
 assert.doesNotMatch(metadata,/Get-Item|assertLocalVolume/)
 assert.match(metadata,/FileNotFoundException/)
 assert.match(metadata,/DirectoryNotFoundException/)
})


test('official Node and license pins plus strict native signing evidence',()=>{
 const proof={schema:1,version:bundledNode.version,platform:bundledNode.platform,arch:bundledNode.arch,source:bundledNode.source,archiveSha256:bundledNode.archiveSha256,nodeSha256:bundledNode.nodeSha256,licenseSha256:bundledNode.licenseSha256,authenticode:{status:'Valid',subject:'CN=OpenJS Foundation, O=OpenJS Foundation',issuer:'Microsoft ID Verified CS AOC CA 03',thumbprint:'387DC5A15A4B785E506DF9870ED4590FD794F267'}}
 validateNodeProof(proof)
 for(const changed of [{...proof,version:'24.24.0'},{...proof,nodeSha256:'bad'},{...proof,licenseSha256:'bad'},{...proof,authenticode:{...proof.authenticode,status:'UnknownError'}},{...proof,authenticode:{...proof.authenticode,thumbprint:'a'.repeat(40)}},{...proof,extra:'unreviewed'}])assert.throws(()=>validateNodeProof(changed))
 assert.equal(carrierVersion,'node24.22.3-6-web')
 assert.equal(bundledNode.nodeBytes,93944648);assert.equal(bundledNode.licenseBytes,160555)
})
test('private Node PATH prefix is child-only, preserves approved tools and removes delivery directory',()=>{
 const env={Path:'C:\\Delivery;C:\\Windows;D:\\Tools',HOME:'private',PATH:'ignored'}
 const result=privateNodeEnvironment(env,'C:\\PAIR','C:\\Delivery')
 assert.deepEqual(result,{Path:'C:\\PAIR;C:\\Windows;D:\\Tools',HOME:'private'})
 assert.equal(env.PATH,'ignored');assert.match(env.Path,/Delivery/)
})
test('BAT launches exact package-relative pinned Node; no system Node discovery/fallback',()=>{
 for(const name of ['Setup','Start','Stop']){
   const s=readFileSync(new URL('../distribution/windows/'+name+'.bat',import.meta.url),'utf8')
   assert(s.includes('set "PAIR_BUNDLED_NODE=%~dp0node.exe"'))
   assert(s.includes(bundledNode.nodeSha256))
   assert(s.includes('"%PAIR_BUNDLED_NODE%" "%~dp0pair-carrier.mjs"'))
   assert(s.indexOf('ComputeHash')<s.indexOf('"%PAIR_BUNDLED_NODE%" "%~dp0pair-carrier.mjs"'))
   assert(!s.includes('where node.exe'));assert(!s.includes('ExecutionPolicy'))
 }
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 assert(source.includes("spawn(join(base,'node.exe'),args"))
 assert(source.includes("await assertPrivateNode()"))
 assert(source.includes("await launchInstalled(base,values)"))
})

test('separate startup phases allow verification to exceed boot budget, then require exact completed hash receipt before ready',async()=>{
 const {startupVerification}=await import('../distribution/windows/pair-carrier.mjs')
 const {setTimeout:sleep}=await import('node:timers/promises')
 const manifest='a'.repeat(64),seen=[],timeouts=[]
 const gate=startupVerification({total:5,manifestSha256:manifest,progress:(n,t)=>seen.push([n,t]),verified:()=>seen.push('verified'),timeout:x=>timeouts.push(x),verificationMs:1500,idleMs:500,bootMs:30})
 try{
  gate.accept({type:'pair-runtime-verification-progress',completed:0,total:5})
  assert.throws(()=>gate.ready(),/before verification/)
  await sleep(100) // Longer than the entire configured boot budget.
  assert.deepEqual(timeouts,[])
  assert.throws(()=>gate.accept({type:'pair-runtime-verified',manifestSha256:manifest}),/without full inventory/)
  gate.accept({type:'pair-runtime-verification-progress',completed:5,total:5})
  assert.throws(()=>gate.accept({type:'pair-runtime-verified',manifestSha256:'b'.repeat(64)}),/manifest mismatch/)
  gate.accept({type:'pair-runtime-verified',manifestSha256:manifest})
  assert.equal(gate.isBooting(),false)
  assert.throws(()=>gate.ready(),/before verification/)
  gate.authorize()
  assert(gate.isBooting());assert.equal(gate.canAcceptReady(),false)
  gate.accept({type:'pair-runtime-boot-start',manifestSha256:manifest})
  assert(gate.canAcceptReady());gate.ready()
  await sleep(60);assert.deepEqual(timeouts,[])
  assert.deepEqual(seen,[[0,5],[5,5],'verified'])
 }finally{gate.close()}
})

test('idle verification and actual boot expiry are separately classified and bounded',async()=>{
 const {startupVerification}=await import('../distribution/windows/pair-carrier.mjs')
 const {setTimeout:sleep}=await import('node:timers/promises')
 const manifest='a'.repeat(64)
 for(const boot of [false,true]){
  const expired=[]
  const gate=startupVerification({total:1,manifestSha256:manifest,progress:()=>{},verified:()=>{},timeout:x=>expired.push(x),verificationMs:500,idleMs:40,bootMs:40})
  try{
   if(boot){gate.accept({type:'pair-runtime-verification-progress',completed:1,total:1});gate.accept({type:'pair-runtime-verified',manifestSha256:manifest});gate.authorize()}
   await sleep(100)
   assert.deepEqual(expired,[boot?'boot-deadline':'verification-stalled'])
  }finally{gate.close()}
 }
})

test('ordinary start forks one pinned preflight launcher; strict start scans exactly once',()=>{
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 const start=source.slice(source.indexOf('async function start(base,options){'),source.indexOf('if(import.meta.main){'))
 assert.doesNotMatch(start,/runtimeCommand\(/)
 assert.match(start,/fork\(join\(runtime,'pair-runtime-prototype.mjs'\),args,/)
 assert.equal([...start.matchAll(/child=fork\(/g)].length,1)
 assert(start.includes("const runtime=isStandardProfile?canonicalStandardStartupRoot(c.runtime):c.runtime"))
 assert(start.includes("const work=isStandardProfile?canonicalStandardStartupRoot(c.data):c.data"))
 assert(start.includes("current(base)"))
 assert(start.includes("const args=['start','--runtime',runtime,'--work',work,'--manifest-sha256',c.manifestSha256]"))
 assert(start.includes("if(strict)args.push('--full-verify')"))
 assert(start.includes("startupVerification({total:strict?c.verificationEntries:launchPreflightEntries,manifestSha256:c.manifestSha256"))
})

test('verification cancellation receipt binds the requested nonce and owns no successful host boot claim',()=>{
 const nonce='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
 const receipt=makeExitReceipt(nonce,true,{code:0,signal:null},false,25,true)
 assert.equal(receipt.normal,true)
 assert.equal(receipt.cancelledDuringVerification,true)
 assert.equal(stopOutcome(receipt,nonce),'normal')
 assert.equal(stopOutcome(receipt,'stale'),'unknown')
 assert.equal(makeExitReceipt(nonce,false,{code:0,signal:null},false,25,true).cancelledDuringVerification,false)
 assert.equal(makeExitReceipt(nonce,true,{code:1,signal:null},false,25,true).cancelledDuringVerification,false)
})

test('late IPC cancellation after child exit still belongs to same verification; receipt waits for close',async()=>{
 const {observeChildClose,verificationCancellation,startupVerification}=await import('../distribution/windows/pair-carrier.mjs')
 const {EventEmitter}=await import('node:events')
 const child=new EventEmitter(),manifest='a'.repeat(64)
 const gate=startupVerification({total:1,manifestSha256:manifest,progress:()=>{},verified:()=>{},timeout:()=>{}})
 try{
   const closed=observeChildClose(child)
   let settled=false,cancelled=false
   void closed.then(()=>{settled=true})
   gate.accept({type:'pair-runtime-verification-progress',completed:1,total:1})
   gate.accept({type:'pair-runtime-verified',manifestSha256:manifest})
   assert.equal(gate.hasBootStarted(),false)
   child.on('message',message=>{cancelled=verificationCancellation(message,{manifestSha256:manifest,stopRequested:true,bootStarted:gate.hasBootStarted(),ready:false})})
   child.emit('exit',0,null)
   await Promise.resolve()
   assert.equal(settled,false)
   child.emit('message',{type:'pair-runtime-verification-cancelled',manifestSha256:manifest})
   assert(cancelled)
   child.emit('close',0,null)
   const outcome=await closed
   assert.equal(outcome.code,0);assert(outcome.closeAt>=outcome.exitAt)
   const receipt=makeExitReceipt('n',true,outcome,false,10,cancelled)
   assert.equal(receipt.cancelledDuringVerification,true)
   assert.equal(receipt.normal,true)
   assert(!verificationCancellation({type:'pair-runtime-verification-cancelled',manifestSha256:manifest},{manifestSha256:manifest,stopRequested:true,bootStarted:true,ready:false}))
   const failed=makeExitReceipt('n',true,outcome,false,10,true,'verification-stalled')
   assert.equal(failed.normal,false);assert.equal(failed.cancelledDuringVerification,false)
 }finally{gate.close()}
})

test('verified-install pointer must bind full completed inventory and exact release pins',async()=>{
 const {createInstallReceipt,validateInstallReceipt}=await import('../distribution/windows/pair-carrier.mjs')
 const m={files:{'pair-runtime-prototype.mjs':{sha256:'b'.repeat(64)},'other':{sha256:'c'.repeat(64)}},links:{alias:'other'}}
 const expected={manifestSha256:'a'.repeat(64),archiveSha256:'d'.repeat(64)}
 const record=createInstallReceipt(m,expected)
 assert.deepEqual(record,{schema:1,policy:'full-install-verification',manifestSha256:expected.manifestSha256,
  archiveSha256:expected.archiveSha256,launcherSha256:'b'.repeat(64),files:2,aliases:1})
 assert.doesNotThrow(()=>validateInstallReceipt(record,m,expected))
 for(const wrong of [undefined,null,{}, {...record,files:1},{...record,aliases:0},{...record,manifestSha256:'f'.repeat(64)},{...record,completed:true}])
   assert.throws(()=>validateInstallReceipt(wrong,m,expected),/Setup/)
})

test('friendly Windows failures explain actionable categories without raw paths or secrets',async()=>{
 const {friendlyFailure}=await import('../distribution/windows/pair-carrier.mjs')
 for(const [message,stage,expected] of [
  ['PAIR is not installed. Run Setup.bat first.','initial','setup-required'],
  ['Use the approved package for the selected release','initial','setup-required'],
  ['Runtime manifest checksum mismatch C:/private/key','initial','checksum mismatch'],
  ['PAIR is already running or installing','initial','already running or installing'],
  ['PAIR did not confirm a normal stop','stop-request-written','stop-unconfirmed'],
  ['Startup timed out','host-stop-start','timeout'],
  ['Installation integrity verification failed','host-verify-start','integrity-failure']]){
   const [text,category]=friendlyFailure(Error(message),stage)
   assert.equal(category,expected);assert(/[一-鿿]/u.test(text));assert(!text.includes('private'))
 }
})

test('carrier GUI requires generated immutable payload pins and preserves native checks',async()=>{
 const {stableFiles,distributionFiles,runtimeSpace,capacityBudget,release,sealedCarrier}=await import('../distribution/windows/pair-carrier.mjs')
 assert.equal(sealedCarrier,false)
 assert.equal(release.pair,'0'.repeat(40))
 assert.equal(release.archiveSha256,'0'.repeat(64))
 assert.equal(release.manifestSha256,'0'.repeat(64))
 assert.deepEqual(runtimeSpace,{logicalBytes:1,files:1,aliases:0})
 assert(capacityBudget().stagingBytes>release.archiveBytes);assert(capacityBudget().newRuntimeBytes>runtimeSpace.logicalBytes)
 for(const name of ['pair-install-web.mjs','pair-install-ui.html','Uninstall.bat','pair-uninstall.mjs'])assert(stableFiles.includes(name)&&distributionFiles.includes(name))
 assert(!distributionFiles.includes('carrier.json')) // self-hash excluded; external ZIP SHA pins it.
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 const web=source.slice(source.indexOf('async function showLocalInstaller'),source.indexOf('if(import.meta.main)'))
 assert(web.indexOf('snapshotLaunchers()')<web.indexOf("import('./pair-install-web.mjs')"))
 assert(!stableFiles.includes('pair-wizard.ps1')&&!distributionFiles.includes('pair-wizard.ps1'))
 assert.doesNotMatch(web,/ExecutionPolicy|Invoke-Expression|EncodedCommand|powershell|\.ps1/i)
 assert.match(source,/c\.carrierDescriptorSha256/)
 assert.match(source,/verifyStableMembers\(base,descriptor\.value,\{skipNode:true\}\)/)
 assert.match(source,/browserAbort\?\.abort\(\)/)
 assert.match(source,/timeout:10_000,signal/)
})
test('normal product BAT always opens verified local Web installer; no native script or CLI fallback',()=>{
 const setupBat=readFileSync(new URL('../distribution/windows/Setup.bat',import.meta.url),'utf8')
 const uninstallBat=readFileSync(new URL('../distribution/windows/Uninstall.bat',import.meta.url),'utf8')
 assert(setupBat.indexOf('ComputeHash')<setupBat.indexOf('pair-carrier.mjs" web %*'))
 assert(uninstallBat.indexOf('ComputeHash')<uninstallBat.indexOf('pair-carrier.mjs" web --uninstall %*'))
 assert.doesNotMatch(setupBat+uninstallBat,/goto :wizard|\.ps1|--cli|ExecutionPolicy|EncodedCommand/)
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 assert.match(source,/validateExpectedSelection\(base,options\['expected-selection'\]\)/)
 assert.doesNotMatch(source,/async function showWizard|wizard-child|PAIR_WIZARD_MODE/)
})
test('reused runtime selection requires completed full verify, otherwise directory creation must be exclusive',()=>{
 const js=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 const scope=js.slice(js.indexOf('let candidate=join(runtimeRoot,release.version)'),js.indexOf('const next={kind:'))
 assert.match(scope,/runtimeCommand\(candidate,'verify'\)\s+validatedExisting=true/)
 assert.match(scope,/if\(!validatedExisting\)[\s\S]*?mkdirSync\(candidate,\{recursive:false\}\)[\s\S]*?expandZip\(payload,candidate\)/)
 assert.doesNotMatch(scope,/if\(!exists\(candidate\)\)/)
})
test('install, refresh and removal of a desktop shortcut share the same exact owner comparison',()=>{
 const js=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 const block=js.slice(js.indexOf('const shortcutNotOwned'),js.indexOf('function openBrowser'))
 for(const field of ['TargetPath','Arguments','WorkingDirectory'])assert(block.match(new RegExp('shortcutNotOwned=[^\n]+\\$link\\.'+field)))
 assert.equal(block.split('+shortcutNotOwned+').length-1,2)
})

test('Web plan validates selected runtime without creating personal data directory, setup rechecks before owner creation and within lock',()=>{
 const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
 const plan=source.slice(source.indexOf('function installPlan('),source.indexOf('function ownerBase('))
 assert.match(plan,/current\(base,true,\{createData:false\}\)/)
 assert.doesNotMatch(plan,/create:true|ownerBase\(base,true\)/)
 const current=source.slice(source.indexOf('function current('),source.indexOf('function powershell('))
 assert.match(current,/physicalPath\(join\(base,'data'\),\{create:createData\}\)/)
 const cli=source.slice(source.indexOf("else if(command==='setup')"))
 assert(cli.indexOf('validateExpectedSelection')<cli.indexOf('ownerBase(requestedBase,true)'))
 const install=source.slice(source.indexOf('async function setup('),source.indexOf('function stopFile('))
 assert(install.indexOf('await lock(base)')<install.indexOf('validateExpectedSelection'))
})

test('RC3 establishes only the same ordinary Windows root with native stored casing; path aliases do not become authority',async()=>{
 const {sameOrdinaryStandardRoot,canonicalStandardStartupRoot}=await import('../distribution/windows/pair-carrier.mjs')
 const original=String.raw`D:\PAIR Data\测试\Profile`
 assert.equal(sameOrdinaryStandardRoot(original,String.raw`d:\Pair Data\测试\profile`),true)
 for(const changed of [String.raw`D:\PAIRDA~1\测试\Profile`,String.raw`D:\PAIR Data\Another\Profile`,String.raw`D:\PAIR Data\测试\Profile.`,String.raw`D:\PAIR Data\测试\Profile `,String.raw`D:\PAIR Data\测试\..\Profile`,String.raw`D:\PAIR Data\测试\Profile:x`,String.raw`D:\PAIR Data\测试\NUL`,String.raw`\\server\PAIR Data\测试\Profile`,String.raw`\\?\D:\PAIR Data\测试\Profile`,String.raw`D:/PAIR Data/测试/Profile`]){
  assert.equal(sameOrdinaryStandardRoot(original,changed),false)
  if(changed===String.raw`D:\PAIRDA~1\测试\Profile`)continue // comparisons cannot infer without an actual native observation
  if(changed!==String.raw`D:\PAIR Data\Another\Profile`)assert.equal(sameOrdinaryStandardRoot(changed,changed),false)
 }
 if(process.platform!=='win32')assert.throws(()=>canonicalStandardStartupRoot(original),/Windows standard startup path unavailable/)
})

test('first-launch presentation uses only accepted seed stages and measured elapsed time; cold startup has no setup heartbeat',async()=>{
 const {firstLaunchProgress,startupVerification}=await import('../distribution/windows/pair-carrier.mjs')
 const manifest='a'.repeat(64)
 const fixture=()=>{
   let ticks=null,clock=0,scheduleCount=0,closed=0
   const output=[]
   const progress=firstLaunchProgress({now:()=>clock,emit:line=>output.push(line),schedule:(fn,ms)=>{assert.equal(ms,15_000);scheduleCount++;ticks=fn;return 1},unschedule:id=>{assert.equal(id,1);closed++;ticks=null}})
   const gate=startupVerification({total:1,manifestSha256:manifest,standardProfile:true,progress:()=>{},verified:()=>{},timeout:()=>{},seedStage:phase=>progress.stage(phase)})
   const frame=phase=>gate.accept({type:'pair-runtime-standard-profile-stage',manifestSha256:manifest,phase})
   gate.accept({type:'pair-runtime-verification-progress',completed:1,total:1});gate.accept({type:'pair-runtime-verified',manifestSha256:manifest});gate.authorize()
   const ready=()=>{gate.accept({type:'pair-runtime-boot-start',manifestSha256:manifest});gate.ready();progress.hostReady()}
   return {output,frame,ready,gate,progress,advance:ms=>{clock+=ms;ticks?.()},scheduled:()=>scheduleCount,closed:()=>closed}
 }
 const cold=fixture()
 try{cold.advance(60_000);cold.ready();cold.advance(30_000);assert.deepEqual(cold.output,[]);assert.equal(cold.scheduled(),0)}
 finally{cold.gate.close();cold.progress.close()}
 const first=fixture()
 try{
   assert.throws(()=>first.frame('install'),/Unexpected or repeated/)
   assert.deepEqual(first.output,[]);assert.equal(first.scheduled(),0)
   first.frame('prepare');first.frame('install')
   first.advance(221_000)
   assert.match(first.output.at(-1),/2\/4：安装本机独立插件 · 本阶段已用 3 分 41 秒 · 初始化及等待服务已用 3 分 41 秒/)
   assert(!first.output.some(line=>line.includes('%')||line.includes('预计')))
   first.frame('verify');first.advance(44_000);first.frame('ready')
   assert.match(first.output.at(-1),/4\/4：插件初始化已完成，等待 PAIR 服务就绪/)
   assert(!first.output.some(line=>line.includes('服务启动完成')))
   first.advance(4_500);first.ready()
   assert.match(first.output.at(-1),/服务启动完成，已用 4 分 29 秒。各项功能是否就绪，请以应用内状态为准/)
   const completed=first.output.length;first.advance(30_000)
   assert.equal(first.output.length,completed);assert.equal(first.scheduled(),1);assert.equal(first.closed(),1)
 }finally{first.gate.close();first.progress.close()}
 const cancelled=fixture()
 try{
   cancelled.frame('prepare');cancelled.frame('install');cancelled.advance(15_000)
   // The foreground console already delivers Ctrl+C to the actual host.
   // Close only presentation; even an accepted late sequence/ready receipt
   // must not emit a success line or schedule another progress timer.
   cancelled.progress.close();const count=cancelled.output.length
   cancelled.advance(60_000);cancelled.frame('verify');cancelled.frame('ready');cancelled.ready();cancelled.advance(60_000)
   assert.equal(cancelled.output.length,count);assert.equal(cancelled.scheduled(),1);assert.equal(cancelled.closed(),1)
   assert(!cancelled.output.some(line=>line.includes('服务启动完成')))
   const source=readFileSync(new URL('../distribution/windows/pair-carrier.mjs',import.meta.url),'utf8')
   assert(source.includes('if(process.stdin.isTTY){userInterrupt=true;firstLaunch.close()}else askStop()'))
 }
 finally{cancelled.gate.close();cancelled.progress.close()}
})
