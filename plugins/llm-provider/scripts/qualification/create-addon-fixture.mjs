// Prepare isolated non-user data only; this is NOT a migration tool for real profiles.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';import {join,resolve} from 'node:path';import {createHash} from 'node:crypto';
const [work,mode]=process.argv.slice(2),run=resolve(work),p=join(run,mode==='stock'?'dsh/profiles/pair-provider-fixture':'work/profile/profiles/web','cordis.patch.yml');
if(!['stock','pair'].includes(mode)||!existsSync(join(run,'.pair-provider-test-fixture')))throw Error('isolated synthetic test directory required');
const current=readFileSync(p,'utf8');if(!current.includes('fixture-azure-saved') || current.includes('demo@example.invalid'))throw Error('expected initial synthetic model fixture');
const cut=current.indexOf('# Your patch layer');let base=(cut<0?current:current.slice(cut));
if(base.includes('@pair/llm-provider-bundle/pair-adapter')||base.includes('@pair/llm-provider-bundle/adapter')){
 // The only old profile-owned name guard left after excising the lab-only activation rows.
 base=base.replace(/name: '@pair\/llm-provider-bundle\/(pair-adapter|adapter)'/g,mode==='pair'?"name: '@pair/llm-provider/native-dsh'":"name: '@deepseek-ai/dsh-llm-pi-ai'");
}
if(base.includes('disabled: true')||base.includes('id: pair-provider-routes'))throw Error('unexpected prior test activation');
const addon=[
  '- id: pair-provider-routes',"  name: '@pair/llm-provider-bundle/addon'","  config:","    providers:",
  '      azure:',"        baseURL: 'https://existing-ci-fixture.openai.azure.com/openai/v1'","        models:","          - id: fixture-azure-saved","            input: [text, image]",
  '      github-copilot:',"        api: openai-completions","        models:","          - id: fixture-copilot",
  '      qwen-bailian:',"        api: openai-completions","        apiKeyEnv: PAIR_QWEN_BAILIAN_API_KEY","        models:","          - id: fixture-qwen",
  '      opencode-go:',"        api: openai-completions","        apiKeyEnv: PAIR_OPENCODE_GO_API_KEY","        models:","          - id: fixture-opencode",
].join('\n');
writeFileSync(join(run,'original-native-fixture.yml'),base);writeFileSync(p,base.trimEnd()+'\n'+addon+'\n');
writeFileSync(join(run,'before-install-addon.sha256'),createHash('sha256').update(readFileSync(p)).digest('hex'));
console.log(mode+': independent fixture; stock/native model declarations retained');
