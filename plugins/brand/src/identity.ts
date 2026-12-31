/** Static PAIR identity shared by the Host bootstrap and browser plugin. */

/** Stable owner marker for existing theme/boot contributions; not an importable package ID. */
export const PAIR_BRAND_SOURCE = '@deepseek-ai/dsh-pair-brand'

/** Compact wordmark shown by the framework-free boot page. */
export const PAIR_PRODUCT_NAME = 'PAIR'
export const PAIR_BOOT_WORDMARK = PAIR_PRODUCT_NAME

/** Browser title used before and after the client plugin tree activates. */
export const PAIR_DOCUMENT_TITLE = 'PAIR · Agent Workspace'

/** Deployment-neutral purpose; the actual enabled tools and identity remain host-owned. */
export const PAIR_PRODUCT_DESCRIPTION = 'PAIR is a local agent workspace for engineering and everyday office work.'

/** A separate, prospective product section, not a rewrite of the upstream harness identity or old Session messages. */
export const PAIR_PRODUCT_PROMPT_SECTION = Object.freeze({
  name: 'pair:product-identity',
  order: -900, // Follows the stock harness:identity opener (-1000), before deployment persona (0).
  interpolate: false,
  text: PAIR_PRODUCT_DESCRIPTION + ' You are assisting the user through PAIR. The current host is based on DeepSeek Harness (DSH) and Cordis; the actual model, execution engine and tools depend on the current session and enabled integrations. Describe their identity, origin, availability and permission boundaries accurately. Work on the user’s engineering or office goals with only the available authorized tools. Do not claim that a product name grants any additional access or that third-party components were authored by PAIR.',
  retirement: 'The earlier PAIR product guidance no longer applies.',
})

/** Register only this section; the native system-prompt service owns admission, history and retirement. */
export function registerPairProductIdentity(port: { section(contribution: typeof PAIR_PRODUCT_PROMPT_SECTION): () => void }): () => void {
  return port.section(PAIR_PRODUCT_PROMPT_SECTION)
}

/** Browser tab colors follow browser chrome, independently of the in-app preference. */
export const PAIR_FAVICON_URL = '/pair/tab-light.png'
export const PAIR_FAVICON_DARK_URL = '/pair/tab-dark.png'
export const PAIR_FAVICON_TYPE = 'image/png'
export const PAIR_FAVICON_SIZE = '32x32'
