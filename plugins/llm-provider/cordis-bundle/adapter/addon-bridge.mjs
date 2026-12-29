// Pure route boundary between the four namespaced addon IDs and their
// canonical SDK IDs. Never map arbitrary caller-supplied prefixes or accept
// stock canonical routes on the external adapter boundary.
export const canonicalIds=Object.freeze(['azure','github-copilot','qwen-bailian','opencode-go']);
const canon=new Set(canonicalIds);
const forward=new Map(canonicalIds.map(x=>[x,'pair-'+x]));
const reverse=new Map([...forward].map(([a,b])=>[b,a]));
export function externalRoute(id){const value=forward.get(id);if(!value)throw Error('PAIR_ADDON_UNKNOWN_ROUTE');return value}
export function internalRoute(id){const value=reverse.get(id);if(!value)throw Error('PAIR_ADDON_UNKNOWN_ROUTE');return value}
const providerLabels=new Map([
  ['azure','Azure OpenAI'],['github-copilot','GitHub Copilot'],
  ['qwen-bailian','Qwen AI'],['opencode-go','OpenCode Go'],
]);
export function addonDisplayName(provider, label){
  const canonical=providerLabels.get(provider);if(!canonical)throw Error('PAIR_ADDON_UNKNOWN_ROUTE');
  const text=typeof label==='string'&&label.trim()?label.trim():'';
  const defaults=new Set([provider.toLowerCase(),canonical.toLowerCase(),...provider==='azure'?['azure']:provider==='qwen-bailian'?['阿里云百炼','qwen bailian']:[]]);
  if(!text||defaults.has(text.toLowerCase()))return 'PAIR · '+canonical;
  if(text==='PAIR · '+canonical || text.startsWith('PAIR · '+canonical+' · '))return text;
  return 'PAIR · '+canonical+' · '+text;
}
export function mapHistory(messages){
  return messages.map(message=>{
    if(message.role!=='assistant'||!message.source||typeof message.source.provider!=='string')return message;
    const src=message.source;
    const canonical=reverse.get(src.provider);
    if(canonical){
      const {replayState,...source}=src;
      return {...message,source:{...source,provider:canonical,
        ...(replayState?.response?.provider===src.provider
          ? {replayState:{...replayState,response:{...replayState.response,provider:canonical}}}
          : {})
      }};
    }
    // A stock canonical provider and the same addon's SDK id are NOT the same
    // credential/endpoint route. Preserve ordinary history but make private
    // replay metadata foreign, never use its signed blocks against the addon.
    if(canon.has(src.provider)){
      const {replayState,...source}=src;
      return {...message,source:{...source,provider:'stock-foreign:'+src.provider}};
    }
    return message;
  });
}
export function mapOptions(options){return {...options,provider:internalRoute(options.provider),messages:mapHistory(options.messages)}}
function modelInfo(info){return {...info,provider:externalRoute(info.provider)}}
async function* mapStream(source,canonical){
  for await(const chunk of source){
    if(chunk.type==='finish'&&chunk.replayState?.response){
      const replay=chunk.replayState;
      // Do not claim a private replay state originated on a different route.
      if(replay.response.provider!==canonical) {const {replayState,...neutral}=chunk;yield neutral;continue;}
      yield {...chunk,replayState:{...replay,response:{...replay.response,provider:externalRoute(canonical)}}};
    }else yield chunk;
  }
}
export function wrapAddonAdapter(native, LlmAdapter){
  return new class PairIndependentAdapter extends LlmAdapter {
    providerInfo(provider){const info=native.providerInfo(internalRoute(provider));return {...info,id:provider,name:addonDisplayName(internalRoute(provider),info.name)}}
    providerRetryPolicy(provider){return native.providerRetryPolicy(internalRoute(provider))}
    imageRequestPricing(provider, model){return native.imageRequestPricing(internalRoute(provider),model)}
    imageRequestTarget(provider, model, image){return native.imageRequestTarget(internalRoute(provider),model,image)}
    async listModels(provider){return (await native.listModels(internalRoute(provider))).map(modelInfo)}
    async resolveModel(provider,model,signal){return modelInfo(await native.resolveModel(internalRoute(provider),model,signal))}
    async prepareCall(provider,model,signal){
      const canonical=internalRoute(provider),call=await native.prepareCall(canonical,model,signal);
      return {...call,model:modelInfo(call.model),stream:options=>mapStream(call.stream(mapOptions(options)),canonical)};
    }
    stream(options){const mapped=mapOptions(options);return mapStream(native.stream(mapped),mapped.provider)}
  };
}
