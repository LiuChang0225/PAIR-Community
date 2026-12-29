// Build-time compatibility of the separately maintained private provider with
// the public DSH 0.4.0-rc.1 compiler output. The exact stock donor remains separate.
// Do not silently match an unknown base; pins and final output hashes live in
// source.lock.json.
import { upstreamLock } from '../../../apps/pair-web/upstream.mjs';

export function portComposer(source) {
  function single(needle, replacement) {
    if (source.split(needle).length !== 2) throw Error('Unexpected provider source for DSH 0.3');
    source = source.replace(needle, () => replacement);
  }
  single("'0.2.3-alpha.4'", "'" + upstreamLock.packageVersion + "'");
  source = source.replaceAll('var profile =', 'const profile =')
    .replaceAll('profile2', 'profile').replaceAll('LlmError8', 'LlmError');
  single('    if (source.split(previous).length !== 2)', [
    "    const escaped = previous.split('\\n').map((line, i) => (i ? '[ \\\\t]*' : '') + RegExp.escape(line.trimStart())).join('\\n');",
    "    const re = new RegExp(escaped, 'g');",
    '    if ([...source.matchAll(re)].length !== 1)',
  ].join('\n'));
  single('source.replace(previous, () => next)', 'source.replace(re, () => next.trimStart())');
  single('    if (provider === "github-copilot" && (configured.apiKeyEnv', [
    '    if (!pairNativeRoutes.has(provider)) {',
    '      if (validation === "strict") throw new LlmError("Unsupported PAIR model provider", "INVALID_REQUEST");',
    '      continue;',
    '    }',
    '    if (provider === "github-copilot" && (configured.apiKeyEnv',
  ].join('\n'));
  single("'() => storedDiscoveryProfile(request.provider)\\n  ));'", "'}, () => storedDiscoveryProfile(request.provider)));'");
  single("'() => storedDiscoveryProfile(request.provider)\\n  ); });'", "'}, () => storedDiscoveryProfile(request.provider)); });'");
  return source;
}

export function portSignin(source) {
  const header = 'export function nativeProviderSignin({begin, keyFor, status, signal: lifetime}) {';
  const prompt = "        prompt() { throw new Error('PAIR_ACCOUNT_DEVICE_FLOW_REQUIRES_OFFICIAL_SITE'); },";
  if (source.split(header).length !== 2 || source.split('!pages[selected].has(url.href)').length !== 2 ||
      source.split(prompt).length !== 2 || source.split("      let displayed = '';").length !== 2) {
    throw Error('Unexpected provider signin transport for DSH 0.3');
  }
  return source.replace(header, () => [
    'export function nativeProviderSignin({begin, keyFor, status, copilotDeviceHost, allowPublicCopilotHost, signal: lifetime}) {',
    "  const enterprise = typeof copilotDeviceHost === 'string' &&",
    '    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.ghe\\.com$/u.test(copilotDeviceHost)',
    '    ? `https://${copilotDeviceHost}/login/device` : undefined;',
    "  const devicePages = provider => provider === 'github-copilot' && enterprise",
    '    ? new Set([enterprise]) : pages[provider];',
  ].join('\n')).replace('!pages[selected].has(url.href)', '!devicePages(selected).has(url.href)')
    .replace("      let displayed = '';", () => [
      '      let answeredPublicHost = false;',
      "      const publicCopilot = selected === 'github-copilot' && allowPublicCopilotHost?.() === true;",
      "      let displayed = '';",
    ].join('\n'))
    .replace(prompt, () => [
      '        async prompt(question) {',
      '          signal.throwIfAborted();',
      '          question.signal?.throwIfAborted();',
      // Pi 1.12.0 asks for a host before issuing a device code; blank is its exact github.com answer.
      "          if (publicCopilot && !answeredPublicHost && question.kind === 'text' &&",
      "              question.message === 'GitHub Enterprise URL/domain (blank for github.com)' &&",
      "              question.placeholder === 'company.ghe.com') {",
      '            answeredPublicHost = true;',
      "            return '';",
      '          }',
      "          throw new Error('PAIR_ACCOUNT_DEVICE_FLOW_REQUIRES_OFFICIAL_SITE');",
      '        },',
    ].join('\n'));
}

// The old UI can store an enterprise host that the provider transport never
// read. The public-only fix must not silently redirect that account to github.com.
export function portSavedCopilotHost(source) {
  const anchor = '      keyFor: recordKeyFor,';
  if (source.split(anchor).length !== 2) throw Error('Unexpected host account mounting for PAIR Web');
  return source.replace(anchor, () => [
    anchor,
    '      allowPublicCopilotHost() {',
    '        const host = config.providers.get()["github-copilot"]?.githubCopilot?.host;',
    '        if (host === undefined) return true;',
    '        return typeof host === "string" && ["", "github.com"].includes(host.trim().toLowerCase());',
    '      },',
  ].join('\n'));
}

// Discovery overlay shares the Provider's versioned composer source, and is
// applied only to the pinned RC4 native Host/Models input.
export function portLiveDiscovery(source) {
  const legacy = "'0.2.3-alpha.4'";
  if (source.split(legacy).length !== 3) throw Error('Unexpected live discovery source for DSH 0.3');
  return source.replaceAll(legacy, "'" + upstreamLock.packageVersion + "'");
}
