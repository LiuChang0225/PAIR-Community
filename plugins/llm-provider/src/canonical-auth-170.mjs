// The historical native adapter still contains PAIR host-specific assembly.
// Keep the reviewed donor intact and replace the one Azure auth seam. All
// credential, process, error and account-state behavior is implemented in
// dsh-azure-native.mjs; no alternate provider, route or key store.
export function canonicalAzureAuthSeam(source) {
  const replace=(before,after)=>{
    if(source.split(before).length!==2)throw Error('Canonical Azure auth seam input drift');
    source=source.replace(before,()=>after);
  };
  replace('import { AzureCliAuth, azureNativeProfile } from "./dsh-azure-native.mjs";',
    'import { AzureCliAuth, azureNativeProfile, azureCliHostFailure } from "./dsh-azure-native.mjs";');
  replace('let pairAsrInvalidate = () => {};','let pairAsrInvalidate = () => {}, pairAzureCliInvalidate = () => {};');
  replace('if(fiber === ctx.fiber) pairAsrInvalidate();','if(fiber === ctx.fiber) {pairAsrInvalidate();pairAzureCliInvalidate();}');
  replace('const azureCli = new AzureCliAuth();', `const azureCli = new AzureCliAuth();
  pairAzureCliInvalidate = () => azureCli.invalidate();
  ctx.on("dispose", pairAzureCliInvalidate);`);
  replace(`        try { return await azureCli.getToken(profile.azureSso, signal); }
        catch { signal?.throwIfAborted(); throw new LlmError("Check the confirmed Azure CLI account in Models settings. The selected account and tenant must still match Azure CLI.", "MISSING_CREDENTIAL"); }`, `        if (profiles().get(provider) !== profile) throw new LlmError("Saved provider settings changed before authentication", "INVALID_CONFIG");
        let token;
        try { token = await azureCli.getToken(profile.azureSso, signal); }
        catch (error) { signal?.throwIfAborted(); throw azureCliHostFailure(error,LlmError); }
        signal?.throwIfAborted();
        if (profiles().get(provider) !== profile) {
          azureCli.invalidate();
          throw new LlmError("Saved provider settings changed during authentication", "INVALID_CONFIG");
        }
        return token;`);
  replace('if (!await this.config.azureCliCatalogAvailable(profile)) return [];',
    `// Catalogue is saved metadata, not authorization to infer. Keep configured
          // deployments visible even when CLI is temporarily unavailable.
          await this.config.azureCliCatalogAvailable(profile);`);
  // Do not fork any CLI processes from catalogue refresh. The account-status
  // operation handles opportunistic metadata checks; inference checks live.
  replace('azureCliCatalogAvailable: profile => azureCli.status(profile.azureSso),','azureCliCatalogAvailable: async profile => undefined,');
  replace('if (identity.authMode === "azure-cli") return azureCli.status(identity, signal);',
    'if (identity.authMode === "azure-cli") return azureCli.accountStatus(identity, signal);');
  replace('return await azureCli.status(selected.azureSso, checkSignal) ? "configured" : "missing";',
    'try { await azureCli.assertConfirmed(selected.azureSso, checkSignal); return "configured"; } catch(error) { checkSignal.throwIfAborted(); throw azureCliHostFailure(error,LlmError); }');
  replace('}), signal => azureCli.probe(signal), async (provider, model, signal) => {',
    '}), signal => azureCli.probe(signal,{typed:true}), async (provider, model, signal) => {');
  replace('return testProviderConnection({ signal:active, onSettled:','return testProviderConnection({ signal:active, canonicalDiagnostics:true, onSettled:');
  replace('azureCliCatalogAvailable: async profile => undefined,',
    'azureCliCatalogAvailable: async profile => undefined,\n    azureCliUnauthorized: token => azureCli.invalidateRejectedToken(token),');
  replace('lastResponse = response;',
    'lastResponse = response;\n                        if (response.status === 401 && options.provider === "azure" && profile.azureSso?.authMode === "azure-cli") this.config.azureCliUnauthorized?.(apiKey);');
  return source;
}
