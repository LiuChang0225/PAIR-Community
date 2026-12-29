import type {Context} from '@deepseek-ai/cordis';
import {principalOf,Remote,RemoteError,TypertRemoteService} from '@deepseek-ai/dsh-typert-protocol';

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    'pairProviderAccounts/owner-only': {}
  }
}

type AccountProvider='github-copilot'|'azure';
type CheckProvider=AccountProvider|'qwen-bailian'|'opencode-go';
type ConnectionResult={credential:'configured'|'missing'|'unknown';transport:'reachable'|'unreachable'|'unknown';model:'passed'|'failed'|'not-tested';reason:string;httpStatus?:number;checkedAt:string;elapsedMs:number};
type SigninEvent=
  | {kind:'device';provider:AccountProvider;label:string;url:string;code?:string}
  | {kind:'outcome';status:'authorized'|'cancelled'|'failed'};
type Signin = {
  status(provider:AccountProvider,signal:AbortSignal): Promise<{authorized:boolean}>;
  login(provider:AccountProvider,signal:AbortSignal): AsyncIterable<SigninEvent>;
};

type AzureCliProbe = {kind:'ready';account:{tenantId:string;user:string;subscriptionId?:string}}|
  {kind:'not-installed'|'signed-out-or-unavailable'|'unsupported-account'|'unavailable'};
export async function ownerConnectionCheck(invocation:Context['invocation'], run:()=>Promise<ConnectionResult>):Promise<ConnectionResult>{
  if(principalOf(invocation)!==undefined)throw new RemoteError('pairProviderAccounts/owner-only','Only the owner can test a saved model',{});
  return await run();
}
export function registerProviderAccountRemotes(ctx:Context, signin:Signin, cliProbe:(signal:AbortSignal)=>Promise<AzureCliProbe>, checkConnection:(provider:CheckProvider,model:string,signal:AbortSignal)=>Promise<ConnectionResult>){
  ctx.plugin(class ProviderAccountService extends TypertRemoteService {
    constructor(owner:Context){super(owner,'pairProviderAccounts');}
    @Remote('status')
    async status(provider:AccountProvider,signal:AbortSignal): Promise<{authorized:boolean}>{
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
