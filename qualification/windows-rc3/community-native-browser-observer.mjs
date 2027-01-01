// Bind the already qualified F transport observer to G's ordinary browser
// contexts. HTTP native sends are aborted. Same-origin sent mux frames are
// observed (not intercepted before server delivery); any attempt fails G.
// Nonlocal browser traffic is blocked. Server-side provider egress is NOT
// instrumented; no global/cloud-call count is claimed.
import assert from 'node:assert/strict'
import {createNativeSendObserver} from './canonical-update-browser.mjs'

// G uses a fresh en-US context and the current native KB dictionary. Retain
// the historical v1 fixture strings; these are selectors, not product copy.
export function kbManagerLabels(canonical){
 return canonical?{current:'Current knowledge base',first:'Create your first knowledge base'}:
  {current:'当前知识库',first:'创建第一个知识库'}
}

// Playwright 1.61.1's built-in serviceWorkers:'block' invokes the Navigator
// serviceWorker getter even in the KB's intentionally opaque-origin srcdoc,
// producing an instrumentation SecurityError. On a fresh KB context, block
// normal registration before any page and leave browser-denied opaque
// origins alone. This is acceptance instrumentation, not a product sandbox
// or a security boundary. Refuse any actual observed worker creation.
export async function blockKbFixtureServiceWorkers(context){
 let started=0
 context.on('serviceworker',()=>started++)
 await context.addInitScript(()=>{
  if(globalThis.origin==='null')return
  const worker=navigator.serviceWorker
  if(worker)worker.register=async()=>{throw new DOMException('Service Worker registration blocked by qualification','NotAllowedError')}
 })
 return ()=>{assert.equal(started,0,'Unexpected service worker creation');assert.equal(context.serviceWorkers().length,0,'Unexpected active service worker')}
}
export function createCanonicalGTrafficObservation(){
 const native=createNativeSendObserver(),n={contexts:0,observedPages:0,sameOriginHttpRequests:0,sameOriginWsConnections:0,sameOriginMuxFrames:0,nativeHttpSendAttempts:0,nativeMuxSendAttempts:0,nonlocalHttpAttempts:0,nonlocalWsAttempts:0}
 return Object.freeze({
  async bindContext(ctx,origin){
   const url=new URL(origin);assert(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.origin===origin);const muxOrigin=origin.replace('http:','ws:')
   n.contexts++
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin){n.sameOriginHttpRequests++;if(native.http(u.pathname)){n.nativeHttpSendAttempts++;return r.abort()}return r.continue()}if(['data:','blob:','about:'].includes(u.protocol))return r.continue();n.nonlocalHttpAttempts++;return r.abort()})
   await ctx.routeWebSocket(u=>u.origin!==muxOrigin,ws=>{n.nonlocalWsAttempts++;ws.close()})
   let watching=false
   return page=>{assert(!watching);watching=true;n.observedPages++;page.on('websocket',ws=>{const u=new URL(ws.url());if(u.origin!==muxOrigin)return;const nativeMux=u.pathname==='/api/remote.mux';if(nativeMux)n.sameOriginWsConnections++;ws.on('framesent',event=>{try{const frame=JSON.parse(event.payload);if(nativeMux)n.sameOriginMuxFrames++;if(native.frame(frame))n.nativeMuxSendAttempts++}catch{}})})}
  },
  check(){assert.equal(native.count(),0,'Unexpected native browser model send/replay');assert.equal(n.nonlocalHttpAttempts+n.nonlocalWsAttempts,0,'Unexpected nonlocal browser traffic')},
  snapshot(){return {...n,nativeSendAttempts:native.count(),serverProviderNetworkQualified:false}}
 })
}
export function assertCanonicalGTraffic(v){
 const keys=['contexts','observedPages','sameOriginHttpRequests','sameOriginWsConnections','sameOriginMuxFrames','nativeHttpSendAttempts','nativeMuxSendAttempts','nativeSendAttempts','nonlocalHttpAttempts','nonlocalWsAttempts']
 assert.deepEqual(Object.keys(v).sort(),[...keys,'serverProviderNetworkQualified'].sort())
 for(const key of keys)assert(Number.isSafeInteger(v[key])&&v[key]>=0)
 // Four installer contexts and four actual application contexts. At least one
 // genuine same-origin `/api/remote.mux` socket and JSON mux frame must be observed.
 // Known native send names are still checked on other same-origin sockets.
 assert(v.contexts>=8&&v.observedPages===v.contexts&&v.sameOriginHttpRequests>0&&v.sameOriginWsConnections>0&&v.sameOriginMuxFrames>0,'Incomplete actual G browser transport observation')
 assert.equal(v.nativeSendAttempts,v.nativeHttpSendAttempts+v.nativeMuxSendAttempts)
 for(const key of ['nativeHttpSendAttempts','nativeMuxSendAttempts','nativeSendAttempts','nonlocalHttpAttempts','nonlocalWsAttempts'])assert.equal(v[key],0)
 assert.equal(v.serverProviderNetworkQualified,false)
}
