/**
 * Owner-native, ephemeral Azure setup inside the existing PAIR model editor.
 * Only the Host can authorize, enumerate or commit. This view receives account
 * metadata and opaque handles; it never receives credentials or accesses ARM.
 */
import * as React from 'react'
const { useEffect, useRef, useState } = React

export type AzureSetupInput={authMode:'azure-cli'|'entra';tenantId?:string;clientId?:string;loginMode:'browser'|'device-code'}
export type SetupAccount={tenantId:string;user:string;subscriptionId?:string}
export type SetupProbe={state:'ready'|'signed-out'|'not-installed'|'unsupported-account'|'unavailable'|'signed-out-or-unavailable'|'reauth-required'|'broken'|'installed-broken';session?:string;account?:SetupAccount}
export type SetupEvent=
  |{kind:'progress';method:'browser'|'device-code'}
  |{kind:'device';provider:'azure';label:'Azure OpenAI';url:string;code?:string}
  |{kind:'candidate';session:string;account:SetupAccount}
  |{kind:'outcome';status:'authorized'|'failed'|'cancelled';reason?:string}
export type SetupSubscription={id:string;name:string}
export type SetupResource={name:string;resourceGroup:string;location:string;endpoint:string;kind:'OpenAI'}
export type SetupDeployment={id:string;name:string;modelName:string;modelVersion?:string}
export type SetupTicket={ticket:string;endpoint:string;models:SetupDeployment[]}
export type SetupCommitResult={kind:'written'|'conflict'|'partial'|'failed';reason?:string}
export type AzureSetupOperations={
  azureSetupProbe(input:AzureSetupInput,signal:AbortSignal):Promise<SetupProbe>
  azureSetupLogin(input:AzureSetupInput,signal:AbortSignal):Promise<AsyncIterable<SetupEvent>>
  azureSetupConfirm(session:string,account:SetupAccount,signal:AbortSignal):Promise<{binding:string;subscriptions:SetupSubscription[];discoveryError?:string}>
  azureSetupResources(binding:string,subscriptionId:string,signal:AbortSignal):Promise<SetupResource[]>
  azureSetupDeployments(binding:string,subscriptionId:string,endpoint:string,signal:AbortSignal):Promise<{endpoint:string;models:SetupDeployment[]}>
  azureSetupStage(binding:string,subscriptionId:string|undefined,endpoint:string,signal:AbortSignal):Promise<{azureSso:unknown;ticket:string}>
  azureSetupCommit(ticket:string,expectedRevision:number,models:unknown[],signal:AbortSignal):Promise<SetupCommitResult>
  azureSetupCancel(handle:string,signal:AbortSignal):Promise<unknown>
}
type Props={
  operations:AzureSetupOperations
  authMode:AzureSetupInput['authMode']
  tenantId:string
  clientId:string
  endpoint:string
  revision:unknown
  disabled:boolean
  canStage:boolean
  zh:boolean
  classes?:Readonly<Record<string,string|undefined>>
  onSwitchToEntra:()=>void
  onEndpoint:(endpoint:string)=>void
  onStage:(ticket:SetupTicket|undefined)=>void
  onBusy?:(busy:boolean)=>void
  onSummary?:(state:'checking'|'pending'|'unconfirmed')=>void
  onActive?:(active:boolean)=>void
  /** Explicit CLI login may change the OS CLI account, even if setup is cancelled. */
  onAuthorityChange?:()=>void
}

const copy=(zh:boolean)=>{
  const s=(a:string,b:string)=>zh?a:b
  return {setup:s('账号设置','Account setup'),required:s('先填写公司租户 ID 和应用（客户端）ID，再登录。','Enter the organization tenant ID and application (client) ID first.'),
    cliHint:s('检测并使用本机 Azure CLI 的组织账号。不会自动安装或改动 Azure CLI。','Detect the local Azure CLI organization account. PAIR does not install or change Azure CLI.'),
    entraHint:s('使用已获授权的 Entra 应用登录。可能会分别请求模型调用和只读资源发现授权。','Sign in with an approved Entra application. Model access and read-only resource discovery may require separate consent.'),
    entraSession:s('本版登录凭据到期或应用重启后可能需要重新登录。不会自动发起认证。','This build may require sign-in again after credential expiry or app restart. Authentication is never started automatically.'),
    detect:s('检测本机 Azure CLI 账号','Detect local Azure CLI account'),browser:s('在浏览器中登录','Sign in with browser'),device:s('使用设备代码登录','Sign in with device code'),
    waiting:s('请在官方登录窗口完成授权。','Complete sign-in in the official window.'),openDevice:s('打开 Microsoft 官方设备登录页','Open Microsoft device sign-in'),cancel:s('取消账号设置','Cancel account setup'),
    candidate:s('检测到的账号','Detected account'),confirm:s('确认使用此账号','Confirm this account'),tenant:s('租户','Tenant'),subscription:s('订阅','Subscription'),
    signedOut:s('尚未登录。请使用浏览器登录。','Not signed in. Sign in using the browser.'),
    reauth:s('账号凭据已失效或需要重新验证，请重新登录。','The login has expired or needs verification. Sign in again.'),
    installedBroken:s('检测到 Azure CLI，但当前安装或运行环境不可用。请按公司规定修复后重新检测。','Azure CLI was detected but its installation or runtime is unavailable. Repair it through approved channels and detect again.'),
    manualLogin:s('自动打开登录未完成。可在终端按公司规定执行 az login，随后重新检测。','The guided sign-in could not finish. Use your approved terminal az login, then detect again.'),
    timeout:s('登录或资源读取超时，请重试。','Sign-in or resource discovery timed out. Try again.'),
    concurrent:s('已有账号设置请求在进行，请取消或稍后重试。','Another account setup request is active. Cancel it or try again later.'),
    unavailable:s('暂时无法读取登录环境。请核对 Azure CLI 安装与路径，或使用 Entra。','Unable to read the login environment. Check Azure CLI installation and PATH, or use Entra.'),
    unsupported:s('当前账号不是受支持的组织用户账号。请使用有授权的组织账号。','The current account is not a supported organization user. Use an approved organization account.'),
    missing:s('未检测到可用的 Azure CLI。按公司规定从软件中心安装，或查看微软官方安装说明。PAIR 不会自动下载或安装。','Azure CLI was not found. Install through your organization’s software center or follow Microsoft’s official instructions. PAIR does not download or install it.'),
    winInstall:s('Windows 官方安装说明','Official Windows installation'),macInstall:s('macOS 官方安装说明','Official macOS installation'),switchEntra:s('改用 Microsoft Entra','Use Microsoft Entra instead'),
    verified:s('账号已确认 · 待保存配置','Account confirmed · not yet saved'),chooseSub:s('选择订阅','Choose subscription'),
    chooseResource:s('选择 Azure 资源','Choose Azure resource'),resources:s('获取资源','Find resources'),deployments:s('获取实际部署','Find deployments'),select:s('请选择','Select'),
    emptyResource:s('未发现可读取的 OpenAI 资源。可以按已知地址手动配置。','No readable OpenAI resources were found. You can configure a known endpoint manually.'),
    emptyDeploy:s('未发现支持 Responses 的实际部署。可以手动输入已知部署名。','No Responses-capable deployments were found. Enter a known deployment name manually.'),
    noArm:s('没有 ARM 资源读取权限，不代表无法调用模型。请手动填写 API 地址和部署名。','ARM read access is unavailable. Inference may still be permitted. Enter the endpoint and deployment name manually.'),
    managementAuth:s('资源管理授权需要重新验证。仍可手动填写 API 地址及部署名；模型推理权限需另行测试。','Management-plane authorization needs renewal. You can still enter the endpoint and deployment names manually; test inference access separately.'),
    consent:s('资源发现授权未完成，仍可使用手动配置。','Resource discovery consent was not completed; manual configuration remains available.'),
    policy:s('组织策略未允许这次登录方式，请按组织规定登录。','This sign-in method was rejected by organization policy. Follow your organization’s approved sign-in method.'),
    stale:s('账号或设置状态有变化，请重新检测和确认。','The account or setup state changed. Detect and confirm again.'),
    failed:s('这一步未完成。请重试或使用手动配置。','This step did not complete. Retry or use manual configuration.'),
    signInFailed:s('登录未完成。请检查登录环境和组织授权。','Sign-in did not complete. Check the login environment and organization authorization.'),
    stopped:s('已取消，未写入 PAIR 配置。','Cancelled. PAIR settings were not written.'),
    manual:s('手动配置','Manual setup'),manualHint:s('使用原生 API 地址输入框；部署名在「模型」中手动添加。','Use the API endpoint field above and add deployment names under Models.'),
    chooseDeploy:s('支持 Responses 的实际部署','Responses-capable deployments'),
    search:s('搜索部署名称或基础模型','Search deployment or base model'),all:s('全选当前结果','Select visible'),clear:s('取消选择','Clear selection'),
    stage:s('采纳所选部署，待保存','Adopt selected deployments into draft'),
    manualStage:s('确认账号与地址（手动填写模型）','Confirm account and endpoint (manual models)'),
    staged:s('已放入当前配置草稿。请检查「模型」，点击底部保存才会写入。尚未发送推理请求。','Added to this editor’s draft. Review Models and save using the footer. No inference request has been sent.'),
    prior:s('请先保存或撤销其它高级设置，再完成本次账号绑定。','Save or revert other advanced settings before completing this account binding.'),
    noEndpoint:s('请先填写 API 地址。','Enter the API endpoint first.'),
    preserve:s('保留原有模型；只添加所选的新部署。','Existing model settings are preserved; only selected new deployments are added.'),
    busy:s('正在处理…','Working…')}
}
const guid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
function normalizedEndpoint(value:string):string{
  try{
    const u=new URL(value.trim());
    if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.port)return '';
    const path=u.pathname.replace(/\/+$/,'');
    return path===''||path==='/openai/v1'?u.origin+'/openai/v1':'';
  }catch{return ''}
}
function approvedDeviceLink(url:string):boolean{
  return url==='https://microsoft.com/devicelogin'||url==='https://www.microsoft.com/devicelogin'||url==='https://login.microsoftonline.com/common/oauth2/deviceauth'
}
function knownReason(value:unknown):string|undefined{
  // Exact public reason code only; do not surface raw RPC/provider diagnostics.
  let raw=typeof value==='string'?value:value&&typeof value==='object'&&'message' in value?value.message:undefined
  return typeof raw==='string'&&/^PAIR_AZURE_(?:SETUP|ARM)_[A-Z_]+$/.test(raw)?raw:undefined
}
type Candidate={session:string;account:SetupAccount}
type Bound={binding:string;account:SetupAccount;subscriptions:SetupSubscription[]}
type Run={signal:AbortSignal;current:()=>boolean}
export function AzureSetupControl(props:Props){
  const c=copy(props.zh)
  const styles=props.classes??{}
  const input:AzureSetupInput=props.authMode==='azure-cli'?{authMode:'azure-cli',loginMode:'browser'}:
    {authMode:'entra',tenantId:props.tenantId.trim(),clientId:props.clientId.trim(),loginMode:'browser'}
  const ready=props.authMode==='azure-cli'||guid.test(props.tenantId.trim())&&guid.test(props.clientId.trim())
  const signature=JSON.stringify([props.authMode,props.tenantId,props.clientId,props.revision])
  const latest=useRef(props);latest.current=props
  const signatureRef=useRef(signature);signatureRef.current=signature
  const handle=useRef<string|undefined>(undefined)
  const request=useRef<AbortController|undefined>(undefined)
  const activeEndpoint=useRef('')
  const stageEndpoint=useRef('')
  const [probe,setProbe]=useState<SetupProbe['state']>()
  const [candidate,setCandidate]=useState<Candidate>()
  const [bound,setBound]=useState<Bound>()
  const [subscription,setSubscription]=useState('')
  const [resources,setResources]=useState<SetupResource[]>([])
  const [models,setModels]=useState<SetupDeployment[]>([])
  const [fetched,setFetched]=useState(false)
  const [checked,setChecked]=useState<string[]>([])
  const [search,setSearch]=useState('')
  const [manual,setManual]=useState(false)
  const [staged,setStaged]=useState(false)
  const [busy,setBusy]=useState('')
  const [notice,setNotice]=useState<Extract<SetupEvent,{kind:'device'}>>()
  const [message,setMessage]=useState('')
  const [progress,setProgress]=useState(false)
  const [needsLogin,setNeedsLogin]=useState(false)
  const [resourceRead,setResourceRead]=useState(false)
  const active=Boolean(bound||candidate||busy||staged)

  const localCancel=(id:string|undefined)=>{if(id)void latest.current.operations.azureSetupCancel(id,AbortSignal.timeout(5000)).catch(()=>{})}
  function revoke(){
    request.current?.abort();request.current=undefined;localCancel(handle.current);handle.current=undefined;
    latest.current.onBusy?.(false)
  }
  function clearLocal(){
    setCandidate(undefined);setBound(undefined);setSubscription('');setResources([]);setResourceRead(false);setModels([]);setFetched(false)
    setChecked([]);setSearch('');setManual(false);setStaged(false);setBusy('');setNotice(undefined);setProgress(false)
    activeEndpoint.current='';stageEndpoint.current='';latest.current.onStage(undefined)
  }
  // A changed authentication/revision invalidates a pending host grant. No
  // account or ticket from one editor context is reused in another.
  useEffect(()=>{
    clearLocal();setProbe(undefined);setMessage('');setNeedsLogin(false)
    return ()=>revoke()
    // signature deliberately includes the exact form's credential identity and
    // settings revision. Draft endpoint and model rows are independent.
  },[signature,props.operations])
  useEffect(()=>{
    const endpoint=normalizedEndpoint(props.endpoint)
    if(stageEndpoint.current&&stageEndpoint.current!==endpoint){
      revoke();clearLocal();setMessage(c.stale)
    }else if(activeEndpoint.current&&activeEndpoint.current!==endpoint){
      activeEndpoint.current='';setModels([]);setChecked([]);setFetched(false)
    }
  },[props.endpoint])
  useEffect(()=>{latest.current.onSummary?.(busy?'checking':staged||bound?'pending':'unconfirmed');latest.current.onActive?.(active)},[busy,bound,staged,active])

  const showReason=(why:unknown,login=false)=>{
    switch(knownReason(why)){
      case 'PAIR_AZURE_SETUP_CLI_NOT_INSTALLED':setProbe('not-installed');setMessage(c.missing);return
      case 'PAIR_AZURE_SETUP_CLI_UNAVAILABLE':setProbe('unavailable');setMessage(c.unavailable);return
      case 'PAIR_AZURE_SETUP_MANUAL_LOGIN_REQUIRED':setProbe('signed-out-or-unavailable');setMessage(c.manualLogin);return
      case 'PAIR_AZURE_SETUP_TIMEOUT':case 'PAIR_AZURE_ARM_TIMEOUT':setMessage(c.timeout);return
      case 'PAIR_AZURE_SETUP_BUSY':setMessage(c.concurrent);return
      case 'PAIR_AZURE_ARM_FORBIDDEN':setMessage(c.noArm);setManual(true);return
      case 'PAIR_AZURE_SETUP_CONSENT_REQUIRED':setMessage(c.consent);setManual(true);return
      case 'PAIR_AZURE_SETUP_POLICY_REJECTED':setMessage(c.policy);return
      case 'PAIR_AZURE_ARM_AUTH_REQUIRED':setMessage(c.managementAuth);setManual(true);return
      case 'PAIR_AZURE_SETUP_REAUTH_REQUIRED':setMessage(c.reauth);setNeedsLogin(true);return
      case 'PAIR_AZURE_SETUP_ACCOUNT_CHANGED':case 'PAIR_AZURE_SETUP_STALE':
        localCancel(handle.current);handle.current=undefined;clearLocal();setMessage(c.stale);setNeedsLogin(true);return
      default:setMessage(login?c.signInFailed:c.failed);if(!login)setManual(true)
    }
  }
  async function run(name:string,fn:(r:Run)=>Promise<void>){
    if(props.disabled||request.current)return;
    const controller=new AbortController(),start=signature
    request.current=controller;setBusy(name);setMessage('');latest.current.onBusy?.(true)
    const valid=()=>request.current===controller&&!controller.signal.aborted&&signatureRef.current===start
    try{await fn({signal:controller.signal,current:valid})}
    catch(error){if(valid())showReason(error,name==='login')}
    finally{if(request.current===controller){request.current=undefined;setBusy('');setNotice(undefined);setProgress(false);latest.current.onBusy?.(false)}}
  }
  function startOver(){
    revoke();clearLocal();setProbe(undefined);setNeedsLogin(false);setMessage(c.stopped)
  }
  function releaseBeforeStart(){
    localCancel(handle.current);handle.current=undefined;clearLocal();setProbe(undefined);setNeedsLogin(false)
  }
  function detect(){
    if(!ready||props.disabled||request.current)return
    releaseBeforeStart()
    void run('probe',async r=>{
      const reply=await props.operations.azureSetupProbe(input,r.signal)
      if(!r.current()){localCancel(reply.session);return}
      setProbe(reply.state)
      if(reply.state==='ready'&&reply.session&&reply.account){handle.current=reply.session;setCandidate({session:reply.session,account:reply.account})}
      else if(reply.session)localCancel(reply.session)
    })
  }
  function login(mode:AzureSetupInput['loginMode']){
    if(!ready||props.disabled||request.current||probe==='not-installed'||probe==='broken'||probe==='installed-broken')return
    if(props.authMode==='azure-cli')latest.current.onAuthorityChange?.()
    releaseBeforeStart()
    void run('login',async r=>{
      setProgress(true)
      let observed:Candidate|undefined,complete=false
      const feed=await props.operations.azureSetupLogin({...input,loginMode:mode},r.signal)
      for await(const event of feed){
        if(!r.current()){
          if(event.kind==='candidate')localCancel(event.session)
          return
        }
        if(event.kind==='progress'){setProgress(true)}
        else if(event.kind==='device'&&approvedDeviceLink(event.url)&&typeof event.code==='string'&&/^[A-Z0-9-]{4,18}$/.test(event.code))setNotice(event)
        else if(event.kind==='candidate'){observed={session:event.session,account:event.account};handle.current=event.session}
        else if(event.kind==='outcome'){
          setNotice(undefined);setProgress(false)
          complete=event.status==='authorized'&&observed!==undefined
          if(!complete){localCancel(handle.current);handle.current=undefined;if(event.status==='cancelled')setMessage(c.stopped);else showReason(event.reason,true)}
        }
      }
      if(!r.current())return
      if(complete&&observed){setCandidate(observed);setProbe('ready')}
      else if(observed){localCancel(observed.session);handle.current=undefined;setMessage(c.signInFailed)}
    })
  }
  async function loadModels(b:string,sub:string,endpoint:string,r:Run){
    activeEndpoint.current=normalizedEndpoint(endpoint);setFetched(false);setModels([]);setChecked([]);setSearch('')
    const result=await props.operations.azureSetupDeployments(b,sub,endpoint,r.signal)
    if(!r.current()||activeEndpoint.current!==normalizedEndpoint(result.endpoint))return
    setModels(result.models);setFetched(true)
    if(!result.models.length){setManual(true);setMessage(c.emptyDeploy)}
  }
  async function loadResources(b:string,sub:string,r:Run){
    setResources([]);setResourceRead(false);setModels([]);setChecked([]);setFetched(false);activeEndpoint.current=''
    if(!sub)return
    const rows=await props.operations.azureSetupResources(b,sub,r.signal)
    if(!r.current())return
    setResources(rows);setResourceRead(true)
    const existing=latest.current.endpoint.trim()
    const choice=existing?rows.find(row=>normalizedEndpoint(row.endpoint)===normalizedEndpoint(existing)):rows.length===1?rows[0]:undefined
    if(!rows.length){setManual(true);setMessage(c.emptyResource);return}
    if(choice){
      activeEndpoint.current=normalizedEndpoint(choice.endpoint)
      latest.current.onEndpoint(choice.endpoint)
      await loadModels(b,sub,choice.endpoint,r)
    }
  }
  function confirm(){
    if(!candidate||props.disabled||request.current)return
    const selected=candidate
    void run('confirm',async r=>{
      const result=await props.operations.azureSetupConfirm(selected.session,selected.account,r.signal)
      if(!r.current()){localCancel(result.binding);return}
      handle.current=result.binding;const next={binding:result.binding,account:selected.account,subscriptions:result.subscriptions}
      setBound(next);setCandidate(undefined)
      const sub=result.subscriptions.length===1?result.subscriptions[0]?.id??'':
        result.subscriptions.find(row=>row.id===selected.account.subscriptionId)?.id??''
      setSubscription(sub)
      if(result.discoveryError){showReason(result.discoveryError);setManual(true);return}
      if(sub)await loadResources(result.binding,sub,r)
      else if(!result.subscriptions.length){setManual(true);setMessage(c.emptyResource)}
    })
  }
  function updateSubscription(value:string){
    if(!bound||staged||request.current)return;
    setSubscription(value);setResources([]);setResourceRead(false);setModels([]);setChecked([]);setFetched(false);activeEndpoint.current=''
    if(value)void run('resources',r=>loadResources(bound.binding,value,r))
  }
  function chooseResource(value:string){
    if(!bound||!subscription||!value||staged||request.current)return
    const match=resources.find(row=>row.endpoint===value);if(!match)return
    activeEndpoint.current=normalizedEndpoint(match.endpoint);latest.current.onEndpoint(match.endpoint)
    void run('deployments',r=>loadModels(bound.binding,subscription,match.endpoint,r))
  }
  function stage(manualOnly:boolean){
    if(!bound||!props.endpoint.trim()||!props.canStage||props.disabled||staged||request.current)return
    const adopted=manualOnly?[]:models.filter(row=>checked.includes(row.id))
    if(!manualOnly&&(!adopted.length||normalizedEndpoint(props.endpoint)!==activeEndpoint.current))return
    const endpoint=props.endpoint
    void run('stage',async r=>{
      const result=await props.operations.azureSetupStage(bound.binding,subscription||undefined,endpoint,r.signal)
      if(!r.current()||normalizedEndpoint(latest.current.endpoint)!==normalizedEndpoint(endpoint)){localCancel(bound.binding);return}
      stageEndpoint.current=normalizedEndpoint(endpoint);setStaged(true)
      // azureSso is verified and retained by the Host. The draft never copies
      // identity claims from the browser into a generic settings mutation.
      latest.current.onStage({ticket:result.ticket,endpoint,models:adopted})
      setMessage(c.staged)
    })
  }

  const disabled=props.disabled||Boolean(busy)
  const missing=probe==='not-installed'
  const broken=probe==='broken'||probe==='installed-broken'||probe==='unavailable'
  const stateMessage=probe==='signed-out'?c.signedOut:probe==='reauth-required'?c.reauth:
    probe==='unsupported-account'?c.unsupported:probe==='broken'||probe==='installed-broken'?c.installedBroken:probe==='signed-out-or-unavailable'||broken?c.unavailable:missing?c.missing:''
  const visible=models.filter(row=>(row.id+' '+row.modelName).toLowerCase().includes(search.trim().toLowerCase()))
  const resourceValue=resources.find(row=>normalizedEndpoint(row.endpoint)===normalizedEndpoint(props.endpoint))?.endpoint??''
  const account=bound?.account??candidate?.account
  return <div className={styles['field']} data-pair-azure-shared-flow="">
    <span className={styles['fieldLabel']}>{c.setup}</span>
    <small>{props.authMode==='azure-cli'?c.cliHint:c.entraHint}</small>
    {props.authMode==='entra'&&<small>{c.entraSession}</small>}
    {!ready&&<small role="status">{c.required}</small>}
    {!bound&&!candidate&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      {props.authMode==='azure-cli'&&<button type="button" className={styles['secondaryButton']} disabled={disabled} onClick={detect}>{c.detect}</button>}
      {!missing&&!broken&&<><button type="button" className={styles['primaryButton']} disabled={disabled||!ready} onClick={()=>login('browser')}>{c.browser}</button>
        <button type="button" className={styles['secondaryButton']} disabled={disabled||!ready} onClick={()=>login('device-code')}>{c.device}</button></>}
    </div>}
    {stateMessage&&<p role="status">{stateMessage}</p>}
    {missing&&<div>
      <p><a href="https://learn.microsoft.com/en-us/cli/azure/install-azure-cli-windows" target="_blank" rel="noopener noreferrer">{c.winInstall}</a> · <a href="https://learn.microsoft.com/en-us/cli/azure/install-azure-cli-macos" target="_blank" rel="noopener noreferrer">{c.macInstall}</a></p>
      <button type="button" className={styles['secondaryButton']} disabled={disabled} onClick={props.onSwitchToEntra}>{c.switchEntra}</button>
    </div>}
    {progress&&<small role="status">{c.waiting}</small>}
    {notice&&<div><a href={notice.url} target="_blank" rel="noopener noreferrer">{c.openDevice}</a><p><code>{notice.code}</code></p></div>}
    {account&&<div className={styles['pairAzureSetupCard']}>
      <strong>{bound?c.verified:c.candidate}</strong>
      <span>{account.user}</span>
      <small>{c.tenant}：{account.tenantId}{account.subscriptionId&&<> · {c.subscription}：{account.subscriptionId}</>}</small>
      {candidate&&<button type="button" className={styles['primaryButton']} disabled={disabled} onClick={confirm}>{c.confirm}</button>}
    </div>}
    {bound&&<>
      {bound.subscriptions.length>0&&<label className={styles['pairAzureSetupChoice']}><span>{c.subscription}</span>
        <select aria-label={c.chooseSub} className={styles['input']} value={subscription} disabled={disabled||staged} onChange={event=>updateSubscription(event.currentTarget.value)}>
          <option value="">{c.select}</option>{bound.subscriptions.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>}
      {subscription&&<div className={styles['pairAzureSetupChoice']}>
        <span>{c.chooseResource}</span>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <select aria-label={c.chooseResource} className={styles['input']} style={{flex:'1 1 12rem',maxWidth:'none'}} value={resourceValue} disabled={disabled||staged||!resources.length} onChange={event=>chooseResource(event.currentTarget.value)}>
            <option value="">{c.select}</option>{resources.map(row=><option key={row.endpoint} value={row.endpoint}>{row.name}{row.location?' · '+row.location:''}</option>)}
          </select><button type="button" className={styles['secondaryButton']} disabled={disabled||staged} onClick={()=>void run('resources',r=>loadResources(bound.binding,subscription,r))}>{c.resources}</button>
          {resourceValue&&<button type="button" className={styles['secondaryButton']} disabled={disabled||staged} onClick={()=>chooseResource(resourceValue)}>{c.deployments}</button>}
        </div>
      </div>}
      {resourceRead&&!resources.length&&<small>{c.emptyResource}</small>}
      {fetched&&!models.length&&<small>{c.emptyDeploy}</small>}
      {fetched&&models.length>0&&<div className={styles['pairAzureSetupCard']}>
        <strong>{c.chooseDeploy} · {models.length}</strong>
        <input aria-label={c.search} placeholder={c.search} className={styles['input']} value={search} disabled={disabled||staged} onChange={e=>setSearch(e.currentTarget.value)}/>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className={styles['secondaryButton']} disabled={disabled||staged} onClick={()=>setChecked(current=>[...new Set([...current,...visible.map(row=>row.id)])])}>{c.all}</button>
          <button type="button" className={styles['secondaryButton']} disabled={disabled||staged} onClick={()=>setChecked([])}>{c.clear}</button><small>{checked.length}/{models.length}</small></div>
        <div className={styles['pairAzureSetupDeployments']} role="group" aria-label={c.chooseDeploy}>{visible.map(row=><label key={row.id}>
          <input type="checkbox" checked={checked.includes(row.id)} disabled={disabled||staged} onChange={e=>setChecked(current=>e.target.checked?[...new Set([...current,row.id])]:current.filter(id=>id!==row.id))}/>
          <span><strong>{row.id}</strong><small>{row.modelName}{row.modelVersion?' · '+row.modelVersion:''}</small></span>
        </label>)}</div>
        <small>{c.preserve}</small>
        <button type="button" className={styles['secondaryButton']} disabled={disabled||staged||needsLogin||!props.canStage||!checked.length||!props.endpoint.trim()} onClick={()=>stage(false)}>{c.stage}</button>
      </div>}
      {!manual&&!staged&&<button type="button" className={styles['secondaryButton']} disabled={disabled} onClick={()=>setManual(true)}>{c.manual}</button>}
      {manual&&!staged&&<div><small>{c.manualHint}</small><p><button type="button" className={styles['secondaryButton']} disabled={disabled||needsLogin||!props.canStage||!props.endpoint.trim()} onClick={()=>stage(true)}>{c.manualStage}</button></p></div>}
      {!props.canStage&&<small role="status">{c.prior}</small>}
      {!props.endpoint.trim()&&<small>{c.noEndpoint}</small>}
    </>}
    {needsLogin&&<div><small role="status">{c.reauth}</small>{bound&&<button type="button" className={styles['secondaryButton']} disabled={disabled||!ready} onClick={()=>login('browser')}>{c.browser}</button>}</div>}
    {busy&&<small role="status">{c.busy}</small>}
    {message&&<p role="status">{message}</p>}
    {active&&<div><button type="button" className={styles['secondaryButton']} disabled={props.disabled&& !busy} onClick={startOver}>{c.cancel}</button></div>}
  </div>
}
