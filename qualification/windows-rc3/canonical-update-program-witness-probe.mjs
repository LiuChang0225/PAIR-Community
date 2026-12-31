// Diagnostic only: the real pinned native package producer and original
// program observer on one exact portable archive, not Carrier authority.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,lstatSync,readFileSync,writeFileSync,mkdirSync,realpathSync,readdirSync,copyFileSync,linkSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {canonicalPortableSeedPins} from '../../apps/pair-web/canonical-product-cohort.mjs'
import {ownedPnpmInputs} from '../../apps/pair-web/owned-package-manager.mjs'
import {inspectStandardArchiveMembers,readStandardArchiveMemberRoster,verifyInstalledStandardPackage,createWindowsStandardObserver} from '../../apps/pair-web/standard-archive-roster.mjs'
import {readUpdatePhysical} from '../../distribution/enterprise-update/local-source.mjs'
const source=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),root='C:\\PAIR-QA'
const sha=b=>createHash('sha256').update(b).digest('hex'),json=p=>JSON.parse(readFileSync(p))
const dir=p=>{assert(realpathSync(p)===p&&lstatSync(p).isDirectory()&&!lstatSync(p).isSymbolicLink());return p}
const make=p=>{mkdirSync(p,{recursive:true});return dir(p)}
const meta={kind:'pair-windows-program-witness-diagnostic',nativeProgramObserved:false,installAuthorized:false,releaseQualified:false,productReady:false}
let phase='scope'
try{
 assert(process.platform==='win32'&&process.arch==='x64'&&process.versions.node==='24.22.3')
 for(const [key,value] of Object.entries({GITHUB_REPOSITORY:'LiuChang0225/PAIR-Community',GITHUB_EVENT_NAME:'push',GITHUB_REF:'refs/heads/qualification/windows-update-program-witness-probe',RUNNER_ENVIRONMENT:'github-hosted',GITHUB_ACTIONS:'true'}))assert.equal(process.env[key],value)
 dir(root)
 const home=make(join(root,'home')),app=make(join(home,'AppData')),local=make(join(app,'Local')),roaming=make(join(app,'Roaming'))
 const env={SystemRoot:process.env.SystemRoot,WINDIR:process.env.SystemRoot,PATH:dirname(process.execPath)+';'+join(process.env.SystemRoot,'System32'),HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming,TEMP:make(join(root,'tmp')),TMP:join(root,'tmp')}
 const run=(args,cwd)=>execFileSync(process.execPath,args,{cwd,env,windowsHide:true,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']})
 phase='pnpm-pin'
 const lock=json(join(source,'dependencies/pnpm-bootstrap/package-lock.json')).packages['node_modules/pnpm'],tarball=join(root,'pnpm.tgz')
 assert.equal(lock.version,'11.28.5');assert.equal(lock.integrity,'sha512-'+createHash('sha512').update(readFileSync(tarball)).digest('base64'))
 const toolRoot=make(join(root,'pnpm')),tar=join(process.env.SystemRoot,'System32','tar.exe')
 execFileSync(tar,['-xf',tarball,'-C',toolRoot],{env,windowsHide:true,stdio:'pipe',timeout:30000})
 const pnpmRoot=dir(join(toolRoot,'package'))
 for(const [name,pin] of Object.entries(ownedPnpmInputs))assert.equal(sha(readFileSync(join(pnpmRoot,name))),pin)
 const pnpm=join(pnpmRoot,'bin/pnpm.cjs')
 assert.equal(run([pnpm,'--version'],root).trim(),'11.28.5')
 phase='archive-pin'
 const packed=make(join(root,'packed')),name='@pair/document-processing',version='0.1.6'
 const npm=join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')
 const info=JSON.parse(run([npm,'pack','--offline','--ignore-scripts','--json','--pack-destination',packed],join(source,'plugins/document-processing')))
 assert.equal(info.length,1);assert.equal(info[0].filename,'pair-document-processing-0.1.6.tgz')
 const archive=join(packed,info[0].filename),bytes=readFileSync(archive),archiveSha256=sha(bytes)
 assert.equal(archiveSha256,canonicalPortableSeedPins[name]);assert.equal(bytes.length,628106)
 const {rosterBytes}=inspectStandardArchiveMembers({archiveBytes:bytes,expectedName:name,expectedVersion:version,expectedArchiveSha256:archiveSha256})
 const rosterSha=sha(rosterBytes);assert.equal(rosterSha,'ce27b0f5f60da0d627668d7c7b2b38f643c0c162545b4c04df5bc82e129f65aa')
 const roster=readStandardArchiveMemberRoster({rosterBytes,expectedName:name,expectedVersion:version,expectedArchiveSha256:archiveSha256,expectedRosterSha256:rosterSha,expectedMemberCount:109})
 meta.archiveSha256=archiveSha256;meta.rosterSha256=rosterSha
 phase='native-pnpm-add'
 const profileRoot=make(join(root,'profile')),profileDir=make(join(profileRoot,'profiles','web'))
 env.DSH_HOME=profileRoot
 writeFileSync(join(profileDir,'package.json'),JSON.stringify({name:'pair-disposable-program-witness',private:true}),{flag:'wx'})
 writeFileSync(join(profileDir,'pnpm-workspace.yaml'),'packages:\n  - .\n\nnodeLinker: hoisted\nautoInstallPeers: false\n',{flag:'wx'})
 run([pnpm,'add',archive,'--offline','--ignore-scripts'],profileDir)
 const packageDir=dir(join(profileDir,'node_modules',...name.split('/'))),packagePath=join(packageDir,'package.json')
 const before=lstatSync(packagePath,{bigint:true});assert(before.isFile()&&!before.isSymbolicLink()&&realpathSync(packagePath)===packagePath)
 meta.actualPnpmLinks=String(before.nlink);meta.nativePnpmAdded=true
 phase='original-program-observer'
 // The original observer operates on these four exact diagnostic input
 // records. This is NOT a fabricated sealed product manifest or installation.
 const observerRoot=dir(join(root,'observer-runtime')),pythonDir=dir(join(observerRoot,'native','document-processing','dependencies','python'))
 const interpreter=json(join(source,'qualification/windows-document-runtime/inputs.lock.json')).interpreter
 assert.deepEqual(readdirSync(pythonDir).sort(),Object.keys(interpreter.originalMembers).sort())
 for(const [file,pin] of Object.entries(interpreter.originalMembers))assert.equal(sha(readFileSync(join(pythonDir,file))),pin)
 const workerRoot=make(join(observerRoot,'pair-standard-profile','windows-verifier')),files={}
 const sources=[
  ['apps/pair-web/standard-package-win-observer.py','d833b1884361c36925c1501f78b32b36a811d9fea389b4138486d364b1b8b44d'],
  ['plugins/kb-lite/runtime/win_private_storage.py','57205b3dcbcec60581254d7623029609ab8facca487cd063edc9e6f8f5f5fbd6'],
  ['plugins/kb-lite/runtime/win_selected_notes.py','8666850226e5c742891b329258e40b6bd324ed996605ae49f8fe7e2b932618b4']]
 for(const [path,pin] of sources){
  const file=path.split('/').at(-1),from=join(source,path),to=join(workerRoot,file)
  assert.equal(sha(readFileSync(from)),pin);copyFileSync(from,to)
  files['pair-standard-profile/windows-verifier/'+file]={sha256:pin,size:lstatSync(to).size}
 }
 const pythonPath=join(pythonDir,'python.exe'),pythonSha=interpreter.originalMembers['python.exe']
 files['native/document-processing/dependencies/python/python.exe']={sha256:pythonSha,size:lstatSync(pythonPath).size}
 const observer=createWindowsStandardObserver({runtimeRoot:observerRoot,profileRoot,pythonPath,outerManifest:{files}})
 const proof=await verifyInstalledStandardPackage({packageDir,profileDir,roster,expectedName:name,expectedVersion:version,expectedArchiveSha256:archiveSha256,observeWindowsTree:observer.observeWindowsTree})
 assert.equal(proof.memberCount,109);assert.equal(proof.scope,'complete')
 const after=lstatSync(packagePath,{bigint:true})
 assert(['dev','ino','size','mtimeNs','ctimeNs','mode','nlink'].every(k=>before[k]===after[k]));meta.nativeProgramObserved=true
 phase='private-program-discriminator'
 const refuse=(directory,file)=>{try{readUpdatePhysical(directory,file,1024*1024);return false}catch(e){assert.equal(e?.code,'PAIR_UPDATE_LOCAL_PATH');return true}}
 meta.originalPrivateReaderRejectedProgram=refuse(packageDir,'package.json')
 assert.equal(meta.originalPrivateReaderRejectedProgram,before.nlink>1n)
 const privatePath=join(profileRoot,'intent.json');writeFileSync(privatePath,'{"diagnostic":true}',{flag:'wx'})
 assert(readUpdatePhysical(profileRoot,'intent.json',1024).length>0)
 linkSync(privatePath,join(profileRoot,'intent-alias.json'))
 meta.privateHardlinkRejected=refuse(profileRoot,'intent.json')
 assert(meta.privateHardlinkRejected)
 // Valid outcome also if native producer copied: that disproves this
 // discriminator, not an invitation to force hardlink or loosen policy.
 console.log(JSON.stringify({...meta,phase:'complete',producerHardlinkConfirmed:before.nlink>1n,productPrimitiveInvoked:false}))
}catch(e){console.log(JSON.stringify({...meta,phase,diagnosticCode:['PAIR_UPDATE_LOCAL_PATH','PAIR_UPDATE_LOCAL_PIN','PAIR_UPDATE_LOCAL_IO','PAIR_UPDATE_LOCAL_INCOMPLETE'].includes(e?.code)?e.code:'UNCONFIRMED'}));process.exitCode=1}
