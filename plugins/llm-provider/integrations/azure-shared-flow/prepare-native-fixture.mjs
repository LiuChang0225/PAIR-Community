// Explicitly isolated SDK test only. Never copy this test module into
// a production package. The fake SDK owns every Azure identity/ARM operation.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,'../..')
const [sdkArg,profileArg,donorArg]=process.argv.slice(2)
if(!sdkArg||!profileArg||!donorArg)throw Error('Usage: node prepare-native-fixture.mjs ISOLATED_SDK ISOLATED_PROFILE_ROOT V6_DONOR')
const sdk=fs.realpathSync(sdkArg),run=fs.realpathSync(profileArg),donor=fs.realpathSync(donorArg),root=path.dirname(sdk)
for(const location of [sdk,run,donor])if(!location.startsWith(path.join(repo,'dist')+path.sep))throw Error('Fixture must remain under this checkout dist')
if(path.dirname(run)!==root||!fs.existsSync(path.join(run,'.pair-provider-test-fixture')))throw Error('Explicit isolated lifecycle fixture marker required')
const profile=path.join(run,'data/profiles/web/cordis.patch.yml')
if(fs.realpathSync(profile)!==profile||!fs.readFileSync(profile,'utf8').includes('PAIR_QA_SYNTHETIC_QWEN_REFERENCE'))throw Error('Expected synthetic profile')
execFileSync(process.execPath,[path.join(here,'apply.mjs'),'--source',sdk,'--check'],{stdio:'inherit'})
const adapter=path.join(sdk,'node_modules/@pair/llm-provider')
if(fs.realpathSync(adapter)!==adapter)throw Error('Adapter must be inside the isolated SDK clone')
const receipt=fs.readFileSync(path.join(donor,'source-receipt.json'))
const hash=b=>createHash('sha256').update(b).digest('hex')
if(hash(receipt)!=='aef18fbef4bf58b92952722e1c03b1105dee0bb35eae7c5ff63a902bb184b8c3')throw Error('Expected audited v6 donor receipt')
const {files}=JSON.parse(receipt)
for(const [name,digest] of Object.entries(files)){
 if(!/^[\w.-]+$/.test(name)||hash(fs.readFileSync(path.join(donor,name)))!==digest)throw Error('Donor file mismatch')
}
let native=fs.readFileSync(path.join(donor,'native-dsh.mjs'),'utf8')
const cli='const azureCli = new AzureCliAuth();'
const flow='const pairAzureSetup = nativeAzureSetupBridge({settings: () => ctx.get("settings"),settingsNs,tokenManager:azureSso,signal:accountLifetime.signal});'
if(native.split(cli).length!==2||native.split(flow).length!==2)throw Error('QA dependency injection no longer matches')
native="import {createNativeUiFixtureCli,createNativeUiFixtureFlow} from './native-ui-fixture.mjs';\n"+native.replace(cli,'const azureCli = createNativeUiFixtureCli();').replace(flow,'const pairAzureSetup = nativeAzureSetupBridge({settings: () => ctx.get("settings"),settingsNs,tokenManager:azureSso,signal:accountLifetime.signal,flow:createNativeUiFixtureFlow(azureCli)});')
for(const name of [...Object.keys(files),'native-ui-fixture.mjs']){
 const target=path.join(adapter,name)
 if(fs.existsSync(target)&&fs.realpathSync(target)!==target)throw Error('Unsafe QA adapter file')
}
for(const name of Object.keys(files))if(name.endsWith('.mjs')&&name!=='native-dsh.mjs'){
 const target=path.join(adapter,name);
 fs.copyFileSync(path.join(donor,name),target)
}
fs.copyFileSync(path.join(here,'native-ui-fixture.mjs'),path.join(adapter,'native-ui-fixture.mjs'))
fs.writeFileSync(path.join(adapter,'native-dsh.mjs'),native)
console.log('QA-only Azure fixture prepared. No cloud operations were performed. Launch only the designated isolated profile.')
