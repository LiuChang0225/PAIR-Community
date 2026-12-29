import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtemp,mkdir,writeFile,readFile,cp,rm,realpath} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url)),python=process.env.PAIR_KC_PYTHON,upstream=process.env.PAIR_KC_UPSTREAM??join(root,'vendor/knowledge-compiler'),fixture=join(root,'test/fixtures/demo')
const newBody='PAIR_SYNTHETIC_GRAPH_REVISION_NEXT_43A2'
async function localPort(){const s=createServer();await new Promise((ok,fail)=>{s.once('error',fail);s.listen(0,'127.0.0.1',ok)});const p=s.address().port;await new Promise(resolve=>s.close(resolve));return p}
async function origin(t,sidecar){
 const temp=await realpath(await mkdtemp(join(tmpdir(),'pair-kc-original-live-'))),vault=join(temp,'vault'),home=join(temp,'home'),shared=join(temp,'shared'),port=await localPort()
 await cp(fixture,vault,{recursive:true});await mkdir(home);await mkdir(shared)
 const token=randomBytes(32).toString('hex'),env={HOME:home,USERPROFILE:home,XDG_DATA_HOME:home,XDG_CACHE_HOME:home,PLUGIN_DATA:home,OKF_PATTERNS_PATH:shared,LANG:'C.UTF-8',PYTHONUTF8:'1',TMPDIR:temp,VAULT_GRAPH_OWNER_TOKEN:token,...(sidecar?{ANTIGRAVITY_SIDECAR_UI_TOKEN:token,ANTIGRAVITY_SIDECAR_WEB_PORT:String(port)}:{})}
 const child=spawn(python,['-I','-B',join(upstream,'scripts/vault_graph.py'),vault,'--port',String(port),sidecar?'--sidecar':'--serve'],{cwd:temp,env,stdio:['ignore','pipe','pipe']})
 child.stdout.resume();child.stderr.resume();const exit=new Promise(resolve=>child.once('close',resolve));child.once('error',()=>{})
 t.after(async()=>{child.kill('SIGTERM');await exit;await rm(temp,{recursive:true,force:true})})
 const base='http://127.0.0.1:'+port,headers={'X-KC-Request':'1',[sidecar?'X-Sidecar-Token':'X-Owner-Token']:token}
 const fetchPath=(path,auth=true)=>fetch(base+path,{headers:auth?headers:{},signal:AbortSignal.timeout(3000),redirect:'error'})
 const deadline=Date.now()+8000;let ready=false
 while(Date.now()<deadline){try{const r=await fetchPath('/api/graph');if(r.ok){await r.json();ready=true;break}}catch{}if(child.exitCode!==null)break;await new Promise(r=>setTimeout(r,50))}
 assert.equal(ready,true,'original CLI local server started in private synthetic fixture')
 return {vault,fetchPath}
}
for(const sidecar of [false,true])test(`stock KC original ${sidecar?'--sidecar':'--serve'}: authorized graph/note/sample and live fingerprint refresh`,{skip:!python||process.platform==='win32',timeout:30000},async t=>{
 const {vault,fetchPath}=await origin(t,sidecar)
 const denied=await fetchPath('/api/graph',false);assert.ok([401,403].includes(denied.status));await denied.text()
 const page=await fetchPath('/');assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/connect-src 'self'/);const html=await page.text();assert.match(html,/btn-mode-search/);assert.match(html,/btn-toggle-sample/)
 const readGraph=async()=>{const r=await fetchPath('/api/graph?source=vault&slim=1');assert.equal(r.status,200);return r.json()}
 const initial=await readGraph();assert.equal(initial.hasSampleVault,true);assert.equal(initial.hasRemoteTier,false)
 const notePath='wiki/gauge-c.md',first=initial.nodes.find(n=>n.id===notePath);assert.equal(first.lazyMarkdown,true);assert.equal(first.markdown,'')
 const readNote=async()=>{const r=await fetchPath('/api/note?id='+encodeURIComponent(notePath)+'&source=vault');assert.equal(r.status,200);return r.json()}
 assert.match((await readNote()).markdown,/VIOLET-37/)
 const sampleResponse=await fetchPath('/api/graph?source=sample&slim=1');assert.equal(sampleResponse.status,200);const sample=await sampleResponse.json();assert.equal(sample.isSampleMode,true);assert.ok(sample.nodes.some(n=>n.id.includes('BigQuery Partitioning and Clustering.md')));assert.ok(!sample.nodes.some(n=>n.id===notePath))
 const file=join(vault,notePath);await writeFile(file,(await readFile(file,'utf8'))+'\n\n'+newBody+'\n')
 // Original server fingerprint refreshes its graph/note; the same server is
 // alive, the caller does not restart it or recreate a fixture.
 const changed=await readNote();assert.match(changed.markdown,new RegExp(newBody));assert.equal(changed.id,notePath)
 const full=await (await fetchPath('/api/graph?source=vault')).json();assert.match(full.nodes.find(n=>n.id===notePath).markdown,new RegExp(newBody));assert.ok(!JSON.stringify(full.nodes).includes('BigQuery Partitioning and Clustering.md'))
})
