// Generate the PAIR-specific entry from the pinned, bundled DSH adapter.
// This preserves request streaming, attachments, credentials, and retry;
// users of the standalone provider do not import this runtime entry.
const version = '0.2.3-alpha.4';
export const nativeRoutes = Object.freeze(['github-copilot', 'azure', 'qwen-bailian', 'opencode-go']);

const bailianBaseURL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';

export function composeDshNativeProvider(source, versionOfInput) {
  if (versionOfInput !== version) throw new Error('PAIR_DSH_PROVIDER_VERSION_MISMATCH');
  const replace = (previous, next) => {
    if (source.split(previous).length !== 2) throw new Error('PAIR_DSH_PROVIDER_SOURCE_CHANGED: ' + previous);
    source = source.replace(previous, () => next);
  };
  source = `import { connectionTestPrompt, consumeConnectionStream, testProviderConnection, connectionResult, publicCopilotConnectionGrant, assertCopilotConnectionGrant } from "./provider-connection-test.mjs";\nimport { createQwenAsrService } from "./qwen-asr.mjs";\nimport { AzureTokenManager } from "./azure-auth.mjs";\nimport { AzureCliAuth, azureNativeProfile } from "./dsh-azure-native.mjs";\nimport { nativeProviderSignin } from "./dsh-provider-signin.mjs";\nimport { registerProviderAccountRemotes } from "./provider-account-remotes.mjs";\nimport { accountRemote } from "./provider-account-wire.mjs";\nimport { nativeAzureSetupBridge } from "./native-azure-setup-bridge.mjs";\nconst pairNativeRoutes = new Set(${JSON.stringify(nativeRoutes)});
const pairQwenKeyRef = "QWEN_BAILIAN_API_KEY";
const pairBailianDefault = ${JSON.stringify(bailianBaseURL)};
function isQwenAsrOnly(id) {
  return typeof id === "string" && /^(?:qwen3-asr-|qwen-audio-[0-9.]+-asr-)/u.test(id);
}
function pairQwenScope(value) {
  const url = typeof value === "string" ? URL.parse(value) : null;
  if (!url || url.protocol !== "https:" || url.port || url.username || url.password ||
      url.search || url.hash) return undefined;
  const host = url.hostname;
  const suffix = ".cn-beijing.maas.aliyuncs.com";
  const workspace = host.endsWith(suffix) ? host.slice(0, -suffix.length) : "";
  if (host !== "dashscope.aliyuncs.com" && !/^[a-z0-9-]+$/u.test(workspace)) return undefined;
  if (url.pathname !== "/compatible-mode/v1" && url.pathname !== "/compatible-mode/v1/") return undefined;
  return url.origin + "/compatible-mode/v1";
}
function pairQwenDefaultKey(profile) {
  if (profile?.api !== void 0 && profile.api !== "openai-completions") return undefined;
  if (Object.keys(profile?.headers ?? {}).some(key => /^(authorization|api-key|x-api-key)$/i.test(key))) return undefined;
  return pairQwenScope(profile?.baseURL ?? pairBailianDefault) === void 0 ? undefined : pairQwenKeyRef;
}
function pairQwenDiscoveryProfile(request, stored) {
  if (request.provider !== "qwen-bailian" || stored === void 0) return stored;
  // The editor can discover a draft URL before saving it. Never forward
  // a saved credential or auth header outside its current endpoint.
  const same = request.baseURL === void 0 || stored.baseURL === request.baseURL ||
    (pairQwenScope(stored.baseURL) !== void 0 && pairQwenScope(stored.baseURL) === pairQwenScope(request.baseURL));
  return same ? stored : undefined;
}
` + source;
  replace('var profile = z.object({', `var profile = z.object({
  speechRecognitionModel: z.union(["qwen3-asr-flash"]),
  azureSso: z.object({
    tenantId: z.string(),
    clientId: z.string(),
    authMode: z.union(["entra", "azure-cli"]),
    cliAccount: z.object({tenantId:z.string(),user:z.string(),subscriptionId:z.string()}),
    loginMode: z.union(["browser", "device-code"]).default("browser"),\n    resource: z.const("https://ai.azure.com"),\n    subscriptionId: z.string(),\n    entraAccount: z.union([z.object({tenantId:z.string(),clientId:z.string(),user:z.string(),accountFingerprint:z.string(),subscriptionId:z.string()})])
  }),`);
  replace('for (const [provider, source] of entries) {', `for (const [provider, configured] of entries) {
    if (provider === "github-copilot" && (configured.apiKeyEnv !== void 0 ||
        configured.api !== void 0 || configured.baseURL !== void 0 ||
        Object.keys(configured.headers ?? {}).some(key => /^(authorization|api-key|x-api-key)$/i.test(key)))) {
      if (validation === "strict") throw new Error("PAIR_COPILOT_REQUIRES_ACCOUNT_LOGIN");
      continue;
    }
    let azureProfile;
    if (provider === "azure") {
      try { azureProfile = azureNativeProfile(configured); }
      catch (error) { if (validation === "strict") throw error; continue; }
    }
    const source = azureProfile ?? (provider === "qwen-bailian"
      ? { api: "openai-completions", baseURL: pairBailianDefault,
          ...pairQwenDefaultKey(configured) === void 0 ? {} : { apiKeyEnv: pairQwenKeyRef },
          ...configured,
          ...(Array.isArray(configured.models) ? { models: configured.models.filter(model => !isQwenAsrOnly(model.id)) } : {}) }
      : configured);`);
  replace('declared: installed === void 0,', `declared: installed === void 0,
      ...provider === "qwen-bailian" ? {
        defaultBaseURL: pairBailianDefault,
        ...pairQwenDefaultKey(profiles.get(provider)) === void 0 ? {} : { nativeAuth: { env: [pairQwenKeyRef], oauth: false } }
      } : {},`);
  replace('...installed === void 0 ? {} : providerDefaultsOf(installed),',
    '...["github-copilot","azure"].includes(provider) ? { nativeAuth: { env: [], oauth: true } } : installed === void 0 ? {} : providerDefaultsOf(installed),');
  replace('function routeAuth(spec, catalog) {',
    'function routeAuth(spec, catalog) {\n  if (spec.provider === "github-copilot") return { oauth: catalog?.auth.oauth };');
  replace('const [first, ...rest] = loginMethods(provider);',
    'const [first, ...rest] = loginMethods(provider).filter(method => method.id === "oauth");');
  replace('const resolveApiKey = async (provider, profile2) => {', `const azureSso = new AzureTokenManager(() => ctx.get("credentials"));
  const azureCli = new AzureCliAuth();
  ctx.on("dispose", () => azureSso.dispose());
  const resolveApiKey = async (provider, profile2, signal) => {
    if (provider === "azure") {
      if (profile2.azureSso?.authMode === "azure-cli") {
        try { return await azureCli.getToken(profile2.azureSso, signal); }
        catch { signal?.throwIfAborted(); throw new LlmError8("Check the confirmed Azure CLI account in Models settings. The selected account and tenant must still match Azure CLI.", "MISSING_CREDENTIAL"); }
      }
      return azureSso.getSaved(profile2.azureSso, signal);
    }
    if (provider === "github-copilot") {
      const record = await ctx.get("credentials")?.readRecord(recordKeyFor(provider));
      if (record?.kind !== "grant" || record.payload?.type !== "oauth") {
        throw new LlmError8("Sign in to your GitHub Copilot account in Models.", "MISSING_CREDENTIAL");
      }
      return void 0; // Pi resolves and refreshes the saved OAuth grant, not a supplied API key.
    }`);
  // Model dropdown/catalog refresh is not a model request. For CLI explicitly
  // selected by the user, only check that the local account still matches;
  // do not fetch a bearer token or return a placeholder credential.
  replace('await this.config.resolveApiKey(provider, profile2);', `if (provider === "azure" && profile2.azureSso?.authMode === "azure-cli") {
          if (!await this.config.azureCliCatalogAvailable(profile2)) return [];
        } else await this.config.resolveApiKey(provider, profile2);`);
  replace('resolveApiKey,', 'resolveApiKey,\n    azureCliCatalogAvailable: profile2 => azureCli.status(profile2.azureSso),');
  replace('ctx.on("internal/config", (fiber, next) => {', `let pairAsrInvalidate = () => {};
  ctx.on("internal/config", (fiber, next) => {
    if(fiber === ctx.fiber) pairAsrInvalidate();`);
  replace('const auth = {', `const pairAsrLifetime = new AbortController();
  const pairAsr = createQwenAsrService({getProfile: () => profiles().get("qwen-bailian"), resolveApiKey});
  pairAsrInvalidate = pairAsr.invalidate;
  ctx.on("credentials/record-updated", pairAsrInvalidate);
  ctx.on("credentials/reference-updated", pairAsrInvalidate);
  ctx.on("dispose", () => {pairAsrInvalidate();pairAsrLifetime.abort()});
  ctx.provide("pairQwenAsr", {
    status: signal => pairAsr.status(signal === undefined ? pairAsrLifetime.signal : AbortSignal.any([signal,pairAsrLifetime.signal])),
    transcribe: (input,signal) => pairAsr.transcribe(input,AbortSignal.any([signal,pairAsrLifetime.signal])),
  });
  const auth = {`);
  replace('await this.config.resolveApiKey(options.provider, profile2);',
    'await this.config.resolveApiKey(options.provider, profile2, options.signal);');
  replace('for (const providerId of catalogProviderIds()) {',
    'for (const providerId of ["github-copilot"]) {');
  replace('for (const provider of catalogProviderIds()) declare(provider, provider);',
    'for (const provider of pairNativeRoutes) declare(provider, provider === "azure" ? "Azure OpenAI" : provider === "qwen-bailian" ? "阿里云百炼" : provider);');
  replace('const next = resolveProfiles(structuredClone(raw), "deferred");',
    'const next = resolveProfiles(structuredClone(Object.fromEntries(Object.entries(raw).filter(([id]) => pairNativeRoutes.has(id)))), "deferred");');
  replace('const lay = (provider, profile2, row) => {',
    'const lay = (provider, profile2, row) => {\n    if (!pairNativeRoutes.has(provider)) return;');
  replace('ctx.llm.registerModelDiscovery(settingsNs, (request, signal) => discoverModels(',
    'ctx.llm.registerModelDiscovery(settingsNs, (request, signal) => {\n  if (!pairNativeRoutes.has(request.provider)) throw new LlmError8("Unsupported PAIR model provider", "INVALID_REQUEST");\n  if (request.provider === "azure") {\n    return []; // Azure deployment names are entered explicitly; discovery does not forward a credential.\n  }\n  return discoverModels(');
  replace('() => storedDiscoveryProfile(request.provider)\n  ));',
    '() => storedDiscoveryProfile(request.provider)\n  ); });');
  replace('headers: profile2.headers,\n      resolveApiKey:', 'headers: profile2.headers,\n      baseURL: profile2.baseURL,\n      resolveApiKey:');
  replace('async function discoverModels(request, storedProfile) {', `async function discoverModels(request, storedProfile) {
  const models = await discoverModelsPairRaw(request, storedProfile);
  return request.provider === "qwen-bailian" ? models.filter(model => !isQwenAsrOnly(model.id)) : models;
}
async function discoverModelsPairRaw(request, storedProfile) {
  if (request.provider === "qwen-bailian" && request.baseURL === void 0) {
    request = { ...request, baseURL: storedProfile?.()?.baseURL ?? ${JSON.stringify(bailianBaseURL)} };
  }`);
  replace('registerPiAiFlows(authorized, auth);', `registerPiAiFlows(authorized, auth);
    authorized.authorization.registerFlow({
      key: recordKeyFor("azure"),
      label: "Azure OpenAI (Microsoft Entra ID)",
      methods: [{id:"oauth",label:"使用公司账号登录"}],
      async run(session) {
        const { azureSso: identity } = profiles().get("azure") ?? {};
        if (!identity) throw new LlmError8("Save the Azure endpoint, deployment, tenant and application first.", "INVALID_REQUEST");
        if (identity.authMode === "azure-cli") throw new LlmError8("Azure CLI mode requires account confirmation in Models settings, not interactive Entra login.", "INVALID_REQUEST");
        for await (const event of azureSso.login(identity, session.signal)) {
          if (event.kind === "notice") session.notify({message:"Complete Microsoft Entra sign-in.",url:event.url,code:event.code});
        }
        session.signal.throwIfAborted();
        const current = profiles().get("azure")?.azureSso;
        if (current?.authMode === "azure-cli" || current?.tenantId !== identity.tenantId || current?.clientId !== identity.clientId) {
          throw new LlmError8("Azure configuration changed during sign-in.", "INVALID_REQUEST");
        }
        // DSH authorization observes a commit at its own key. The AzureTokenManager
        // holds the real token under a separate tenant/client-scoped record.
        await ctx.get("credentials").modifyRecord(recordKeyFor("azure"), () => ({
          kind:"grant",payload:{type:"pair-azure-sso",tenantId:identity.tenantId,clientId:identity.clientId}
        }));
      }
    });
    authorized.inject(["typert"], scoped => {
      scoped.typert.remotes.register(accountRemote);
    });
    const accountLifetime = new AbortController();
    const pairConnectionChecks = new Set();
    const pairAzureSetup = nativeAzureSetupBridge({settings: () => ctx.get("settings"),settingsNs,tokenManager:azureSso,signal:accountLifetime.signal});
    authorized.provide("pairNativeAzureSetup",pairAzureSetup);
    authorized.on("dispose",()=>pairAzureSetup.clear());
    authorized.on("dispose", () => accountLifetime.abort());
    registerProviderAccountRemotes(authorized, nativeProviderSignin({
      begin: request => authorized.authorization.begin(request),
      keyFor: recordKeyFor,
      signal: accountLifetime.signal,
      async status(provider, signal) {
        if (provider === "github-copilot") {
          const saved = await ctx.get("credentials")?.readRecord(recordKeyFor(provider));
          const state = publicCopilotConnectionGrant(config.providers.get()["github-copilot"]?.githubCopilot?.host, saved);
          if (state === "unknown") throw new Error("PAIR_ACCOUNT_STATUS_UNAVAILABLE");
          return state === "configured";
        }
        const { azureSso: identity } = profiles().get("azure") ?? {};
        if (!identity) return false;
        if (identity.authMode === "azure-cli") return azureCli.status(identity, signal);
        try { await azureSso.getSaved(identity, signal); return true; }
        catch { signal.throwIfAborted(); return false; }
      }
    }), signal => azureCli.probe(signal), async (provider, model, signal) => {
      const active = AbortSignal.any([signal, accountLifetime.signal]);
      if (!pairNativeRoutes.has(provider) || typeof model !== "string" || !model.trim() || model.length > 256) return connectionResult("model-unavailable");
      if (pairConnectionChecks.has(provider)) return connectionResult("busy");
      const selected = profiles().get(provider);
      if (!selected) return connectionResult("credential-missing", {credential:"missing"});
      // Capture the exact saved route/model snapshot; no draft URL/API key, no fallback.
      const copilotGrant = async () => publicCopilotConnectionGrant(config.providers.get()["github-copilot"]?.githubCopilot?.host,
        await ctx.get("credentials")?.readRecord(recordKeyFor("github-copilot")));
      pairConnectionChecks.add(provider);
      return testProviderConnection({ signal:active, onSettled:()=>pairConnectionChecks.delete(provider),
        localCheck:async checkSignal=>{
          if (provider === "azure" && selected.azureSso?.authMode === "azure-cli")
            return await azureCli.status(selected.azureSso, checkSignal) ? "configured" : "missing";
          if (provider === "github-copilot") return await copilotGrant();
          const localKey=await resolveApiKey(provider, selected, checkSignal);
          return typeof localKey === "string" && localKey.length>0 ? "configured" : "missing";
        }, invoke: async checkSignal=>{
          if (profiles().get(provider) !== selected) throw new LlmError8("Saved provider settings changed during check", "INVALID_CONFIG");
          // The pinned adapter already emits typed failures (e.g. UNKNOWN_MODEL).
          // Let the shared diagnostic classifier preserve their meaning, rather
          // than pretending every preparation failure names an invalid model.
          const call = await adapter.prepareCall(provider, model, checkSignal);
          checkSignal.throwIfAborted();
          if (provider === "github-copilot") await assertCopilotConnectionGrant(copilotGrant, checkSignal);
          checkSignal.throwIfAborted();
          if (profiles().get(provider) !== selected) throw new LlmError8("Saved provider settings changed during check", "INVALID_CONFIG");
          await consumeConnectionStream(call.stream({provider,model,signal:checkSignal,maxTokens:256,
            messages:[{role:"user",content:[{type:"text",text:connectionTestPrompt}]}]}), checkSignal);
        }});
    }, pairAzureSetup);`);
  replace('() => storedDiscoveryProfile(request.provider)',
    '() => pairQwenDiscoveryProfile(request, storedDiscoveryProfile(request.provider))');
  return source;
}
