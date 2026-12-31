import type {Context} from '@deepseek-ai/cordis';
import {principalOf,Remote,RemoteError,TypertRemoteService} from '@deepseek-ai/dsh-typert-protocol';

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    'pairProviderAccounts/owner-only': {}
    'pairProviderAccounts/setup-error': {}
  }
}

type AccountProvider='github-copilot'|'azure';
type CheckProvider=AccountProvider|'qwen-bailian'|'opencode-go';
type ConnectionResult={credential:'configured'|'missing'|'unknown';transport:'reachable'|'unreachable'|'unknown';model:'passed'|'failed'|'not-tested'|'interrupted';reason:string;authSource?:'azure-cli';httpStatus?:number;checkedAt:string;elapsedMs:number};
type SigninEvent=
  | {kind:'device';provider:AccountProvider;label:string;url:string;code?:string}
  | {kind:'outcome';status:'authorized'|'cancelled'|'failed'};
type AccountStatus={authorized:boolean;state?:'matched'|'missing'|'unknown';reason?:'account-matched'|'account-changed'|'not-confirmed'|'not-installed'|'unsupported-account'|'signed-out'|'reauth-required'|'timeout'|'network'|'credential-unavailable'};
type Signin = {
  status(provider:AccountProvider,signal:AbortSignal): Promise<AccountStatus>;
  login(provider:AccountProvider,signal:AbortSignal): AsyncIterable<SigninEvent>;
};

type AzureCliProbe = {kind:'ready';account:{tenantId:string;user:string;subscriptionId?:string}}|
  {kind:'not-installed'|'signed-out-or-unavailable'|'unsupported-account'|'signed-out'|'reauth-required'}|
  {kind:'unavailable';reason?:'timeout'|'network'};
export async function ownerConnectionCheck(invocation:Context['invocation'], run:()=>Promise<ConnectionResult>):Promise<ConnectionResult>{
  if(principalOf(invocation)!==undefined)throw new RemoteError('pairProviderAccounts/owner-only','Only the owner can test a saved model',{});
  return await run();
}
export function registerProviderAccountRemotes(ctx:Context, signin:Signin, cliProbe:(signal:AbortSignal)=>Promise<AzureCliProbe>, checkConnection:(provider:CheckProvider,model:string,signal:AbortSignal)=>Promise<ConnectionResult>, setup?:Record<string, (...args:any[])=>any>){
  ctx.plugin(class ProviderAccountService extends TypertRemoteService {
    constructor(owner:Context){super(owner,'pairProviderAccounts');}
    // Owner-only guard also binds each opaque setup session to the actual peer.
    private setupOwner(){
      const peer=this.ctx.invocation?.peer;
      if(peer?.principal.kind!=='owner'||!setup)throw new RemoteError('pairProviderAccounts/owner-only','Only the owner may configure Azure',{})
      return peer
    }
    private async setupCall(name:string,args:unknown[],signal:AbortSignal){
      const owner=this.setupOwner();
      try {return await setup![name]!(...args,owner,signal)}
      catch(error){const m=(error as Error)?.message;throw new RemoteError('pairProviderAccounts/setup-error',typeof m==='string'&&/^PAIR_AZURE_(?:SETUP|ARM)_[A-Z_]{1,64}$/.test(m)?m:'PAIR_AZURE_SETUP_UNAVAILABLE',{})}
    }
    @Remote('azureSetupProbe')
    async azureSetupProbe(setupInput:unknown,signal:AbortSignal){return await this.setupCall('probe',[setupInput],signal)}
    @Remote({mode:'stream'})
    async *azureSetupLogin(setupInput:unknown,signal:AbortSignal){
      const owner=this.setupOwner();try{yield* setup!.login!(setupInput,owner,signal)}catch(error){const m=(error as Error)?.message;yield {kind:'outcome',status:'failed',reason:typeof m==='string'&&/^PAIR_AZURE_(?:SETUP|ARM)_[A-Z_]{1,64}$/.test(m)?m:'PAIR_AZURE_SETUP_UNAVAILABLE'}}
    }
    @Remote('azureSetupConfirm')
    async azureSetupConfirm(setupSession:string,setupAccount:unknown,signal:AbortSignal){return await this.setupCall('confirm',[setupSession,setupAccount],signal)}
    @Remote('azureSetupResources')
    async azureSetupResources(setupBinding:string,setupSubscription:string,signal:AbortSignal){return await this.setupCall('resources',[setupBinding,setupSubscription],signal)}
    @Remote('azureSetupDeployments')
    async azureSetupDeployments(setupBinding:string,setupSubscription:string,setupEndpoint:string,signal:AbortSignal){return await this.setupCall('deployments',[setupBinding,setupSubscription,setupEndpoint],signal)}
    @Remote('azureSetupStage')
    async azureSetupStage(setupBinding:string,setupSubscription:string|undefined,setupEndpoint:string,signal:AbortSignal){return await this.setupCall('stage',[setupBinding,setupSubscription,setupEndpoint],signal)}
    @Remote('azureSetupCommit')
    async azureSetupCommit(setupTicket:string,setupRevision:number,setupModels:unknown,signal:AbortSignal){return await this.setupCall('commit',[setupTicket,setupRevision,setupModels],signal)}
    @Remote('azureSetupCancel')
    async azureSetupCancel(setupHandle:string,signal:AbortSignal){await this.setupCall('cancel',[setupHandle],signal);return {cancelled:true}}
    @Remote('status')
    async status(provider:AccountProvider,signal:AbortSignal): Promise<AccountStatus>{
      return await signin.status(provider,signal);
    }
    @Remote('azureCliStatus')
    async azureCliStatus(provider:AccountProvider,signal:AbortSignal):Promise<AzureCliProbe>{
      if(provider!=='azure')throw Error('PAIR_ACCOUNT_PROVIDER_UNSUPPORTED');
      return await cliProbe(signal);
    }
    @Remote('checkConnection')
    async checkConnection(provider:CheckProvider,model:string,signal:AbortSignal):Promise<ConnectionResult>{
      return await ownerConnectionCheck(this.ctx.invocation,()=>checkConnection(provider,model,signal));
    }
    @Remote({mode:'stream'})
    async* login(provider:AccountProvider,signal:AbortSignal):AsyncIterable<SigninEvent>{
      yield* signin.login(provider,signal);
    }
  });
}
