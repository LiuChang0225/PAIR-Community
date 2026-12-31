/** Explicit developer-only native source composition, using one original Loader.
 * Its source seats are compiled/pinned before this function is called. It does
 * not export, distribute or install the official SDK runtime. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {realpath,readFile,writeFile,mkdir} from 'node:fs/promises'
export async function composeGeneralProviderSourceProfile({stage,donor,wireApi,basePatchSha256}){
 assert.equal(await realpath(stage),stage)
 assert.equal(await realpath(donor),donor)
 assert(['openai-completions','openai-responses'].includes(wireApi))
 const seats={'typert-gateway':'gateway/lib/index.js','approval':'approval/index.mjs','session':'candidate-store/index.ts','session-persistence-jsonl':'owner-seat.mjs','permission':'permission/index.mjs','agent-loop':'candidate/index.mjs','workspace':'workspace/index.mjs','session-controller':'ui2/packages/api/session-controller/lib/index.js','ui-conversation':'ui2/packages/client/ui-conversation/lib/index.js','ui-workspace':'ui2/packages/client/ui-workspace/lib/index.js','storage-domain':'domain-seat.mjs','ui-model-selection':'ui2/packages/client/ui-model-selection/lib/index.js','ui-approval':'ui2/packages/client/ui-approval/lib/index.js'}
 const entries=[...Object.entries(seats),['policy','policy-seat.mjs'],['picker','picker/lib/index.js']]
 for(const [,path] of entries)assert.equal(await realpath(join(stage,path)),join(stage,path))
 const rows=[{id:'ui-settings-models',config:{credentialOnboarding:false}},{id:'llm-deepseek',disabled:true},
 {id:'llm-pi-ai',inject:['llm','credentials'],config:{sdkGeneralText:true,providers:{'opencode-go':{api:wireApi,baseURL:'C226B3_ENDPOINT',apiKeyEnv:'PAIR_SDK_PREVIEW_FIXTURE_KEY',models:[{id:'preview-text-alias',input:['text'],contextWindow:8192,maxTokens:512}]}}}},
 {id:'agent-default-model',config:{provider:'opencode-go',model:'preview-text-alias'}},
 ...[...Object.keys(seats),'session-search-sqlite','session-title-llm','session-telemetry-otel','desktop-product-telemetry','cua-macos'].map(id=>({id,disabled:true})),
 {id:'typert-loader',config:{packages:['@deepseek-ai/dsh-file-reference','@deepseek-ai/dsh-api-session-controller']}},
 {insert:entries.map(([id,path])=>({id:'c219-'+id,name:pathToFileURL(join(stage,path)).href,...id==='permission'?{config:{presets:{'read-only':{sandbox:'read-only',approval:'ask'},'workspace-write':{sandbox:'workspace-write',approval:'ask'},'danger-full-access':{sandbox:'danger-full-access',approval:'never'}},defaultPreset:'read-only'}}:{}}))}]
 await writeFile(join(stage,'profile.patch.yml'),JSON.stringify(rows),{flag:'wx'})
 for(const path of ['fixture/profile/copilot-fixture-state','fixture/workspace','browser-home/tmp','boot-tmp'])await mkdir(join(stage,path),{recursive:true})
 const profile=join(stage,'fixture/profile/profiles/web'),bundle=join(profile,'node_modules/@pair/c226b4-base')
 await mkdir(bundle,{recursive:true})
 const base=await readFile(join(donor,'packages/bundle/base/cordis.patch.yml'))
 assert.equal(createHash('sha256').update(base).digest('hex'),basePatchSha256)
 const anchor="    - id: llm-pi-ai\n      name: '@deepseek-ai/dsh-llm-pi-ai'"
 assert.equal(base.toString().split(anchor).length,2)
 const native=join(stage,'node_modules/@pair/llm-provider-canonical/native-dsh.mjs')
 assert.equal(await realpath(native),native)
 const name='@pair/c226b4-base'
 await writeFile(join(bundle,'cordis.patch.yml'),base.toString().replace(anchor,"    - id: llm-pi-ai\n      name: '"+pathToFileURL(native).href+"'"),{flag:'wx'})
 await writeFile(join(bundle,'package.json'),JSON.stringify({name,version:'0.0.0',private:true,dsh:{bundle:{patch:'cordis.patch.yml'}}}),{flag:'wx'})
 await writeFile(join(profile,'package.json'),JSON.stringify({name:'dsh-profile-web',private:true,dependencies:{[name]:'0.0.0'},dsh:{profile:{bundles:[name,'@deepseek-ai/dsh-web-app']}}}),{flag:'wx'})
 return Object.freeze({profile,patch:join(stage,'profile.patch.yml'),factorySeats:1,defaultEngine:'pi',mode:'local-qualification-only'})
}
