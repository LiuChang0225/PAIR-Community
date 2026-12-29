// REJECTED SAME-ID comparison planner for historical reproduction only.
// Native config-editor resolves the first duplicate while loader mounts last.
// Do not use this planner in product enrollment. Does not read
// or write a profile, contact credentials, start plugins, or discard any data.
// The host's existing profile editor must handle parse, revision fencing,
// atomic persistence, and rollback / conflict handling after approval.
const id='llm-pi-ai';
const identities=Object.freeze({
  stock:Object.freeze({from:'@deepseek-ai/dsh-llm-pi-ai',to:'@pair/llm-provider-bundle/adapter'}),
  pair:Object.freeze({from:'@pair/llm-provider/native-dsh',to:'@pair/llm-provider-bundle/pair-adapter'}),
});
const pairRoutes=new Set(['github-copilot','azure','qwen-bailian','opencode-go']);
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
const owns=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const validMode=m=>Object.hasOwn(identities,m);
const fail=reason=>({kind:'blocked',reason});
function hasInsertedAdapter(entries){
  return Array.isArray(entries)&&entries.some(row=>record(row) && (
    row.id===id || (row.group===true&&hasInsertedAdapter(row.config))
  ));
}
export function planAdapterMigration({mode,currentName,patches}={}){
  if(!validMode(mode))return fail('unknown-host');
  if(!Array.isArray(patches))return fail('invalid-patch-document');
  const {from,to}=identities[mode];
  // A live owner-controlled source identity and revision must be established
  // separately by the host; never infer mode from an arbitrary path string.
  if(currentName!==from)return fail(currentName===to?'already-activated':'unexpected-current-adapter');
  const rewritten=[];let migratedAssertions=0;let retainedOverrides=0;
  for(const item of patches){
    if(!record(item))return fail('unsupported-patch-document');
    if(hasInsertedAdapter(item.insert)||(item.group===true&&hasInsertedAdapter(item.config)))return fail('existing-replacement-row');
    if(item.id!==id||owns(item,'insert')){rewritten.push(item);continue;}
    if(item.name!==undefined&&item.name!==null&&item.name!==''&&item.name!==from)return fail('unexpected-name-assertion');
    if(owns(item,'disabled')&&item.disabled!==false&&item.disabled!==null)return fail('adapter-disabled-or-conditional');
    if(owns(item,'group')||owns(item,'isolate')||owns(item,'intercept')||owns(item,'inject'))return fail('nonstandard-adapter-controls');
    if(owns(item,'config')){
      if(!record(item.config))return fail('nonstandard-adapter-config');
      const providers=item.config.providers;
      if(providers!==undefined){
        if(!record(providers))return fail('nonstandard-provider-map');
        if(mode==='pair'&&Object.keys(providers).some(key=>!pairRoutes.has(key)))return fail('out-of-policy-route');
      }
      retainedOverrides++;
    }
    if(item.name===from){
      rewritten.push({...item,name:to}); migratedAssertions++;
    }else rewritten.push(item);
  }
  return {kind:'preview',mode,from,to,migratedAssertions,retainedOverrides,
    // Prefix before profile overrides so edits remain effective after restart.
    patches:[{id,name:from,disabled:true},{insert:[{id,name:to}]},...rewritten]};
}
