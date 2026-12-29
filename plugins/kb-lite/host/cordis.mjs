import { Fault } from './bridge.mjs'
export const name='pair-knowledge-compiler'
export const inject=['webServer']
const roots=new WeakMap()
// Trusted bootstrap supplies authenticated peer -> (principal, project, session), never the browser.
export function provideKcOwner(ctx,owner){if(ctx.get('pairKcOwned',false)!==undefined||!owner)throw Error('KC_OWNER_ALREADY_PROVIDED');const token=Object.freeze(Object.create(null));roots.set(token,owner);return ctx.provide('pairKcOwned',token)}
const prefix='/api/pair-kc/'
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}
const send=(res,status,data)=>{res.writeHead(status,headers);res.end(JSON.stringify(data))}
async function body(req){let n=0,b=[];for await(const chunk of req){n+=chunk.length;if(n>32768)throw new Fault('REQUEST_TOO_LARGE');b.push(chunk)}try{return JSON.parse(Buffer.concat(b).toString('utf8')||'{}')}catch{throw new Fault('INVALID_REQUEST')}}
export function createRoute(owner,getOrigin){return {kind:'prefix',path:prefix.slice(0,-1),auth:'required',handler:async(req,res,peer)=>{
  try{if(!peer)return send(res,403,{error:'SCOPE_REQUIRED'})
    const origin=String(getOrigin()), expected=new URL(origin);if(req.headers.host!==expected.host||peer.signal?.aborted)return send(res,403,{error:'ORIGIN_OR_SCOPE_DENIED'});const u=new URL(req.url,origin), op=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):''
    if(req.method==='GET' && op==='catalog')return send(res,200,{items:await owner.list(peer)})
    if(req.method!=='POST')return send(res,405,{error:'METHOD_NOT_ALLOWED'})
    if(req.headers.origin!==origin || req.headers['x-pair-kc']!=='1' || !(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))return send(res,403,{error:'ORIGIN_OR_FORMAT_DENIED'})
    const input=await body(req)
    if(op==='select')return send(res,200,await owner.select(peer,input.vaultId))
    if(op==='revoke')return send(res,200,await owner.revoke(peer))
    if(op==='rpc')return send(res,200,{rpc:await owner.request(peer,input.rpc)})
    if(op==='graph')return send(res,200,await owner.graph(peer))
    return send(res,404,{error:'NOT_FOUND'})
  }catch(e){return send(res, e instanceof Fault ? (['NOT_AUTHORIZED','SCOPE_REQUIRED','SCOPE_REVOKED','VAULT_NOT_SELECTED','READ_SCOPE_ONLY','NOTE_OUTSIDE_SCOPE','VAULT_CHANGED'].includes(e.code)?403:e.code==='KC_BUSY'?429:422):500,{error:e instanceof Fault?e.code:'KC_REQUEST_FAILED'})}
}}}
export function apply(ctx){
  const owner=roots.get(ctx.get('pairKcOwned',false))
  if(!owner)throw Error('KC_OWNER_REQUIRED')
  ctx.effect(()=>ctx.webServer.register(createRoute(owner,()=>ctx.webServer.getOrigin())),'pair-kc: authorized project Wiki')
  ctx.effect(()=>()=>owner.close(),'pair-kc: stop readers on unload')
}
