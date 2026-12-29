/** Reopen ONLY an already normally stopped disposable native-qa-launch job.
 * Used to prove an old session-excerpt consent is not reconstructed on restart.
 * Never reads or launches the user's ordinary PAIR profile. */
import {readFile,writeFile,realpath,stat,rename} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {join,dirname,basename,isAbsolute,relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
const lab=fileURLToPath(new URL('../.lab/',import.meta.url)),root=process.env.PAIR_NATIVE_QA_PRODUCT_RUNTIME
if(process.env.PAIR_NATIVE_QA_DISPOSABLE!=='YES'||process.platform!=='darwin'||!isAbsolute(root??'')||await realpath(root)!==root||process.argv.length!==3)throw Error('DISPOSABLE_NATIVE_QA_REQUIRED')
const job=await realpath(process.argv[2])
if(dirname(job)!==await realpath(lab)||!basename(job).startsWith('native-full-shell-'))throw Error('DISPOSABLE_NATIVE_QA_JOB_REQUIRED')
const proof=JSON.parse(await readFile(join(job,'exit-receipt.json'),'utf8'))
if(proof.code!==0||proof.signal!==null||proof.requestedStop!==true)throw Error('PRIOR_NORMAL_STOP_REQUIRED')
const patch=join(job,'qa.patch.yml'),rows=JSON.parse(await readFile(patch,'utf8')),plugin=rows.flatMap(r=>r.insert??[]).find(p=>p.name==='@pair/kb-lite')?.config
if(!plugin||plugin.dataRoot!==join(job,'kb-data')||plugin.personalMode!==true||plugin.profileOwnerId!=='fixture-owner'||plugin.p1Capabilities?.nativeMessageDistill!==true||
 !rows.flatMap(r=>r.insert??[]).some(p=>p.id==='pair-kb-lite-qa-local-model'&&p.config?.disposable===true&&p.config.receiptPath===join(job,'deterministic-pi-model-receipt.json')))throw Error('EXACT_DISPOSABLE_FIXTURE_REQUIRED')
const node=join(root,'bin/node'),cli=join(root,'upstream/apps/cli/lib/bin.js')
if(plugin.nativeModuleRoot!==dirname(dirname(cli)))throw Error('EXACT_NATIVE_RUNTIME_REQUIRED')
const overlays=[]
for(const name of ['source-dev/product.patch.yml','source-dev/10-engineering.patch.yml','source-dev/20-meeting.patch.yml','release/mac-20261215/30-settings.patch.yml']){
 const path=join(root,'integration/paired-native-web-030',name),canonical=await realpath(path)
 if(relative(root,canonical).startsWith('..')||!(await stat(canonical)).isFile())throw Error('EXACT_PRODUCT_OVERLAY_REQUIRED')
 overlays.push('--patch',path)
}
for(const name of ['home','pair-profile','agents','fixture-workspace','kb-data','temp','workspaces']){
 const path=join(job,name);if(await realpath(path)!==path||!(await stat(path)).isDirectory())throw Error('DISPOSABLE_JOB_BOUNDARY_REQUIRED')
}
await rename(join(job,'exit-receipt.json'),join(job,'before-reopen-exit-receipt.json'))
await rename(join(job,'qa-origin.private.json'),join(job,'before-reopen-origin.private.json'))
const env={HOME:join(job,'home'),DSH_HOME:join(job,'pair-profile'),DSH_AGENTS_HOME:join(job,'agents'),DSH_TELEMETRY_DISABLED:'1',XDG_CONFIG_HOME:join(job,'home/config'),XDG_DATA_HOME:join(job,'home/data'),TMPDIR:join(job,'temp'),LANG:'en_US.UTF-8',PATH:dirname(node)+':/usr/bin:/bin:/usr/sbin:/sbin',PAIR_RUNTIME_ROOT:root,PAIR_RUNTIME_NODE:node,PAIR_RND_CONTENT_ROOT:join(root,'upstream/.pair-plugins/skill-center/content'),PAIR_MANAGED_WORKSPACE_ROOT:join(job,'workspaces')}
const child=spawn(node,[cli,'--profile','web',...overlays,'--patch',patch,'--no-open','--host','127.0.0.1','--port','0'],{cwd:join(job,'fixture-workspace'),env,stdio:['ignore','pipe','pipe']})
const stdout=createInterface({input:child.stdout}),stderr=createInterface({input:child.stderr})
let found=false,requestedStop=false,killer
function observe(line){
 if(found)return
 const m=line.match(/https?:\/\/127\.0\.0\.1:\d+(?:\/[^\s]*)?/)
 if(!m)return
 try{const u=new URL(m[0]);found=true;void writeFile(join(job,'qa-origin.private.json'),JSON.stringify({url:u.href,origin:u.origin,job}),{mode:0o600,flag:'wx'}).then(()=>console.log('PAIR_NATIVE_QA_REOPEN_READY '+u.origin),()=>stop())}catch{stop()}
}
stdout.on('line',observe);stderr.on('line',observe)
const deadline=setTimeout(()=>{if(!found)stop()},60000)
function stop(){if(requestedStop)return;requestedStop=true;child.kill('SIGTERM');killer=setTimeout(()=>child.kill('SIGKILL'),15000);killer.unref()}
process.once('SIGINT',stop);process.once('SIGTERM',stop)
const result=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}))})
clearTimeout(deadline);if(killer)clearTimeout(killer);stdout.close();stderr.close()
await writeFile(join(job,'exit-receipt.json'),JSON.stringify({found,requestedStop,...result}),{mode:0o600,flag:'wx'})
console.log('PAIR_NATIVE_QA_REOPEN_EXIT '+JSON.stringify({found,requestedStop,...result}))
if(!found||result.code!==0||result.signal)process.exitCode=1
