import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {createSharedDocumentRuntime} from '../host/runtime-resolver.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const versions={Pillow:'13.0.0',PyYAML:'6.0.3',XlsxWriter:'3.3.7','et-xmlfile':'2.0.0',lxml:'6.2.1',openpyxl:'3.1.5',pypdf:'6.21.4','python-docx':'1.2.0','python-pptx':'1.0.2',typing_extensions:'4.16.0'}
const prefix=process.env.PAIR_LITE_NATIVE_PREFIX
const qualified=!!prefix&&process.platform==='darwin'&&process.arch==='arm64'
async function fixture(t){
 const temp=await fs.mkdtemp(join(process.env.PAIR_TEST_SCRATCH||tmpdir(),'pair-doc-resolver-'));const runtime=await fs.realpath(temp);t.after(()=>fs.rm(runtime,{recursive:true,force:true}))
 const root=join(runtime,'native','document-processing'),rel='dependencies/python/bin/python3.13',exe=join(root,rel),site=join(root,'dependencies/python/lib/python3.13/site-packages')
 await fs.mkdir(dirname(exe),{recursive:true});await fs.mkdir(site,{recursive:true});await fs.mkdir(join(root,'licenses'));await fs.writeFile(exe,'synthetic exact executable bytes', {mode:0o555});await fs.symlink('python3.13',join(dirname(exe),'python'));await fs.symlink('python3.13',join(dirname(exe),'python3'))
 const rj={desktopVersion:'PAIR-0.3.0-shared-document-runtime-local-qualification',platform:'darwin',arch:'arm64',python:'3.13.2',pythonPackages:versions,payloadDigest:'1'.repeat(64)},rjbytes=Buffer.from(JSON.stringify(rj));await fs.writeFile(join(root,'runtime.json'),rjbytes,{mode:0o644})
 const b=await fs.readFile(exe);const d={schema:1,kind:'PAIR-native-document-processing-Mac-local-qualification',python:{relativeExecutable:rel,version:'3.13.2',sha256:sha(b),bytes:b.length,mode:0o555},portableManifestSha256:'3'.repeat(64),dependencies:versions,runtimeJsonSha256:sha(rjbytes),aliases:{'dependencies/python/bin/python':'python3.13','dependencies/python/bin/python3':'python3.13'},donorPathMapping:{pythonPrefix:'dependencies/python/',sourceExecutable:'python/bin/python',targetExecutable:rel},memberCount:2077,logicalBytes:82973550,rosterSha256:'4'.repeat(64),adHocDonor:true,releaseQualified:false}
 const descriptor=Buffer.from(JSON.stringify(d));await fs.writeFile(join(root,'runtime-manifest.json'),descriptor,{mode:0o644})
 const require=createRequire(join(prefix,'package.json'));assert.equal(require('@deepseek-ai/dsh-tool-workspace-dependencies/package.json').version,'0.4.0-rc.1')
 const {resolvePrimaryRuntime}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-tool-workspace-dependencies')).href)
 return {runtime,root,exe,site,d,descriptor,resolvePrimaryRuntime,options:{runtimeRoot:runtime,manifestSha256:sha(descriptor),resolvePrimaryRuntime}}
}
test('actual official DSH 0.4 RC1 workspace-dependencies resolver returns the single sealed runtime alias and exact ten distributions',{skip:!qualified},async t=>{
 const f=await fixture(t),service=createSharedDocumentRuntime(f.options),result=await service.resolve()
 assert.equal(result.python,join(dirname(f.exe),'python3'));assert.equal(await fs.realpath(result.python),f.exe)
 assert.equal(result.pythonPackages,f.site);assert.deepEqual(result.pythonDistributions,versions)
 assert.equal((await service.resolveVerified()).pythonPath,f.exe)
 assert.equal(Object.hasOwn(result,'node'),false);assert.equal(Object.hasOwn(result.pythonDistributions,'numpy'),false);assert.equal(Object.hasOwn(result.pythonDistributions,'pandas'),false)
})
test('shared runtime fails closed with missing pin, changed descriptor, executable, alias, stock runtime metadata or false alternate interpreter',{skip:!qualified},async t=>{
 const f=await fixture(t)
 assert.throws(()=>createSharedDocumentRuntime({...f.options,manifestSha256:''}))
 const service=createSharedDocumentRuntime(f.options)
 const rm=join(f.root,'runtime-manifest.json');await fs.writeFile(rm,Buffer.concat([f.descriptor,Buffer.from(' ')]));await assert.rejects(service.resolve());await fs.writeFile(rm,f.descriptor)
 const original=await fs.readFile(f.exe);await fs.chmod(f.exe,0o755);await fs.writeFile(f.exe,'changed');await fs.chmod(f.exe,0o555);await assert.rejects(service.resolve());await fs.chmod(f.exe,0o755);await fs.writeFile(f.exe,original);await fs.chmod(f.exe,0o555)
 const alias=join(dirname(f.exe),'python3');await fs.unlink(alias);await fs.symlink('/usr/bin/python3',alias);await assert.rejects(service.resolve());await fs.unlink(alias);await fs.symlink('python3.13',alias)
 const stock=join(f.root,'runtime.json'),stockBytes=await fs.readFile(stock);await fs.writeFile(stock,Buffer.concat([stockBytes,Buffer.from(' ')]));await assert.rejects(service.resolve());await fs.writeFile(stock,stockBytes)
 const other=createSharedDocumentRuntime({...f.options,resolvePrimaryRuntime:async()=>({...await f.resolvePrimaryRuntime(f.root),python:'/usr/bin/python3'})});await assert.rejects(other.resolve())
})
