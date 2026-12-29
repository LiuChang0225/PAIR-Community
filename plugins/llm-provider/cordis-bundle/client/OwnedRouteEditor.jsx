// Add-on route configuration only. Native DSH routes are never changed.
// The caller supplies the stock ConfigForms scope for pair-provider-routes;
// native credentials.set is an optional separate, explicitly invoked callback.
import React,{useEffect,useId,useMemo,useRef,useState,useSyncExternalStore} from 'react';
const routes=Object.freeze({
 'qwen-bailian':{label:'Qwen AI / Bailian',key:'PAIR_QWEN_BAILIAN_API_KEY',protocols:['openai-completions'],endpoint:'https://dashscope.aliyuncs.com/compatible-mode/v1'},
 'opencode-go':{label:'OpenCode Go',key:'PAIR_OPENCODE_GO_API_KEY',protocols:['openai-completions','openai-responses','anthropic-messages','google-generative-ai'],endpoint:'https://opencode.ai/inference/go/openai/v1'},
 'azure':{label:'Azure OpenAI',protocols:['openai-responses']},'github-copilot':{label:'GitHub Copilot',protocols:[]},
});
const goEndpoints={'openai-completions':'https://opencode.ai/inference/go/openai/v1','openai-responses':'https://opencode.ai/inference/go/openai/v1','anthropic-messages':'https://opencode.ai/inference/go/anthropic/v1','google-generative-ai':'https://opencode.ai/inference/go/google/v1'};
const tr={
 zh:{title:'PAIR 专用模型配置',intro:'独立配置 PAIR 提供的模型路由，不改动宿主自带的供应商。',general:'通用',models:'模型',advanced:'高级',close:'返回',save:'保存配置',saving:'正在保存…',saved:'已保存配置。没有自动发送测试请求。',dirty:'未保存草稿',clean:'无未保存修改',reload:'重新读取',conflict:'配置已被其他位置更新或宿主拒绝保存。草稿已保留，请重新读取并核对。',unavailable:'此宿主没有可写的 PAIR 插件配置。',loading:'正在读取插件配置…',endpoint:'API 地址',providerName:'供应商名称（可选）',protocol:'API 协议',official:'使用官方地址',endpointInvalid:'请输入当前协议对应的官方 HTTPS 地址。',endpointHeaders:'已有自定义请求头。请先审阅原配置，不要自动把请求头转发到新地址。',keyRef:'密钥引用',keyHelp:'密钥内容由宿主的凭据服务管理，不会进入插件设置。',keyCurrentOther:'当前使用了其他凭据引用。为避免覆盖原有凭据，本面板不会写入该引用。',keyConfigure:'配置 / 替换密钥',keyField:'API 密钥（仅写入）',keySave:'保存密钥',keySaved:'密钥已交给原生凭据服务保存。未测试模型。',keyFailed:'原生凭据服务未确认保存，未显示任何密钥内容。',keyFallback:'当前界面不提供原生凭据写入；请通过受支持的宿主凭据配置或批准的本机环境变量配置该引用。',saveRouteFirst:'先保存此路由配置，再配置密钥。',keyEndpoint:'只有已保存的官方服务地址才可在此保存密钥。',account:'账号认证',accountHelp:'账号登录由原生认证服务处理；本面板不会替换或读取账号凭据。',azure:'配置 Azure 账号和实际部署',accountStatus:'返回账户与连接诊断',providerKey:'PAIR 独立路由',add:'添加模型',remove:'移除',id:'模型 / 部署 ID',name:'显示名称（可选）',context:'上下文容量（可选）',output:'最大输出（可选）',input:'输入类型（可选）',text:'文本',image:'图像',inherit:'未指定 / 继承',custom:'明确指定',modelHelp:'使用实际服务支持的模型或部署 ID。上下文、输出和输入类型未知时留空，不编造能力。',modelInvalid:'模型 ID 必须非空、互不重复。容量必须为正整数，输入类型明确指定时至少选择一种。',none:'尚未配置模型。添加已知模型 ID，或采用由供应商返回的部署。',requestTimeout:'请求超时（毫秒，可选）',streamTimeout:'流读取超时（毫秒，可选）',advHelp:'仅编辑在宿主模型配置中存在的字段。未展示的兼容性参数、重试策略和其他原配置均保留。',numInvalid:'超时必须为合法整数。',cancelDiscard:'放弃当前未保存草稿？',modelCount:'个模型',discover:'获取可用模型',discoverFirst:'先保存当前账号及地址配置，再获取模型清单。',discoverUnavailable:'此宿主不提供此路由的模型清单读取；仍可手动添加。',discoverHint:'清单来自当前已保存的路由，列出模型不代表拥有推理权限。',discoverRunning:'正在读取模型清单…',discoverCancel:'取消获取',discoverCancelled:'已取消获取。未采用迟到结果。',discoverFailed:'未能读取模型清单，请核对账号 / 密钥、地址和网络，或手动添加。',discoverTimeout:'读取模型清单超时，请重试或手动添加。',search:'搜索模型',noCandidates:'未获得可采用的模型。可使用手动添加。',noMatch:'没有匹配结果。',adopt:'加入所选模型',selected:'已选择',selectVisible:'选择筛选结果',candidateExisting:'已添加',candidateUnknown:'能力未披露',candidateLimit:'仅展示前 200 条筛选结果，请继续搜索。',adopted:'已加入草稿，保存后生效。',candidateStale:'当前配置已改变，请保存并重新获取模型。',accountEndpointHelp:'账号模式的服务地址和认证设置由相应的专用配置流程管理。',confirmHeader:'确认使用此账号或密钥前不会测试模型。',nativeHelp:'已保存并不等于模型可用；使用独立诊断验证。',unsafeSaved:'旧配置中的地址或值无法安全显示。未主动改动该字段时会保留原配置。'},
 en:{title:'PAIR route settings',intro:'Configure the add-on model route independently. Native host providers remain untouched.',general:'General',models:'Models',advanced:'Advanced',close:'Back',save:'Save configuration',saving:'Saving…',saved:'Configuration saved. No test request was sent.',dirty:'Unsaved draft',clean:'No unsaved changes',reload:'Reload settings',conflict:'Settings changed elsewhere or the Host refused the write. Your draft is retained; reload and review.',unavailable:'This host does not expose writable PAIR plugin settings.',loading:'Reading plugin settings…',endpoint:'API endpoint',providerName:'Provider display name (optional)',protocol:'API protocol',official:'Use official endpoint',endpointInvalid:'Enter an official HTTPS endpoint matching this protocol.',endpointHeaders:'The existing route has custom request headers. Review them in the original configuration before changing endpoints.',keyRef:'Credential reference',keyHelp:'The host credential service owns the key. Its value never enters plugin settings.',keyCurrentOther:'This route uses another credential reference. This panel will not overwrite it.',keyConfigure:'Configure / replace key',keyField:'API key (write only)',keySave:'Save key',keySaved:'Native credential service accepted the key. Model connection has not been tested.',keyFailed:'The native credential service did not confirm the write. No key details are displayed.',keyFallback:'Native credential writes are not available here. Configure this reference through supported host credential settings or an approved local environment variable.',saveRouteFirst:'Save this route before configuring its key.',keyEndpoint:'An official saved endpoint is required before saving a key here.',account:'Account authentication',accountHelp:'Sign-in is managed by the host’s account service. This panel does not replace or read account credentials.',azure:'Set up Azure account and deployments',accountStatus:'Back to account and connection diagnostics',providerKey:'PAIR add-on route',add:'Add model',remove:'Remove',id:'Model / deployment ID',name:'Display name (optional)',context:'Context capacity (optional)',output:'Maximum output (optional)',input:'Input types (optional)',text:'Text',image:'Image',inherit:'Unspecified / inherited',custom:'Explicit',modelHelp:'Use real service model or deployment names. Leave unknown context, output and input types unspecified rather than guessing capabilities.',modelInvalid:'Model IDs must be nonempty and unique. Capacities must be positive integers; explicit input types must include at least one type.',none:'No models configured. Add known model IDs or adopt a deployment from the provider.',requestTimeout:'Request timeout (ms, optional)',streamTimeout:'Stream-read timeout (ms, optional)',advHelp:'Only fields supported by the host profile are editable. Unshown compatibility, retry and other settings remain intact.',numInvalid:'Timeout values must be valid integers.',cancelDiscard:'Discard the unsaved draft?',modelCount:'models',discover:'Get available models',discoverFirst:'Save the current account and endpoint settings before getting the model list.',discoverUnavailable:'This host does not support model discovery for this route; manual entry remains available.',discoverHint:'The directory comes from the saved route. A listed model is not proof of inference access.',discoverRunning:'Reading the model list…',discoverCancel:'Cancel discovery',discoverCancelled:'Discovery cancelled. Late results were ignored.',discoverFailed:'Could not read the model list. Check the account/key, endpoint and network, or enter models manually.',discoverTimeout:'Model discovery timed out. Retry or enter a known model manually.',search:'Search models',noCandidates:'No usable models were returned. Manual entry remains available.',noMatch:'No matching results.',adopt:'Add selected models',selected:'selected',selectVisible:'Select filtered results',candidateExisting:'Already added',candidateUnknown:'Capabilities not disclosed',candidateLimit:'Showing the first 200 matching results. Search to refine.',adopted:'Added to the draft; save to apply.',candidateStale:'The configuration changed. Save and get available models again.',accountEndpointHelp:'Service addresses and authentication for account routes are managed through their dedicated setup flow.',confirmHeader:'No model is tested automatically when you configure an account or key.',nativeHelp:'Saved settings do not prove model access. Verify separately in diagnostics.',unsafeSaved:'A stored address or value could not be safely displayed. It is retained unless you explicitly change it.'},
};
const canonical=id=>typeof id==='string'?id.replace(/^pair-/u,''):'';
const clone=value=>value===undefined?undefined:structuredClone(value);
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const str=value=>typeof value==='string'&&!/[\x00-\x1f\x7f]/u.test(value)?value:'';
const num=value=>typeof value==='number'&&Number.isSafeInteger(value)?String(value):'';
const positive=value=>value===''||/^[1-9][0-9]*$/u.test(value)&&Number.isSafeInteger(Number(value));
const nonnegative=value=>value===''||/^(?:0|[1-9][0-9]*)$/u.test(value)&&Number.isSafeInteger(Number(value));
const boundedId=value=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=256&&!/[\x00-\x1f\x7f]/u.test(value);
const safeDisplayEndpoint=value=>{try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)return '';return u.origin+u.pathname;}catch{return '';}};
export function officialEndpoint(id,value,api){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash)return '';
  const cleaned=u.origin+u.pathname.replace(/\/$/u,'');
  if(id==='qwen-bailian'&&api==='openai-completions'){
   if((u.hostname==='dashscope.aliyuncs.com'||/^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/u.test(u.hostname))&&u.pathname.replace(/\/$/u,'')==='/compatible-mode/v1')return cleaned;
  }
  if(id==='opencode-go'&&(cleaned===goEndpoints[api]||api==='anthropic-messages'&&cleaned==='https://opencode.ai/inference/go/anthropic'||api==='google-generative-ai'&&cleaned==='https://opencode.ai/inference/go/google/v1beta'))return cleaned;
 }catch{}return '';
}
export function projectDiscoveredModels(rows){
 if(!Array.isArray(rows))throw Error('INVALID_DISCOVERY');
 const out=[],seen=new Set();
 for(const entry of rows.slice(0,8192)){
  if(!entry||!boundedId(entry.id)||seen.has(entry.id))continue;seen.add(entry.id);
  const row={id:entry.id};
  if(typeof entry.name==='string'&&entry.name.trim()&&entry.name.length<=256&&!/[\x00-\x1f\x7f]/u.test(entry.name))row.name=entry.name;
  for(const k of ['contextWindow','maxTokens'])if(Number.isSafeInteger(entry[k])&&entry[k]>0)row[k]=entry[k];
  if(Array.isArray(entry.inputModalities)&&entry.inputModalities.length&&entry.inputModalities.every(x=>x==='text'||x==='image'))row.input=[...new Set(entry.inputModalities)];
  out.push(row);
 }
 return out;
}
function modelDraft(r){return {id:str(r?.id),name:str(r?.name),contextWindow:num(r?.contextWindow),maxTokens:num(r?.maxTokens),input:(Array.isArray(r?.input)?r.input.filter(x=>x==='text'||x==='image'):[]),original:record(r)?clone(r):{}};}
let nextRow=0;
function snapshotDraft(value,id){
 const p=record(value?.providers?.[id])?value.providers[id]:undefined,r=routes[id];
 return {present:!!p,displayName:str(p?.displayName),endpoint:safeDisplayEndpoint(p?.baseURL)||(!p?.baseURL?r.endpoint??'':''),unsafeEndpoint:!!p?.baseURL&&!safeDisplayEndpoint(p.baseURL),api:str(p?.api)||r.protocols[0]||'',
  apiKeyEnv:typeof p?.apiKeyEnv==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,127}$/u.test(p.apiKeyEnv)?p.apiKeyEnv:p?.apiKeyEnv?'[unavailable]':'',hasHeaders:Object.keys(record(p?.headers)?p.headers:{}).length>0,timeoutMs:num(p?.timeoutMs),streamIdleTimeoutMs:num(p?.streamIdleTimeoutMs),
  rows:(Array.isArray(p?.models)?p.models:[]).filter(record).map(x=>({...modelDraft(x),rowKey:++nextRow}))};
}
const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
function modelValue(row){const baseline=modelDraft(row.original);if(row.id===baseline.id&&row.name===baseline.name&&row.contextWindow===baseline.contextWindow&&row.maxTokens===baseline.maxTokens&&!changed(row.input,baseline.input))return clone(row.original);const result={...row.original,id:row.id};for(const [field,value] of [['name',row.name],['contextWindow',row.contextWindow?Number(row.contextWindow):undefined],['maxTokens',row.maxTokens?Number(row.maxTokens):undefined],['input',row.input.length?row.input:undefined]]){
 if(value===undefined||value==='')delete result[field];else result[field]=value;
 }return result;}
function validModels(rows){const ids=rows.map(x=>x.id);return new Set(ids).size===ids.length&&rows.every(x=>boundedId(x.id)&&positive(x.contextWindow)&&positive(x.maxTokens)&&x.name.length<=256&&x.input.every(m=>m==='text'||m==='image'));}
// Host schema's exact RC1 model row has no secret-valued fields. Copy existing
// redacted row metadata to preserve reasoning/compat and leave untouched
// routes/fields out of mutations; never replace the providers dictionary.
export function routeSettingsOps(id,original,draft){
 const r=routes[id],path=['providers',id],ops=[];
 const field=(key,old,value)=>{if(old===value)return;if(value===''||value===undefined)ops.push({op:'unset',path:[...path,key]});else ops.push({op:'set',path:[...path,key],value});};
 field('displayName',original.displayName,draft.displayName);
 if(r.key){
  if(!original.present||original.endpoint!==draft.endpoint){const endpoint=officialEndpoint(id,draft.endpoint,draft.api);if(!endpoint)throw Error('ENDPOINT');if(original.hasHeaders&&original.endpoint!==draft.endpoint)throw Error('HEADERS');field('baseURL',original.present?original.endpoint:'',endpoint);}
  if(!original.present||original.api!==draft.api){if(!r.protocols.includes(draft.api))throw Error('ENDPOINT');if(!officialEndpoint(id,draft.endpoint,draft.api))throw Error('ENDPOINT');field('api',original.present?original.api:'',draft.api);}
  if(!original.apiKeyEnv&&officialEndpoint(id,draft.endpoint,draft.api))ops.push({op:'set',path:[...path,'apiKeyEnv'],value:r.key});
 }
 if(!validModels(draft.rows))throw Error('MODELS');
 if(changed(original.rows,draft.rows)){const models=draft.rows.map(modelValue);ops.push({op:'set',path:[...path,'models'],value:models});}
 for(const [key,guard] of [['timeoutMs',nonnegative],['streamIdleTimeoutMs',positive]]){
  if(!guard(draft[key]))throw Error('NUMBER');field(key,original[key]===''?'':Number(original[key]),draft[key]===''?'':Number(draft[key]));
 }
 return ops;
}
const css=`
.pair-owned-route{--or-label:var(--dsw-alias-label-primary,#24262b);--or-sub:var(--dsw-alias-label-secondary,#626773);--or-line:var(--dsw-alias-settings-card-stroke,#d8dce1);--or-module:var(--dsw-alias-bg-module-platform,#f7f8fa);--or-card:var(--dsw-alias-settings-card-fill,#fff);display:grid;gap:15px;padding:16px;border:1px solid var(--or-line);border-radius:var(--dsw-radius-xl,12px);background:var(--or-card);color:var(--or-label);font-size:13px;line-height:1.5;box-sizing:border-box;min-width:0}.pair-owned-route *{box-sizing:border-box;min-width:0}.pair-owned-route h2,.pair-owned-route h3,.pair-owned-route p{margin:0}.pair-owned-route h2{font-size:19px;font-weight:650;letter-spacing:-.025em}.pair-owned-route h3{font-size:14px;font-weight:600}.pair-owned-route p,.pair-owned-route .hint{color:var(--or-sub);font-size:12px}.pair-owned-route .row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.pair-owned-route .head{display:flex;align-items:start;gap:10px;justify-content:space-between}.pair-owned-route .route-tag{font-size:11px;padding:2px 8px;border-radius:20px;border:1px solid var(--or-line);color:var(--or-sub)}.pair-owned-route .tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;background:var(--or-module);border-radius:8px}.pair-owned-route .tabs button{border-color:transparent;background:transparent}.pair-owned-route .tabs button[aria-selected=true]{background:var(--or-card);border-color:var(--or-line)}.pair-owned-route button,.pair-owned-route input:not([type=checkbox]),.pair-owned-route select{font:inherit;color:var(--or-label);background:var(--or-card);border:1px solid var(--or-line);border-radius:var(--dsw-radius-m,7px);padding:7px 9px;min-height:32px}.pair-owned-route input:not([type=checkbox]),.pair-owned-route select{width:100%}.pair-owned-route button{cursor:pointer;font-weight:550}.pair-owned-route button.primary{background:var(--or-label);color:var(--or-card);border-color:transparent}.pair-owned-route :focus-visible{outline:2px solid var(--or-label);outline-offset:2px}.pair-owned-route button:disabled,.pair-owned-route input:disabled,.pair-owned-route select:disabled{opacity:.55;cursor:not-allowed}.pair-owned-route .pane,.pair-owned-route .stack{display:grid;gap:12px}.pair-owned-route .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.pair-owned-route label.field{display:grid;gap:4px;font-size:12px;font-weight:550}.pair-owned-route .panel{display:grid;gap:10px;border:1px solid var(--or-line);border-radius:8px;padding:12px;background:var(--or-module)}.pair-owned-route .model{display:grid;gap:8px;border:1px solid var(--or-line);border-radius:8px;padding:10px}.pair-owned-route .model legend{font-size:12px;font-weight:600}.pair-owned-route .check{display:flex;gap:6px;align-items:center;font-size:12px}.pair-owned-route .status{font-size:12px;padding:8px 10px;border-radius:6px;background:var(--or-module);border-left:3px solid var(--dsw-alias-state-warn-label,#a66b13)}.pair-owned-route .status.success{border-color:var(--dsw-alias-state-success-primary,#32946b)}.pair-owned-route .mono{font-family:ui-monospace,SFMono-Monospace,Consolas,monospace;font-size:11px;overflow-wrap:anywhere}.pair-owned-route .foot{border-top:1px solid var(--or-line);padding-top:10px}.pair-owned-route .empty{padding:14px;border:1px dashed var(--or-line);border-radius:7px;color:var(--or-sub);font-size:12px}.pair-owned-route .key-panel{display:grid;gap:8px}.pair-owned-route .key-panel input{font:inherit}.pair-owned-route .candidates{display:grid;gap:9px;border:1px solid var(--or-line);border-radius:8px;padding:10px;background:var(--or-module)}.pair-owned-route .option-list{max-height:250px;overflow:auto;background:var(--or-card);border:1px solid var(--or-line);border-radius:7px}.pair-owned-route .option-row{display:flex;align-items:start;gap:8px;padding:8px 10px;cursor:pointer}.pair-owned-route .option-row+.option-row{border-top:1px solid var(--or-line)}.pair-owned-route .option-row input{margin-top:4px;accent-color:var(--or-label)}.pair-owned-route .option-row strong{display:block;font-size:12px;overflow-wrap:anywhere}.pair-owned-route .option-row small{display:block;font-size:11px;color:var(--or-sub);overflow-wrap:anywhere}.pair-owned-route .native-note{border-top:1px solid var(--or-line);padding-top:10px}.pair-owned-route fieldset{padding:0;margin:0;min-width:0;border:0;display:grid;gap:12px}@media(max-width:460px){.pair-owned-route{padding:12px}.pair-owned-route .grid{grid-template-columns:1fr}}
`;
export function OwnedRouteEditor({form,provider,lang='zh',onClose,openAzure,openHealth,setNativeKey,discoverModels,compact=false,mark=null}){
 const id=canonical(provider),r=routes[id],zh=lang.toLowerCase().startsWith('zh'),t=tr[zh?'zh':'en'],uid=useId();
 const snap=useSyncExternalStore(cb=>form.subscribe(cb),()=>form.getSnapshot());
 const activeId=useRef(null);
 const [expanded,setExpanded]=useState(null),[keyPending,setKeyPending]=useState(false);
 const [tab,setTab]=useState('general'),[original,setOriginal]=useState(null),[draft,setDraft]=useState(null),[revision,setRevision]=useState(null),[busy,setBusy]=useState(''),[status,setStatus]=useState(null),[keyOpen,setKeyOpen]=useState(false);
 const alive=useRef(true),keyInput=useRef(null),pending=useRef(false),discoveryRequest=useRef(null);
 const [candidates,setCandidates]=useState(null),[candidateRevision,setCandidateRevision]=useState(null),[candidateSearch,setCandidateSearch]=useState(''),[candidateSelection,setCandidateSelection]=useState([]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;discoveryRequest.current?.controller.abort();if(keyInput.current)keyInput.current.value='';};},[]);
 const dirty=!!original&&!!draft&&changed(original,draft);
 // Track only whether the uncontrolled write-only field is occupied; never put its contents in React or storage.
 function hasTypedKey(){return keyPending||!!keyInput.current?.value?.length;}
 function dropKey(){if(keyInput.current)keyInput.current.value='';setKeyPending(false);setKeyOpen(false);}
 function allowAux(){if(!hasTypedKey())return true;setKeyPending(true);return false;}
 function resetCandidates(){setCandidates(null);setCandidateRevision(null);setCandidateSearch('');setCandidateSelection([]);}
 function read(){resetCandidates();const x=form.getSnapshot();if(x.status!=='ready'||!r)return;const y=snapshotDraft(x.value,id);setOriginal(y);setDraft(clone(y));setRevision(x.revision);setStatus(null);}
 useEffect(()=>{if(!r)return;if(snap.status==='ready'&&!busy&&(activeId.current!==id||!original||(!dirty&&!hasTypedKey()&&revision!==snap.revision))){activeId.current=id;if(keyInput.current)keyInput.current.value='';setKeyOpen(false);read();}},[snap.status,snap.revision,id,busy,dirty,keyPending]);
 const locked=snap.status!=='ready'||!snap.writable||!r;
 const update=(field,value)=>setDraft(old=>({...old,[field]:value}));
 const rowUpdate=(key,field,value)=>setDraft(old=>({...old,rows:old.rows.map(x=>x.rowKey===key?{...x,[field]:value}:x)}));
 const remove=key=>setDraft(old=>({...old,rows:old.rows.filter(x=>x.rowKey!==key)}));
 const add=()=>{const row={...modelDraft({}),rowKey:++nextRow};setDraft(old=>({...old,rows:[...old.rows,row]}));setExpanded(row.rowKey);};
 const canSave=!!draft&&!locked&&!busy&&!keyPending&&Number.isSafeInteger(revision)&&(dirty||!draft.present||r?.key&&!draft.apiKeyEnv)&&(r?.key||id==='github-copilot'||draft.present);
 const canKey=!!r?.key&&typeof setNativeKey==='function'&&draft?.present&&!dirty&&draft.apiKeyEnv===r.key&&!!officialEndpoint(id,draft.endpoint,draft.api)&&!locked;
 const canDiscover=typeof discoverModels==='function'&&id!=='azure'&&!!draft?.present&&!dirty&&!keyPending&&!locked&&!busy&&Number.isSafeInteger(revision)&&revision===snap.revision;
 const candidateCurrent=candidates!==null&&candidateRevision===revision&&revision===snap.revision&&draft?.endpoint===original?.endpoint&&draft?.api===original?.api;
 const knownIds=useMemo(()=>new Set(draft?.rows.map(x=>x.id)??[]),[draft]);
 const filteredCandidates=useMemo(()=>{const q=candidateSearch.trim().toLowerCase();return (candidates??[]).filter(row=>!q||row.id.toLowerCase().includes(q)||row.name?.toLowerCase().includes(q));},[candidates,candidateSearch]);
 function stopDiscovery(note){const request=discoveryRequest.current;if(!request)return;discoveryRequest.current=null;request.controller.abort();pending.current=false;setBusy('');setStatus({kind:'warn',text:note});}
 async function discover(){
  if(!canDiscover||pending.current)return;const latest=form.getSnapshot();if(latest.status!=='ready'||latest.revision!==revision){setStatus({kind:'warn',text:t.candidateStale});return;}
  const controller=new AbortController(),deadline=AbortSignal.timeout(45000),signal=AbortSignal.any([controller.signal,deadline]),request={controller};
  pending.current=true;discoveryRequest.current=request;setBusy('discover');setStatus(null);resetCandidates();
  const valid=()=>alive.current&&discoveryRequest.current===request&&!signal.aborted;
  const timeout=()=>{if(valid()||discoveryRequest.current===request&&alive.current)stopDiscovery(t.discoverTimeout);};
  deadline.addEventListener('abort',timeout,{once:true});
  try{const rows=projectDiscoveredModels(await discoverModels(id,signal));if(!valid())return;
   if(form.getSnapshot().revision!==revision){setStatus({kind:'warn',text:t.candidateStale});return;}
   setCandidates(rows);setCandidateRevision(revision);setCandidateSearch('');setCandidateSelection([]);
  }catch{if(valid())setStatus({kind:'warn',text:t.discoverFailed});}
  finally{deadline.removeEventListener('abort',timeout);if(discoveryRequest.current===request){discoveryRequest.current=null;pending.current=false;if(alive.current)setBusy('');}}
 }
 function adopt(){
  if(!candidateCurrent||busy||!candidateSelection.length)return;
  const wanted=new Set(candidateSelection),additions=(candidates??[]).filter(row=>wanted.has(row.id)&&!knownIds.has(row.id)).slice(0,512);
  if(!additions.length)return;setDraft(old=>({...old,rows:[...old.rows,...additions.map(row=>({...modelDraft(row),rowKey:++nextRow}))]}));setCandidateSelection([]);setStatus({kind:'success',text:t.adopted});
 }
 function chooseTab(value){if(allowAux())setTab(value);}
 function discard(){if(busy)return;if((dirty||hasTypedKey())&&!globalThis.confirm?.(t.cancelDiscard))return;dropKey();read();}
 function close(){if(busy)return;if((dirty||hasTypedKey())&&!globalThis.confirm?.(t.cancelDiscard))return;dropKey();onClose?.();}
 async function save(){
  if(!canSave||pending.current)return;let ops;
  try{ops=routeSettingsOps(id,original,draft);}catch(e){setStatus({kind:'warn',text:e.message==='HEADERS'?t.endpointHeaders:e.message==='MODELS'?t.modelInvalid:e.message==='NUMBER'?t.numInvalid:t.endpointInvalid});return;}
  if(!ops.length)return;
  pending.current=true;setBusy('save');setStatus(null);
  try{const ok=await form.mutate(ops,revision);if(!alive.current)return;if(ok){read();setStatus({kind:'success',text:t.saved});}else setStatus({kind:'warn',text:t.conflict});}catch{if(alive.current)setStatus({kind:'warn',text:t.conflict});}finally{pending.current=false;if(alive.current)setBusy('');}
 }
 async function saveKey(){
  if(!canKey||busy||pending.current)return;const el=keyInput.current;if(!el)return;
  // Credential writes are a separate explicit native operation. Recheck
  // current accepted route metadata before sending even that write: a
  // concurrent configuration change must not retarget this key.
  const current=form.getSnapshot(),live=current.value?.providers?.[id];
  if(current.status!=='ready'||!current.writable||current.revision!==revision||live?.apiKeyEnv!==r.key||!officialEndpoint(id,live?.baseURL,live?.api??draft.api)){dropKey();setStatus({kind:'warn',text:t.conflict});return;}
  let secret=el.value.trim();el.value='';setKeyPending(false);if(!secret||secret.length>8192||/[\x00-\x1f\x7f]/u.test(secret)){setStatus({kind:'warn',text:t.keyFailed});return;}
  pending.current=true;setBusy('key');setStatus(null);setKeyOpen(false);resetCandidates();
  try{const result=await setNativeKey(id,secret);if(alive.current)setStatus({kind:result===true?'success':'warn',text:result===true?t.keySaved:t.keyFailed});}catch{if(alive.current)setStatus({kind:'warn',text:t.keyFailed});}finally{secret='';pending.current=false;if(alive.current)setBusy('');}
 }
 const tabs=['general','models','advanced'];
 if(!r)return null;
 return <section className="pair-owned-route" aria-labelledby={uid+'-title'} aria-busy={!!busy}><style>{css}</style>
 <div className="head"><div>{compact?mark:<span className="route-tag">{t.providerKey} · pair-{id}</span>}<h2 id={uid+'-title'}>{r.label}</h2>{!compact&&<p>{t.intro}</p>}</div><button type="button" disabled={!!busy} onClick={close}>{t.close}</button></div>
 {snap.status==='loading'&&<div role="status" className="status">{t.loading}</div>}{locked&&snap.status!=='loading'&&<div role="status" className="status">{t.unavailable}</div>}
 {status&&<div className={'status '+status.kind} role={status.kind==='success'?'status':'alert'}>{status.text}</div>}{busy==='discover'&&<div className="row status" role="status"><span>{t.discoverRunning}</span><button type="button" onClick={()=>stopDiscovery(t.discoverCancelled)}>{t.discoverCancel}</button></div>}
 <div className="tabs" role="tablist" aria-label={t.title}>{tabs.map((value,i)=><button key={value} role="tab" disabled={keyPending} id={uid+'-'+value} aria-selected={tab===value} aria-controls={uid+'-panel'} tabIndex={tab===value?0:-1} onClick={()=>chooseTab(value)} onKeyDown={e=>{const offset=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;let index=e.key==='Home'?0:e.key==='End'?2:offset?(i+offset+3)%3:-1;if(index>=0){e.preventDefault();chooseTab(tabs[index]);document.getElementById(uid+'-'+tabs[index])?.focus();}}}>{t[value]}</button>)}</div>
 {draft&&<div className="pane" role="tabpanel" id={uid+'-panel'} aria-labelledby={uid+'-'+tab}>
 {tab==='general'&&<>
 <label className="field">{t.providerName}<input maxLength={128} aria-label={t.providerName} value={draft.displayName} disabled={locked||!!busy||keyPending} onChange={e=>update('displayName',e.target.value)} placeholder={r.label}/></label>
 {r.key?<><label className="field">{t.protocol}<select aria-label={t.protocol} disabled={locked||!!busy||keyPending} value={draft.api} onChange={e=>update('api',e.target.value)}>{r.protocols.map(api=><option key={api} value={api}>{api}</option>)}</select></label>
 <label className="field">{t.endpoint}<input aria-label={t.endpoint} type="url" disabled={locked||!!busy||keyPending} value={draft.endpoint} onChange={e=>update('endpoint',e.target.value)}/>{draft.unsafeEndpoint&&<span className="hint">{t.unsafeSaved}</span>}</label>
 <div className="row"><p>{!officialEndpoint(id,draft.endpoint,draft.api)?t.endpointInvalid:''}</p><button type="button" disabled={locked||!!busy||keyPending} onClick={()=>update('endpoint',id==='qwen-bailian'?r.endpoint:goEndpoints[draft.api]??r.endpoint)}>{t.official}</button></div>
 <div className="panel"><h3>{t.keyRef}</h3><span className="mono">{draft.apiKeyEnv||r.key}</span><p>{t.keyHelp}</p>
 {keyOpen?<div className="key-panel"><label className="field">{t.keyField}<input ref={keyInput} aria-label={t.keyField} type="password" autoComplete="new-password" spellCheck={false} autoCapitalize="off" autoCorrect="off" maxLength={8192} onChange={e=>setKeyPending(e.currentTarget.value.length>0)}/></label>
 {keyPending&&<p role="status">{zh?'这把密钥尚未保存。请先保存或放弃，再切换设置或测试连接。':'This key is not saved. Save or discard it before navigating or testing.'}</p>}
 {revision!==snap.revision&&<p role="alert">{t.conflict}</p>}
 <div className="row"><button type="button" onClick={dropKey} disabled={!!busy}>{zh?'放弃密钥输入':'Discard key input'}</button><button type="button" className="primary" disabled={!canKey||!keyPending||!!busy} onClick={saveKey}>{t.keySave}</button></div></div>:
 draft.apiKeyEnv&&draft.apiKeyEnv!==r.key?<p>{t.keyCurrentOther}</p>:!setNativeKey?<p>{t.keyFallback}</p>:!canKey?<p>{dirty||!draft.present||!draft.apiKeyEnv?t.saveRouteFirst:t.keyEndpoint}</p>:<button type="button" disabled={!!busy} onClick={()=>setKeyOpen(true)}>{t.keyConfigure}</button>}
 </div></>:<div className="panel"><h3>{t.account}</h3><p>{t.accountHelp}</p><p>{t.accountEndpointHelp}</p>{draft.endpoint&&<span className="mono">{draft.endpoint}</span>}{id==='azure'&&openAzure?<button type="button" disabled={!!busy||!!(compact&&dirty)} onClick={e=>{if(!dirty||globalThis.confirm?.(t.cancelDiscard))openAzure(e.currentTarget);}}>{t.azure} ↗</button>:openHealth?<button type="button" disabled={!!busy||dirty||keyPending} onClick={e=>{if(allowAux())openHealth(e.currentTarget);}}>{zh?'登录与连接状态':'Sign-in and connection'}</button>:<button type="button" onClick={close}>{t.accountStatus}</button>}</div>}
 {openHealth&&id!=='github-copilot'&&<button type="button" disabled={!!busy||dirty||keyPending} onClick={e=>{if(allowAux())openHealth(e.currentTarget);}}>{zh?'查看连接与测试':'Connection and test'}</button>}{compact?(dirty&&openHealth&&<p>{zh?'先保存当前草稿，再切换账号或测试连接。':'Save this draft before changing accounts or testing.'}</p>):<p>{t.confirmHeader}</p>}
 </>}
 {tab==='models'&&<><div className="row"><h3>{draft.rows.length} {t.modelCount}</h3><div className="row">{id!=='azure'&&typeof discoverModels==='function'&&<button type="button" disabled={!canDiscover} onClick={discover}>{t.discover}</button>}<button type="button" disabled={locked||!!busy||keyPending} onClick={add}>+ {t.add}</button></div></div><p>{t.modelHelp}</p>
 {id!=='azure'&&<p>{typeof discoverModels!=='function'?t.discoverUnavailable:!draft.present||dirty?t.discoverFirst:t.discoverHint}</p>}
 {candidates!==null&&<div className="candidates"><p>{candidateCurrent?t.discoverHint:t.candidateStale}</p>
 <input type="search" aria-label={t.search} placeholder={t.search} disabled={!!busy||!candidateCurrent} value={candidateSearch} onChange={e=>setCandidateSearch(e.target.value)}/>
 <div className="row"><span className="hint">{filteredCandidates.length} · {t.selected} {candidateSelection.filter(id=>!knownIds.has(id)).length}</span><button type="button" disabled={!!busy||!candidateCurrent||!filteredCandidates.some(row=>!knownIds.has(row.id))} onClick={()=>setCandidateSelection(old=>[...new Set([...old,...filteredCandidates.filter(row=>!knownIds.has(row.id)).map(row=>row.id)])].slice(0,512))}>{t.selectVisible}</button></div>
 {filteredCandidates.length>200&&<p>{t.candidateLimit}</p>}
 <div className="option-list">{filteredCandidates.length?filteredCandidates.slice(0,200).map(row=><label className="option-row" key={row.id}><input type="checkbox" aria-label={row.id} disabled={!!busy||!candidateCurrent||knownIds.has(row.id)} checked={knownIds.has(row.id)||candidateSelection.includes(row.id)} onChange={e=>setCandidateSelection(old=>e.target.checked?[...new Set([...old,row.id])].slice(0,512):old.filter(v=>v!==row.id))}/><span><strong>{row.id}</strong><small>{[row.name&&row.name!==row.id?row.name:'',row.contextWindow?t.context+': '+row.contextWindow:'',row.maxTokens?t.output+': '+row.maxTokens:'',row.input?.length?row.input.map(m=>t[m]).join(' / '):'',!row.contextWindow&&!row.maxTokens&&!row.input?t.candidateUnknown:'',knownIds.has(row.id)?t.candidateExisting:''].filter(Boolean).join(' · ')}</small></span></label>):<p className="empty">{candidates.length?t.noMatch:t.noCandidates}</p>}</div>
 <button type="button" className="primary" disabled={!!busy||!candidateCurrent||!candidateSelection.some(id=>!knownIds.has(id))} onClick={adopt}>{t.adopt}</button>
 </div>}{draft.rows.length===0&&<div className="empty">{t.none}</div>}
 {draft.rows.map((row,i)=><div className="model" key={row.rowKey}><div className="row"><button type="button" className="ps-row-toggle" aria-expanded={expanded===row.rowKey} aria-label={(zh?'编辑模型详情：':'Edit model details: ')+(row.id||'#'+(i+1))} aria-controls={expanded===row.rowKey?uid+'-model-'+row.rowKey:undefined} onClick={()=>setExpanded(old=>old===row.rowKey?null:row.rowKey)}><span aria-hidden="true">›</span><strong>{row.id||'#'+(i+1)}</strong></button><button type="button" disabled={locked||!!busy||keyPending} onClick={()=>remove(row.rowKey)} aria-label={t.remove+' '+(i+1)}>{t.remove}</button></div>
  {expanded===row.rowKey&&<div id={uid+'-model-'+row.rowKey} className="stack"><div className="grid"><label className="field">{t.id}<input aria-label={t.id+' '+(i+1)} disabled={locked||!!busy||keyPending} value={row.id} onChange={e=>rowUpdate(row.rowKey,'id',e.target.value)}/></label><label className="field">{t.name}<input aria-label={t.name+' '+(i+1)} disabled={locked||!!busy||keyPending} value={row.name} onChange={e=>rowUpdate(row.rowKey,'name',e.target.value)}/></label>
 <label className="field">{t.context}<input aria-label={t.context+' '+(i+1)} inputMode="numeric" disabled={locked||!!busy||keyPending} value={row.contextWindow} onChange={e=>rowUpdate(row.rowKey,'contextWindow',e.target.value)} placeholder="—"/></label><label className="field">{t.output}<input aria-label={t.output+' '+(i+1)} inputMode="numeric" disabled={locked||!!busy||keyPending} value={row.maxTokens} onChange={e=>rowUpdate(row.rowKey,'maxTokens',e.target.value)} placeholder="—"/></label></div>
 <div><span className="hint">{t.input} · {row.input.length?t.custom:t.inherit}</span><div className="row" style={{justifyContent:'start'}}>{['text','image'].map(modality=><label key={modality} className="check"><input type="checkbox" disabled={locked||!!busy||keyPending} checked={row.input.includes(modality)} onChange={e=>rowUpdate(row.rowKey,'input',e.target.checked?[...row.input,modality]:row.input.filter(x=>x!==modality))}/>{t[modality]}</label>)}</div></div></div>}</div>)}</>}
 {tab==='advanced'&&<><p>{t.advHelp}</p><label className="field">{t.requestTimeout}<input inputMode="numeric" aria-label={t.requestTimeout} disabled={locked||!!busy||keyPending} value={draft.timeoutMs} placeholder="—" onChange={e=>update('timeoutMs',e.target.value)}/></label><label className="field">{t.streamTimeout}<input inputMode="numeric" aria-label={t.streamTimeout} disabled={locked||!!busy||keyPending} value={draft.streamIdleTimeoutMs} placeholder="—" onChange={e=>update('streamIdleTimeoutMs',e.target.value)}/></label></>}
 </div>}
 <div className="foot row"><span className="hint">{dirty||keyPending?t.dirty:t.clean}</span><span><button type="button" disabled={!!busy||locked} onClick={discard}>{t.reload}</button> <button className="primary" type="button" disabled={!canSave} onClick={save}>{busy==='save'?t.saving:t.save}</button></span></div>
 {!compact&&<p className="native-note">{t.nativeHelp}</p>}
 </section>;
}
