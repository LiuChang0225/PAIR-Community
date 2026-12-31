import {useCallback,useEffect,useRef,useState} from 'react';
import styles from './ModelsSection.module.css';
import type {en} from './locales.ts';
type Translate=(key:keyof typeof en)=>string;
export type PrimarySummaryKey=keyof typeof en;

export type AccountProvider='github-copilot'|'azure';
type DeviceNotice={kind:'device';provider:AccountProvider;label:string;url:string;code?:string};
type AccountEvent=DeviceNotice|{kind:'outcome';status:'authorized'|'cancelled'|'failed'};
type AzureCliAccount={tenantId:string;user:string;subscriptionId?:string};
export type AzureCliProbe={kind:'ready';account:AzureCliAccount}|{kind:'not-installed'|'signed-out-or-unavailable'|'unsupported-account'|'signed-out'|'reauth-required'}|{kind:'unavailable';reason?:'timeout'|'network'};
export type CheckProvider=AccountProvider|'qwen-bailian'|'opencode-go';
export type ProviderConnectionResult={credential:'configured'|'missing'|'unknown';transport:'reachable'|'unreachable'|'unknown';model:'passed'|'failed'|'not-tested'|'interrupted';reason:string;authSource?:'azure-cli';httpStatus?:number;checkedAt:string;elapsedMs:number};
export type ProviderAccountOperations={
  checkConnection(provider:CheckProvider,model:string,signal:AbortSignal):Promise<ProviderConnectionResult>;
  azureCliStatus(provider:'azure',signal:AbortSignal):Promise<AzureCliProbe>;
  status(provider:AccountProvider,signal:AbortSignal):Promise<{authorized:boolean;state?:'matched'|'missing'|'unknown';reason?:'account-matched'|'account-changed'|'not-confirmed'|'not-installed'|'unsupported-account'|'signed-out'|'reauth-required'|'timeout'|'network'|'credential-unavailable'}>;
  login(provider:AccountProvider,signal:AbortSignal):Promise<AsyncIterable<AccountEvent>>;
};

export function ProviderAccountControl({provider,operations,disabled,revision,t,onAccountBusy,blockedReason,setupHint,onSummary}:{
  provider:AccountProvider;operations:ProviderAccountOperations;disabled:boolean;revision:unknown;t:Translate;onAccountBusy?:(busy:boolean)=>void;blockedReason?:string|undefined;setupHint?:string|undefined;onSummary?:(key:PrimarySummaryKey)=>void;
}){
  const copilot=provider==='github-copilot';
  const [status,setStatus]=useState<'loading'|'ready'|'signed-out'|'unavailable'>('loading');
  const [active,setActive]=useState(false);
  const [notice,setNotice]=useState<DeviceNotice>();
  const [message,setMessage]=useState('');
  const [cancelled,setCancelled]=useState(false);
  const request=useRef<AbortController|undefined>(undefined);
  const statusRequest=useRef<AbortController|undefined>(undefined);
  async function refresh(signal:AbortSignal) {
    try {
      const result=await operations.status(provider,signal);
      if(!signal.aborted){const next=result.state==='unknown'?'unavailable':result.authorized?'ready':'signed-out';setStatus(next);return next;}
    }catch{if(!signal.aborted)setStatus('unavailable');}
    return 'unavailable';
  }
  useEffect(()=>{
    if(copilot&&blockedReason){setStatus('unavailable');return;}
    const controller=new AbortController();statusRequest.current=controller;setStatus('loading');
    void refresh(controller.signal);
    return ()=>{statusRequest.current?.abort();statusRequest.current=undefined;onAccountBusy?.(false);};
  },[provider,operations,revision,copilot,blockedReason]);
  useEffect(()=>()=>request.current?.abort(),[provider,operations,revision]);
  const summary:PrimarySummaryKey=active||status==='loading'?'pairChecking':
    status==='ready'?'copilotSavedAccount':status==='signed-out'?'pairSignedOut':'pairUnknown';
  useEffect(()=>{onSummary?.(summary)},[onSummary,summary]);
  const checkOnly=provider==='azure'&&status==='ready';
  async function checkStatus(){
    if(disabled||blockedReason||active||status==='loading')return;
    statusRequest.current?.abort();
    const controller=new AbortController();statusRequest.current=controller;
    onAccountBusy?.(true);setStatus('loading');setMessage('');setCancelled(false);
    try{await refresh(controller.signal);}
    finally{if(statusRequest.current===controller){statusRequest.current=undefined;onAccountBusy?.(false);}}
  }
  async function signIn(){
    if(disabled||blockedReason||request.current)return;
    statusRequest.current?.abort();
    const controller=new AbortController();request.current=controller;
    onAccountBusy?.(true);setActive(true);setNotice(undefined);setMessage('');setCancelled(false);
    try{
      let completed=false;
      const feed=await operations.login(provider,controller.signal);
      for await(const event of feed){
        if(controller.signal.aborted)return;
        if(event.kind==='device'){if(event.provider===provider)setNotice(event);continue;}
        completed=true;setNotice(undefined);
        if(event.status==='authorized'){
          const next=await refresh(controller.signal);
          if(copilot&&next!=='ready'&&!controller.signal.aborted)setMessage(t('copilotLoginUnconfirmed'));
        }
        else if(event.status==='cancelled')setCancelled(true);
        else if(event.status==='failed')setMessage(copilot?t('copilotLoginFailed'):'没有完成登录。请核对账号及已保存的配置。');
      }
      if(copilot&&!completed&&!controller.signal.aborted)setMessage(t('copilotLoginFailed'));
    }catch{if(!controller.signal.aborted)setMessage(copilot?t('copilotLoginFailed'):'没有完成登录。请核对账号及已保存的配置。');}
    finally{
      if(request.current===controller){request.current=undefined;setActive(false);setNotice(undefined);onAccountBusy?.(false);}
    }
  }
  function cancelSignIn(){
    request.current?.abort();
    setCancelled(true);
  }
  if(copilot)return <div className={styles['field']}>
    <span className={styles['fieldLabel']}>GitHub Copilot</span>
    <span role="status">{active?(notice?t('copilotWaiting'):t('copilotSigningIn')):status==='ready'?t('copilotSavedAccount'):status==='signed-out'?t('copilotSignedOut'):status==='loading'?t('copilotChecking'):t('connectionCredentialUnknown')}</span>
    {blockedReason?<small role="status">{blockedReason}</small>:<small>{t('copilotAccountHint')}</small>}
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      {!active&&<><button type="button" className={styles[status==='ready'?'secondaryButton':'primaryButton']} disabled={disabled||Boolean(blockedReason)||status==='loading'} onClick={()=>void signIn()}>{t(status==='ready'?'copilotRelogin':'copilotLogin')}</button>
        <button type="button" className={styles['secondaryButton']} disabled={disabled||Boolean(blockedReason)||status==='loading'} onClick={()=>void checkStatus()}>{t('copilotCheckAccount')}</button></>}
      {active&&<button type="button" className={styles['secondaryButton']} onClick={cancelSignIn}>{t('cancel')}</button>}
    </div>
    {notice&&<div className={styles['field']}>
      <a href={notice.url} target="_blank" rel="noopener noreferrer">{t('copilotDevicePage')}</a>
      {notice.code&&<span>{t('copilotDeviceCode')}: <code>{notice.code}</code></span>}
    </div>}
    {cancelled&&!active&&<small role="status">{t('copilotLoginCancelled')}</small>}
    {message&&<small className={styles['error']} role="alert">{message}</small>}
  </div>;
  return <div className={styles['field']}>
    <span className={styles['fieldLabel']}>Microsoft Entra 公司账号</span>
    <span role="status">{active?(notice?'等待在官方页面完成登录…':'正在发起登录…'):status==='ready'?'已登录':status==='signed-out'?'未登录':status==='loading'?'读取账号状态…':'暂时无法读取账号状态'}</span>
    <small>{setupHint ?? '在「模型」添加 Azure 部署名，在「高级设置」填写 API 地址；保存后再登录。'}</small>
    <div>
      <button type="button" className={styles[checkOnly?'secondaryButton':'primaryButton']} disabled={disabled||active||status==='loading'} onClick={()=>void (checkOnly?checkStatus():signIn())}>{checkOnly?'检查登录状态':status==='ready'?'重新登录':'登录账号'}</button>
      {active&& <button type="button" className={styles['secondaryButton']} onClick={cancelSignIn}>取消登录</button>}
    </div>
    {notice&&<p><a href={notice.url} target="_blank" rel="noopener noreferrer">打开官方登录页</a>{notice.code&&<> · 设备码 <code>{notice.code}</code></>}</p>}
    {cancelled&&!active&&<p>已取消登录。</p>}
    {message&&<p role="alert">{message}</p>}
  </div>;
}

/** Identity comparison mirrors the host's tenant/account/subscription binding.
 * It is for display only: the host rechecks the actual CLI account before token use.
 */
function displayedCliAccount(value:unknown,tenant:unknown):AzureCliAccount|undefined{
  if(typeof value!=='object'||value===null||typeof tenant!=='string')return undefined;
  if(!('tenantId' in value)||typeof value.tenantId!=='string'||!value.tenantId||value.tenantId.toLowerCase()!==tenant.trim().toLowerCase()||
     !('user' in value)||typeof value.user!=='string'||!value.user)return undefined;
  if('subscriptionId' in value&&value.subscriptionId!==undefined&&typeof value.subscriptionId!=='string')return undefined;
  return {tenantId:value.tenantId.toLowerCase(),user:value.user.toLowerCase(),
    ...('subscriptionId' in value&&typeof value.subscriptionId==='string'?{subscriptionId:value.subscriptionId.toLowerCase()}:{})};
}
function sameCliAccount(a:AzureCliAccount|undefined,b:AzureCliAccount|undefined):boolean{
  return a!==undefined&&b!==undefined&&a.tenantId.toLowerCase()===b.tenantId.toLowerCase()&&
    a.user.toLowerCase()===b.user.toLowerCase()&&a.subscriptionId?.toLowerCase()===b.subscriptionId?.toLowerCase();
}

/** A deliberately explicit local account binding, independent of Entra OAuth.
 * Detect only reads CLI metadata. Confirm stages a draft; the editor's Save
 * commits the complete route. Account binding never claims token/model access.
 */
export function AzureCliAccountControl({operations,disabled,tenant,selected,saved,savedTenant,revision,onConfirm,t,onSummary}:{
  operations:ProviderAccountOperations;disabled:boolean;tenant:unknown;selected:unknown;saved:unknown;savedTenant:unknown;
  revision:unknown;onConfirm:(account:AzureCliAccount)=>void;t:(key:keyof typeof en)=>string;onSummary?:(key:PrimarySummaryKey)=>void;
}){
  const [result,setResult]=useState<AzureCliProbe>();
  const [busy,setBusy]=useState(false);
  const [cancelled,setCancelled]=useState(false);
  const request=useRef<AbortController|undefined>(undefined);
  useEffect(()=>{
    setResult(undefined);setBusy(false);setCancelled(false);
    return ()=>{request.current?.abort();request.current=undefined;};
  },[operations,revision]);
  async function probe(){
    if(disabled||request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setResult(undefined);setCancelled(false);
    try{const reply=await operations.azureCliStatus('azure',controller.signal);if(!controller.signal.aborted&&request.current===controller)setResult(reply);}
    catch{if(!controller.signal.aborted&&request.current===controller)setResult({kind:'unavailable'});}
    finally{if(request.current===controller){request.current=undefined;setBusy(false);}}
  }
  const chosen=displayedCliAccount(selected,tenant);
  const persisted=displayedCliAccount(saved,savedTenant);
  const pending=chosen!==undefined&&!sameCliAccount(chosen,persisted);
  const account=result?.kind==='ready'?result.account:undefined;
  const differentTenant=Boolean(account&&typeof tenant==='string'&&tenant.trim()&&tenant.trim().toLowerCase()!==account.tenantId.toLowerCase());
  const detectedSelected=sameCliAccount(account,chosen);
  const summary:PrimarySummaryKey=busy?'pairChecking':
    result?.kind==='not-installed'?'pairAzureCliNotInstalled':result?.kind==='unsupported-account'?'pairAzureCliUnsupported':
    result?.kind==='ready'&&chosen&&!detectedSelected?'pairAzureAccountChanged':
    result?.kind==='reauth-required'||result?.kind==='signed-out'?'pairAzureReauthRequired':
    result?.kind==='unavailable'||result?.kind==='signed-out-or-unavailable'?'pairUnknown':
    pending?'pairPrimaryPendingAccount':detectedSelected?'pairAzureAccountMatched':chosen?'connectionConfigured':'connectionUnconfirmed';
  useEffect(()=>{onSummary?.(summary)},[onSummary,summary]);
  return <div className={styles['field']}>
    <span className={styles['fieldLabel']}>使用本机 Azure CLI 登录会话</span>
    <small>先在终端登录 Azure CLI，再检测、确认账号。无需应用（客户端）ID。检测只读取本机账号信息；模型访问权限需保存配置后单独测试。</small>
    <div role="status">
      {pending?<><strong>✓ 已确认账号 · 待保存</strong><p>{chosen?.user}。请配置 Azure 部署名与 API 地址，点击本窗口底部「{t('apply')}」后再测试连接。</p></>:
        chosen?<><strong>已保存账号</strong><p>{chosen.user}（本机账号绑定，尚未验证模型访问权限）</p></>:
        <p>尚未确认使用的 Azure CLI 账号。</p>}
    </div>
    <div><button type="button" className={styles['secondaryButton']} disabled={disabled||busy} onClick={()=>void probe()}>{busy?'正在检测…':'检测本机 Azure CLI 账号'}</button>
      {busy&&<button type="button" className={styles['secondaryButton']} onClick={()=>{request.current?.abort();setCancelled(true);}}>取消检测</button>}</div>
    {cancelled&&<small role="status">已取消检测。</small>}
    {result?.kind==='not-installed'&&<p>未找到 Azure CLI。可继续使用 Microsoft Entra 登录，或按公司规定安装 <a href="https://learn.microsoft.com/cli/azure/install-azure-cli" target="_blank" rel="noopener noreferrer">官方 Azure CLI</a>。</p>}
    {result?.kind==='signed-out-or-unavailable'&&<p>Azure CLI 暂时无法读取当前账号，请稍后重新检测。</p>}
    {result?.kind==='unsupported-account'&&<p>当前 Azure CLI 账号不符合此模式的组织租户与用户账号要求，请切换至获授权的组织账号。</p>}
    {result?.kind==='unavailable'&&<p>{t(result.reason==='timeout'?'pairAzureCliTimeout':result.reason==='network'?'pairAzureCliNetwork':'pairUnknown')}</p>}
    {(result?.kind==='reauth-required'||result?.kind==='signed-out')&&<p>{t('pairAzureReauthRequired')}</p>}
    {account&&<div><p>当前账号：{account.user}</p><p>租户 ID：{account.tenantId}</p>
      {account.subscriptionId&&<p>订阅 ID：{account.subscriptionId}</p>}
      {differentTenant?<p role="alert">当前 CLI 租户与已配置的租户不同。请在 CLI 中切换到正确租户，或先核对修改 Entra 租户设置。</p>:
        <>{chosen&&!detectedSelected&&<p role="alert">当前 CLI 账号或订阅与已选择的不同。请确认后保存；不会自动切换。</p>}
          <button type="button" className={styles['secondaryButton']} disabled={disabled||detectedSelected} onClick={()=>onConfirm(account)}>{detectedSelected?'✓ 已确认使用此账号':'确认使用此账号'}</button></>}
    </div>}
  </div>;
}

const connectionCopy:Record<string,keyof typeof en>={
  passed:'connectionPassed','credential-missing':'connectionCredentialMissing','credential-unavailable':'connectionCredentialUnknown','reauth-required':'pairAzureReauthRequired',
  'model-unavailable':'connectionModelUnavailable',unauthorized:'connectionUnauthorized',forbidden:'connectionForbidden','auth-failed':'connectionAuthFailed',
  'rate-limited':'connectionRate','quota-exhausted':'connectionQuota','billing-required':'connectionBillingRequired',timeout:'connectionTimeout',network:'connectionNetwork','server-error':'connectionServer',
  'invalid-request':'connectionInvalid','incomplete-response':'connectionIncomplete',cancelled:'connectionCancelled',busy:'connectionBusy',unsupported:'connectionUnsupported','unknown-error':'connectionUnknown',
};
/** An explicit, one-model check of the saved configuration. No key or URL crosses this RPC. */
export function ProviderConnectionControl({provider,models,operations,disabled,revision,t,accountEpoch,blockedReason,onCheckBusy,onSummary,temporarilyBlocked=false}:{
  provider:string;models:unknown;operations:ProviderAccountOperations;disabled:boolean;revision:unknown;t:Translate;
  accountEpoch?:number;blockedReason?:string|undefined;onCheckBusy?:(busy:boolean)=>void;onSummary?:(key:PrimarySummaryKey)=>void;temporarilyBlocked?:boolean;
}){
  const choices=Array.isArray(models)?models.flatMap((row:unknown)=>typeof row==='object'&&row!==null&&'id' in row&&typeof row.id==='string'&&row.id.trim()?[row.id]:[]):[];
  const [selected,setSelected]=useState('');
  const [results,setResults]=useState<Record<string,ProviderConnectionResult>>({});
  const [active,setActive]=useState(false);
  const [cancelled,setCancelled]=useState(false);
  const request=useRef<AbortController|undefined>(undefined);
  const selectedModel=choices.length?(choices.includes(selected)?selected:choices[0]??''):selected.trim();
  useEffect(()=>{setResults({});setCancelled(false);setActive(false);onCheckBusy?.(false);return()=>{request.current?.abort();request.current=undefined;}},[provider,revision,operations,accountEpoch,onCheckBusy,disabled,blockedReason]);
  const supported=provider==='github-copilot'||provider==='azure'||provider==='qwen-bailian'||provider==='opencode-go';
  const result=results[selectedModel];
  const diagnosticCopy:PrimarySummaryKey=result?.model==='not-tested'&&result.authSource==='azure-cli'&&result.reason==='timeout'?'pairAzureCliTimeout':
    result?.model==='not-tested'&&result.authSource==='azure-cli'&&result.reason==='network'?'pairAzureCliNetwork':
    result?connectionCopy[result.reason]??'connectionUnknown':'connectionNotTested';
  const summary:PrimarySummaryKey=blockedReason||disabled?'connectionNotTested':active?'connectionTesting':
    cancelled?'connectionCancelled':result?.model==='passed'?'connectionVerified':
    result?.model==='failed'?'connectionFailed':result?.model==='interrupted'?'connectionInterrupted':result?diagnosticCopy:'connectionNotTested';
  useEffect(()=>{onSummary?.(summary)},[onSummary,summary]);
  if(!supported)return null;
  async function check(){
    if(disabled||temporarilyBlocked||blockedReason||request.current||!selectedModel||selectedModel.length>256||!supported)return;
    const controller=new AbortController();request.current=controller;onCheckBusy?.(true);setActive(true);setCancelled(false);
    const tested=selectedModel, started=Date.now();
    setResults(current=>{const next={...current};delete next[tested];return next;});
    try{const result=await operations.checkConnection(provider as CheckProvider,tested,controller.signal);
      if(!controller.signal.aborted&&request.current===controller)setResults(current=>({...current,[tested]:result}));}
    catch{if(!controller.signal.aborted&&request.current===controller)setResults(current=>({...current,[tested]:{credential:'unknown',transport:'unknown',model:'not-tested',reason:'unknown-error',checkedAt:new Date().toISOString(),elapsedMs:Date.now()-started}}));}
    finally{if(request.current===controller){request.current=undefined;setActive(false);onCheckBusy?.(false);}}
  }
  const hintKeys:Partial<Record<string,keyof typeof en>>={
    'quota-exhausted':'copilotQuotaHint','billing-required':'copilotQuotaHint',
    forbidden:'copilotAccessHint',unauthorized:'copilotAuthHint','auth-failed':'copilotAuthHint',
    'credential-missing':'copilotAuthHint','rate-limited':'copilotRateHint','unknown-error':'copilotUnknownHint',
  };
  const actionHint=provider==='github-copilot'&&result?hintKeys[result.reason]:undefined;
  return <div className={styles['field']}>
    <span className={styles['fieldLabel']}>{t('connectionTitle')}</span>
    <small>{t('connectionHint')}</small>
    {choices.length===0?<><small>{t('connectionEffectiveHint')}</small><input aria-label={t('connectionModel')} className={styles['input']} value={selected} maxLength={256} disabled={disabled||temporarilyBlocked||active} onChange={event=>{setSelected(event.target.value);setCancelled(false);}} /></>:<select aria-label={t('connectionModel')} className={styles['input']} value={selectedModel} disabled={disabled||temporarilyBlocked||active} onChange={event=>{setSelected(event.target.value);setCancelled(false);}}>
      {choices.map(id=><option key={id} value={id}>{id}</option>)}
    </select>}
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className={styles['primaryButton']} disabled={disabled||temporarilyBlocked||Boolean(blockedReason)||active||!selectedModel||selectedModel.length>256} onClick={()=>void check()}>{t(active?'connectionTesting':'connectionTest')}</button>
      {active&&<button type="button" className={styles['secondaryButton']} onClick={()=>{request.current?.abort();setCancelled(true);}}>{t('cancel')}</button>}</div>
    {blockedReason&&<small role="status">{blockedReason}</small>}
    {cancelled&&<small role="status">{t('connectionCancelled')}</small>}
    {result&&!cancelled&&!blockedReason&&<div role={result.reason==='passed'?'status':'alert'}><strong className={styles[result.reason==='passed'?'savedNotice':'error']}>{t(diagnosticCopy)}</strong>
      <p>{t('connectionCredential')}: {t(result.credential==='configured'?'connectionConfigured':result.credential==='missing'?'connectionMissing':'connectionUnconfirmed')} · {t('connectionTransport')}: {t(result.transport==='reachable'?'connectionReachable':result.transport==='unreachable'?'connectionUnreachable':'connectionUnconfirmed')} · {t('connectionInference')}: {t(result.model==='passed'?'connectionVerified':result.model==='failed'?'connectionFailed':result.model==='interrupted'?'connectionInterrupted':'connectionNotTested')}</p>
      {actionHint&&<p>{t(actionHint)}</p>}
      <small>{result.httpStatus===undefined?'':`HTTP ${result.httpStatus} · `}{result.elapsedMs} ms · {new Date(result.checkedAt).toLocaleString()}</small></div>}
  </div>;
}

/** Keep account authorization separate from the selected model's actual test.
 *  A re-login invalidates all test results for the previous grant. Neither
 *  action silently starts the other. Never run both while a request is active. */
export function CopilotAccountPanel({operations,disabled,revision,t,models,credentialOnly,routeBlockedReason,modelBlockedReason,onAccountSummary,onResponseSummary}:{
  operations:ProviderAccountOperations;disabled:boolean;revision:unknown;t:Translate;models:unknown;credentialOnly?:boolean|undefined;routeBlockedReason?:string|undefined;modelBlockedReason?:string|undefined;onAccountSummary?:(key:PrimarySummaryKey)=>void;onResponseSummary?:(key:PrimarySummaryKey)=>void;
}){
  const [signinBusy,setSigninBusy]=useState(false);
  const [checkBusy,setCheckBusy]=useState(false);
  const [epoch,setEpoch]=useState(0);
  const accountActivity=useCallback((busy:boolean)=>{
    setSigninBusy(busy);
    if(busy)setEpoch(current=>current+1);
  },[]);
  return <>
    <ProviderAccountControl provider="github-copilot" operations={operations}
      disabled={disabled||checkBusy||Boolean(routeBlockedReason)} revision={revision} t={t} onAccountBusy={accountActivity} blockedReason={routeBlockedReason} {...onAccountSummary===undefined?{}:{onSummary:onAccountSummary}}/>
    {!credentialOnly&&<ProviderConnectionControl provider="github-copilot" operations={operations} models={models}
      disabled={disabled||signinBusy||Boolean(routeBlockedReason)} blockedReason={modelBlockedReason} revision={revision} t={t} accountEpoch={epoch} onCheckBusy={setCheckBusy} {...onResponseSummary===undefined?{}:{onSummary:onResponseSummary}}/>}
  </>;
}
