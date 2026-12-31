/** Exact UTF-16 text accepted by the general native provider route.
 * The existing V5 physical log is capped at 64 MiB (whole encoded log).
 * This is a necessary single-value bound; the actual writer checks the
 * complete physical log, including every message/stream/receipt copy. */
export const MAX_GENERAL_PROVIDER_TEXT_BYTES=64*1024*1024
export function isGeneralProviderText(value){
 return typeof value==='string'&&value.length>0&&value.length<=MAX_GENERAL_PROVIDER_TEXT_BYTES
   &&value.isWellFormed()&&!value.includes('\0')
   &&new TextEncoder().encode(JSON.stringify(value)).byteLength<=MAX_GENERAL_PROVIDER_TEXT_BYTES
}
