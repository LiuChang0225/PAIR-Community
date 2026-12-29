import {createTypertRemoteInfo} from '@deepseek-ai/dsh-typert-protocol/remote-info';
import {z} from 'zod';
import {makeAzureSetupMethods} from '../../src/native-dsh-auth/azure-setup-wire.mjs';
export const pkg='@pair/llm-provider-bundle',ns='pairProviderStudio';
const string=z.string(),id=string.min(1).max(128),url=string.max(1024),binding=z.string().uuid(),ints=z.number().int().nonnegative();
const guid=string.regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu);
const account=z.strictObject({tenantId:guid,user:string.min(1).max(321),subscriptionId:guid.optional()});
const states=['not-installed','signed-out','signed-out-or-unavailable','unsupported-account','reauth-required','unavailable'];
const probe=z.discriminatedUnion('kind',[z.strictObject({kind:z.literal('ready'),account}),...states.map(v=>z.strictObject({kind:z.literal(v)}))]);
const method=z.enum(['browser','device']);
const loginEvent=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('waiting'),method}),
  z.strictObject({kind:z.literal('device'),provider:z.literal('azure'),label:z.literal('Azure OpenAI'),url:z.literal('https://microsoft.com/devicelogin'),code:string.regex(/^[A-Z0-9-]{4,18}$/u)}),
  z.strictObject({kind:z.literal('outcome'),status:z.enum(['authorized','cancelled','failed']),probe:probe.optional(),reason:z.enum(['busy','timeout','not-installed','unavailable','signed-out','signed-out-or-unavailable','reauth-required','unsupported-account','manual-login-required','organization-policy-rejected','authentication-rejected','unknown-login-result']).optional()})
]);
const snapshot=z.strictObject({available:z.boolean(),reason:z.literal('adapter-unavailable').optional(),revision:ints,endpoint:url,saved:z.array(id),savedAccount:account.optional(),previousMode:z.enum(['entra','azure-cli']).optional(),setupAvailable:z.boolean().optional(),entraOptions:z.strictObject({tenantId:guid.optional(),clientId:guid.optional(),loginMode:z.enum(['browser','device-code']).optional()}).optional()});
const resource=z.strictObject({name:id,resourceGroup:id,location:string.max(100),endpoint:url,kind:z.literal('OpenAI')});
const model=z.strictObject({id,name:id,modelName:id,modelVersion:string.min(1).max(100).optional()});
const req=z.strictObject({binding,endpoint:url,selected:z.array(id).max(512),manual:z.array(id).max(512),revision:ints});
const routeKey=z.enum(['github-copilot','azure','qwen-bailian','opencode-go']),accountRoute=z.enum(['github-copilot','azure']);
const routeInfo=z.strictObject({id:routeKey,label:string.max(80),configured:z.boolean(),available:z.boolean(),auth:z.enum(['account','key']),endpoint:url.optional(),models:z.array(string.min(1).max(256))});
const checkResult=z.strictObject({credential:z.enum(['configured','missing','unknown']),transport:z.enum(['reachable','unreachable','unknown']),model:z.enum(['passed','failed','not-tested']),reason:z.enum(['passed','credential-missing','credential-unavailable','reauth-required','model-unavailable','unauthorized','forbidden','auth-failed','rate-limited','quota-exhausted','billing-required','timeout','network','server-error','invalid-request','incomplete-response','cancelled','busy','unsupported','unknown-error']),httpStatus:z.number().int().min(400).max(599).optional(),elapsedMs:ints,checkedAt:string.max(50)});
const accountEvent=z.discriminatedUnion('kind',[z.strictObject({kind:z.literal('device'),provider:accountRoute,label:z.enum(['GitHub Copilot','Azure OpenAI']),url:z.enum(['https://github.com/login/device','https://microsoft.com/devicelogin','https://www.microsoft.com/devicelogin','https://login.microsoftonline.com/common/oauth2/deviceauth']),code:string.regex(/^[A-Z0-9-]{4,18}$/u).optional()}),z.strictObject({kind:z.literal('outcome'),status:z.enum(['authorized','cancelled','failed'])})]);
const type=(name,schema)=>({mode:'strict',typeSymbol:pkg+'#'+name,create:()=>schema});
const def=(name,args,result,stream=false)=>({service:ns,invocation:{kind:'direct'},cancellation:{parameter:'signal'},...(stream?{mode:'stream'}:{}),parameters:args.map(([k,schema])=>{const codec=type(name+'_'+k,schema);return {name:k,source:'json',codec,strictCodec:codec}}),result:type(name+'Result',result)});
export const wire=createTypertRemoteInfo({package:pkg,methods:{
 ...makeAzureSetupMethods(pkg,ns),
 [ns+'/inspect']:def('inspect',[],snapshot),[ns+'/probe']:def('probe',[],probe),
 [ns+'/login']:def('login',[['mode',method]],loginEvent,true),
 [ns+'/confirm']:def('confirm',[['account',account]],z.strictObject({binding})),
 [ns+'/resources']:def('resources',[['binding',binding]],z.array(resource)),
 [ns+'/deployments']:def('deployments',[['binding',binding],['endpoint',url]],z.strictObject({endpoint:url,models:z.array(model)})),
 [ns+'/save']:def('save',[['request',req]],z.strictObject({saved:z.literal(true)})),
 [ns+'/cancel']:def('cancel',[['binding',binding]],z.strictObject({cancelled:z.literal(true)})),
 [ns+'/check']:def('check',[['model',id]],checkResult),
 [ns+'/routes']:def('routes',[],z.array(routeInfo)),
 [ns+'/testRoute']:def('testRoute',[['provider',routeKey],['model',string.min(1).max(256)]],checkResult),
 [ns+'/accountStatus']:def('accountStatus',[['provider',accountRoute]],z.strictObject({authorized:z.boolean()})),
 [ns+'/signin']:def('signin',[['provider',accountRoute]],accountEvent,true),
}},z);
