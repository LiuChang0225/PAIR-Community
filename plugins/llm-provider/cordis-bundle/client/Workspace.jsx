import React, {useEffect,useId,useMemo,useRef,useState} from 'react';

const copy={
 zh:{
 title:'Azure OpenAI',subtitle:'通过 PAIR 连接本机 Azure CLI 账号，选择实际部署的模型。不修改原宿主的 Azure 配置。',close:'关闭',account:'账号',resources:'资源与模型',review:'保存与验证',
 loading:'正在读取本地配置…',notAvailable:'当前宿主尚未提供兼容的 Azure 账号适配器。可以查看配置，但不能由此面板保存。',retry:'重新读取配置',detect:'检测本机账号',redetect:'重新检测账号',
 login:'在系统中登录',device:'使用设备代码',cancel:'取消当前操作',busy:'正在处理…',waiting:'请在系统登录窗口或默认浏览器中完成 Microsoft 登录（包括 MFA）。',waitingDevice:'等待 Microsoft 设备代码…',
 devicePage:'打开 Microsoft 登录页',copyCode:'复制验证码',copied:'已复制',confirm:'确认使用此账号',confirmed:'已确认，用于本次配置',previousEntra:'当前已配置 Entra 认证。此处保存会切换为 Azure CLI；跨租户时需先核对原 Entra 配置。',identity:'本机检测到的账号',tenant:'租户',sub:'订阅',notSet:'无订阅',notTested:'尚未验证推理权限',
 savedResources:'当前地址与模型配置已保存。编辑前需重新检测并确认账号。',editSaved:'编辑配置 · 重新检测账号',savedAccountHint:'配置已保存，推理权限仍需通过显式连接测试验证。',readySetup:'待配置',sameAccountChecked:'当前本机账号与已保存账号一致。尚未重新测试模型。',sameAccountSignedIn:'已重新登录原账号，配置未改变。请按需再次点击测试连接。',changedSavedAccount:'当前账号已与已保存账号不同。确认并保存后，才能使用新账号测试。',reloginAction:'重新登录 Azure CLI',checkLocalAction:'检测已保存的 Azure CLI 账号',authReview:'请核对原认证方式、账号和部署权限。若需重新认证，请使用对应的原生认证方式；不会自动重试模型。',possibleAuth:'未能验证认证。可能需要重新登录，也可能是账号或权限配置导致；不会自动重试模型。',reauthGuide:'Azure CLI 明确需要重新验证。点击下方按钮完成 Microsoft 登录，再手动测试连接；不会自动发送推理请求。',unknownGuide:'未确认具体原因。可检测已保存账号并核对地址、部署及网络；不会自动重试。',accountActions:'切换账号或重新验证',savedAccount:'已保存账号',manualLogin:'终端登录方式',manualLoginHelp:'如果 Azure CLI 需要交互式选择订阅，请在终端执行 az login 并完成选择，然后重新检测。',cliInstall:'Azure CLI 官方安装指南',
 endpoint:'API 地址',endpointHint:'必填。选择 Azure 资源或填写 HTTPS 端点；原有地址不会自动被替换。',selectResource:'从当前订阅选择资源',resourceDefault:'选择资源',getResources:'查找资源',discover:'获取实际部署',search:'搜索部署名称或模型',modelTitle:'支持 Responses 的部署',found:'个部署',selected:'已选择',selectAll:'选择筛选结果',clear:'清除选择',noModels:'该资源没有发现支持 Responses 的已成功部署。可检查 Azure 门户，或手动添加已知部署名。',noMatch:'未找到匹配项。',manual:'手动添加部署名',manualHint:'只填写 Azure 门户上的部署名称（不是通用模型目录名称）。一行一个。',savedModels:'原有模型（保留）',manualEndpoint:'例如 https://resource.openai.azure.com',
 locked:'请先确认本机账号。',manualOnly:'找不到资源或没有 ARM 读取权限时，仍可手填地址与部署名。',save:'保存配置',saving:'正在保存…',saved:'已保存配置。未自动发送推理请求。',test:'测试连接',testUnavailable:'此宿主尚不支持此处的连接测试。',testHelp:'仅测试已保存的模型，可能产生少量用量。',safe:'本面板只枚举 Azure 当前订阅中的资源和部署，不自动向模型发送请求。',
 reviewHelp:'仅更新账号、地址和新增模型。已保存的模型及其他高级设置保留。',accountChanged:'账号已变更，请重新检测并确认。',endpointChanged:'地址改变后请重新获取部署。',searchCount:'当前结果',unsaved:'未保存的草稿',savedState:'已保存',confirmAccountFirst:'确认后才能读取当前订阅。',invalidAlias:'每个部署名须非空且不超过 128 个字符。',invalidEndpoint:'请输入有效的 Azure OpenAI HTTPS 资源地址。',copyFailed:'复制失败，请手动选择验证码。',resultUnknown:'连接结果未确认。',working:'正在执行…',chooseTest:'选择测试模型',noResource:'未找到 OpenAI 资源；可以手动填写地址。',reloadConflict:'重新读取并核对配置',changeDraft:'存在未保存修改，是否放弃？',cancelled:'操作已取消，未确认的结果不会被采用。',
 },
 en:{
 title:'Azure OpenAI',subtitle:'Connect a local Azure CLI account to PAIR and choose actual deployments. Your original Azure configuration stays separate.',close:'Close',account:'Account',resources:'Resource & models',review:'Save & verify',
 loading:'Reading local settings…',notAvailable:'This host has no compatible Azure account adapter. Settings are read-only here.',retry:'Reload settings',detect:'Detect local account',redetect:'Detect again',
 login:'Sign in with Microsoft',device:'Use device code',cancel:'Cancel operation',busy:'Working…',waiting:'Complete Microsoft sign-in in the system account window or your default browser, including MFA.',waitingDevice:'Waiting for Microsoft device code…',
 devicePage:'Open Microsoft sign-in',copyCode:'Copy code',copied:'Copied',confirm:'Use this account',confirmed:'Confirmed for this setup',previousEntra:'Entra is currently configured. Saving here switches authentication to Azure CLI; review the previous Entra configuration first if changing tenants.',identity:'Detected local account',tenant:'Tenant',sub:'Subscription',notSet:'No subscription',notTested:'Inference access not tested',
 savedResources:'The endpoint and model configuration are saved. Editing requires fresh account detection and confirmation.',editSaved:'Edit configuration · detect account',savedAccountHint:'Settings are saved. Verify inference access with an explicit connection test.',readySetup:'Not configured',sameAccountChecked:'The local account matches the saved account. The model has not been tested again.',sameAccountSignedIn:'Signed in again with the saved account. Configuration is unchanged; choose Test connection when ready.',changedSavedAccount:'The local account differs from the saved account. Confirm and save before testing with the new identity.',reloginAction:'Sign in to Azure CLI again',checkLocalAction:'Check the saved Azure CLI account',authReview:'Review the original authentication method, account and deployment access. Use the matching native sign-in flow if reauthentication is needed. No model request is retried automatically.',possibleAuth:'Authentication could not be verified. Reauthentication may be needed, or account/access settings may be responsible. No model request is retried automatically.',reauthGuide:'Azure CLI explicitly requires reauthentication. Complete Microsoft sign-in using the button below, then manually test the connection. No inference request is sent automatically.',unknownGuide:'The exact cause is unconfirmed. You can check the saved account, endpoint, deployment and network. No automatic retry.',accountActions:'Change account or authenticate again',savedAccount:'Saved account',manualLogin:'Sign in from a terminal',manualLoginHelp:'If Azure CLI needs interactive subscription selection, run az login in a terminal, make your selection, then detect again.',cliInstall:'Official Azure CLI installation guide',
 endpoint:'API endpoint',endpointHint:'Required. Select a resource or enter its HTTPS endpoint. An existing different address will never be overwritten automatically.',selectResource:'Choose resource from current subscription',resourceDefault:'Choose a resource',getResources:'Find resources',discover:'Get deployments',search:'Search deployment or model',modelTitle:'Responses-capable deployments',found:'deployments',selected:'selected',selectAll:'Select filtered results',clear:'Clear selection',noModels:'No successfully deployed Responses models found. Check the Azure portal or enter a known deployment alias manually.',noMatch:'No matching deployments.',manual:'Add deployment names manually',manualHint:'Enter the deployed names from the Azure portal, not catalog model names. One per line.',savedModels:'Existing models (preserved)',manualEndpoint:'e.g. https://resource.openai.azure.com',
 locked:'Confirm the local account first.',manualOnly:'If resource discovery fails or ARM read access is missing, enter endpoint and deployment names manually.',save:'Save configuration',saving:'Saving…',saved:'Configuration saved. No inference request was sent.',test:'Test connection',testUnavailable:'This host does not support connection testing here.',testHelp:'Tests a saved model only; may consume a small amount of usage.',safe:'Only resources and actual deployments in your current subscription are listed. No inference requests are sent automatically.',
 reviewHelp:'Updates only account, endpoint and added models. Existing models and other advanced settings are retained.',accountChanged:'Account changed. Detect and confirm again.',endpointChanged:'Endpoint changed. Get deployments again.',searchCount:'Results',unsaved:'Unsaved draft',savedState:'Saved',confirmAccountFirst:'Confirm before reading your subscription.',invalidAlias:'Each deployment name must be nonempty and no longer than 128 characters.',invalidEndpoint:'Enter a valid Azure OpenAI HTTPS resource endpoint.',copyFailed:'Could not copy. Select and copy the code manually.',resultUnknown:'Connection result not confirmed.',working:'Working…',chooseTest:'Choose model to test',noResource:'No OpenAI resources found. You can enter an endpoint manually.',reloadConflict:'Reload and review settings',changeDraft:'Discard unsaved changes?',cancelled:'Operation cancelled. Unconfirmed results were not applied.',
 },
};
const descriptions={
 'not-installed':['未检测到 Azure CLI。请安装后重新检测。','Azure CLI was not detected. Install it, then detect again.'],
 unavailable:['无法读取 Azure CLI，请检查安装及运行环境。','Azure CLI is unavailable. Check its installation and runtime environment.'],
 'signed-out':['Azure CLI 尚未登录。','Azure CLI is signed out.'],
 'signed-out-or-unavailable':['Azure CLI 已安装，但账号不可用，可能尚未登录。','Azure CLI is installed; its account could not be read and may be signed out.'],
 'reauth-required':['身份可能已过期或需要重新验证（包括 MFA）。请重新登录。','The identity needs reauthentication, which may include MFA. Sign in again.'],
 'unsupported-account':['请选择受支持的组织 Azure 账号。','Choose a supported organizational Azure account.'],
 'manual-login-required':['请在终端完成 Azure CLI 的交互式订阅选择。登录后重新检测。','Complete Azure CLI interactive subscription selection in your terminal, then detect again.'],
 'organization-policy-rejected':['Microsoft 拒绝此次登录；企业访问策略可能有限制，请联系管理员。','Microsoft rejected this sign-in; an organizational access policy may apply. Contact your administrator.'],
 'authentication-rejected':['Microsoft 登录未完成或已拒绝。','Microsoft sign-in was not completed or was rejected.'],
 'unknown-login-result':['登录未确认，重新检测或改用终端登录。','Sign-in was not confirmed. Detect again or use a terminal.'],
 timeout:['操作等待超时，请重新尝试。','The operation timed out. Try again.'],
 busy:['另一项登录正在进行。','Another sign-in is in progress.'],
 PAIR_AZURE_ARM_FORBIDDEN:['当前账号没有 ARM 资源读取权限。不代表无法推理；可手填地址及部署名。','ARM resource read access is unavailable. Inference may still work; enter the endpoint and deployment name manually.'],
 PAIR_AZURE_ARM_AUTH_REQUIRED:['Azure 管理面需要重新验证身份，请重新登录或使用已知地址手填。','Azure management authentication is required. Sign in again or enter a known endpoint.'],
 PAIR_AZURE_CLI_REAUTH_REQUIRED:['Azure CLI 需要重新验证身份。','Azure CLI requires reauthentication.'],
 PAIR_AZURE_ARM_ACCOUNT_CHANGED:['Azure CLI 账号或订阅发生变化，必须重新检测并确认。','The Azure CLI account or subscription changed. Detect and confirm again.'],
 PAIR_AZURE_ARM_ACCOUNT_REQUIRES_CONFIRMATION:['请重新检测并确认账号。','Detect and confirm the account again.'],
 PAIR_AZURE_ARM_SUBSCRIPTION_REQUIRED:['未选择有效订阅，不能读取 ARM 资源；请在 Azure CLI 中选择订阅或手填已知地址。','No valid subscription is selected. Choose one in Azure CLI or enter a known endpoint manually.'],
 PAIR_AZURE_ARM_RESOURCE_REQUIRED:['请先选择当前订阅中的有效资源。若无法读取资源，可手填已知部署。','Choose a valid resource within the current subscription, or manually enter a known deployment.'],
 PAIR_AZURE_ARM_TIMEOUT:['ARM 读取超时。请重试或手填已知配置。','ARM read timed out. Retry or enter known settings manually.'],
 PAIR_AZURE_ARM_PAGE_SCOPE:['ARM 返回无效的分页链接，读取已停止。','ARM returned an invalid pagination link; discovery was stopped.'],
 PAIR_AZURE_ARM_PAGE_LIMIT:['资源或部署清单超出读取限制。请手动添加。','The deployment/resource listing exceeds the read limit; enter known settings manually.'],
 PAIR_AZURE_ARM_ROW_LIMIT:['资源或部署清单超出读取限制。请手动添加。','The deployment/resource listing exceeds the read limit; enter known settings manually.'],
 PAIR_AZURE_ARM_RESPONSE_TOO_LARGE:['ARM 响应体过大，读取已停止。','ARM response is too large; discovery was stopped.'],
 PAIR_AZURE_ARM_RESPONSE_INVALID:['ARM 响应格式无法识别。请重试或手填。','ARM response could not be interpreted. Retry or enter settings manually.'],
 PAIR_AZURE_ARM_AMBIGUOUS:['资源或部署标识重复，无法安全自动选择。','Duplicate resource or deployment identifiers prevent automatic selection.'],
 PAIR_AZURE_ARM_UNAVAILABLE:['ARM 服务暂不可用，请重试或手填已知配置。','ARM is currently unavailable. Retry or enter known settings manually.'],
 PAIR_PROVIDER_STUDIO_CONFLICT:['配置在其他位置更新过。请重新读取并核对后再保存。','Settings changed elsewhere. Reload and review before saving again.'],
 PAIR_PROVIDER_STUDIO_UNAVAILABLE:['当前宿主的账号适配器不可用。','This host account adapter is unavailable.'],
 PAIR_PROVIDER_STUDIO_ACCOUNT_CHANGED:['Azure CLI 账号发生变化，必须重新检测并确认。','The Azure CLI account changed. Detect and confirm again.'],
 PAIR_PROVIDER_STUDIO_CONFIRM_AGAIN:['本次配置授权已过期，请重新确认账号。','This setup authorization expired. Confirm the account again.'],
 PAIR_PROVIDER_STUDIO_TOO_MANY_EDITORS:['其他配置窗口仍在使用账号，请关闭闲置窗口后重新检测。','Too many settings editors are active. Close unused editors and detect again.'],
 PAIR_PROVIDER_STUDIO_STALE_SELECTION:['部署列表已失效，请重新获取实际部署。','The deployment list is stale. Get deployments again.'],
 PAIR_PROVIDER_STUDIO_INVALID_SELECTION:['请选择有效、互不重复的部署，单次最多 512 个。','Choose valid, unique deployments, at most 512 per save.'],
 PAIR_PROVIDER_STUDIO_SELECT_MODEL:['至少选择或填写一个部署。','Choose or enter at least one deployment.'],
 PAIR_PROVIDER_STUDIO_ADAPTER_UNAVAILABLE:['当前宿主没有兼容的认证适配器。','This host has no compatible account adapter.'],
 PAIR_PROVIDER_STUDIO_EXISTING_HEADERS:['现有自定义请求头不能自动转发到新地址。请先在原模型配置中审阅这些设置。','Existing custom request headers cannot automatically be forwarded to a new endpoint. Review them in the native model configuration first.'],
 PAIR_PROVIDER_STUDIO_EXISTING_ENTRA:['原 Entra 认证与所选租户不一致。请先核对原有账号配置，再选择正确组织账号。','The previous Entra configuration belongs to a different tenant. Review it before choosing the correct organization account.'],
 PAIR_PROVIDER_STUDIO_EXISTING_AUTH:['已保存的认证设置与 Azure CLI 模式冲突。请在模型设置中核对原配置。','The saved authentication settings conflict with Azure CLI mode. Review the existing provider settings.'],
 PAIR_PROVIDER_STUDIO_INVALID_SETTINGS:['原有模型配置格式无法识别，未修改配置。','The existing models configuration could not be interpreted; no settings were modified.'],
 PAIR_PROVIDER_STUDIO_TEST_UNAVAILABLE:['当前宿主不提供此处的连接测试。','This host does not provide connection testing here.'],
 PAIR_PROVIDER_STUDIO_SAVE_FIRST:['请选择已保存的模型，再测试连接。','Select a saved model before testing the connection.'],
 PAIR_PROVIDER_STUDIO_OWNER_ONLY:['仅本机所有者可管理 Azure 配置。','Only the local owner can manage Azure settings.'],
 PAIR_PROVIDER_STUDIO_CANCELLED:['操作已取消，结果尚未确认。','Operation cancelled; result was not confirmed.'],
 'credential-missing':['凭据未配置。','Credential is not configured.'],
 'credential-unavailable':['凭据不可用，请检查账号。','Credential is unavailable. Check the account.'],
 'model-unavailable':['当前模型不可用，请检查部署名称。','Model is unavailable. Verify the deployment name.'],
 unauthorized:['身份验证失败，请重新登录。','Authentication failed. Sign in again.'],
 forbidden:['当前账号没有此项请求权限。','The signed-in account is not permitted to perform this request.'],
 'auth-failed':['认证失败，请检查账号。','Authentication failed. Check the account.'],
 'rate-limited':['请求速率受限，请稍后重试。','Request is rate limited. Retry later.'],
 'quota-exhausted':['配额已用尽。','Quota is exhausted.'],
 'unknown-error':['未确认具体原因，请检查账号、地址、部署和网络。','The exact cause was not confirmed. Check the account, endpoint, deployment and network.'],
 'unsupported':['当前宿主或供应商不支持本项测试。','This host or provider does not support this test.'],
 'cancelled':['测试已取消，结果未确认。','The test was cancelled; the result is unconfirmed.'],
 'billing-required':['服务要求有效计费配置。','A valid billing configuration is required.'],
 network:['无法连接服务，请检查网络。','Could not reach the service. Check your network.'],
 'server-error':['模型服务暂时发生错误。','The provider service returned an error.'],
 'invalid-request':['请求配置未被服务接受，请核对地址和部署。','The provider rejected the request. Verify endpoint and deployment.'],
 'incomplete-response':['没有收到完整的模型响应。','No complete model response was received.'],
 passed:['连接与模型响应测试成功。','Connection and model response test passed.'],
};
export function providerDiagnosticMessage(code,zh){return descriptions[code]?.[zh?0:1]??(zh?'操作未成功，配置草稿仍保留。请重试或检查手动配置。':'The operation was not successful. Your draft is retained; retry or check manual settings.');}
export function draftEndpoint(value){
 try{const u=new URL(value.trim());if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.(openai\.azure\.com|services\.ai\.azure\.com)$/u.test(u.hostname)||!['/','/openai/v1','/openai/v1/'].includes(u.pathname))return '';return u.origin+'/openai/v1';}catch{return '';}
}
export function manualNames(value){return [...new Set(value.split(/\r?\n/u).map(x=>x.trim()).filter(Boolean))];}
export function resourceChoice(resources,endpoint){const current=draftEndpoint(endpoint);if(endpoint.trim())return resources.find(r=>draftEndpoint(r.endpoint)===current)?.endpoint??'';return resources.length===1?resources[0].endpoint:'';}
const sameAccount=(a,b)=>a&&b&&a.user===b.user&&a.tenantId===b.tenantId&&a.subscriptionId===b.subscriptionId;
const styles=`
.pair-azure-studio{--pa-label:var(--dsw-alias-label-primary,#24262b);--pa-sub:var(--dsw-alias-label-secondary,#626773);--pa-line:var(--dsw-alias-settings-card-stroke,#d9dce1);--pa-module:var(--dsw-alias-bg-module-platform,#f7f8f9);--pa-card:var(--dsw-alias-settings-card-fill,#fff);box-sizing:border-box;display:flex;flex-direction:column;gap:18px;padding:18px;color:var(--pa-label);background:var(--pa-card);border:1px solid var(--pa-line);border-radius:var(--dsw-radius-xl,12px);font:inherit;font-size:13px;line-height:1.55;max-width:100%;min-width:0}
.pair-azure-studio *{box-sizing:border-box}.pair-azure-studio h2,.pair-azure-studio h3,.pair-azure-studio p{margin:0}.pair-azure-studio h2{font-size:20px;font-weight:650;letter-spacing:-.03em;line-height:1.3}.pair-azure-studio h3{font-size:14px;font-weight:650}.pair-azure-studio .sub{color:var(--pa-sub);font-size:12px}.pair-azure-studio .top,.pair-azure-studio .line{display:flex;gap:10px;align-items:center;flex-wrap:wrap;min-width:0}.pair-azure-studio .top{justify-content:space-between}.pair-azure-studio .top-main{display:flex;gap:12px;align-items:center;min-width:0}.pair-azure-studio .azure-mark{flex:none;display:grid;place-items:center;background:#e5f2ff;color:#1266bb;width:38px;height:38px;border-radius:9px;font-weight:750;font-size:21px;line-height:1}
.pair-azure-studio .steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;padding:5px;background:var(--pa-module);border-radius:9px}.pair-azure-studio .step{display:flex;align-items:center;gap:6px;padding:6px;font-size:11px;color:var(--pa-sub);border-radius:6px;min-width:0}.pair-azure-studio .step.active{background:var(--pa-card);color:var(--pa-label);font-weight:650;box-shadow:0 1px 3px #0000000f}.pair-azure-studio .number{flex:none;width:18px;height:18px;border-radius:9px;border:1px solid var(--pa-line);display:grid;place-items:center;font-size:10px}.pair-azure-studio .done .number{color:var(--dsw-alias-state-success-primary,#187649);border-color:currentColor}
.pair-azure-studio .block{display:grid;gap:12px;border-top:1px solid var(--pa-line);padding-top:16px;min-width:0}.pair-azure-studio label.field{display:grid;gap:5px;font-weight:550;min-width:0}.pair-azure-studio .field .sub{font-weight:400}
.pair-azure-studio input:not([type=checkbox]),.pair-azure-studio select,.pair-azure-studio textarea{color:var(--pa-label);background:var(--pa-card);border:1px solid var(--pa-line);border-radius:var(--dsw-radius-m,7px);font:inherit;min-height:33px;width:100%;padding:6px 9px;min-width:0}.pair-azure-studio textarea{resize:vertical;min-height:68px}.pair-azure-studio select{max-width:100%}
.pair-azure-studio button{font:inherit;font-weight:550;line-height:1.4;cursor:pointer;padding:7px 11px;min-height:32px;border:1px solid var(--pa-line);border-radius:var(--dsw-radius-m,7px);background:var(--pa-card);color:var(--pa-label);white-space:normal}.pair-azure-studio button.primary{background:var(--pa-label);color:var(--pa-card);border-color:transparent}.pair-azure-studio button:hover:not(:disabled){filter:brightness(.95)}.pair-azure-studio button:disabled,.pair-azure-studio fieldset:disabled{opacity:.6;cursor:not-allowed}.pair-azure-studio :focus-visible{outline:2px solid var(--dsw-alias-label-primary,#337bf3);outline-offset:2px}
.pair-azure-studio .identity{border:1px solid var(--pa-line);border-radius:9px;padding:12px;background:var(--pa-module);display:grid;gap:6px}.pair-azure-studio .identity strong,.pair-azure-studio .mono{overflow-wrap:anywhere;min-width:0}.pair-azure-studio .meta{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;font-size:11px;color:var(--pa-sub)}.pair-azure-studio .mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px}
.pair-azure-studio .status{border-radius:7px;background:var(--pa-module);padding:9px 12px;color:var(--pa-sub);font-size:12px;overflow-wrap:anywhere}.pair-azure-studio .status.success{color:var(--pa-label);border-left:3px solid var(--dsw-alias-state-success-primary,#32946b)}.pair-azure-studio .status.error{color:var(--dsw-alias-state-warn-label,#ad5c00)}.pair-azure-studio .status.warning{border-left:3px solid var(--dsw-alias-state-warn-label,#ad5c00)}.pair-azure-studio .labelTag{font-size:11px;border:1px solid var(--pa-line);border-radius:20px;padding:2px 8px;color:var(--pa-sub)}
.pair-azure-studio .deviceCode{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.pair-azure-studio .deviceCode code{letter-spacing:.14em;font-size:19px;font-weight:650;user-select:all}.pair-azure-studio .link{font-size:12px;color:inherit;text-decoration:underline;text-underline-offset:3px}
.pair-azure-studio .modelTable{border:1px solid var(--pa-line);border-radius:8px;max-height:235px;overflow:auto;min-width:0}.pair-azure-studio .modelRow{display:flex;align-items:start;gap:9px;padding:8px 10px;cursor:pointer}.pair-azure-studio .modelRow+.modelRow{border-top:1px solid var(--pa-line)}.pair-azure-studio .modelRow input{margin-top:4px;accent-color:var(--pa-label)}.pair-azure-studio .modelRow .name{font-size:13px;font-weight:600;display:block;overflow-wrap:anywhere}.pair-azure-studio .modelRow .detail{font-size:11px;color:var(--pa-sub);display:block;overflow-wrap:anywhere}.pair-azure-studio .empty{padding:14px;color:var(--pa-sub);font-size:12px}.pair-azure-studio .models{display:flex;flex-wrap:wrap;gap:5px}.pair-azure-studio .modelChip{max-width:100%;padding:2px 7px;border:1px solid var(--pa-line);border-radius:5px;font-size:11px;overflow-wrap:anywhere}.pair-azure-studio .spacer{flex:1}.pair-azure-studio .checkrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end}.pair-azure-studio fieldset{border:0;padding:0;margin:0;min-width:0;display:grid;gap:10px}.pair-azure-studio details summary{cursor:pointer;color:var(--pa-sub);font-size:12px}.pair-azure-studio details[open] summary{margin-bottom:7px}
@media(max-width:450px){.pair-azure-studio{padding:12px}.pair-azure-studio .step{font-size:10px;gap:4px;padding:4px}.pair-azure-studio .meta{grid-template-columns:1fr}.pair-azure-studio .checkrow{grid-template-columns:1fr}}
`;
export function ProviderWorkspace({ops,lang='zh',onClose,compact=false,onAuthorityChange}){
 const zh=lang.toLowerCase().startsWith('zh'),t=copy[zh?'zh':'en'],prefix=useId();
 const [info,setInfo]=useState(null),[phase,setPhase]=useState('inspect'),[loadError,setLoadError]=useState(false);
 const [probe,setProbe]=useState(null),[binding,setBinding]=useState(null),[boundAccount,setBound]=useState(null),[resources,setResources]=useState([]),[endpoint,setEndpoint]=useState(''),[models,setModels]=useState([]),[fetched,setFetched]=useState(false),[selected,setSelected]=useState([]),[search,setSearch]=useState(''),[manual,setManual]=useState('');
 const [notice,setNotice]=useState(null),[device,setDevice]=useState(null),[waitMethod,setWaitMethod]=useState(''),[didSave,setDidSave]=useState(false),[editing,setEditing]=useState(false),[conflict,setConflict]=useState(false),[testModel,setTestModel]=useState(''),[testResult,setTestResult]=useState(null),[manualCopied,setManualCopied]=useState(false);
 const active=useRef(null),bindRef=useRef(null),alive=useRef(false),opsRef=useRef(ops),heading=useRef(null);
 opsRef.current=ops;
 function localNotice(code,kind='error'){setNotice({text:providerDiagnosticMessage(code,zh),kind});}
 function release(value){if(value)void Promise.resolve().then(()=>opsRef.current.cancel(value,AbortSignal.timeout(4000))).catch(()=>{});}
 function forget(){const old=bindRef.current;bindRef.current=null;setBinding(null);setBound(null);release(old);}
 function resetModels(){setModels([]);setFetched(false);setSelected([]);setSearch('');}
 function updateEndpoint(value){if(draftEndpoint(value)!==draftEndpoint(endpoint)){resetModels();setDidSave(false);setTestResult(null);}setEndpoint(value);}
 const run=(name,fn)=>{if(active.current)return;const ctl=new AbortController();active.current=ctl;setPhase(name);setNotice(null);void(async()=>{try{await fn(ctl.signal,()=>alive.current&&active.current===ctl&&!ctl.signal.aborted);}catch(error){if(alive.current&&active.current===ctl&&!ctl.signal.aborted){const code=error?.message;if(code==='PAIR_PROVIDER_STUDIO_CONFLICT')setConflict(true);if(['PAIR_AZURE_ARM_ACCOUNT_CHANGED','PAIR_AZURE_ARM_ACCOUNT_REQUIRES_CONFIRMATION','PAIR_PROVIDER_STUDIO_ACCOUNT_CHANGED','PAIR_PROVIDER_STUDIO_CONFIRM_AGAIN'].includes(code)){forget();setProbe(null);}
 localNotice(code);}}finally{if(active.current===ctl){active.current=null;if(alive.current){setPhase('');setDevice(null);setWaitMethod('');}}}})();};
 function inspect(signal,valid){return opsRef.current.inspect(signal).then(value=>{if(!valid())return;setInfo(value);setLoadError(false);setEndpoint(value.endpoint??'');setTestModel(value.saved?.[0]??'');});}
 useEffect(()=>{alive.current=true;run('inspect',async(s,v)=>{try{await inspect(s,v);}catch(error){if(v())setLoadError(true);throw error;}});return()=>{alive.current=false;active.current?.abort();active.current=null;release(bindRef.current);bindRef.current=null;};},[]);
 const detected=probe?.kind==='ready'?probe.account:null, savedNames=info?.saved??[];
 const manualList=useMemo(()=>manualNames(manual),[manual]);
 const filtered=useMemo(()=>{const q=search.trim().toLowerCase();return models.filter(m=>!q||[m.id,m.name,m.modelName,m.modelVersion].some(v=>typeof v==='string'&&v.toLowerCase().includes(q)));},[models,search]);
 const endpointValid=draftEndpoint(endpoint),dirty=Boolean(binding&&!didSave)||selected.length>0||manualList.length>0||Boolean(info&&draftEndpoint(info.endpoint??'')!==endpointValid);
 const savedAccount=info?.savedAccount??(didSave?boundAccount??detected:null);
 const savedCli=info?.previousMode==='azure-cli'||Boolean(info?.savedAccount)||didSave;
 const hasSaved=didSave||Boolean(info?.savedAccount)||Boolean(info?.previousMode&&info?.endpoint&&savedNames.length);
 const savedReady=!binding&&!editing&&hasSaved;
 const needsAccountCommit=editing&&Boolean(detected&&savedAccount&&!sameAccount(detected,savedAccount));
 const uniqueManual=manualList.filter(id=>!selected.includes(id));
 const canSave=info?.available&&binding&&endpointValid&&!conflict&&!phase&&(selected.length||manualList.length||savedNames.length)&&selected.length+uniqueManual.length<=512&&manualList.every(x=>x.length<=128&&!/[\x00-\x1f\x7f]/u.test(x));
 function cancel(){active.current?.abort();active.current=null;setPhase('');setDevice(null);setWaitMethod('');setNotice({kind:'warning',text:t.cancelled});}
 function changedDraft(){return selected.length>0||manualList.length>0||Boolean(info&&draftEndpoint(info.endpoint??'')!==endpointValid);}
 function canRestart(){return !changedDraft()||globalThis.confirm?.(t.changeDraft)===true;}
 function acceptDetected(value,verifyOnly,fromLogin,previous){
   setProbe(value);
   if(value.kind!=='ready'){localNotice(value.kind,'warning');return;}
   if(!verifyOnly)return;
   if(previous&&sameAccount(previous,value.account)){
     setEditing(false);setNotice({kind:'success',text:fromLogin?t.sameAccountSignedIn:t.sameAccountChecked});
   } else {
     setEditing(true);setDidSave(false);setNotice({kind:'warning',text:t.changedSavedAccount});
   }
 }
 function detect(verifyOnly=false){
   if(phase||(!verifyOnly&&!canRestart()))return;
   const previous=savedAccount;
   if(!verifyOnly){forget();resetModels();setResources([]);setManual('');setEndpoint(info?.endpoint??'');setEditing(true);setDidSave(false);}
   setProbe(null);setTestResult(null);
   run('probe',async(s,v)=>{const x=await opsRef.current.probe(s);if(v())acceptDetected(x,verifyOnly,false,previous);});
 }
 function login(method,verifyOnly=false){
   if(phase||(!verifyOnly&&!canRestart()))return;
   const previous=savedAccount;
   setManualCopied(false);forget();resetModels();setResources([]);setProbe(null);setTestResult(null);
   if(!verifyOnly){setManual('');setEndpoint(info?.endpoint??'');setDidSave(false);setEditing(true);}
   setWaitMethod(method);
   run('login',async(s,v)=>{const stream=await opsRef.current.login(method,s);let outcome=false;for await(const event of stream){
     if(!v())return;if(event.kind==='waiting')setWaitMethod(event.method);
     if(event.kind==='device'&&event.url==='https://microsoft.com/devicelogin'&&/^[A-Z0-9-]{4,18}$/u.test(event.code??'')){setDevice(event);setWaitMethod('device');}
     if(event.kind==='outcome'){outcome=true;if(event.status==='authorized'&&event.probe?.kind==='ready'){onAuthorityChange?.();acceptDetected(event.probe,verifyOnly,true,previous);}
     else if(event.status==='cancelled')setNotice({kind:'warning',text:t.cancelled});else localNotice(event.reason??'unknown-login-result');}
   }if(!outcome&&v())localNotice('unknown-login-result');});
 }
 async function getModels(b,addr,s,v){const x=await opsRef.current.deployments(b,addr,s);if(!v())return;setEndpoint(x.endpoint);setModels(x.models??[]);setSelected(old=>draftEndpoint(endpoint)===draftEndpoint(x.endpoint)?old.filter(id=>x.models?.some(m=>m.id===id)):[]);setFetched(true);setSearch('');setDidSave(false);}
 async function getResources(b,s,v){const r=await opsRef.current.resources(b,s);if(!v())return;setResources(r);const choice=resourceChoice(r,endpoint);if(!r.length){setNotice({kind:'warning',text:t.noResource});return;}if(choice){setEndpoint(choice);await getModels(b,choice,s,v);}}
 function confirm(){if(!detected)return;setEditing(true);const account=detected;run('confirm',async(s,v)=>{const r=await opsRef.current.confirm(account,s);if(!v()){release(r?.binding);return;}if(!r?.binding)throw Error('PAIR_PROVIDER_STUDIO_UNAVAILABLE');bindRef.current=r.binding;setBinding(r.binding);setBound(account);setDidSave(false);await getResources(r.binding,s,v);});}
 function reload(){forget();resetModels();setConflict(false);setDidSave(false);setEditing(false);setProbe(null);setManual('');run('inspect',async(s,v)=>{try{await inspect(s,v);}catch(error){if(v())setLoadError(true);throw error;}});}
 function save(){if(!canSave)return;run('save',async(s,v)=>{const result=await opsRef.current.save({binding,endpoint:endpointValid,selected,manual:uniqueManual,revision:info.revision},s);if(!v())return;if(result?.saved!==true)throw Error('PAIR_PROVIDER_STUDIO_UNAVAILABLE');onAuthorityChange?.();bindRef.current=null;setBinding(null);setDidSave(true);setEditing(false);setTestResult(null);const adopted=[...new Set([...savedNames,...selected,...manualList])];setInfo(i=>({...i,endpoint:endpointValid,saved:adopted,savedAccount:boundAccount??i.savedAccount,previousMode:'azure-cli'}));setTestModel(adopted.includes(testModel)?testModel:adopted[0]??'');setManual('');resetModels();setResources([]);setNotice({kind:'success',text:t.saved});try{const latest=await opsRef.current.inspect(s);if(v()&&latest?.available){setInfo({...latest,savedAccount:latest.savedAccount??boundAccount,previousMode:latest.previousMode??'azure-cli'});setEndpoint(latest.endpoint??endpointValid);setTestModel(old=>latest.saved?.includes(old)?old:latest.saved?.[0]??'');}}catch{if(v())setConflict(true);}});}
 function check(){if(!opsRef.current.check||!testModel||(!didSave&&dirty)||needsAccountCommit)return;setTestResult(null);run('check',async(s,v)=>{
   try{const result=await opsRef.current.check(testModel,s);if(v())setTestResult(result&&typeof result==='object'&&!(result.model==='passed'&&(result.reason!=='passed'||result.transport!=='reachable'))?result:{model:'not-tested',reason:'unknown-error'});}
   catch(error){if(v())setTestResult({model:'not-tested',reason:'unknown-error'});}
 });}
 const reason=testResult?.reason??'unknown-error';
 const confirmedReauth=reason==='reauth-required';
 const authReview=['auth-failed','unauthorized','credential-unavailable','credential-missing'].includes(reason);
 const unknownReview=reason==='unknown-error';
 const checkGuidance=confirmedReauth?(savedCli?t.reauthGuide:t.authReview):authReview?(savedCli?t.possibleAuth:t.authReview):unknownReview?t.unknownGuide:'';

 function close(){if(phase==='save')return;if(dirty&&!didSave&&!globalThis.confirm?.(t.changeDraft))return;active.current?.abort();forget();onClose?.();}
 const unavailable=!!info&&!info.available,blocked=!!phase||unavailable||loadError;
 return <section className="pair-azure-studio" aria-labelledby={prefix+'-heading'} aria-busy={!!phase}>
 <style>{styles}</style>
 <div className="top"><div className="top-main"><div className="azure-mark" aria-hidden="true"><svg width="23" height="23" viewBox="0 0 24 24" fill="currentColor"><path d="M9.8 2h5.3L21 21.5H4l4.3-4.7h5.9l-4.4-14.8ZM8.5 2h-4L.8 15.5h5.5L8.5 2Z"/></svg></div><div><h2 id={prefix+'-heading'} ref={heading}>{t.title}</h2>{!compact&&<p className="sub">{t.subtitle}</p>}</div></div><button type="button" onClick={close} disabled={phase==='save'} aria-label={t.close}>×</button></div>
 {!compact&&<nav className="steps" aria-label={zh?'配置步骤':'Setup steps'}>{[t.account,t.resources,t.review].map((name,i)=><div key={name} className={'step '+(i===(savedReady||binding&&(fetched||manualList.length)?2:binding?1:0)?'active ':'')+(i===0&&(binding||savedReady)||i===1&&savedReady?'done':'')}><span className="number">{i===0&&(binding||savedReady)||i===1&&savedReady?'✓':i+1}</span><span>{name}</span></div>)}</nav>}
 {phase==='inspect'&&!info?<div className="status" role="status">{t.loading}</div>:null}
 {(unavailable||loadError)&&<div className="status warning" role="alert">{unavailable?t.notAvailable:t.resultUnknown}<div className="line" style={{marginTop:8}}><button type="button" disabled={!!phase} onClick={reload}>{t.retry}</button></div></div>}
 {notice&&<div className={'status '+notice.kind} role={notice.kind==='error'?'alert':'status'}>{notice.text}</div>}
 {phase&&phase!=='inspect'&&<div className="status line" role="status"><span>{phase==='login'?(waitMethod==='device'?t.waitingDevice:t.waiting):phase==='save'?t.saving:t.working}</span><span className="spacer"/>{phase!=='save'&&<button type="button" onClick={cancel}>{t.cancel}</button>}</div>}
 {device&&<div className="identity"><div className="deviceCode"><code>{device.code}</code><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(device.code);setManualCopied(true);}catch{setNotice({text:t.copyFailed,kind:'error'});}}}>{manualCopied?t.copied:t.copyCode}</button></div><a className="link" href="https://microsoft.com/devicelogin" target="_blank" rel="noreferrer noopener">{t.devicePage} ↗</a></div>}
 <div className="block"><h3>{!compact&&'01 / '}{t.account}</h3>
 <fieldset disabled={blocked||!info}>
 <div className="identity">{savedReady?<><span className="sub">{t.savedAccount}</span>{savedAccount?.user&&<><strong>{savedAccount.user}</strong><div className="meta"><span>{t.tenant}</span><span className="mono">{savedAccount.tenantId}</span><span>{t.sub}</span><span className="mono">{savedAccount.subscriptionId??t.notSet}</span></div></>}<div className="status success">{t.savedState}</div><p className="sub">{t.savedAccountHint}</p><button type="button" onClick={()=>detect(false)}>{t.editSaved}</button></>:detected?<><span className="sub">{t.identity}</span><strong>{detected.user}</strong><div className="meta"><span>{t.tenant}</span><span className="mono">{detected.tenantId}</span><span>{t.sub}</span><span className="mono">{detected.subscriptionId??t.notSet}</span></div>{binding&&sameAccount(boundAccount,detected)?<div className="status success">{t.confirmed}</div>:<button type="button" className="primary" onClick={confirm}>{t.confirm}</button>}</>:<><span className="sub">{t.confirmAccountFirst}</span>{info?.savedAccount?.user&&<strong>{info.savedAccount.user} <span className="labelTag">{t.notTested}</span></strong>}<button type="button" className="primary" onClick={()=>detect(false)}>{t.detect}</button></>}
 {!binding&&!savedReady&&<small className="sub">{t.notTested}</small>}{info?.previousMode==='entra'&&<div className="status warning">{t.previousEntra}</div>}</div>
 <details open={binding||savedReady?undefined:true}><summary>{t.accountActions}</summary>
 {savedReady&&savedCli?<button type="button" onClick={()=>detect(true)}>{t.checkLocalAction}</button>:detected&&<button type="button" onClick={()=>detect(false)}>{t.redetect}</button>}
 {probe?.kind==='not-installed'?<a className="link" href="https://learn.microsoft.com/cli/azure/install-azure-cli" rel="noreferrer noopener" target="_blank">{t.cliInstall} ↗</a>:probe?.kind!=='unavailable'&&(!savedReady||savedCli)&&<div className="line" style={{marginTop:detected?8:0}}><button type="button" onClick={()=>login('browser',savedReady&&savedCli)}>{savedReady?t.reloginAction:t.login}</button><button type="button" onClick={()=>login('device',savedReady&&savedCli)}>{t.device}</button></div>}
 <details style={{marginTop:8}}><summary>{t.manualLogin}</summary><p className="sub">{t.manualLoginHelp}</p></details></details></fieldset></div>
 <div className="block"><h3>{!compact&&'02 / '}{t.resources}</h3>
 {!binding&&<p className="sub">{savedReady?t.savedResources:t.locked}</p>}{compact&&savedReady&&!binding&&draftEndpoint(info?.endpoint??'')&&<div className="ps-summary">{t.endpoint} · <code>{draftEndpoint(info.endpoint)}</code></div>}
 {(!compact||binding)&&<fieldset disabled={!binding||blocked}>
 <div className="line"><span className="sub">{t.selectResource}</span><span className="spacer"/><button type="button" onClick={()=>run('resources',(s,v)=>getResources(binding,s,v))}>{t.getResources}</button></div>
 <select aria-label={t.selectResource} value={resources.find(r=>draftEndpoint(r.endpoint)===endpointValid)?.endpoint??''} onChange={e=>{if(!e.target.value)return;updateEndpoint(e.target.value);const value=e.target.value;run('deployments',(s,v)=>getModels(binding,value,s,v));}}><option value="">{t.resourceDefault}</option>{resources.map(r=><option key={r.endpoint} value={r.endpoint}>{r.name}{r.location?' · '+r.location:''}</option>)}</select>
 <label className="field">{t.endpoint}<input type="url" value={endpoint} placeholder={t.manualEndpoint} onChange={e=>updateEndpoint(e.target.value)} aria-invalid={!!endpoint&&!endpointValid}/><span className="sub">{t.endpointHint}</span>{endpoint&&!endpointValid&&<span className="status error">{t.invalidEndpoint}</span>}</label>
 <div className="line"><strong>{t.modelTitle}</strong><span className="spacer"/><button type="button" disabled={!endpointValid} onClick={()=>run('deployments',(s,v)=>getModels(binding,endpoint,s,v))}>{t.discover}</button></div>
 {fetched&&<><input type="search" aria-label={t.search} placeholder={t.search} value={search} onChange={e=>setSearch(e.target.value)}/><div className="line"><span className="sub" aria-live="polite">{filtered.length} {t.found} · {t.selected} {selected.length}</span><span className="spacer"/><button type="button" disabled={!filtered.length} onClick={()=>{setSelected(old=>[...new Set([...old,...filtered.filter(m=>!savedNames.includes(m.id)).map(m=>m.id)])]);setDidSave(false);}}>{t.selectAll}</button><button type="button" disabled={!selected.length} onClick={()=>setSelected([])}>{t.clear}</button></div>
 <div className="modelTable">{filtered.length?filtered.map(m=><label className="modelRow" key={m.id}><input type="checkbox" checked={savedNames.includes(m.id)||selected.includes(m.id)} disabled={savedNames.includes(m.id)} onChange={e=>{setSelected(old=>e.target.checked?[...old,m.id]:old.filter(x=>x!==m.id));setDidSave(false);}}/><span><span className="name">{m.id}</span><span className="detail">{[m.modelName??m.name,m.modelVersion].filter(Boolean).join(' · ')}{savedNames.includes(m.id)?' · '+t.savedState:''}</span></span></label>):<p className="empty">{models.length?t.noMatch:t.noModels}</p>}</div></>}
 <label className="field">{t.manual}<textarea value={manual} rows={3} placeholder="deployment-alias" onChange={e=>{setManual(e.target.value);setDidSave(false);}}/><span className="sub">{t.manualHint}</span>{manualList.some(x=>x.length>128)&&<span className="status error">{t.invalidAlias}</span>}</label><p className="sub">{t.manualOnly}</p></fieldset>}</div>
 {(!compact||binding||savedNames.length>0)&&<div className="block"><h3>{!compact&&'03 / '}{t.review}</h3><p className="sub">{t.reviewHelp}</p>
 {savedNames.length>0&&<div><span className="sub">{t.savedModels}</span><div className="models">{savedNames.map(id=><span className="modelChip" key={id}>{id}</span>)}</div></div>}
 <div className="line"><span className="labelTag">{savedReady?t.savedState:dirty?t.unsaved:t.readySetup}</span><span className="spacer"/>{conflict?<button type="button" disabled={!!phase} onClick={reload}>{t.reloadConflict}</button>:<button type="button" className="primary" disabled={!canSave||didSave} onClick={save}>{t.save}</button>}</div>
 {ops.check?<><div className="checkrow"><label className="field">{t.chooseTest}<select value={testModel} disabled={!!phase||!savedNames.length||dirty&&!didSave||needsAccountCommit} onChange={e=>{setTestModel(e.target.value);setTestResult(null);}}>{!savedNames.length&&<option value="">—</option>}{savedNames.map(id=><option key={id} value={id}>{id}</option>)}</select></label><button type="button" disabled={!!phase||!testModel||dirty&&!didSave||needsAccountCommit||unavailable} onClick={check}>{t.test}</button></div><p className="sub">{t.testHelp}</p>{testResult&&<div role="status" className={'status '+(testResult.model==='passed'?'success':'warning')}><div>{providerDiagnosticMessage(reason,zh)}</div>{checkGuidance&&<div className="stack" style={{marginTop:6}}><p>{checkGuidance}</p>{savedCli&&savedReady&&(confirmedReauth||authReview||unknownReview)&&<div className="line" style={{marginTop:8}}>{confirmedReauth&&<button type="button" disabled={!!phase} onClick={()=>login('browser',true)}>{t.reloginAction}</button>}{!confirmedReauth&&<button type="button" disabled={!!phase} onClick={()=>detect(true)}>{t.checkLocalAction}</button>}</div>}</div>}</div>}</>:<p className="sub">{t.testUnavailable}</p>}
 <p className="sub">{t.safe}</p></div>}
 </section>;
}
