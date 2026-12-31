import {z} from 'zod';
import {makeAzureSetupMethods} from './azure-setup-wire.mjs';
import {createTypertRemoteInfo} from '@deepseek-ai/dsh-typert-protocol/remote-info';
const packageName='@pair/llm-provider';
const ns='pairProviderAccounts';
const provider=z.enum(['github-copilot','azure']);
const type=(name,create)=>({mode:'strict',typeSymbol:packageName+'#'+name,create});
const outcome=z.strictObject({kind:z.literal('outcome'),status:z.enum(['authorized','cancelled','failed'])});
const device=z.strictObject({kind:z.literal('device'),provider,label:z.enum(['GitHub Copilot','Azure OpenAI']),
  url:z.enum(['https://github.com/login/device','https://microsoft.com/devicelogin','https://www.microsoft.com/devicelogin',
    'https://login.microsoftonline.com/common/oauth2/deviceauth']),
  code:z.string().regex(/^[A-Z0-9-]{4,18}$/u).optional(),
});
const guid=z.string().regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
const cliAccount=z.strictObject({tenantId:guid,user:z.string().max(321),subscriptionId:guid.optional()});
const cliProbe=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('ready'),account:cliAccount}),
  ...['not-installed','signed-out-or-unavailable','unsupported-account','signed-out','reauth-required'].map(kind=>z.strictObject({kind:z.literal(kind)})),
  z.strictObject({kind:z.literal('unavailable'),reason:z.enum(['timeout','network']).optional()}),
]);
const checkProvider=z.enum(['github-copilot','azure','qwen-bailian','opencode-go']);
const selectedModel=z.string().min(1).max(256);
const connectionResult=z.strictObject({credential:z.enum(['configured','missing','unknown']),transport:z.enum(['reachable','unreachable','unknown']),model:z.enum(['passed','failed','not-tested','interrupted']),
  reason:z.enum(['passed','credential-missing','credential-unavailable','reauth-required','model-unavailable','unauthorized','forbidden','auth-failed','rate-limited','quota-exhausted','billing-required','timeout','network','server-error','invalid-request','incomplete-response','cancelled','busy','unsupported','unknown-error']),
  authSource:z.literal('azure-cli').optional(),httpStatus:z.number().int().min(400).max(599).optional(),checkedAt:z.string().max(40),elapsedMs:z.number().int().nonnegative()});
const accountParameter=type('AccountProvider',()=>provider);
const checkParameter=type('CheckProvider',()=>checkProvider),modelParameter=type('SelectedCheckModel',()=>selectedModel);
const common={service:ns,invocation:{kind:'direct'}, cancellation:{parameter:'signal'},
  parameters:[{name:'provider', source:'json',codec:accountParameter,strictCodec:accountParameter}]};
export const accountRemote=createTypertRemoteInfo({package:packageName,methods:{
  ...makeAzureSetupMethods(packageName,ns),
  [ns+'/checkConnection']:{...common,parameters:[{name:'provider',source:'json',codec:checkParameter,strictCodec:checkParameter},{name:'model',source:'json',codec:modelParameter,strictCodec:modelParameter}],result:type('ProviderConnectionResult',()=>connectionResult)},
  [ns+'/status']:{...common,result:type('AccountStatus',()=>z.strictObject({authorized:z.boolean(),state:z.enum(['matched','missing','unknown']).optional(),reason:z.enum(['account-matched','account-changed','not-confirmed','not-installed','unsupported-account','signed-out','reauth-required','timeout','network','credential-unavailable']).optional()}))},
  [ns+'/azureCliStatus']:{...common,result:type('AzureCliProbe',()=>cliProbe)},
  [ns+'/login']:{...common,mode:'stream',result:type('AccountSigninEvent',()=>z.discriminatedUnion('kind',[device,outcome]))},
}},z);
