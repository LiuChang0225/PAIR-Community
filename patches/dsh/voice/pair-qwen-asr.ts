/** Source-owned adapter between DSH's speech registry and PAIR's shared Provider. No credentials or network here. */
export type AsrInput = {audio:Uint8Array,language:string,generation?:string}
export type AsrTranscript = {text:string,audioSeconds:number,inferenceSeconds:number}
export type PairQwenAsrService = {
  status(signal?:AbortSignal):Promise<{configured:boolean,model:string,generation?:string}>
  transcribe(input:AsrInput,signal:AbortSignal):Promise<AsrTranscript>
}
type Failure = 'sign-in-required'|'api-key-invalid'|'rate-limited'|'quota-exceeded'|'service-unavailable'|'invalid-audio'|'timeout'|'service-error'
type State = {phase:'ready',generation:string}|{phase:'unavailable',reason:'sign-in-required'}|{phase:'failed',message:string}
const codes:ReadonlySet<string>=new Set(['sign-in-required','api-key-invalid','rate-limited','quota-exceeded','service-unavailable','invalid-audio','timeout','service-error'])
const unavailable=():State=>({phase:'unavailable',reason:'sign-in-required'})
export function createQwenAsrBridge(get:()=>PairQwenAsrService|undefined, error:(code:Failure,message:string)=>Error) {
  let state:State=unavailable(), generation=0, closed=false
  const listeners=new Set<()=>void>()
  let inspection:AbortController|undefined
  let scheduled=false
  async function refresh():Promise<void> {
    if(closed)return
    const n=++generation;inspection?.abort();const controller=inspection=new AbortController()
    let next:State=unavailable()
    try { const service=get();const status=await service?.status(controller.signal)
      if(status?.configured&&status.model==='qwen3-asr-flash'&&typeof status.generation==='string'&&status.generation.length>0&&get()===service)next={phase:'ready',generation:status.generation}
    } catch { if(!controller.signal.aborted)next={phase:'failed',message:'Qwen AI recognition configuration could not be checked.'} }
    if(closed||controller.signal.aborted||n!==generation)return
    state=next;for(const listener of listeners)listener()
  }
  // Host credential/config events fan out synchronously. The Provider may
  // invalidate its generation after this observer, so re-inspect once after
  // all synchronous listeners have run. Service activation is likewise a
  // readiness event, even when a persisted credential emitted no write event.
  function scheduleRefresh():void {
    if(closed||scheduled)return
    scheduled=true
    queueMicrotask(()=>{
      scheduled=false
      if(!closed)void refresh()
    })
  }
  return {
    snapshot:()=>state,
    scheduleRefresh,
    subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}},
    prepare(){void refresh()},
    async cancel(){inspection?.abort()},
    refresh,
    dispose(){closed=true;inspection?.abort();listeners.clear()},
    async transcribe(input:AsrInput,signal:AbortSignal):Promise<AsrTranscript>{
      signal.throwIfAborted();const service=get();if(!service||closed)throw error('sign-in-required','Configure Qwen AI in Models settings.')
      let stale=false
      try {
        const status=await service.status(signal);signal.throwIfAborted()
        if(!status.configured||status.model!=='qwen3-asr-flash'||!status.generation)throw error('sign-in-required','Configure Qwen AI in Models settings.')
        if(input.generation!==status.generation||get()!==service||closed){stale=true;throw error('service-error','Qwen AI settings changed during recording. Record again.')}
        const result=await service.transcribe(input,signal);signal.throwIfAborted();return result
      } catch(failure) {
        signal.throwIfAborted();if(stale)throw error('service-error','Qwen AI settings changed during recording. Record again.')
        const code=typeof failure==='object'&&failure!==null&&'code' in failure&&typeof failure.code==='string'&&codes.has(failure.code)?failure.code as Failure:'service-error'
        throw error(code,'Qwen AI recognition could not complete. Check Models settings and the recognition status.')
      } finally {void refresh()}
    },
  }
}
