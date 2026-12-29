// Stage the PAIR-owned meetings plugin as a DSH profile bundle, not a replacement
// for an installation-owned copy. Uses only an existing locked PAIR plugin build.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const source = fileURLToPath(new URL('../../../', import.meta.url))
const owned = join(source,'plugins','meeting-notes')
const pin = '0.4.0-rc.1'
export const candidateVersion = '0.4.0-rc.1-pair.2'
const depVersions = {ws:'8.21.3',zod:'4.6.6'}
const peers = {'@deepseek-ai/cordis':'4.3.0','@deepseek-ai/schemastery':'3.21.0',
  '@deepseek-ai/dsh-credentials':pin,'@deepseek-ai/dsh-atomic-write':pin,
  '@deepseek-ai/dsh-llm':pin,'@deepseek-ai/dsh-session':pin}
const allowedLocales = ['de','en','es','fr','ja','pt','ru','zh']
const read = file => readFileSync(file)
const json = file => JSON.parse(read(file))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
function check(ok,message) { if (!ok) throw new Error(message) }
function files(dir,prefix='') {
  const list=[]
  for(const row of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))) {
    check(!row.isSymbolicLink() && (row.isDirectory()||row.isFile()), 'Not a regular package member: '+row.name)
    check(!row.name.startsWith('.') && !['node_modules','credentials.json','.env','package-lock.json'].includes(row.name), 'Unexpected package member: '+row.name)
    const rel=prefix+row.name
    if(row.isDirectory()) list.push(...files(join(dir,row.name),rel+'/')); else list.push(rel)
  }
  return list
}
function copyFrom(root,out,rel) {
  const src=join(root,rel),dest=join(out,rel)
  check(lstatSync(src).isFile() && realpathSync(src)===src,'Not a physical build file: '+rel)
  mkdirSync(dirname(dest),{recursive:true});copyFileSync(src,dest)
}
// The existing compiler changes only the version, exports and build wiring. No
// user profile, generated JS from an installed product, or arbitrary archive is accepted.
export function stageMeetingBundle({upstream,out}) {
  upstream=realpathSync(upstream);out=resolve(out)
  const built=join(upstream,'.pair-plugins','meeting-notes')
  check(realpathSync(built)===built,'Expected a physical PAIR build directory')
  const srcManifest=json(join(owned,'package.json')),compiled=json(join(built,'package.json'))
  const expectedReceipt=json(join(dirname(upstream),'pair-source-build.json'))
  check(expectedReceipt.commit==='3379b43ca489b7ac1e94dc9f1451c0ae9b1daafe' && expectedReceipt.status==='ready' && expectedReceipt.dshCommit==='a27af8b2726eccfcbdbffc1c79b5100248bb81bc' && expectedReceipt.node==='24.22.3','Not a matching native source build')
  check(compiled.name===srcManifest.name && compiled.version===pin+'-pair.1' && JSON.stringify(srcManifest.dsh)===JSON.stringify(compiled.dsh),'Plugin source/build identity mismatch')
  check(sha(read(join(upstream,'packages/client/tsdown.client.ts')))==='9f2e41956a302d21caa81fe11bff590f0ab9a69ca18c60c36c061114367fa481','DSH client ABI mismatch')
  for(const dir of ['src','assets','locale','notices']) {
    const sourceFiles=files(join(owned,dir)), compiledFiles=files(join(built,dir))
    check(JSON.stringify(sourceFiles)===JSON.stringify(compiledFiles),'Plugin source roster differs: '+dir)
    for(const f of sourceFiles) check(read(join(owned,dir,f)).equals(read(join(built,dir,f))),'Plugin sources differ: '+f)
  }
  // Raw approved output digests include the map URL before its removal.
  for(const [path,expected] of Object.entries({'lib/index.js':'70258635a55573f58718e4946118e21c3e5a9f4483de746d7b5db73466a80e99','lib/client.js':'1930c1e28c3ef27e66d5d69fb6f58a749b3282993319a53b3a57ecc37ab6a045'})){
    check(sha(read(join(built,path)))===expected,'Unapproved compiled meeting module: '+path)
  }
  const client=read(join(built,'lib/client.js')).toString('utf8')
  check(client.includes('window.__ModuleLoader__.load(') && client.includes('@pair/meeting-notes'),'Missing native browser module')
  const actualDeps=Object.keys(depVersions)
  for(const [name,version] of Object.entries({...peers,...depVersions})) {
    const p=json(join(built,'node_modules',name,'package.json'))
    check(p.name===name && p.version===version,'Unexpected '+name+' dependency ABI')
  }
  // Create only a fresh staging directory; never overlay an installed or existing copy.
  mkdirSync(out)
  const pkg={
    name:srcManifest.name,version:candidateVersion,description:srcManifest.description,
    private:true,license:'MIT',repository:srcManifest.repository,type:'module',
    main:'./lib/index.js',icon:'./meeting.svg',
    exports:{'.':'./lib/index.js','./client':'./lib/client.js','./package.json':'./package.json',
      './cordis.patch.yml':'./cordis.patch.yml','./locale/*.json':'./locale/*.json'},
    engines:{dsh:pin},dsh:{...srcManifest.dsh,bundle:{patch:'./cordis.patch.yml'}},
    files:['lib/index.js','lib/client.js','meeting.svg','cordis.patch.yml','locale/*.json','assets/capture-worklet.js','notices','LICENSE','README.md'],
    // DSH resolves these framework singletons from the pinned runtime, not
    // a nested (different Cordis) copy. This build supports exactly this host.
    peerDependencies:peers,peerDependenciesMeta:Object.fromEntries(Object.keys(peers).map(k=>[k,{optional:true}])),
    dependencies:depVersions,bundledDependencies:actualDeps,
  }
  writeFileSync(join(out,'package.json'),JSON.stringify(pkg,null,2)+'\n')
  copyFrom(built,out,'lib/index.js')
  // Do not ship development maps or dangling map URLs.
  check(lstatSync(join(built,'lib/client.js')).isFile() && realpathSync(join(built,'lib/client.js'))===join(built,'lib/client.js'),'Nonphysical client bundle')
  writeFileSync(join(out,'lib/client.js'),client.replace(/^\/\/# sourceMappingURL=client\.js\.map\s*$/m,''))
  for(const lang of allowedLocales)copyFrom(owned,out,'locale/'+lang+'.json')
  for(const rel of ['assets/capture-worklet.js',...files(join(owned,'notices')).map(x=>'notices/'+x)])copyFrom(owned,out,rel)
  copyFileSync(join(owned,'LICENSE'),join(out,'LICENSE'))  // inherited upstream notice remains in notices/
  copyFileSync(join(source,'apps/pair-web/profiles/20-meeting.patch.yml'),join(out,'cordis.patch.yml'))
  for(const name of ['meeting.svg','README.md'])copyFileSync(new URL('./'+name,import.meta.url),join(out,name))
  for(const name of actualDeps){
    const dep=realpathSync(join(built,'node_modules',name)), dest=join(out,'node_modules',name)
    check(existsSync(join(dep,'LICENSE')) && !Object.keys(json(join(dep,'package.json')).dependencies??{}).length,'Expected the licensed, self-contained runtime dependency: '+name)
    for(const rel of files(dep))copyFrom(dep,dest,rel)
  }
  return {name:pkg.name,version:pkg.version,host:pin,compiledSource:expectedReceipt.commit}
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [upstream,out,tarDir]=process.argv.slice(2)
  if(!upstream||!out||!tarDir)throw new Error('Usage: node build.mjs <prepared-upstream> <fresh-staging-dir> <fresh-package-dir>')
  const result=stageMeetingBundle({upstream,out})
  mkdirSync(tarDir)
  const raw=execFileSync('npm',['pack','--offline','--ignore-scripts','--json','--pack-destination',resolve(tarDir)],{cwd:out,encoding:'utf8'})
  const [{filename,size,integrity,bundled}]=JSON.parse(raw)
  check(['ws','zod'].every(name=>bundled?.includes(name)),'Packed archive lacks offline dependencies')
  console.log(JSON.stringify({...result,filename,size,integrity,sha256:sha(read(join(tarDir,filename)))},null,2))
}
