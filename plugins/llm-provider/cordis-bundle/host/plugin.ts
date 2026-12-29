import {Remote,RemoteError,TypertRemoteService} from '@deepseek-ai/dsh-typert-protocol';
import {routeRows,assertSavedModel} from './routes.mjs';
import {wire} from './wire.mjs';
import {AzureCliAuth} from '../../src/dsh-azure-native.mjs';
import {AzureArmDiscovery} from '../../src/azure-arm-discovery.mjs';
import {AzureCliGuidedLogin} from '../../src/azure-cli-guided-login.mjs';
import {ProviderStudio} from './studio.mjs';
import catalogRows from 'pair-build:azure-catalog';
const catalog=new Map(catalogRows);
export const name='pair-provider-studio';
export const inject=['settings','typert'];
const refusal=(name:string)=>new RemoteError('pairProviderStudio/error',name,{});
const owner=(ctx:any)=>{
 if(ctx.invocation?.peer?.principal?.kind!=='owner')throw refusal('PAIR_PROVIDER_STUDIO_OWNER_ONLY');
};
const publicFail=(e:any)=>{
 const v=typeof e?.message==='string'?e.message:'';
 if(/^PAIR_(?:AZURE_(?:ARM_[A-Z_]+|SETUP_[A-Z_]+|ENDPOINT_(?:INVALID|REQUIRED))|PROVIDER_STUDIO_[A-Z_]+)$/u.test(v))return refusal(v);
 if(e?.name==='SettingsConflictError'||e?.code==='settings/conflict')return refusal('PAIR_PROVIDER_STUDIO_CONFLICT');
 if(e?.name==='AbortError'||e?.name==='TimeoutError')return refusal('PAIR_PROVIDER_STUDIO_CANCELLED');
 return refusal('PAIR_PROVIDER_STUDIO_UNAVAILABLE');
};
function hasAccountSchema(x:any,seen=new Set()){
 if(!x||typeof x!=='object'||seen.has(x))return false;seen.add(x);
 if(Object.hasOwn(x,'azureSso'))return true;return Object.values(x).some(v=>hasAccountSchema(v,seen));
}
export function apply(ctx:any){
 const auth=new AzureCliAuth(),shutdown=new AbortController();
 // Independent settings and credentials only. Never redirect the old canonical settings namespace.
 const namespace='pair-provider-routes';
 const adapter=()=>ctx.get('pairIndependentProvider',false);
 const settingsRow=()=>ctx.settings.describe({redactSecrets:true}).find((v:any)=>v.ns===namespace);
 const accounts=()=>ctx.get('pairIndependentProviderAccounts',false);
 const setup=()=>ctx.get('pairIndependentAzureSetup',false);
 const ready=()=>adapter()?.contract===1 && adapter().mode==='addon' && adapter().settingsNs===namespace;
 const requireAdapter=()=>{if(!ready())throw refusal('PAIR_PROVIDER_STUDIO_ADAPTER_UNAVAILABLE')};
 const studyAccount=(provider:string)=>{requireAdapter();const row=routeRows(settingsRow()?.value?.providers).find((r:any)=>r.id===provider);if(row?.auth!=='account')throw refusal('PAIR_PROVIDER_STUDIO_EXISTING_AUTH');};
 const studio=new ProviderStudio({auth,arm:new AzureArmDiscovery({auth}),login:new AzureCliGuidedLogin({auth}),knownModel:(id:string)=>catalog.get(id),settings:{
  read(){
   const row=settingsRow();
   if(!row)return;
   return {revision:row.revision,profile:row.value?.providers?.azure,
    available:ctx.settings.writable!==false && hasAccountSchema(row.schema) && ready()};
  }, async write(ops:any[],revision:number){await ctx.settings.mutate(namespace,ops,revision)},
 }});
 ctx.on('dispose',()=>{shutdown.abort();studio.clear()});
 // Client registration alone leaves the Host gateway in source-reflection fallback.
 // Optimizers can rename local variables; the explicit, strict contract is authoritative.
 ctx.typert.register({package:wire.package,face:'host',schemas:[],
  model:{services:[{key:'pairProviderStudio',exportName:'PairProviderStudio',members:[],types:[]}],events:[],objects:[]},
  invocations:wire.descriptors});
 ctx.typert.remotes.register(wire);
 ctx.plugin(class PairProviderStudio extends TypertRemoteService{
  constructor(child:any){super(child,'pairProviderStudio')}
  bound(signal:AbortSignal){owner(this.ctx);return AbortSignal.any([shutdown.signal,signal,this.ctx.invocation!.peer.signal]);}
  async once<T>(action:()=>T|Promise<T>){try{return await action()}catch(e){throw publicFail(e)}}
  setupArgs(signal:AbortSignal){const active=this.bound(signal);requireAdapter();const facade=setup();if(!facade)throw refusal('PAIR_PROVIDER_STUDIO_ADAPTER_UNAVAILABLE');return {facade,owner:this.ctx.invocation!.peer,active};}
  async setupCall(name:string,args:unknown[],signal:AbortSignal){return this.once(async()=>{const {facade,owner,active}=this.setupArgs(signal);return await facade[name](...args,owner,active)})}
  @Remote('inspect') async inspect(signal:AbortSignal){this.bound(signal).throwIfAborted();return this.once(()=>{const info=studio.inspect();const opts=settingsRow()?.value?.providers?.azure?.azureSso;const guid=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s)?s:undefined;
    return {...info,setupAvailable:ready()&&!!setup(),...(opts?{entraOptions:{tenantId:guid(opts.tenantId),clientId:guid(opts.clientId),loginMode:opts.loginMode==='device-code'?'device-code':'browser'}}:{})};})}
  @Remote('azureSetupProbe') async azureSetupProbe(setupInput:unknown,signal:AbortSignal){return this.setupCall('probe',[setupInput],signal)}
  @Remote({mode:'stream'}) async *azureSetupLogin(setupInput:unknown,signal:AbortSignal){
   const {facade,owner,active}=this.setupArgs(signal);
   try{yield* facade.login(setupInput,owner,active)}catch(e){throw publicFail(e)}
  }
  @Remote('azureSetupConfirm') async azureSetupConfirm(setupSession:string,setupAccount:unknown,signal:AbortSignal){return this.setupCall('confirm',[setupSession,setupAccount],signal)}
  @Remote('azureSetupResources') async azureSetupResources(setupBinding:string,setupSubscription:string,signal:AbortSignal){return this.setupCall('resources',[setupBinding,setupSubscription],signal)}
  @Remote('azureSetupDeployments') async azureSetupDeployments(setupBinding:string,setupSubscription:string,setupEndpoint:string,signal:AbortSignal){return this.setupCall('deployments',[setupBinding,setupSubscription,setupEndpoint],signal)}
  @Remote('azureSetupStage') async azureSetupStage(setupBinding:string,setupSubscription:string|undefined,setupEndpoint:string,signal:AbortSignal){return this.setupCall('stage',[setupBinding,setupSubscription,setupEndpoint],signal)}
  @Remote('azureSetupCommit') async azureSetupCommit(setupTicket:string,setupRevision:number,setupModels:unknown,signal:AbortSignal){return this.setupCall('commit',[setupTicket,setupRevision,setupModels],signal)}
  @Remote('azureSetupCancel') async azureSetupCancel(setupHandle:string,signal:AbortSignal){await this.setupCall('cancel',[setupHandle],signal);return {cancelled:true}}

  @Remote('probe') async probe(signal:AbortSignal){const s=this.bound(signal);requireAdapter();return this.once(()=>studio.probe(s))}
  @Remote({mode:'stream'}) async *login(mode:string,signal:AbortSignal){const s=this.bound(signal);requireAdapter();try{yield* studio.login(mode,s)}catch(e){throw publicFail(e)}}
  @Remote('confirm') async confirm(account:object,signal:AbortSignal){const s=this.bound(signal);requireAdapter();return this.once(()=>studio.confirm(account,s))}
  @Remote('resources') async resources(binding:string,signal:AbortSignal){const s=this.bound(signal);requireAdapter();return this.once(()=>studio.resources(binding,s))}
  @Remote('deployments') async deployments(binding:string,endpoint:string,signal:AbortSignal){const s=this.bound(signal);requireAdapter();return this.once(()=>studio.deployments(binding,endpoint,s))}
  @Remote('save') async save(request:any,signal:AbortSignal){const s=this.bound(signal);requireAdapter();return this.once(()=>studio.save(request,s))}
  @Remote('cancel') async cancel(binding:string,signal:AbortSignal){this.bound(signal).throwIfAborted();return this.once(()=>studio.cancel(binding))}
  @Remote('routes') async routes(signal:AbortSignal){this.bound(signal).throwIfAborted();return this.once(()=>routeRows(settingsRow()?.value?.providers,ready() && !!accounts()))}
  @Remote('accountStatus') async accountStatus(provider:string,signal:AbortSignal){const s=this.bound(signal);return this.once(async()=>{
   studyAccount(provider);if(!accounts()?.status)throw Error('PAIR_PROVIDER_STUDIO_TEST_UNAVAILABLE');
   return await accounts().status(provider,s);
  })}
  @Remote({mode:'stream'}) async *signin(provider:string,signal:AbortSignal){const s=this.bound(signal);
   try{studyAccount(provider);if(!accounts()?.login)throw Error('PAIR_PROVIDER_STUDIO_TEST_UNAVAILABLE');yield* accounts().login(provider,s)}catch(e){throw publicFail(e)}
  }
  @Remote('testRoute') async testRoute(provider:string,model:string,signal:AbortSignal){const s=this.bound(signal);return this.once(async()=>{
   requireAdapter();const checks=accounts();if(!checks?.checkConnection)throw Error('PAIR_PROVIDER_STUDIO_TEST_UNAVAILABLE');
   assertSavedModel(settingsRow()?.value?.providers,provider,model);
   return await checks.checkConnection(provider,model,s);
  })}
  @Remote('check') async check(model:string,signal:AbortSignal){return this.testRoute('azure',model,signal)}
 });
}
