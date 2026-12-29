// Native Host contract acceptance fixture only; do NOT ship in product bundle.
// It registers no adapter or replacement security service. It calls the
// actually mounted LlmRuntime against a synthetic local endpoint and records
// only assertions/counters, not credentials, personal data or raw wire payloads.
import {createServer} from 'node:http';
import {writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export const inject=['llm','attachments','pairIndependentProvider'];
const image=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGP4z9CAFTEMLQkAibNfwVYq284AAAAASUVORK5CYII=','base64'));
const textFrames=[
  {choices:[{delta:{role:'assistant',content:''},index:0,finish_reason:null}]},
  {choices:[{delta:{content:'hello-fixture'},index:0,finish_reason:null}]},
  {choices:[{delta:{},index:0,finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:1}},
  '[DONE]',
];
const toolFrames=[
  {choices:[{delta:{role:'assistant',tool_calls:[{index:0,id:'fixture-call',type:'function',function:{name:'read_fixture',arguments:'{"value":'}}]},index:0,finish_reason:null}]},
  {choices:[{delta:{tool_calls:[{index:0,function:{arguments:'7}'}}]},index:0,finish_reason:null}]},
  {choices:[{delta:{},index:0,finish_reason:'tool_calls'}],usage:{prompt_tokens:3,completion_tokens:1}},
  '[DONE]',
];
const frames=(response,values)=>{for(const value of values)response.write('data: '+(typeof value==='string'?value:JSON.stringify(value))+'\n\n');response.end()};
function fixtureMessage(content){return [{role:'user',content}]}
export function apply(ctx){
  const mode=ctx.pairIndependentProvider.mode;
  const canonical=process.env.PAIR_PROVIDER_FIXTURE_CANONICAL??'qwen-bailian';
  if(!['qwen-bailian','opencode-go'].includes(canonical))throw Error('fixture canonical route not allowed');
  const routeId='pair-'+canonical;
  const endpoint=new URL(process.env.PAIR_PROVIDER_FIXTURE_ENDPOINT);
  if(endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||!endpoint.port||endpoint.pathname!=='/v1')throw Error('fixture loopback only');
  const receiptPath=process.env.PAIR_PROVIDER_FIXTURE_RECEIPT;
  if(!receiptPath)throw Error('fixture receipt path required');
  let count=0,closeCancelled=false,sawImage=false,sawTool=false,sawText=false,sawCancel=false,toolReceived=false,signalCancel;
  let signalReceived;const waitCancelRequest=new Promise(resolve=>{signalReceived=resolve});
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    assert.equal(req.url,'/v1/chat/completions');
    const serialized=JSON.stringify(body.messages);
    // Synthetic credential only; no raw header or payload is retained.
    assert.equal(req.headers.authorization,'Bearer fixture-only');
    count++;
    res.writeHead(200,{'Content-Type':'text/event-stream'});res.flushHeaders();
    if(serialized.includes('cancel-fixture')){
      sawCancel=true;signalReceived();
      res.on('close',()=>{closeCancelled=true});
      return;
    }
    if(serialized.includes('tools-fixture')){
      sawTool=Array.isArray(body.tools)&&body.tools.some(t=>t.function?.name==='read_fixture');
      frames(res,toolFrames);return;
    }
    if(serialized.includes('image-fixture'))sawImage=serialized.includes('image_url') && serialized.includes('data:image/');
    if(serialized.includes('text-fixture'))sawText=true;
    frames(res,textFrames);
  });
  // Fixture must assert rather than fall back to real provider domains.
  async function check(){
    await new Promise((resolve,reject)=>server.listen(Number(endpoint.port),'127.0.0.1',resolve).once('error',reject));
    const directory=ctx.llm.listConfigurableProviders();
    const ids=directory.map(item=>item.provider);
    assert.equal(ids.length,new Set(ids).size);
    assert(['pair-azure','pair-github-copilot','pair-qwen-bailian','pair-opencode-go'].every(id=>ids.includes(id)));
    assert.deepEqual(directory.filter(row=>row.settingsNs===ctx.pairIndependentProvider.settingsNs).map(row=>row.provider).sort(),['pair-azure','pair-github-copilot','pair-opencode-go','pair-qwen-bailian']);
    assert(ids.includes('azure')&&ids.includes('github-copilot'),'stock canonical routes must remain present');
    for(const id of ['pair-azure','pair-github-copilot','pair-qwen-bailian','pair-opencode-go']){
      assert(directory.find(row=>row.provider===id).displayName.startsWith('PAIR · '),'addon provider label ambiguous');
    }
    const go=directory.find(row=>row.provider==='pair-opencode-go');
    assert.deepEqual(go.nativeAuth?.env,['PAIR_OPENCODE_GO_API_KEY']);
;
    // Actual loopback route through installed Pi SDK, not a duplicate inference
    // adapter and not another transport. The selected profile owns endpoint.
    const route=await ctx.llm.resolveModelInfo(routeId,'fixture-vision');
    assert.deepEqual(route.inputModalities,['text','image']);
    const base={provider:routeId,model:'fixture-vision',maxTokens:32};
    const collect=async(opts)=>{const chunks=[];for await(const chunk of ctx.llm.stream({...base,...opts}))chunks.push(chunk);return chunks};
    const text=await collect({messages:fixtureMessage([{type:'text',text:'text-fixture'}])});
    assert(sawText&&text.some(x=>x.type==='text-delta'&&x.text==='hello-fixture'));
    assert.equal(text.at(-1)?.reason?.kind,'stop');
    const tools=await collect({messages:fixtureMessage([{type:'text',text:'tools-fixture'}]),tools:[{name:'read_fixture',description:'Synthetic read fixture',parameters:{type:'object',properties:{value:{type:'number'}}}}]});
    toolReceived=tools.some(x=>x.type==='block-end'&&x.block?.type==='tool-call'&&x.block?.name==='read_fixture');
    assert(sawTool&&toolReceived);
    assert.equal(tools.at(-1)?.reason?.kind,'tool-calls');
    assert.equal(tools.at(-1)?.replayState?.response?.provider,routeId,'durable replay leaked canonical route identity');
    const attachment=await ctx.attachments.saveImage({data:image,mediaType:'image/png'});
    const vision=await collect({messages:fixtureMessage([{type:'text',text:'image-fixture'},{type:'image',attachment}])});
    assert(sawImage&&vision.some(x=>x.type==='text-delta'&&x.text==='hello-fixture'));
    assert.equal(vision.at(-1)?.reason?.kind,'stop');
    const controller=new AbortController();signalCancel=controller;
    const pending=collect({messages:fixtureMessage([{type:'text',text:'cancel-fixture'}]),signal:controller.signal});
    await Promise.race([waitCancelRequest,delay(5000).then(()=>{throw Error('synthetic cancel request did not reach endpoint')})]);
    controller.abort('fixture cancellation');
    const cancelled=await Promise.race([pending,delay(5000).then(()=>{throw Error('native cancellation did not settle')})]);
    assert.equal(cancelled.at(-1)?.reason?.kind,'aborted');
    for(let n=0;n<50&&!closeCancelled;n++)await delay(25);
    assert(sawCancel&&closeCancelled);
    assert.equal(count,4);
    // No network request to Azure: only verifies durable alias + metadata.
    const alias=await ctx.llm.resolveModelInfo('pair-azure','synthetic-deployment');
    const models=await ctx.llm.discoverModels('pair-provider-routes',{provider:'pair-azure'});
    assert.deepEqual(alias.inputModalities,['text','image']);
    assert.deepEqual(models,[{id:'synthetic-deployment',name:alias.name,contextWindow:12800,maxTokens:1024,inputModalities:['text','image']}]);
    return {mode,route:routeId,contract:ctx.pairIndependentProvider.contract,settingsNs:ctx.pairIndependentProvider.settingsNs,directoryCount:ids.length,unique:true,text:true,tool:true,image:true,cancel:true,replayRoute:true,requests:count,alias:models[0]};
  }
  const outcome=check().then(result=>writeFile(receiptPath,JSON.stringify(result,null,2)+'\n',{flag:'wx'})).catch(async error=>{
    await writeFile(receiptPath,JSON.stringify({failed:true,mode,stage:error.name,error:String(error?.message??'fixture error')},null,2)+'\n',{flag:'wx'});
  }).finally(()=>{server.closeAllConnections();server.close()});
  ctx.on('dispose',()=>{signalCancel?.abort();server.closeAllConnections();server.close()});
  // Avoid awaiting this inside apply: Boot proceeds normally while the fixture
  // verifies already-registered runtime services and writes its receipt.
  void outcome;
}
