// Read-only projection of *saved* profile metadata, never a catalog or a capability probe.
export const providers=Object.freeze({'github-copilot':'GitHub Copilot',azure:'Azure OpenAI','qwen-bailian':'Qwen · Bailian','opencode-go':'OpenCode Go'});
const modelId=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\u0000-\u001f\u007f]/u.test(x);
export function routeRows(profiles,supported=true){
 return Object.entries(providers).map(([id,label])=>{
  const p=profiles?.[id],models=Array.isArray(p?.models)?[...new Set(p.models.map(x=>x?.id).filter(modelId))]:[];
  // Expose no arbitrary URL parameters/paths, query values, custom header keys or credential values.
  let endpoint;try{const u=new URL(p?.baseURL);if(u.protocol==='https:'&&!u.username&&!u.password)endpoint=u.origin}catch{}
  return {id,label,models,configured:!!p,available:supported===true,auth:(id==='azure'||id==='github-copilot')&&!(p?.apiKeyEnv&&!p?.azureSso)?'account':'key',...(endpoint?{endpoint}:{})};
 });
}
export function assertSavedModel(profiles,provider,model){const row=routeRows(profiles).find(x=>x.id===provider);if(!row?.models.includes(model))throw Error('PAIR_PROVIDER_STUDIO_SAVE_FIRST');}
