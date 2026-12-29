// Stock-only fixture: explicit Azure API-key route (no azureSso), synthetic
// loopback endpoint and dummy key. The actual native stream must remain useful
// alongside the additive SSO setup functionality. Never use a real subscription.
import {createServer} from 'node:http';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
export const inject=['llm','pairIndependentProvider'];
export function apply(ctx){
  const endpoint=new URL(process.env.PAIR_PROVIDER_FIXTURE_ENDPOINT);
  if(endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||!endpoint.port||endpoint.pathname!=='/v1')throw Error('fixture loopback only');
  let calls=0;
  const server=createServer(async(req,res)=>{
    const pieces=[];for await(const chunk of req)pieces.push(chunk);
    const body=JSON.parse(Buffer.concat(pieces).toString('utf8'));
    assert.equal(req.url,'/v1/chat/completions');
    assert.equal(req.headers.authorization,'Bearer fixture-only');
    assert.equal(body.model,'native-key-fixture');
    calls++;
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    for(const value of [
      {choices:[{delta:{role:'assistant',content:'key-fixture-ok'},index:0,finish_reason:null}]},
      {choices:[{delta:{},index:0,finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:1}},
      '[DONE]',
    ])res.write('data: '+(typeof value==='string'?value:JSON.stringify(value))+'\n\n');
    res.end();
  });
  async function check(){
    assert.equal(ctx.pairIndependentProvider.mode,'addon');
    await new Promise((resolve,reject)=>server.listen(Number(endpoint.port),'127.0.0.1',resolve).once('error',reject));
    const directory=ctx.llm.listConfigurableProviders();
    const azure=directory.find(x=>x.provider==='azure');
    assert(azure.nativeAuth.env.includes('AZURE_OPENAI_API_KEY'),'native Azure authentication hint lost');
    const catalog=await ctx.llm.discoverModels('llm-pi-ai',{provider:'azure'});
    assert(catalog.length>0,'stock offline catalog lost');
    const events=[];for await(const chunk of ctx.llm.stream({provider:'azure',model:'native-key-fixture',messages:[{role:'user',content:[{type:'text',text:'fixture'}]}],maxTokens:32}))events.push(chunk);
    assert(events.some(x=>x.type==='text-delta'&&x.text==='key-fixture-ok'),JSON.stringify({calls,reason:events.at(-1)?.reason}));
    assert.equal(events.at(-1)?.reason?.kind,'stop');
    assert.equal(calls,1);
    return {mode:'addon-stock-coexistence',azureNativeKey:true,stockOfflineCatalog:catalog.length,requests:calls};
  }
  void check().then(result=>writeFile(process.env.PAIR_PROVIDER_FIXTURE_RECEIPT,JSON.stringify(result,null,2)+'\n',{flag:'wx'})).catch(error=>
    writeFile(process.env.PAIR_PROVIDER_FIXTURE_RECEIPT,JSON.stringify({failed:true,reason:String(error?.message??'fixture error')},null,2)+'\n',{flag:'wx'})).finally(()=>{server.closeAllConnections();server.close()});
  ctx.on('dispose',()=>{server.closeAllConnections();server.close()});
}
