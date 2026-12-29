// The compiled RC1 PAIR adapter is a pinned donor, never a file in an installed
// runtime to be edited. This transformation is audited and build-time only.
export const donorSha256 = 'fe916439572cf60dd2c349c328b4d0cce8cf144248a4ad583b9b1f71a20974db';

function replaceOnce(text, before, after) {
  if (text.split(before).length !== 2) throw new Error('BUNDLE_ADAPTER_DONOR_CHANGED: ' + before.slice(0, 75));
  return text.replace(before, () => after);
}

export function transformAdapter(donor, {mode}) {
  if (!['stock','pair','addon'].includes(mode)) throw new TypeError('BUNDLE_ADAPTER_MODE_REQUIRED');
  let source = donor;
  const patch = (before, after) => { source = replaceOnce(source, before, after); };
  // Explicit guidance is shared. Neither host sends ARM requests from the
  // SDK's inherited-catalog effect; the dedicated setup RPC owns ARM.
  patch('throw Error("Azure: deployment discovery needs the exact resource group/account and ARM read permission. Enter the deployed name manually; resource models are not deployments.");',
    'return projectSavedAzureCatalog(profiles().get("azure"), config.providers.get()["azure"]);');
  patch('const pairQwenKeyRef =', `function projectSavedAzureCatalog(profile, configured) {
  // Only explicitly saved deployment IDs, not the generic Azure catalog.
  // Preserve known model-specific fields while leaving unknown alias metadata
  // absent; generic routing defaults are not proof of deployed capabilities.
  const actual = profile?.piProvider?.getModels();
  if (!Array.isArray(actual) || !Array.isArray(configured?.models)) return [];
  const byId = new Map(actual.map(model=>[model.id,model]));
  return configured.models.flatMap(row=>{
    const model=byId.get(row.id); if(!model)return [];
    const existing={...row,...configured.modelOverrides?.[row.id]};
    return [{id:model.id,name:model.name,
      ...(Number.isSafeInteger(existing.contextWindow)&&existing.contextWindow>0?{contextWindow:existing.contextWindow}:{}),
      ...(Number.isSafeInteger(existing.maxTokens)&&existing.maxTokens>0?{maxTokens:existing.maxTokens}:{}),
      ...(Array.isArray(existing.input)&&existing.input.length>0&&existing.input.every(item=>item==='text'||item==='image')?{inputModalities:[...existing.input]}:{})
    }];
  });
}
const pairQwenKeyRef =`);
  // Only the stock-compatible entry restores stock directory/routes/flows.
  // PAIR's entry keeps its previously reviewed enterprise-only admission.
  if (mode === 'stock') {
    // Schemastery nested objects otherwise materialize their defaults even
    // when absent. A nullable union keeps absent stock Azure native auth
    // distinct from an explicitly supplied, possibly invalid SSO object.
    patch('azureSso: z.object({','azureSso: z.union([z.const(null),z.object({');
    if(source.includes('resource: z.const("https://ai.azure.com")')) {
      const anchor=/entraAccount: [^\n]+\n  \}\),/u.exec(source)?.[0];
      if(!anchor)throw Error('BUNDLE_ADAPTER_AZURE_SCHEMA_CHANGED');
      patch(anchor,anchor.replace(/\}\),$/u,'})]).default(null),'));
    }else patch('loginMode: z.union(["browser", "device-code"]).default("device-code")\n  }),','loginMode: z.union(["browser", "device-code"]).default("device-code")\n  })]).default(null),');
    patch(`    if (!pairNativeRoutes.has(provider)) {
      if (validation === "strict") throw new LlmError("Unsupported PAIR model provider", "INVALID_REQUEST");
      continue;
    }
`, '');
    patch(`    if (provider === "github-copilot" && (configured.apiKeyEnv !== void 0 ||
        configured.api !== void 0 || configured.baseURL !== void 0 ||
        Object.keys(configured.headers ?? {}).some(key => /^(authorization|api-key|x-api-key)$/i.test(key)))) {
      if (validation === "strict") throw new Error("PAIR_COPILOT_REQUIRES_ACCOUNT_LOGIN");
      continue;
    }
`, '');
    // An explicit SSO profile remains strictly validated, never falls through
    // to an API key. Unmodified stock Azure profiles keep their native auth.
    patch('if (provider === "azure") {\n      try { azureProfile', 'if (provider === "azure" && configured.azureSso != null) {\n      try { azureProfile');
    patch('if (provider === "azure") {\n      if (profile.azureSso', 'if (provider === "azure" && profile.azureSso != null) {\n      if (profile.azureSso');
    patch('if (provider === "github-copilot") {\n      const record = await ctx.get("credentials")?.readRecord(recordKeyFor(provider));\n      if (record?.kind !== "grant" || record.payload?.type !== "oauth") {\n        throw new LlmError("Sign in to your GitHub Copilot account in Models.", "MISSING_CREDENTIAL");\n      }\n      return void 0; // Pi resolves and refreshes the saved OAuth grant, not a supplied API key.\n    }', '');
    patch('  if (spec.provider === "github-copilot") return { oauth: catalog?.auth.oauth };\n','');
    patch('if (!pairNativeRoutes.has(provider)) return;','// Stock route rows retain their original registry admission.');
    patch('structuredClone(Object.fromEntries(Object.entries(raw).filter(([id]) => pairNativeRoutes.has(id))))','structuredClone(raw)');
    patch('for (const provider of pairNativeRoutes) declare(provider, provider === "azure" ? "Azure OpenAI" : provider === "qwen-bailian" ? "阿里云百炼" : provider);',
      'for (const provider of new Set([...catalogProviderIds(), ...pairNativeRoutes])) declare(provider, provider === "azure" ? "Azure OpenAI" : provider === "qwen-bailian" ? "阿里云百炼" : provider);');
    patch('...["github-copilot","azure"].includes(provider) ? { nativeAuth: { env: [], oauth: true } } : installed === void 0 ? {} : providerDefaultsOf(installed),',
      '...provider === "azure" && profiles.get(provider)?.azureSso != null ? { nativeAuth: { env: [], oauth: true } } : installed === void 0 ? {} : providerDefaultsOf(installed),');
    patch('for (const providerId of ["github-copilot"]) {','for (const providerId of catalogProviderIds()) {\n    if (providerId === "azure") continue; // one combined native+Entra flow below');
    patch('loginMethods(provider).filter(method => method.id === "oauth")','loginMethods(provider)');
    patch('methods: [{id:"oauth",label:"使用公司账号登录"}],\n      async run(session) {',
      `methods: [{id:"oauth",label:"使用公司账号登录"}, ...loginMethods(catalogProvider("azure")).filter(method => method.id === "api-key")],
      async run(session) {
        if (session.method === "api-key") {
          if (config.providers.get()["azure"]?.azureSso != null || profiles().get("azure")?.azureSso != null) throw new LlmError("Azure SSO profile does not accept API keys.", "INVALID_REQUEST");
          const provider = catalogProvider("azure");
          if (!provider) throw new LlmError("Azure native API-key login is unavailable.", "INVALID_REQUEST");
          const models = createModels(auth); models.setProvider(provider);
          await models.login("azure", "api_key", {
            signal:session.signal, notify:event=>relay(event,session), prompt:prompt=>session.prompt(restate(prompt))
          });
          return;
        }`);
    // A stock provider-only request can be generated automatically by the
    // inherited-catalog editor; it never performs a refresh/login here.
    patch('if (!pairNativeRoutes.has(request.provider)) throw new LlmError("Unsupported PAIR model provider", "INVALID_REQUEST");',
      `if (pairNativeRoutes.has(request.provider) && request.baseURL === undefined && request.api === undefined && request.apiKey === undefined) {
    if (request.provider === "azure" && (config.providers.get()["azure"]?.azureSso != null || profiles().get("azure")?.azureSso != null)) return projectSavedAzureCatalog(profiles().get("azure"), config.providers.get()["azure"]);
    return [...catalogModels(request.provider).values()].map(model => ({id:model.id,name:model.name,contextWindow:model.contextWindow,maxTokens:model.maxTokens,inputModalities:[...model.input]}));
  }`);
    patch('if (request.provider === "azure") {\n    return projectSavedAzureCatalog(profiles().get("azure"), config.providers.get()["azure"]);',
      'if (request.provider === "azure" && (config.providers.get()["azure"]?.azureSso != null || profiles().get("azure")?.azureSso != null)) {\n    return projectSavedAzureCatalog(profiles().get("azure"), config.providers.get()["azure"]);');
    // Stock API-key and custom-protocol Copilot profiles must not try to
    // refresh account OAuth as a side effect of inspection.
    patch('if (request.provider === "github-copilot") {\n    return discoverCopilotModels',
      'if (request.provider === "github-copilot" && request.apiKey === undefined && request.baseURL === undefined && profiles().get("github-copilot")?.apiKeyEnv === undefined) {\n    return discoverCopilotModels');
  }
  if (mode === 'addon') {
    // The independently installable adapter owns exactly its own settings and
    // setup facade; the primary PAIR host's legacy row/credentials are untouched.
    if(source.includes('authorized.provide("pairNativeAzureSetup"'))patch('authorized.provide("pairNativeAzureSetup"','authorized.provide("pairIndependentAzureSetup"');
    source='import { externalRoute, internalRoute, wrapAddonAdapter, addonDisplayName } from "./addon-bridge.mjs";\n'+source;
    patch('import { AzureCliAuth, azureNativeProfile } from "./dsh-azure-native.mjs";',
      'import { AzureCliAuth, azureNativeProfile, azureCliHostFailure } from "./dsh-azure-native.mjs";');
    patch('catch { signal?.throwIfAborted(); throw new LlmError("Check the confirmed Azure CLI account in Models settings. The selected account and tenant must still match Azure CLI.", "MISSING_CREDENTIAL"); }',
      'catch (error) { signal?.throwIfAborted(); throw azureCliHostFailure(error,LlmError); }');
    patch('return await azureCli.status(selected.azureSso, checkSignal) ? "configured" : "missing";',
      'try { await azureCli.assertConfirmed(selected.azureSso, checkSignal); return "configured"; } catch(error) { checkSignal.throwIfAborted(); throw azureCliHostFailure(error,LlmError); }');
    patch('from "./azure-auth.mjs";','from "./addon-azure-auth.mjs";');
    patch('from "./provider-account-remotes.mjs";','from "./addon-provider-account-remotes.mjs";');
    patch('from "./provider-account-wire.mjs";','from "./addon-provider-account-wire.mjs";');
    patch('const RECORD_SCOPE = "llm-pi-ai";','const RECORD_SCOPE = "pair-provider-routes";');
    patch('credentialKeyScope(entry.key) !== "llm-pi-ai"','credentialKeyScope(entry.key) !== RECORD_SCOPE');
    patch('const NS = "llm-pi-ai";','const NS = "pair-provider-routes";');
    patch('const name = "llm-pi-ai";','const name = "pair-independent-provider-routes";');
    patch('super(owner, "piAiProviders");','super(owner, "pairIndependentPiAiProviders");');
    patch('ctx.provide("pairQwenAsr", {','ctx.provide("pairAddonQwenAsr", {');
    patch('ctx.waterfall("llm-pi-ai/request-headers",','ctx.waterfall("pair-provider-routes/request-headers",');
    patch('const pairQwenKeyRef = "QWEN_BAILIAN_API_KEY";','const pairQwenKeyRef = "PAIR_QWEN_BAILIAN_API_KEY";');
    patch('...["github-copilot","azure"].includes(provider) ? { nativeAuth: { env: [], oauth: true } } : installed === void 0 ? {} : providerDefaultsOf(installed),',
      '...provider === "opencode-go" ? { ...(installed === void 0 ? {} : providerDefaultsOf(installed)), nativeAuth:{env:["PAIR_OPENCODE_GO_API_KEY"],oauth:false} } : ["github-copilot","azure"].includes(provider) ? {nativeAuth:{env:[],oauth:true}} : installed === void 0 ? {} : providerDefaultsOf(installed),');

    patch(': configured);', ': provider === "opencode-go" ? {apiKeyEnv:"PAIR_OPENCODE_GO_API_KEY",...configured} : configured);');
    patch('const entries = directoryEntries(profiles(), routes().rows, settingsNs);','const entries = directoryEntries(profiles(), routes().rows, settingsNs).map(row=>({...row,provider:externalRoute(row.provider),displayName:addonDisplayName(row.provider,row.displayName)}));');
    patch('const routes = [...profiles().keys()];','const routes = [...profiles().keys()].map(externalRoute);');
    patch('registration = ctx.llm.registerAdapter(routes, adapter);','registration = ctx.llm.registerAdapter(routes, wrapAddonAdapter(adapter,LlmAdapter));');
    patch('ctx.llm.registerModelDiscovery(settingsNs, (request, signal) => {','ctx.llm.registerModelDiscovery(settingsNs, (externalRequest, signal) => {\n  const request = {...externalRequest,provider:internalRoute(externalRequest.provider)};');
    patch('if (request.provider === "azure") {\n    return projectSavedAzureCatalog','if (request.provider === "azure" || (request.baseURL === undefined && request.api === undefined && request.apiKey === undefined)) {\n    if (request.provider !== "azure") return [...catalogModels(request.provider).values()].map(model=>({id:model.id,name:model.name,contextWindow:model.contextWindow,maxTokens:model.maxTokens,inputModalities:[...model.input]}));\n    return projectSavedAzureCatalog');
    patch('resolveNativeKey:()=>authContextFrom(ctx).env("OPENCODE_API_KEY"),signal','resolveNativeKey:()=>authContextFrom(ctx).env("PAIR_OPENCODE_GO_API_KEY"),signal');
    // A configured reference remains the sole API-key source. No SDK fallback
    // to native stock named environment credentials or ~/.config files.
    patch('authContext: authContextFrom(ctx)','authContext: {env: async () => undefined, fileExists: async () => false}');
  }
  patch('ensureRegistrationFacts();\n\tctx.on("loader/volatile-update", () => {',
    'ensureRegistrationFacts();\n  ctx.provide('+JSON.stringify(mode==='addon'?'pairIndependentProvider':'pairProviderAdapter')+', Object.freeze({contract:1, mode:' + JSON.stringify(mode) + ', settingsNs}));\n\tctx.on("loader/volatile-update", () => {');
  // Legacy account-only probe discriminants stay valid as the CLI adds more
  // precise user guidance; the complete new event contract is in Studio.
  patch('}), signal => azureCli.probe(signal), async (provider, model, signal) => {',
    '}), async signal => { const reply = await azureCli.probe(signal); return ["signed-out","reauth-required"].includes(reply.kind) ? {kind:"signed-out-or-unavailable"} : reply; }, async (provider, model, signal) => {');
  return source;
}
