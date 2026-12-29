import {createHmac,randomBytes,randomUUID} from 'node:crypto'
// Host-only Qwen3-ASR-Flash: one complete recording, no agent/chat submission.
// API: https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference
export const QWEN_ASR_MODEL = 'qwen3-asr-flash'
export const QWEN_ASR_MODELS = Object.freeze([QWEN_ASR_MODEL])
export class QwenAsrError extends Error {
  constructor(code, message) { super(message); this.name = 'QwenAsrError'; this.code = code }
}
const fail=(code,message)=>new QwenAsrError(code,message)
const unavailable=()=>fail('sign-in-required','Configure Qwen AI in Models settings first.')
const serviceError=()=>fail('service-error','Qwen speech recognition request failed.')
const LIMIT=4*1024*1024, DURATION=120, MAX_RESPONSE=1024*1024

/** Accept precisely the PAIR-approved Bailian endpoint family, not Token Plan or arbitrary compatible URLs. */
export function qwenAsrRoute(profile) {
  if (!profile || (profile.api !== undefined && profile.api !== 'openai-completions')) throw unavailable()
  let url
  try { url=new URL(profile.baseURL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1') } catch { throw unavailable() }
  const host=url.hostname
  if (url.protocol!=='https:' || url.port || url.username || url.password || url.search || url.hash
    || (host!=='dashscope.aliyuncs.com' && !/^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/u.test(host))
    || !/^\/compatible-mode\/v1\/?$/u.test(url.pathname)) throw unavailable()
  if (Object.keys(profile.headers??{}).some(k=>/^(authorization|api-key|x-api-key)$/i.test(k))) throw unavailable()
  const model=profile.speechRecognitionModel ?? QWEN_ASR_MODEL
  if (!QWEN_ASR_MODELS.includes(model)) throw unavailable()
  return {endpoint:url.origin+'/compatible-mode/v1/chat/completions',model}
}

/** DSH's browser recorder emits this canonical WAV; recheck at the independent host operation boundary. */
export function qwenAsrDuration(input) {
  const bad=()=>fail('invalid-audio','Expected a PCM16 mono 16kHz WAV recording of up to 120 seconds and 4 MiB.')
  if (!(input instanceof Uint8Array) || input.byteLength < 46 || input.byteLength > LIMIT) throw bad()
  const b=Buffer.from(input.buffer,input.byteOffset,input.byteLength)
  if (b.toString('ascii',0,4)!=='RIFF' || b.readUInt32LE(4)!==b.length-8 ||
      b.toString('ascii',8,16)!=='WAVEfmt ' || b.readUInt32LE(16)!==16 ||
      b.readUInt16LE(20)!==1 || b.readUInt16LE(22)!==1 || b.readUInt32LE(24)!==16000 ||
      b.readUInt32LE(28)!==32000 || b.readUInt16LE(32)!==2 || b.readUInt16LE(34)!==16 ||
      b.toString('ascii',36,40)!=='data' || b.readUInt32LE(40)!==b.length-44 ||
      (b.length-44)%2!==0 || (b.length-44)/32000>DURATION) throw bad()
  return (b.length-44)/32000
}
const classify=status=>status===401||status===403?fail('api-key-invalid','Qwen AI rejected the configured credential.')
  :status===429?fail('rate-limited','Qwen speech recognition is rate limited.')
    :status===402?fail('quota-exceeded','Qwen AI recognition quota is unavailable.')
      :status>=500?fail('service-unavailable','Qwen speech recognition is temporarily unavailable.'):serviceError()

async function readBounded(response,signal) {
  if (!response.body) throw serviceError()
  const reader=response.body.getReader(), chunks=[]
  let bytes=0
  try {
    for (;;) {
      signal.throwIfAborted()
      const {done,value}=await reader.read()
      if (done) break
      bytes+=value.byteLength
      if(bytes>MAX_RESPONSE) throw serviceError()
      chunks.push(Buffer.from(value))
    }
    signal.throwIfAborted()
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } finally { try {await reader.cancel()} catch {} reader.releaseLock() }
}

/**
 * Inject the same saved Qwen profile and existing host credential resolver used for normal model requests.
 * No auth token, raw endpoint selection, or network method is exposed to the consumer.
 * No request on readiness; no fallback/retry/redirect; audio is never logged or persisted here.
 */
export function createQwenAsrService({getProfile,resolveApiKey,fetchImpl=globalThis.fetch,timeoutMs=30000}) {
  // Only an opaque generation leaves this closure. The key fingerprint is HMACed
  // with a process-local secret; neither it nor the key is exposed to UI.
  const salt=randomBytes(32)
  let last, epoch=0
  const invalidate=()=>{last=undefined;epoch++}
  async function authorized(signal) {
    const entered=epoch,profile=getProfile()
    const route=qwenAsrRoute(profile)
    let key
    try { key=await resolveApiKey('qwen-bailian',profile,signal) }
    catch { signal.throwIfAborted(); throw unavailable() }
    signal.throwIfAborted()
    if (typeof key!=='string' || !key.trim() || /[\r\n]/u.test(key)) throw unavailable()
    // No dispatch if the route/model/profile changed while credential resolution awaited.
    const current=getProfile(), now=qwenAsrRoute(current)
    if(entered!==epoch || current!==profile || now.endpoint!==route.endpoint || now.model!==route.model) throw unavailable()
    const ref=profile.apiKeyEnv, fingerprint=createHmac('sha256',salt).update(key).digest('hex')
    if(!last || last.profile!==profile || last.endpoint!==route.endpoint || last.model!==route.model
      || last.ref!==ref || last.fingerprint!==fingerprint)
      last={profile,endpoint:route.endpoint,model:route.model,ref,fingerprint,generation:randomUUID()}
    return {...route,key,generation:last.generation}
  }
  return Object.freeze({
    invalidate,
    async status(signal=new AbortController().signal) {
      try {
        const {model,generation}=await authorized(signal)
        return {configured:true,model,generation}
      } catch {signal.throwIfAborted();return {configured:false,model:QWEN_ASR_MODEL}}
    },
    async transcribe(input,callerSignal) {
      const audioSeconds=qwenAsrDuration(input.audio)
      const body=Buffer.from(input.audio.buffer,input.audio.byteOffset,input.audio.byteLength).toString('base64')
      const timeout=AbortSignal.timeout(timeoutMs),signal=AbortSignal.any([callerSignal,timeout])
      const started=performance.now()
      try {
        signal.throwIfAborted()
        const {endpoint,model,key,generation}=await authorized(signal)
        // Do not yield again between the current-route check and dispatch: an
        // invalidation queued when authorized() settled must retire this token.
        signal.throwIfAborted()
        const current=getProfile(), routeNow=qwenAsrRoute(current)
        if(input.generation!==generation || last?.generation!==generation || last.profile!==current
          || routeNow.endpoint!==endpoint || routeNow.model!==model || current.apiKeyEnv!==last.ref)
          throw fail('service-error','Qwen AI settings changed or the recording is no longer current. Record again.')
        const response=await fetchImpl(endpoint,{
          method:'POST', redirect:'error', signal,
          headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
          body:JSON.stringify({model,messages:[{role:'user',content:[{type:'input_audio',input_audio:{data:'data:audio/wav;base64,'+body}}]}],
            stream:false,asr_options:{enable_itn:false}})
        })
        signal.throwIfAborted()
        if (!response.ok) {try {await response.body?.cancel()} catch {}; throw classify(response.status)}
        let payload
        try {payload=await readBounded(response,signal)} catch {signal.throwIfAborted();throw serviceError()}
        const text=payload?.choices?.[0]?.message?.content
        if (typeof text!=='string') throw serviceError()
        return {text,audioSeconds,inferenceSeconds:(performance.now()-started)/1000}
      } catch(error) {
        if(callerSignal.aborted) callerSignal.throwIfAborted()
        if(timeout.aborted) throw fail('timeout','Qwen speech recognition timed out.')
        if(error instanceof QwenAsrError) throw error
        throw serviceError()
      }
    },
  })
}
