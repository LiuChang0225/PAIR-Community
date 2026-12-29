// Windows native CI only. Caller must have already verified the exact runtime
// outer archive. No user profile, credentials, installed package mutation,
// elevation or permission/ACL modification is performed by this fixture.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,realpathSync,linkSync,rmSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {canonicalStandardStartupRoot} from '../windows/pair-carrier.mjs'
import {join,resolve,dirname,basename} from 'node:path'
import {standardArchiveMemberRosterBytes,verifyInstalledStandardPackage,createWindowsStandardObserver} from '../../apps/pair-web/standard-archive-roster.mjs'
import {fixtureArchive} from '../../tests/fixtures/standard-roster-tar.mjs'
if(process.platform!=='win32'||process.arch!=='x64'){
 console.log('Windows native observer fixture: not run (non-Windows platform)')
 process.exit(0)
}
const [runtimeInput,receiptInput]=process.argv.slice(2)
assert.ok(runtimeInput&&receiptInput,'supply verified runtime and receipt output path')
assert.equal(process.versions.node,'24.22.3')
const runtimeRoot=canonicalStandardStartupRoot(runtimeInput),outerManifest=JSON.parse(readFileSync(join(runtimeRoot,'pair-runtime-prototype.json')))
const pythonPath=join(runtimeRoot,'native','document-processing','dependencies','python','python.exe')
// System TEMP may use a legacy stored spelling. Create a disposable
// directory below the actual physical temp location, then use the same
// strict native canonicalization as the real RC3 carrier.
const temp=canonicalStandardStartupRoot(realpathSync.native(tmpdir()))
const work=canonicalStandardStartupRoot(mkdtempSync(join(temp,'pair-standard-native-observer-')))
const profileRoot=join(work,'profile')
mkdirSync(profileRoot,{mode:0o700})
assert.equal(canonicalStandardStartupRoot(profileRoot),profileRoot)
const {observeWindowsPath,observeWindowsTree}=createWindowsStandardObserver({runtimeRoot,profileRoot,pythonPath,outerManifest})
try{
 const alternate=join(dirname(work),basename(work).toUpperCase())
 assert.notEqual(alternate,work)
 assert.equal(canonicalStandardStartupRoot(alternate),work)
 await observeWindowsPath({path:profileRoot,kind:'directory',mode:'profile-meta'})
 const profiles=join(profileRoot,'profiles'),profileDir=join(profiles,'web')
 for(const p of [profiles,profileDir]){mkdirSync(p,{mode:0o700});await observeWindowsPath({path:p,kind:'directory',mode:'profile-meta'})}
 const name='@pair/document-processing',version='0.1.0'
 const packageDir=join(profileDir,'node_modules',name);mkdirSync(packageDir,{recursive:true,mode:0o700})
 const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
 const archiveBytes=fixtureArchive(name,version,[{name:'package/synthetic.js',data:'export {}\n'}])
 const expectedArchiveSha256=sha(archiveBytes)
 const roster=JSON.parse(standardArchiveMemberRosterBytes({archiveBytes,expectedName:name,expectedVersion:version,expectedArchiveSha256}))
 writeFileSync(join(packageDir,'package.json'),JSON.stringify({name,version,dsh:{bundle:{patch:'./cordis.patch.yml'}}}))
 writeFileSync(join(packageDir,'cordis.patch.yml'),'[]\n')
 const program=join(packageDir,'synthetic.js');writeFileSync(program,'export {}\n')
 const programAlias=join(work,'public-synthetic-program.js')
 linkSync(program,programAlias)
 const verify=()=>verifyInstalledStandardPackage({packageDir,profileDir,roster,expectedName:name,expectedVersion:version,expectedArchiveSha256,observeWindowsTree})
 const proved=await verify();assert.equal(proved.memberCount,3);assert.equal(proved.scope,'complete')
 const cache=join(profileRoot,'pair-standard-archives'),digest='a'.repeat(64),branch=join(cache,digest)
 mkdirSync(cache);await observeWindowsPath({path:cache,kind:'directory',mode:'archive-cache'})
 mkdirSync(branch);await observeWindowsPath({path:branch,kind:'directory',mode:'archive-cache'})
 const privateFile=join(branch,'fixture.tgz');writeFileSync(privateFile,'Synthetic archive cache')
 await observeWindowsPath({path:privateFile,kind:'file',mode:'archive-cache'})
 linkSync(privateFile,join(work,'synthetic-private-file-link'))
 await assert.rejects(observeWindowsPath({path:privateFile,kind:'file',mode:'archive-cache'}))
 writeFileSync(programAlias,'tampered!\n');await assert.rejects(verify(),/SHA-256|size differs/)
 const junction=join(profileRoot,'pair-kb-lite');symlinkSync(work,junction,'junction')
 assert.throws(()=>canonicalStandardStartupRoot(junction))
 await assert.rejects(observeWindowsPath({path:junction,kind:'directory',mode:'managed-private-root'}))
 rmSync(junction,{force:true})
 await assert.rejects(observeWindowsPath({path:work,kind:'directory',mode:'profile-meta'}))
 const receipt={scope:'native Windows observer only, synthetic private fixture and exact sealed candidate helper bytes',
  programMembersVerified:3,publicProgramHardlinkAllowed:true,privateArchiveHardlinkRejected:true,
  modifiedProgramRejected:true,managedRootJunctionRejected:true,outOfScopePathRejected:true,ordinaryStoredCasingCanonicalized:true,carrierJunctionRejected:true}
 writeFileSync(resolve(receiptInput),JSON.stringify(receipt,null,2)+'\n')
 console.log(JSON.stringify(receipt))
}finally{
 // Only the newly created test root; unlink its junction separately above,
 // then remove disposable synthetic files. No existing profile data touched.
 rmSync(work,{recursive:true,force:true})
}
