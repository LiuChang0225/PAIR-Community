import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {AzureSetupControl} from '../../src/native-dsh-auth/AzureSetupControl.tsx';
import {ProviderWorkspace} from './Workspace.jsx';
import {mergeAzureDeploymentRows} from './azure-model-merge.mjs';

// Shared actual setup controls, same component as the canonical PAIR model form.
const classes={field:'azsh-field',fieldLabel:'azsh-label',input:'azsh-input',primaryButton:'azsh-primary',secondaryButton:'azsh-secondary',pairAzureSetupCard:'azsh-card',pairAzureSetupChoice:'azsh-choice',pairAzureSetupDeployments:'azsh-rows'};
const css=`
.ps .azsh {min-width:0;display:grid;gap:.75rem;color:var(--ps-text);font-size:.8125rem}
.ps .azsh-header{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ps .azsh h3{font-size:.95rem;margin:0}.ps .azsh p,.ps .azsh small{margin:.12rem 0;color:var(--ps-muted);line-height:1.5;overflow-wrap:anywhere}
.ps .azsh-field,.ps .azsh-card,.ps .azsh-choice{display:grid;gap:.45rem;min-width:0}.ps .azsh-label{font-weight:600}.ps .azsh-field:has(>.azsh-input){grid-template-columns:minmax(6rem,24%) minmax(0,1fr);align-items:center}
.ps .azsh-card{padding:.7rem;border:1px solid var(--ps-line);border-radius:8px}.ps .azsh-choice{padding-block:.3rem;border-top:1px solid var(--ps-line)}
.ps .azsh-input,.ps .azsh input:not([type=checkbox]),.ps .azsh textarea,.ps .azsh select{box-sizing:border-box;max-width:100%;width:100%;min-width:0;font:inherit;color:inherit;background:var(--ps-control);border:1px solid var(--ps-line);border-radius:8px;padding:.45rem .55rem}
.ps .azsh button{font:inherit;min-height:32px;padding:.35rem .65rem;border:1px solid var(--ps-line);border-radius:8px;background:var(--ps-control);color:inherit;cursor:pointer}
.ps .azsh button.azsh-primary{background:var(--ps-accent);color:var(--ps-on-accent,#fff);border-color:transparent}
.ps .azsh button:disabled{opacity:.55;cursor:not-allowed}.ps .azsh button:focus-visible,.ps .azsh input:focus-visible,.ps .azsh select:focus-visible{outline:2px solid var(--ps-accent);outline-offset:2px}
.ps .azsh-rows {max-height:13rem;overflow:auto}.ps .azsh-rows label{display:flex;align-items:center;padding:.4rem 0;gap:8px;border-bottom:1px solid var(--ps-line)}.ps .azsh-rows label span{display:grid;min-width:0;overflow-wrap:anywhere}
.ps .azsh .azsh-status{border-top:1px solid var(--ps-line);padding-top:.75rem}
@container(max-width:360px){.ps .azsh-field:has(>.azsh-input){grid-template-columns:minmax(0,1fr)}}
`;
export function SharedAzureWorkspace({ops,form,lang='zh',onClose,onAuthorityChange}){
 const zh=lang.toLowerCase().startsWith('zh'),L=(a,b)=>zh?a:b;
 const snap=useSyncExternalStore(cb=>form.subscribe(cb),()=>form.getSnapshot());
 const [info,setInfo]=useState(null),[loadFailed,setLoadFailed]=useState(false),[reload,setReload]=useState(0);
 const [mode,setMode]=useState('azure-cli'),[tenant,setTenant]=useState(''),[client,setClient]=useState(''),[endpoint,setEndpoint]=useState('');
 const [staged,setStaged]=useState(null),[manual,setManual]=useState(''),[status,setStatus]=useState(''),[working,setWorking]=useState(false),[saving,setSaving]=useState(false),[hold,setHold]=useState(false);
 const live=useRef(true),saveReq=useRef(null);
 useEffect(()=>{live.current=true;return()=>{live.current=false;saveReq.current?.abort();}},[]);
 useEffect(()=>{const ctl=new AbortController();setLoadFailed(false);setInfo(null);setStatus('');setHold(false);void ops.inspect(ctl.signal).then(next=>{
   if(ctl.signal.aborted)return;setInfo(next);setMode(next.previousMode==='entra'?'entra':'azure-cli');setTenant(next.entraOptions?.tenantId??'');setClient(next.entraOptions?.clientId??'');setEndpoint(next.endpoint??'');setManual('');setStaged(null);
 }).catch(()=>{if(!ctl.signal.aborted)setLoadFailed(true);});return()=>ctl.abort();},[ops,reload]);
 const stale=info&&snap.revision!==info.revision,locked=snap.status!=='ready'||snap.writable===false||!!stale||hold;
 const prior=snap.value?.providers?.azure?.models;
 const manualIds=manual.split(/\n|,/u).map(x=>x.trim()).filter(Boolean);
 const errorText=(reason,kind)=>kind==='partial'?L('设置可能已经保存，但账号凭据未确认写入；请重新读取配置并再次登录。','Settings may have saved, but account credential storage was not confirmed. Reload and sign in again.'):
   kind==='conflict'?L('配置已变化，重新读取后再设置。','Settings changed. Reload before configuring.'):
   reason==='PAIR_AZURE_SETUP_MODEL_OVERRIDES_CONFLICT'?L('已有高级模型覆盖配置。请先在原生设置核对转换，现有覆盖不会自动删除。','Existing model overrides conflict. Review them in native settings first; they will not be removed automatically.'):
   reason==='PAIR_AZURE_SETUP_REAUTH_REQUIRED'?L('账号授权已经接近过期。请重新登录并确认账号，再保存。','Account authorization is near expiry. Sign in and confirm again before saving.'):
   reason==='PAIR_AZURE_SETUP_INVALID_MODELS'?L('请保留至少一个有效的部署名称；已有模型参数不会被删除。','Enter at least one valid deployment name; existing model fields will not be discarded.'):
   L('没有完成保存。请确认账号、已有配置与部署名称，再试一次。','Save did not complete. Check the account, existing settings and deployment name.');
 async function save(){
   if(!staged||working||saving||locked||!info)return;
   let models;
   try{models=mergeAzureDeploymentRows(prior,staged.models,manualIds)}catch(e){setStatus(errorText(e.message));return;}
   if(form.getSnapshot().revision!==info.revision){setStatus(errorText(null,'conflict'));return;}
   const ctl=new AbortController();saveReq.current=ctl;setSaving(true);setStatus('');
   try{
    const result=await ops.azureSetupCommit(staged.ticket,info.revision,models,ctl.signal);
    if(!live.current||ctl.signal.aborted)return;
    if(result.kind==='written'){onAuthorityChange?.();setStatus(L('已保存配置和账号确认。尚未测试实际模型。','Configuration and account confirmation saved. Model not tested.'));setStaged(null);setManual('');try{const next=await ops.inspect(ctl.signal);if(live.current&&!ctl.signal.aborted)setInfo(next);}catch{/* Saved result remains truthful; reload if native form has advanced. */}}
    else {if(result.kind==='partial'||result.kind==='conflict'||result.reason==='PAIR_AZURE_SETUP_REAUTH_REQUIRED'){onAuthorityChange?.();setHold(true);setStaged(null);}setStatus(errorText(result.reason,result.kind));}
   }catch(e){if(live.current&&!ctl.signal.aborted){onAuthorityChange?.();setHold(true);setStaged(null);setStatus(errorText(e.message,'partial'));}}
   finally{if(live.current&&saveReq.current===ctl){saveReq.current=null;setSaving(false);}}
 }
 if(info&&!info.setupAvailable)return <ProviderWorkspace ops={ops} lang={lang} compact onClose={onClose} onAuthorityChange={onAuthorityChange}/>;
 const blocked=working||saving||locked;
 return <section className="azsh" aria-busy={!info&&!loadFailed||working||saving}>
   <style>{css}</style>
   <div className="azsh-header"><h3>{L('Azure · 账号与连接','Azure · Account & connection')}</h3><button type="button" disabled={saving} onClick={onClose}>{L('返回','Back')}</button></div>
   {loadFailed?<><p role="alert">{L('未能读取配置。','Cannot read configuration.')}</p><button onClick={()=>setReload(n=>n+1)}>{L('重新读取','Reload')}</button></>:!info?<p role="status">{L('读取配置…','Reading settings…')}</p>:<>
   {(stale||hold)&&<div><p role="status">{L('配置已变化；请重新读取后继续。','Settings changed; reload before continuing.')}</p><button disabled={saving} onClick={()=>setReload(n=>n+1)}>{L('重新读取','Reload')}</button></div>}
   <label className="azsh-field"><span className="azsh-label">{L('认证方式','Authentication')}</span><select className="azsh-input" value={mode} disabled={blocked} onChange={e=>{setMode(e.target.value);setStatus('');}}><option value="azure-cli">Azure CLI</option><option value="entra">Microsoft Entra</option></select></label>
   {mode==='entra'&&<><label className="azsh-field"><span className="azsh-label">{L('公司租户 ID','Organization tenant ID')}</span><input className="azsh-input" value={tenant} disabled={blocked} onChange={e=>setTenant(e.target.value)}/></label><label className="azsh-field"><span className="azsh-label">{L('应用（客户端）ID','Application (client) ID')}</span><input className="azsh-input" value={client} disabled={blocked} onChange={e=>setClient(e.target.value)}/></label></>}
   <label className="azsh-field"><span className="azsh-label">{L('API 地址','API endpoint')}</span><input className="azsh-input" type="url" value={endpoint} disabled={saving||working||locked} onChange={e=>setEndpoint(e.target.value)}/></label>
   <AzureSetupControl key={reload} operations={ops} authMode={mode} tenantId={tenant} clientId={client} endpoint={endpoint} revision={snap.revision} disabled={saving||locked} canStage={!locked} zh={zh} classes={classes} onSwitchToEntra={()=>setMode('entra')} onEndpoint={setEndpoint} onStage={value=>setStaged(value??null)} onBusy={setWorking} onAuthorityChange={onAuthorityChange}/>
   <label className="azsh-field"><span className="azsh-label">{L('手动部署名称（可选）','Manual deployment names (optional)')}</span><textarea rows={2} value={manual} disabled={blocked} onChange={e=>setManual(e.target.value)} placeholder="deployment-alias"/><small>{L('每行一个真实部署名称，已有模型配置全部保留。','One actual deployment name per line. Existing model settings are preserved.')}</small></label>
   {staged&&<p>{L('已选择部署','Selected deployments')}: {staged.models.map(m=>m.id).join('、')||L('手动选择','Manual')}</p>}
   {status&&<p role="status">{status}</p>}
   <button className="azsh-primary" type="button" disabled={!staged||blocked||(!Array.isArray(prior)||!prior.length)&&!staged?.models?.length&&!manualIds.length} onClick={save}>{saving?L('保存中…','Saving…'):L('保存配置','Save configuration')}</button>
   <p>{L('不会自动测试模型或发送请求。保存后可在“连接与测试”里明确测试一个模型。','No automatic model test. After saving, test one model explicitly in Connection & test.')}</p>
   </>}
 </section>;
}
