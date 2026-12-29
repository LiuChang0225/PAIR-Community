// Source composition for the PAIR bundle, not an in-place edit of stock DSH.
// Keep the entry ID for DSH config overlays; replace the implementation name.
const nativeAdapters = new Map([
  ['llm-pi-ai', '@deepseek-ai/dsh-llm-pi-ai'],
  ['llm-deepseek', '@deepseek-ai/dsh-llm-deepseek-api-key'],
  ['llm-deepseek-account', '@deepseek-ai/dsh-llm-deepseek-account'],
]);
export const pairNativeProviderPackage = '@pair/llm-provider/native-dsh';

// Only pinned alpha.4 leaf entries are edited. If upstream adds config or
// duplicates a registration, stop rather than silently removing settings.
export function composeDshModelBundle(yaml, { primary = false } = {}) {
  let replaced = 0;
  const seen = new Set();
  const entries = /^(    - id: (llm-pi-ai|llm-deepseek|llm-deepseek-account)\n)((?:      [^\n]*\n)*)/gm;
  const output = yaml.replace(entries, (_whole, header, id, body) => {
    if (seen.has(id) || body !== `      name: '${nativeAdapters.get(id)}'\n`) {
      throw new Error(`PAIR_MODEL_BUNDLE_ENTRY_CHANGED: ${id}`);
    }
    seen.add(id);
    if (id !== 'llm-pi-ai') return '';
    replaced += 1;
    return header + `      name: '${pairNativeProviderPackage}'\n`;
  });
  if ((primary && seen.size !== nativeAdapters.size) || replaced > 1 ||
      output.includes(`'${nativeAdapters.get('llm-pi-ai')}'`) ||
      [...nativeAdapters.values()].some(name => output.includes(`name: '${name}'`)) ||
      (output.match(/name: '@pair\/llm-provider\/native-dsh'/g) ?? []).length !== replaced) {
    throw new Error('PAIR_MODEL_BUNDLE_COMPOSITION_CHANGED');
  }
  return output;
}

const stockModel = "        provider: deepseek-official\n        model: deepseek-flash\n";
const nativeModelsPage = "    - id: ui-settings-models\n      name: '@deepseek-ai/dsh-client-ui-settings-models'\n";
const nativeProfileRoutes = new Set(['github-copilot','azure','qwen-bailian','opencode-go']);

function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw new Error('PAIR_DSH_FIRST_RUN_COMPOSITION_CHANGED');
  return source.replace(before, () => after);
}

// A packaged deployment must supply one explicit, approved selection.
// Neither this selection nor disabling the stock modal provisions credentials.
export function composeDshFirstRun(base, web, selection) {
  if (!selection || !nativeProfileRoutes.has(selection.provider) ||
      typeof selection.model !== 'string' || !/^[a-z0-9][a-z0-9._/-]{0,159}$/i.test(selection.model)){
    throw new Error('PAIR_MODEL_DEFAULT_INVALID');
  }
  return {
    base: replaceOnce(base,stockModel,`        provider: "${selection.provider}"\n        model: "${selection.model}"\n`),
    web: replaceOnce(web,nativeModelsPage,nativeModelsPage+'      config:\n        credentialOnboarding: false\n'),
  };
}
