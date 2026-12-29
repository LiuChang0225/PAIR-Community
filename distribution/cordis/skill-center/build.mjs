// Distribution-only: reuse the actual native PAIR UI, Host, catalog content and
// source attribution from the approved checkout; no changes to installed PAIR.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stageClosure } from './closure.mjs'
import { buildPlugins } from '../../../apps/pair-web/build-plugins.mjs'
const dir=fileURLToPath(new URL('./',import.meta.url)), repo=realpathSync(join(dir,'../../..')),src=join(repo,'plugins/skill-center')
const [upArg,stageArg,tarArg]=process.argv.slice(2)
if(!upArg||!stageArg||!tarArg)throw Error('Usage: node build.mjs <prepared-upstream> <fresh-stage> <fresh-artifact-dir>')
const upstream=realpathSync(upArg),out=resolve(stageArg),tar=resolve(tarArg),sourceReceipt=JSON.parse(readFileSync(join(dirname(upstream),'pair-source-build.json')))
const host='0.4.0-rc.1',version='0.4.0-rc.1-pair.3',sha=b=>createHash('sha256').update(b).digest('hex'),shaFile=f=>sha(readFileSync(f)),json=f=>JSON.parse(readFileSync(f))
// Never reuse a former compiled Skill Center as the source of this candidate.
assert.equal(process.versions.node,'24.22.3','Use the release Node runtime, including for the official tsdown compiler')
const compiled=await buildPlugins({root:repo,upstream,outDir:out+'-native-build',expose:false,only:['skill-center']})
const built=realpathSync(compiled.byName['@pair/skill-center'])
const outputNames=['lib/index.js','lib/client.js']
assert.equal(sourceReceipt.commit,'3379b43ca489b7ac1e94dc9f1451c0ae9b1daafe');assert.equal(sourceReceipt.dshCommit,'a27af8b2726eccfcbdbffc1c79b5100248bb81bc');assert.equal(sourceReceipt.node,'24.22.3');assert.equal(sourceReceipt.status,'ready')
assert.equal(shaFile(join(upstream,'packages/client/tsdown.client.ts')),'9f2e41956a302d21caa81fe11bff590f0ab9a69ca18c60c36c061114367fa481')
function names(path){
 const a=[];for(const e of readdirSync(path,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
   assert(!e.isSymbolicLink()&&e.name!=='.git'&&e.name!=='node_modules','Non-source entry '+e.name)
   if(e.isFile())a.push(e.name);else{assert(e.isDirectory());for(const x of names(join(path,e.name)))a.push(e.name+'/'+x)}
 }return a
}
for(const part of ['src','content','locale']){
 const actual=names(join(src,part));assert.deepEqual(actual,names(join(built,part)))
 for(const n of actual)assert.equal(shaFile(join(src,part,n)),shaFile(join(built,part,n)),'Source drift: '+n)
}
for(const p of outputNames) assert.equal(realpathSync(join(built,p)),join(built,p))
const outputSHA=Object.fromEntries(outputNames.map(p=>[p,shaFile(join(built,p))]))
const original=json(join(src,'package.json')),m=json(join(built,'package.json'));assert.equal(m.name,original.name);assert.deepEqual(m.dsh,original.dsh)
const top={zod:'4.6.6',execa:'10.0.1','@modelcontextprotocol/server-filesystem':'2026.8.31'}
const hostVersions={'@deepseek-ai/cordis':'4.3.0','@deepseek-ai/schemastery':'3.21.0',...Object.fromEntries(['scope','subprocess','util-values','atomic-write','skill-filesystem','mcp-client'].map(x=>['@deepseek-ai/dsh-'+x,host]))}
for(const [name,target]of Object.entries(hostVersions))assert.equal(json(join(built,'node_modules',name,'package.json')).version,target)
const packed={
 name:m.name,version,private:true,type:'module',description:original.description,license:original.license,repository:original.repository,icon:'./catalog.svg',
 main:'./index.mjs',exports:{'.':'./index.mjs','./client':'./lib/client.js','./package.json':'./package.json','./cordis.patch.yml':'./cordis.patch.yml','./locale/*.json':'./locale/*.json'},
 engines:{dsh:host},dsh:{...original.dsh,bundle:{patch:'./cordis.patch.yml'}},
 files:['index.mjs','catalog.svg','cordis.patch.yml','lib/*.js','content','artwork','locale/*.json','notices','README.md','LICENSE'],
 peerDependencies:hostVersions,peerDependenciesMeta:Object.fromEntries(Object.keys(hostVersions).map(n=>[n,{optional:true}])),dependencies:top,bundledDependencies:Object.keys(top)
}
mkdirSync(out);mkdirSync(join(out,'lib'));mkdirSync(join(out,'notices'));writeFileSync(join(out,'package.json'),JSON.stringify(packed,null,2)+'\n')
for(const f of ['index.mjs','catalog.svg','cordis.patch.yml','README.md'])copyFileSync(join(dir,f),join(out,f))
for(const f of ['content','locale'])cpSync(join(src,f),join(out,f),{recursive:true})
copyFileSync(join(src,'LICENSE'),join(out,'LICENSE'));copyFileSync(join(repo,'plugins/licenses/upstream-pair.MIT'),join(out,'notices/DSH-MIT'))
for(const p of outputNames){const raw=readFileSync(join(built,p),'utf8');writeFileSync(join(out,p),raw.replace(/^\/\/# sourceMappingURL=[\w.-]+\.map\s*$/m,''))}
const art=join(repo,'plugins/brand/assets/connectors'), roster=json(join(art,'sources.json'));assert.equal(roster.assets.length,25);assert.deepEqual(names(art).sort(),['sources.json',...roster.assets.map(x=>x.file)].sort())
for(const e of roster.assets)assert.equal(shaFile(join(art,e.file)),e.sha256)
cpSync(art,join(out,'artwork'),{recursive:true})
// SEE LICENSE IN LICENSE entry in the original npm tar omits that file. Keep
// the exact upstream tagged notice as a supplemental file in this distribution.
copyFileSync(join(dir,'notices/server-filesystem-LICENSE'),join(out,'notices/server-filesystem-LICENSE'))
assert.equal(shaFile(join(out,'notices/server-filesystem-LICENSE')),'0382b0057770ca05e9c350a50aa3b1c1fea84da0bc81d723bf00b9aa841be58a')
copyFileSync(join(repo,'plugins/licenses/mattpocock-skills.MIT'),join(out,'notices/mattpocock-skills.MIT'))
const graph=stageClosure(built,realpathSync(join(upstream,'node_modules/.pnpm')),realpathSync(out),top)
writeFileSync(join(out,'notices/dependencies.json'),JSON.stringify(graph,null,2)+'\n')
mkdirSync(tar)
const [{filename,size,integrity,bundled}]=JSON.parse(execFileSync('npm',['pack','--offline','--ignore-scripts','--json','--pack-destination',tar],{cwd:out,encoding:'utf8',maxBuffer:16*1024*1024}))
for(const name of Object.keys(top))assert(bundled?.includes(name),'Offline package missing '+name)
console.log(JSON.stringify({filename,sha256:shaFile(join(tar,filename)),size,integrity,version,host,qualifiedToolchainBase:sourceReceipt.commit,freshIsolatedBuild:true,outputSHA,privateDependencies:graph.length,catalogEntries:json(join(src,'content/catalog.json')).items.length,localMarks:roster.assets.length},null,2))
