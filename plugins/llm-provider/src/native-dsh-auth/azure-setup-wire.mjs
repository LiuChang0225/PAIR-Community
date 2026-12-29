import {z} from 'zod';
const guid=z.string().uuid();
const tenant=z.string().regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
const reason=z.string().regex(/^PAIR_AZURE_(?:SETUP|ARM)_[A-Z_]{1,64}$/);
const user=z.string().min(3).max(321);
const method=z.enum(['browser','device-code']);
const input=z.strictObject({authMode:z.enum(['entra','azure-cli']),tenantId:tenant.optional(),clientId:tenant.optional(),loginMode:method.optional()});
const account=z.strictObject({tenantId:tenant,user,subscriptionId:tenant.optional()});
const endpoint=z.string().max(256);
const azureSso=z.strictObject({authMode:z.enum(['entra','azure-cli']),tenantId:tenant,clientId:tenant.optional(),loginMode:method.optional(),resource:z.literal('https://ai.azure.com').optional(),subscriptionId:tenant.optional(),cliAccount:account.optional(),entraAccount:z.strictObject({tenantId:tenant,clientId:tenant,user,accountFingerprint:z.string().regex(/^[0-9a-f]{64}$/),subscriptionId:tenant.optional()}).optional()});
const subscription=z.strictObject({id:tenant,name:z.string().max(512)});
const resources=z.array(z.strictObject({name:z.string().max(256),resourceGroup:z.string().max(256),location:z.string().max(100),endpoint,kind:z.literal('OpenAI')})).max(8192);
const model=z.strictObject({id:z.string().max(256),name:z.string().max(256),modelName:z.string().max(256),modelVersion:z.string().max(100).optional()});
const login=z.discriminatedUnion('kind',[
 z.strictObject({kind:z.literal('progress'),method}),
 z.strictObject({kind:z.literal('device'),provider:z.literal('azure'),label:z.literal('Azure OpenAI'),url:z.enum(['https://microsoft.com/devicelogin','https://www.microsoft.com/devicelogin','https://login.microsoftonline.com/common/oauth2/deviceauth']),code:z.string().regex(/^[A-Z0-9-]{4,18}$/).optional()}),
 z.strictObject({kind:z.literal('candidate'),session:guid,account}),
 z.strictObject({kind:z.literal('outcome'),status:z.enum(['authorized','failed','cancelled']),reason:reason.optional()}),
]);
const models=z.array(z.strictObject({id:z.string().min(1).max(256),name:z.string().max(256).optional(),contextWindow:z.number().int().positive().optional(),maxTokens:z.number().int().positive().optional(),input:z.array(z.enum(['text','image'])).max(2).optional(),reasoningEfforts:z.union([z.literal(false),z.record(z.string(),z.string().max(64).nullable())]).optional(),compat:z.record(z.string(),z.json()).optional()})).min(1).max(256);
export function makeAzureSetupMethods(pkg,ns){
 const codec=(n,s)=>({mode:'strict',typeSymbol:pkg+'#'+n,create:()=>s});
 const send=(name,spec,result,stream=false)=>[ns+'/'+name,{service:ns,invocation:{kind:'direct'},cancellation:{parameter:'signal'},parameters:spec.map(([param,s])=>{const c=codec('SetupParam_'+name+'_'+param,s);return {name:param,source:'json',codec:c,strictCodec:c,...s.isOptional()?{acceptsUndefined:true}:{}}}),result:codec('SetupResult_'+name,result),...(stream?{mode:'stream'}:{})}];
 return Object.fromEntries([
 send('azureSetupProbe',[['setupInput',input]],z.strictObject({state:z.enum(['ready','signed-out','not-installed','unsupported-account','unavailable','signed-out-or-unavailable','reauth-required']),session:guid.optional(),account:account.optional()})),
 send('azureSetupLogin',[['setupInput',input]],login,true),
 send('azureSetupConfirm',[['setupSession',guid],['setupAccount',account]],z.strictObject({binding:guid,subscriptions:z.array(subscription).max(8192),discoveryError:reason.optional()})),
 send('azureSetupResources',[['setupBinding',guid],['setupSubscription',tenant]],resources),
 send('azureSetupDeployments',[['setupBinding',guid],['setupSubscription',tenant],['setupEndpoint',endpoint]],z.strictObject({endpoint,models:z.array(model).max(8192)})),
 send('azureSetupStage',[['setupBinding',guid],['setupSubscription',tenant.optional()],['setupEndpoint',endpoint]],z.strictObject({azureSso,ticket:guid})),
 send('azureSetupCommit',[['setupTicket',guid],['setupRevision',z.number().int().nonnegative()],['setupModels',models]],z.strictObject({kind:z.enum(['written','conflict','partial','failed']),reason:reason.optional()})),
 send('azureSetupCancel',[['setupHandle',guid]],z.strictObject({cancelled:z.boolean()})),
 ]);
}
