import {SettingsSurface as Entry,createSurfaceStore} from './SettingsSurface.jsx';
import {wire,ns} from '../host/wire.mjs';
import {officialEndpoint} from './OwnedRouteEditor.jsx';
export const inject=['remote','slots','locale','configForms'];
const publicMessage=r=>{const m=r?.error?.message;if(typeof m==='string'&&/^PAIR_[A-Z_]+$/.test(m))return m;return 'PAIR_PROVIDER_STUDIO_UNAVAILABLE';};
const createOps=remote=>{
 const call=async(key,args,signal)=>{signal?.throwIfAborted();const r=await wire.methods[ns+'/'+key].invoke(remote,args,signal);if(!r.ok)throw Error(publicMessage(r));return r.value};
 return {inspect:s=>call('inspect',{},s),probe:s=>call('probe',{},s),
  azureSetupProbe:(input,s)=>call('azureSetupProbe',{setupInput:input},s),
  azureSetupLogin:(input,s)=>wire.methods[ns+'/azureSetupLogin'].invoke(remote,{setupInput:input},s),
  azureSetupConfirm:(session,account,s)=>call('azureSetupConfirm',{setupSession:session,setupAccount:account},s),
  azureSetupResources:(binding,subscriptionId,s)=>call('azureSetupResources',{setupBinding:binding,setupSubscription:subscriptionId},s),
  azureSetupDeployments:(binding,subscriptionId,endpoint,s)=>call('azureSetupDeployments',{setupBinding:binding,setupSubscription:subscriptionId,setupEndpoint:endpoint},s),
  azureSetupStage:(binding,subscriptionId,endpoint,s)=>call('azureSetupStage',{setupBinding:binding,setupSubscription:subscriptionId,setupEndpoint:endpoint},s),
  azureSetupCommit:(ticket,expectedRevision,models,s)=>call('azureSetupCommit',{setupTicket:ticket,setupRevision:expectedRevision,setupModels:models},s),
  azureSetupCancel:(handle,s)=>call('azureSetupCancel',{setupHandle:handle},s),
  login:(mode,s)=>wire.methods[ns+'/login'].invoke(remote,{mode},s),
  confirm:(account,s)=>call('confirm',{account},s),resources:(binding,s)=>call('resources',{binding},s),
  deployments:(binding,endpoint,s)=>call('deployments',{binding,endpoint},s),
  save:(request,s)=>call('save',{request},s), cancel:(binding,s)=>call('cancel',{binding},s),
  check:(model,s)=>call('check',{model},s),routes:s=>call('routes',{},s),
  testRoute:(provider,model,s)=>call('testRoute',{provider,model},s),accountStatus:(provider,s)=>call('accountStatus',{provider},s),
  signin:(provider,s)=>wire.methods[ns+'/signin'].invoke(remote,{provider},s)};
};
export async function apply(ctx){
 const disposeRemote=await ctx.remote.$mount(wire);
 const ui=ctx.inject(['remote:pairProviderStudio','remote:credentials','remote:llm','slots','locale','configForms'],scope=>{
   const ops=createOps(scope.remote),store=createSurfaceStore();
   const form=scope.configForms.get('pair-provider-routes');
   const keyRefs=Object.freeze({'qwen-bailian':'PAIR_QWEN_BAILIAN_API_KEY','opencode-go':'PAIR_OPENCODE_GO_API_KEY'});
   // Wire goes directly to the existing Host-owned credential manager, never to a PAIR RPC or configuration.
   const setNativeKey=async(id,value)=>{if(!Object.hasOwn(keyRefs,id)||typeof value!=='string'||!value.length||value.length>8192)throw Error('PAIR_PROVIDER_STUDIO_INVALID_KEY');
     const out=await scope.remote.credentials.set(keyRefs[id],value);if(!out?.ok)throw Error('PAIR_PROVIDER_STUDIO_CREDENTIAL_WRITE_DENIED');return true;};
   // A real catalog fetch happens only after a deliberate click; route-only discovery is the native offline hint.
   const discoverModels=async(id,signal)=>{
     signal?.throwIfAborted();
     const snap=form.getSnapshot(),p=snap.value?.providers?.[id];
     if(snap.status!=='ready'||!p||!['github-copilot','qwen-bailian','opencode-go'].includes(id))throw Error('PAIR_PROVIDER_STUDIO_SAVE_FIRST');
     const request={provider:'pair-'+id,api:id==='github-copilot'?'openai-responses':p.api??'openai-completions'};
     if(id!=='github-copilot'){
       const url=officialEndpoint(id,p.baseURL,request.api);
       if(!url)throw Error('PAIR_PROVIDER_STUDIO_SAVE_FIRST');
       request.baseURL=url;
     }
     // Never send a draft baseURL/header/secret to discovery. The owning native adapter resolves its own saved credential.
     const answer=await scope.remote.llm.discoverModels('pair-provider-routes',request,signal);
     if(!answer.ok)throw Error('PAIR_PROVIDER_STUDIO_DISCOVERY_UNAVAILABLE');
     signal?.throwIfAborted();return answer.value;
   };
   const injected=at=>()=>({ops,loc:scope.locale,store,at,form,setNativeKey,discoverModels});
   scope.slots.inject('settings.models.footer',()=>scope.slots.register({name:'settings.models.footer',id:'pair-provider-studio',order:10,inject:injected('footer')},Entry));
   // Only our own namespace: do not shadow stock/custom provider cards. The independent footer remains available on curated PAIR hosts.
   scope.slots.inject('settings.models.provider-card',()=>scope.slots.register({name:'settings.models.provider-card',key:'pair-provider-routes',priority:100,inject:injected('card')},Entry));
 });
 try{await ui}catch(e){await ui.dispose();await disposeRemote();throw e}
 return async()=>{await ui.dispose();await disposeRemote()};
}
