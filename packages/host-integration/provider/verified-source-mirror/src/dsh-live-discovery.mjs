// Composed after native Provider and optional voice overlay. These anchors
// intentionally touch only explicit discovery, not inference or login.
export function composeDshLiveDiscovery(source,version){
  if(version!=='0.2.3-alpha.4')throw Error('PAIR_DSH_LIVE_DISCOVERY_VERSION');
  const replace=(before,after)=>{if(source.split(before).length!==2)throw Error('PAIR_DSH_LIVE_DISCOVERY_CHANGED');source=source.replace(before,()=>after);};
  source='import { discoverScopedGoModels, discoverQwenModels, discoverCopilotModels, projectDshModels } from "./model-discovery.mjs";\n'+source;
  const raw=source.includes('async function discoverModelsPairRaw(request, storedProfile) {')?
    'async function discoverModelsPairRaw(request, storedProfile) {':'async function discoverModels(request, storedProfile) {';
  replace(raw,raw+`
  // This is only the explicit configuration discovery operation.
  // Rich account/catalog metadata remains available through the standalone capability.
  if (request.provider === "qwen-bailian") {
    const stored = storedProfile?.();
    if (request.api !== void 0 && request.api !== "openai-completions") throw Error("PAIR_DISCOVERY_QWEN_PROTOCOL_UNSUPPORTED");
    const baseURL = request.baseURL ?? stored?.baseURL;
    const result = await discoverQwenModels({baseURL,storedBaseURL:stored?.baseURL,apiKey:request.apiKey,
      getApiKey:stored?.resolveApiKey,signal:request.signal});
    return projectDshModels(result,{provider:request.provider,api:request.api,baseURL}).models;
  }`);
  // Existing adapter registration already restricts routes and handles the
  // Azure branch. Use the same authenticated DSH OAuth grant, no new SDK/CLI.
  replace('return []; // Azure deployment names are entered explicitly; discovery does not forward a credential.',
    'throw Error("Azure: deployment discovery needs the exact resource group/account and ARM read permission. Enter the deployed name manually; resource models are not deployments.");');
  replace('return discoverModels(',`if (request.provider === "opencode-go") {
    return discoverScopedGoModels({request,stored:storedDiscoveryProfile("opencode-go"),
      resolveNativeKey:()=>authContextFrom(ctx).env("OPENCODE_API_KEY"),signal}).then(result=>
      projectDshModels(result,{provider:request.provider,known:catalogModels(request.provider),api:request.api,baseURL:request.baseURL}).models);
  }
  if (request.provider === "github-copilot") {
    return discoverCopilotModels({store:credentialStoreFrom(ctx),oauth:catalogProvider("github-copilot")?.auth.oauth,
      known:catalogModels("github-copilot"),expectedHost:config.providers.get()["github-copilot"]?.githubCopilot?.host,signal}).then(result=>result.models.map(({id,name,contextWindow,maxTokens,inputModalities})=>({id,name,contextWindow,maxTokens,inputModalities})));
  }
  return discoverModels(`);
  return source;
}
// Stock editor asks discovery as an inherited-catalog effect. Suppress for
// PAIR's network routes; explicit user button is the only live action.
// Project only offline input hints from the separately pinned Pi catalog.
// The UI cannot promote these rows into a live picker or account entitlement.
export function staticDshInputCatalog(catalog={}){
  const bad=()=>Error('PAIR_DSH_STATIC_CATALOG_INVALID');
  if(!catalog||typeof catalog!=='object'||Array.isArray(catalog))throw bad();
  const result=[];
  for(const provider of Object.keys(catalog).sort()){
    if(!['github-copilot','azure','opencode-go','qwen-bailian'].includes(provider)||!Array.isArray(catalog[provider]))throw bad();
    const ids=new Set(),models=[];
    for(const row of catalog[provider]){
      if(typeof row?.id!=='string'||!row.id||row.id.length>160||ids.has(row.id)||!Array.isArray(row.inputModalities)||
          !row.inputModalities.length||!row.inputModalities.every(x=>['text','image'].includes(x)))throw bad();
      ids.add(row.id);models.push([row.id,[...new Set(row.inputModalities)]]);
    }
    models.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
    result.push([provider,models]);
  }
  return result;
}
export function composeDshLiveModelListEditor(source,version,staticCatalog={}){
  if(version!=='0.2.3-alpha.4')throw Error('PAIR_DSH_LIVE_DISCOVERY_UI_VERSION');
  const staticInputs=staticDshInputCatalog(staticCatalog);
  // Embed only build-time verified input hints, not any credentials or
  // model names/endpoints. A Map prevents prototype-key confusion.
  source='const pairPinnedModelInputs = new Map<string, readonly (readonly [string, readonly string[]])[]>('+JSON.stringify(staticInputs)+')\n'+source;
  const replace=(before,after)=>{if(source.split(before).length!==2)throw Error('PAIR_DSH_LIVE_DISCOVERY_UI_CHANGED');source=source.replace(before,()=>after);};
  replace("import { useCallback, useEffect, useMemo, useState } from 'react'","import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'");
  replace('  const [failure, setFailure] = useState<string | undefined>(undefined)',`  const [failure, setFailure] = useState<string | undefined>(undefined)
  const [pairFetchedAt,setPairFetchedAt] = useState<string | undefined>(undefined)
  const pairDiscoveryEpoch = useRef(0)
  const pairLiveRoute = probe.provider !== undefined && ['github-copilot','azure','opencode-go','qwen-bailian'].includes(probe.provider)`);
  replace('    if (catalogProvider === undefined) return',`    if (catalogProvider === undefined) return
    if (['github-copilot','azure','opencode-go','qwen-bailian'].includes(catalogProvider)) {
      setInheritedCatalog({provider:catalogProvider,models:[]})
      return
    }`);
  replace('  const inputDefaults = useMemo(() => new Map(catalog?.map(model => [model.id, model.inputModalities])), [catalog])',`  const inputDefaults = useMemo(()=>{
    const hints=new Map<string, readonly string[]>(pairPinnedModelInputs.get(probe.provider??'')??[])
    for(const model of catalog??[])if(model.inputModalities!==undefined)hints.set(model.id,model.inputModalities)
    return hints
  }, [catalog,probe.provider])`);
  replace("  const [candidateQuery, setCandidateQuery] = useState('')", `  const [candidateQuery, setCandidateQuery] = useState('')
  // The draft credential is only a dependency, never persisted or rendered.
  // Invalidate old requests at commit before any new picker can be used.
  useLayoutEffect(()=>{
    ++pairDiscoveryEpoch.current
    setBusy(false);setFailure(undefined);setPairFetchedAt(undefined)
    setCandidates(undefined);setFlipped(new Set());setCandidateQuery('')
    if(catalogProvider!==undefined)setInheritedCatalog({provider:catalogProvider,models:[]})
    return ()=>{++pairDiscoveryEpoch.current}
  }, [probe.settingsNs,probe.provider,probe.baseURL,probe.api,probe.apiKey,catalogProvider])`);
  replace('    setBusy(true)\n    setFailure(undefined)', '    const pairFetchGeneration=++pairDiscoveryEpoch.current\n    setBusy(true)\n    setFailure(undefined)\n    setPairFetchedAt(undefined)\n    setCandidates(undefined)');
  replace("      if (answer.kind === 'refused') {","      if(pairFetchGeneration!==pairDiscoveryEpoch.current)return\n      if (answer.kind === 'refused') {");
  replace('    } finally {\n      setBusy(false)\n    }','    } finally {\n      if(pairFetchGeneration===pairDiscoveryEpoch.current)setBusy(false)\n    }');
  replace('      const found = answer.models', '      const found = answer.models\n      if(pairLiveRoute) setPairFetchedAt(new Date().toLocaleString())');
  replace('  }, [catalogProvider, operations, probe, t])','  }, [catalogProvider, operations, probe, t, pairLiveRoute])');
  replace("          {failure === undefined ? null : <p className={styles['error']}>{failure}</p>}", `          {failure === undefined ? null : <p className={styles['error']}>{failure}</p>}
          {pairLiveRoute && <p className={styles['modelEmpty']}>{t('fetchModels') === '获取可用模型'
            ? (probe.provider === 'opencode-go' ? '有已配置密钥时查询工作区，否则公开目录（未验证推理权限）' : probe.provider === 'qwen-bailian' ? '已授权百炼工作空间目录（不代表推理权限）' : probe.provider === 'github-copilot' ? '已保存登录的 Copilot 账号目录' : 'Azure 需填写实际部署名称') + '；仅列出当前支持的聊天协议，其他模型需适配。'
            : (probe.provider === 'opencode-go' ? 'Workspace directory with configured key, otherwise public directory (not inference proof)' : probe.provider === 'qwen-bailian' ? 'Authorized Bailian workspace directory (not inference proof)' : probe.provider === 'github-copilot' ? 'Saved signed-in Copilot account directory' : 'Azure requires deployment names') + '; only currently supported chat routes are shown.'}
            {pairFetchedAt === undefined ? (t('fetchModels') === '获取可用模型' ? ' 尚未在线刷新；输入类型仅参考内置 Pi 目录，保留已保存设置。' : ' Not refreshed online; input hints come from the pinned Pi catalog only. Saved model settings are preserved.') : ' · ' + pairFetchedAt}</p>}`);
  return source;
}
