// Canonical adapter facade. No settings address, credential or arbitrary patch comes from UI.
import {AzureSetupFlow} from './azure-setup-flow.mjs';
import {azureOpenAiEndpoint,azureNativeProfile} from './dsh-azure-native.mjs';
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
function safeReason(error){
 const m=error?.message;
 return typeof m==='string'&&/^PAIR_AZURE_(?:SETUP|ARM)_[A-Z_]{1,64}$/.test(m)?m:'PAIR_AZURE_SETUP_UNAVAILABLE';
}
export function nativeAzureSetupBridge({settings,settingsNs,tokenManager,flow=new AzureSetupFlow(),signal:lifetime}){
 const active=signal=>lifetime?AbortSignal.any([lifetime,signal]):signal;
 const descriptor=()=>settings()?.describe({redactSecrets:true}).find(r=>r.ns===settingsNs);
 const proxy=name=>(...args)=>flow[name](...args);
 return {
  probe:proxy('probe'),login:proxy('login'),confirm:proxy('confirm'),resources:proxy('resources'),
  deployments:proxy('deployments'),stage:proxy('stage'),cancel:proxy('cancel'),clear:proxy('clear'),
  async commit(ticket,expectedRevision,models,owner,requestSignal){
   const signal=active(requestSignal);
   let attempted=false,mutated=false;
   try{
    return await flow.consume(ticket,owner,signal,async staged=>{
     signal.throwIfAborted();
     const row=descriptor();
     if(!row||row.revision!==expectedRevision) throw Error('PAIR_AZURE_SETUP_CONFLICT');
     if(!Number.isSafeInteger(expectedRevision)||!Array.isArray(models)||models.length<1||models.length>256||
       models.some(m=>!m||typeof m.id!=='string'||m.id.trim()!==m.id||!m.id||m.id.length>256)||
       new Set(models.map(m=>m.id)).size!==models.length) throw Error('PAIR_AZURE_SETUP_INVALID_MODELS');
     const current=row.value?.providers?.azure;
     if(current?.modelOverrides&&Object.keys(current.modelOverrides).length)
       throw Error('PAIR_AZURE_SETUP_MODEL_OVERRIDES_CONFLICT');
     let inferenceRecord;
     if(staged.azureSso.authMode==='entra'){
      if(!staged.inferenceToken)throw Error('PAIR_AZURE_SETUP_REAUTH_REQUIRED');
      inferenceRecord={...staged.inferenceToken,authenticationRecord:staged.authenticationRecord};
      try{tokenManager.validateConfirmed(staged.azureSso,inferenceRecord,signal)}
      catch(error){signal.throwIfAborted();throw Error('PAIR_AZURE_SETUP_REAUTH_REQUIRED')}
     }
     // Keep only existing unrelated advanced settings; original schema and Azure guard validate.
     const profile={...current,azureSso:staged.azureSso,baseURL:azureOpenAiEndpoint(staged.baseURL),api:'openai-responses',models};
     azureNativeProfile(profile);
     const edits=['azureSso','baseURL','api','models'].map(key=>({op:'set',path:['providers','azure',key],value:profile[key]}));
     attempted=true;
     await settings().mutate(settingsNs,edits,expectedRevision);
     mutated=true;
     const saved=descriptor()?.value?.providers?.azure;
     if(!saved||!Object.entries(profile.azureSso).every(([k,v])=>same(saved.azureSso?.[k],v))||azureOpenAiEndpoint(saved.baseURL)!==profile.baseURL)
       return {kind:'partial',reason:'PAIR_AZURE_SETUP_SETTINGS_CHANGED'};
     if(inferenceRecord)
      await tokenManager.adoptConfirmed(staged.azureSso,inferenceRecord,signal);
     return {kind:'written'};
    });
   }catch(error){
    if(mutated)return {kind:'partial',reason:'PAIR_AZURE_SETUP_CREDENTIAL_COMMIT_FAILED'};
    if(error?.name==='SettingsConflictError'||error?.message==='PAIR_AZURE_SETUP_CONFLICT')return {kind:'conflict',reason:'PAIR_AZURE_SETUP_CONFLICT'};
    if(attempted)return {kind:'partial',reason:'PAIR_AZURE_SETUP_SETTINGS_UNCONFIRMED'};
    return {kind:'failed',reason:safeReason(error)};
   }
  },
 };
}
