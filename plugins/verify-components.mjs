// Offline component smoke; this does NOT launch a service or accept a shipping platform.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,existsSync,realpathSync} from 'node:fs'
import {isAbsolute,join,resolve,relative,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {runInNewContext} from 'node:vm'
import {artwork} from './brand/scripts/render-signature.mjs'

if (process.argv.length!==3) throw new Error('Usage: node verify-components.mjs <built native .pair-plugins directory>')
const dir=realpathSync(process.argv[2]), read=p=>readFileSync(p,'utf8'), json=p=>JSON.parse(read(p))
let brandHost
for(const key of ['brand','skill-center','meeting-notes']) {
  const pkg=join(dir,key), id='@pair/'+key
  assert.equal(json(join(pkg,'package.json')).name,id)
  const code=read(join(pkg,'lib/client.js'))
  // Evaluate only the generated registration, not its deferred client factory.
  // This verifies the actual registration key, rather than a substring that
  // could be present in unrelated CSS/diagnostics. No browser or service.
  const registrations=[]
  runInNewContext(code,{window:{__ModuleLoader__:{load:registration=>registrations.push(registration)}}}, {timeout:2000})
  assert.deepEqual(registrations.map(x=>x.id),[id],'wrong browser ABI: '+id)
  assert.equal(typeof registrations[0].factory,'function')
  const host=await import(pathToFileURL(join(pkg,'lib/index.js')))
  assert(key==='brand' ? typeof host.apply==='function' : typeof host.default==='function', 'unloadable Cordis host: '+id)
  if(key==='brand') brandHost=host
}
// Capture the real compiled brand's opted-in HTTP handler and boot transform.
// No server, browser profile, or external request is needed for this check.
let route,transform,promptSection
const context={
  inject(names,apply){ assert(['webServer','systemPrompt'].includes(names[0]) && names.length===1); apply(context) },
  systemPrompt:{ section(contribution){ promptSection=contribution; return ()=>{} } },
  effect(apply){ apply() },
  webServer:{
    register(config){ route=config; return ()=>{} },
    tapIndex(apply){ transform=apply; return ()=>{} },
  },
}
brandHost.apply(context)
assert.equal(promptSection.name,'pair:product-identity')
assert.match(promptSection.text,/PAIR.*DeepSeek Harness \(DSH\) and Cordis/u)
assert.equal(route.auth,'anonymous')
function get(path,method='GET') {
  const reply={}
  const response={
    writeHead(status,headers){ Object.assign(reply,{status,headers}) },
    end(body){ reply.body=body },
  }
  route.handler({url:path,method,headers:{}},response)
  return reply
}
const html=transform('<!doctype html><html><head><title>Stock</title>'
  +'<link rel="icon" type="image/svg+xml" href="/stock-dark.svg" media="(prefers-color-scheme: dark)">'
  +'<link rel="shortcut icon" type="image/svg+xml" href="/stock-light.svg">'
  +'<link rel="apple-touch-icon-precomposed" href="/stock-touch.png">'
  +'<link rel="mask-icon" href="/stock-mask.svg">'
  +'<link rel="manifest" href="/stock.webmanifest"></head><body><div id="root"></div></body></html>')
assert.deepEqual([...html.matchAll(/<link\s+rel="(?:shortcut\s+)?icon"[^>]*>/gu)].map(match=>match[0]),[
  '<link rel="icon" type="image/png" sizes="32x32" href="/pair/tab-light.png" data-dsh-boot-brand-favicon="@deepseek-ai/dsh-pair-brand">',
  '<link rel="icon" type="image/png" sizes="32x32" href="/pair/tab-dark.png" media="(prefers-color-scheme: dark)" data-dsh-boot-brand-favicon="@deepseek-ai/dsh-pair-brand">',
])
assert.doesNotMatch(html,/href="\/stock|type="image\/svg\+xml"/u)
assert.match(html,/<link rel="manifest" href="\/pair\/manifest\.webmanifest">/u)
assert.match(html,/<link rel="apple-touch-icon" href="\/pair\/app-192\.png">/u)
assert(html.includes('<link rel="stylesheet" href="/pair/boot.css">'))
const boot=get('/pair/boot.css')
assert.equal(boot.headers['content-type'],'text/css')
for (const tone of ['light','dark']) {
  const filename=`signature-${tone}.svg`
  assert(html.includes(`data-dsh-boot-logo-${tone}="/pair/${filename}"`))
  assert(boot.body.toString().includes(filename))
  const res=get('/pair/'+filename)
  assert.equal(res.headers['content-type'],'image/svg+xml')
  assert.equal(res.body.toString(),artwork('signature',tone,'master',160))
}
assert.equal(get('/pair/favicon.svg').status,404,'the retired SVG must not be served')
assert.equal(get('/pair/favicon.svg','HEAD').status,404)
const manifestResponse=get('/pair/manifest.webmanifest')
assert.equal(manifestResponse.status,200)
const {name,description,icons}=JSON.parse(manifestResponse.body)
assert.equal(name,'PAIR · Agent Workspace')
assert.equal(description,'PAIR is a local agent workspace for engineering and everyday office work.')
assert(html.includes(`<title>${name}</title>`))
assert.deepEqual(icons.map(({src,sizes,type})=>[src,sizes,type]).sort(),[
  ['/pair/app-192.png','192x192','image/png'],
  ['/pair/app-48.png','48x48','image/png'],
  ['/pair/app-512.png','512x512','image/png'],
])
for(const {src,sizes,type} of [...icons,...['light','dark'].map(tone=>({src:`/pair/tab-${tone}.png`,sizes:'32x32',type:'image/png'}))]) {
  const response=get(src)
  assert.equal(response.status,200,src)
  assert.equal(response.headers['content-type'],type,src)
  assert.equal(response.body.toString('hex',0,8),'89504e470d0a1a0a')
  assert.equal(response.body.readUInt32BE(16)+'x'+response.body.readUInt32BE(20),sizes,src)
  assert.equal(get(src,'HEAD').status,200,src)
  assert.equal(get(src,'POST').status,405,src)
}
// The original pinned PNGs remain available to existing desktop carriers.
assert.equal(createHash('sha256').update(get('/pair/favicon-32.png').body).digest('hex'),
  'd39dd0be98be603c3374a40cd6280e0f089a7df2ebfbcc9ad3ee30ab979da287','preserve the approved 32px legacy artwork')
assert.equal(createHash('sha256').update(get('/pair/favicon-512.png').body).digest('hex'),
  '314c3e4ac2444269e45af1dc08ae4baf1442e8dd0e3e6a81cbbdb340e67716b8','keep the chosen 512px artwork unchanged')
for(const tone of ['light','dark']){
 const icon=get('/pair/seal-micro-'+tone+'.svg')
 assert.equal(icon.headers['content-type'],'image/svg+xml')
 assert.equal(icon.body.toString(),artwork('symbol',tone,'micro',20))
 assert.equal(get('/pair/seal-micro-'+tone+'.svg','POST').status,405)
}
assert.equal(get('/pair/profile').status,404,'brand routing must stay an explicit roster')
const catalog=join(dir,'skill-center/content'), {items}=json(join(catalog,'catalog.json'))
assert.equal(items.length,32)
for (const {id,install} of items) {
  const target=realpathSync(resolve(catalog,install.path)), rel=relative(catalog,target)
  assert(rel && !isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+sep), 'catalog path escapes: '+id)
}
const connectors=join(dir,'brand/assets/connectors'), {assets}=json(join(connectors,'sources.json'))
assert.equal(assets.length,25)
for(const {file,sha256} of assets)
  assert.equal(createHash('sha256').update(readFileSync(join(connectors,file))).digest('hex'),sha256,file)
assert(read(join(dir,'meeting-notes/lib/client.js')).includes('data-pair-meeting-ready'),'reading-first view missing')
assert(read(join(dir,'meeting-notes/lib/index.js')).includes('决定与结论'),'native minutes prompt missing')
assert(read(join(dir,'skill-center/lib/client.js')).includes('按来源筛选'),'native marketplace search missing')
console.log('PAIR native components: 3 Cordis hosts + 3 browser modules; 32 catalog paths; 25 artwork hashes; manifest and favicon HTTP assets. OK.')
