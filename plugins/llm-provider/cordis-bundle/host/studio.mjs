// Owner-only entry points are bound in plugin.ts; this module takes host capabilities,
// never CLI output, bearer tokens or a user-defined management URL over the wire.
import {randomUUID} from 'node:crypto';
import {azureCliSelection,azureOpenAiEndpoint} from '../../src/dsh-azure-native.mjs';
const invalid=reason=>{throw Error('PAIR_PROVIDER_STUDIO_'+reason)};
const same=(a,b)=>a?.tenantId===b?.tenantId&&a?.user===b?.user&&a?.subscriptionId===b?.subscriptionId;
const isObj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const validId=v=>typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=128&&!/[\u0000-\u001f\u007f]/u.test(v);
const method="azure-cli";
function options(account){return {authMode:method,tenantId:account.tenantId,cliAccount:account};}
const publicAccount=a=>Object.fromEntries(['tenantId','user','subscriptionId'].filter(k=>a[k]!==undefined).map(k=>[k,a[k]]));
const modelIds=v=>Array.isArray(v)?v.flatMap(x=>isObj(x)&&validId(x.id)?[x.id]:[]):[];
export function modelEdits(profile,chosen,known){
  const existing=profile.models;
  if(existing!==undefined&&!Array.isArray(existing))invalid('INVALID_SETTINGS');
  const previous=existing??[],seen=new Set(modelIds(previous)),add=[];
  for(const row of chosen){
    if(!validId(row.id)||seen.has(row.id))continue;
    const canonical=typeof row.modelName==='string'?known?.(row.modelName):undefined;
    const m={id:row.id};
    if(validId(row.modelName)&&row.modelName!==row.id)m.name=row.modelName;
    if(isObj(canonical)){
      for(const key of ['contextWindow','maxTokens'])if(Number.isSafeInteger(canonical[key])&&canonical[key]>0)m[key]=canonical[key];
      const inputs=canonical.inputModalities??canonical.input;
      if(Array.isArray(inputs)&&inputs.length&&inputs.every(v=>v==='text'||v==='image'))m.input=[...new Set(inputs)];
    }
    seen.add(row.id);add.push(m);
  }
  return add.length?[...previous,...add]:undefined;
}
export class ProviderStudio{
  constructor({auth,arm,login,settings,knownModel,now=Date.now,issue=randomUUID,capacity=8,ttlMs=15*60_000}){
    Object.assign(this,{auth,arm,guidedLogin:login,settings,knownModel,now,issue,capacity,ttlMs});this.sessions=new Map();
  }
  clear(){this.sessions.clear()}
  inspect(){
    const row=this.settings.read();
    if(!row)return {available:false,revision:0,endpoint:'',saved:[],reason:'adapter-unavailable'};
    const profile=row.profile??{};
    const endpoint=typeof profile.baseURL==='string'?profile.baseURL:'';
    const managed=azureCliSelection(profile.azureSso);
    return {available:row.available===true,revision:row.revision,endpoint,saved:modelIds(profile.models),...(managed?{savedAccount:publicAccount(managed)}:{}),...(['entra','azure-cli'].includes(profile.azureSso?.authMode)?{previousMode:profile.azureSso.authMode}:{})};
  }
  probe(signal){return this.auth.probe(signal)}
  async *login(mode,signal){if(!['browser','device'].includes(mode))invalid('BAD_LOGIN_MODE');yield* this.guidedLogin.login(mode,signal)}
  async confirm(expected,signal){
    const actual=await this.auth.probe(signal);signal?.throwIfAborted();
    if(actual.kind!=='ready'||!same(actual.account,expected)||!azureCliSelection(options(expected)))invalid('ACCOUNT_CHANGED');
    for(const [k,s] of this.sessions)if(s.until<=this.now())this.sessions.delete(k);
    if(this.sessions.size>=this.capacity)invalid('TOO_MANY_EDITORS');
    const binding=this.issue();this.sessions.set(binding,{account:publicAccount(actual.account),until:this.now()+this.ttlMs});return {binding};
  }
  bound(binding){const s=this.sessions.get(binding);if(!s||s.until<=this.now()){this.sessions.delete(binding);invalid('CONFIRM_AGAIN')}return s}
  cancel(binding){this.sessions.delete(binding);return {cancelled:true}}
  async resources(binding,signal){const s=this.bound(binding);const r=await this.arm.resources(options(s.account),signal);this.bound(binding);return r}
  async deployments(binding,endpoint,signal){
    const s=this.bound(binding),generation=(s.generation??0)+1;s.generation=generation;delete s.candidates;
    const r=await this.arm.deployments(options(s.account),{baseURL:endpoint,signal});this.bound(binding);
    if(s.generation!==generation)invalid('STALE_SELECTION');signal?.throwIfAborted();
    s.candidates={endpoint:r.endpoint,models:r.models};return r;
  }
  async save({binding,endpoint,selected,manual,revision},signal){
    const session=this.bound(binding);
    if(session.saving)invalid('BUSY');
    session.saving=true;
    try{
    const address=azureOpenAiEndpoint(endpoint), ids=[...selected,...manual];
    if(ids.length>512||ids.some(x=>!validId(x))||new Set(ids).size!==ids.length)invalid('INVALID_SELECTION');
    const before=this.settings.read();
    if(!before?.available)invalid('ADAPTER_UNAVAILABLE');
    if(!Number.isSafeInteger(revision)||before.revision!==revision)invalid('CONFLICT');
    const profile=before.profile??{};
    if(profile.apiKeyEnv || (profile.api!==undefined&&profile.api!=='openai-responses') || Object.keys(profile.headers??{}).some(k=>/^(authorization|api-key|x-api-key)$/i.test(k)))invalid('EXISTING_AUTH');
    const headerNames=Object.keys(profile.headers??{});
    if(headerNames.length){
      let previous;try{previous=azureOpenAiEndpoint(profile.baseURL)}catch{}
      if(previous!==address)invalid('EXISTING_HEADERS');
    }
    const choice=session.candidates;
    const rows=selected.map(id=>{const m=choice?.endpoint===address&&choice.models.find(x=>x.id===id);if(!m)invalid('STALE_SELECTION');return m});
    for(const id of manual)rows.push({id});
    if(!ids.length&&!modelIds(profile.models).length)invalid('SELECT_MODEL');
    if(!await this.auth.status(options(session.account),signal))invalid('ACCOUNT_CHANGED');
    this.bound(binding);signal?.throwIfAborted();
    const next=modelEdits(profile,rows,this.knownModel),set=(key,value)=>({op:'set',path:['providers','azure',key],value});
    // Keep credential references and arbitrary unedited options untouched. Picking a different account does
    // not sign out the previous one, switch the global CLI subscription or remove stored profiles.
    // The native stock schema uses a nullable union: set its object atomically, in the same
    // revision-fenced settings transaction. Preserve every untouched published Entra field;
    // a future extended shape is left unchanged rather than writing redacted/unknown fields.
    const prior=profile.azureSso;
    if(prior!=null&&(!isObj(prior)||Object.keys(prior).some(k=>!['authMode','tenantId','cliAccount','clientId','loginMode'].includes(k))))invalid('EXISTING_AUTH');
    const azureAccount={...(prior?.clientId!==undefined?{clientId:prior.clientId}:{}),...(prior?.loginMode!==undefined?{loginMode:prior.loginMode}:{}),...options(session.account)};
    const ops=[set('azureSso',azureAccount),
      set('baseURL',address),set('api','openai-responses'),...(next?[set('models',next)]:[])];
    await this.settings.write(ops,revision);
    this.sessions.delete(binding);return {saved:true};
    }finally{session.saving=false}
  }
}
