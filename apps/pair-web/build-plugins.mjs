// Rebuild the real PAIR browser modules with DSH's host/client ABI. No server,
// fixture profile, downloaded client bundle or legacy PAIR runtime is used here.
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, realpathSync, readdirSync, readFileSync, writeFileSync, mkdirSync, cpSync, copyFileSync, symlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, basename, isAbsolute, relative, sep, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { upstreamLock } from './upstream.mjs'
import {verifyCanonicalWorkspaceLock,verifyCanonicalNativeClientPreset} from '../../packages/host-integration/canonical-native-sources/compose.mjs'

const readJSON = p => JSON.parse(readFileSync(p, 'utf8'))
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex')
const DSH_LOCK = upstreamLock.pnpmLockSha256
// RC1 official clientBundle retains the signature; imports move to protocol.ts
// and the original inline-safe allowlist now includes util-text-secrets and
// plugin-manager/catalog. Review actual plugin bundles on this exact ABI.
const DSH_CLIENT_PRESET = '9f2e41956a302d21caa81fe11bff590f0ab9a69ca18c60c36c061114367fa481'
const modules = ['brand', 'skill-center', 'meeting-notes', 'workflow-history']
// Appearance bundles are explicit external package builds only, never installation aliases.
const appearanceModules = ['design-console', 'appearance-focus', 'design-copilot']
const extVersions = {
  brand: { parse5: '8.0.1', react: '19.3.1', 'react-dom': '19.3.1', '@types/react': '19.3.2', '@types/react-dom': '19.3.0' },
  'skill-center': { react: '19.3.1', clsx: '2.1.1', 'zod': '4.6.6', execa: '10.0.1',
    '@modelcontextprotocol/server-filesystem': '2026.8.31' },
  'meeting-notes': { react: '19.3.1', zod: '4.6.6', ws: '8.21.3', 'idb-keyval': '6.3.0' },
  'workflow-history': { react: '19.3.1', '@types/react': '19.3.2' },
  'design-console': {},
  'appearance-focus': { react: '19.3.1', '@types/react': '19.3.2' },
  'design-copilot': {},
}

// Preserve the reviewed original license and ported client bytes in the
// generated plugin. This component can only render durable historical records;
// it is not a replacement for the separately qualified workflow execution.
export function verifyWorkflowHistorySource(dir) {
  const file=join(dir,'src/client/SOURCES.lock.json')
  if(sha(file)!=='f0b5a391720401a3f92c3a157890110df4658dec52f6ef5e0c2ed303a118ad67')throw new Error('Workflow history source lock drift')
  const lock=readJSON(file)
  if(lock.commit!=='22a53e17f6b4c38096bfa655da76c46f2f9887b3'||lock.rc1!==upstreamLock.commit||Object.keys(lock.files).length!==6)
    throw new Error('Workflow history source provenance is not the reviewed RC4/RC1 pair')
  for(const [file,entry] of Object.entries(lock.files)){
    if(basename(file)!==file||!lstatSync(join(dir,'src/client',file)).isFile()||lstatSync(join(dir,'src/client',file)).isSymbolicLink()||sha(join(dir,'src/client',file))!==entry.currentSha256)
      throw new Error('Workflow history component source differs from its reviewed lock: '+file)
  }
  return lock
}
function copyTree(src, dest, skip=()=>false) {
  // The source sets below are explicit public project inputs, not working directories.
  cpSync(src, dest, { recursive: true, filter: p => {
    if (lstatSync(p).isSymbolicLink()) throw new Error('Refusing symlink in PAIR overlay source: '+p)
    return !skip(p)
  }})
}
function alias(link, from) {
  mkdirSync(dirname(link), { recursive: true })
  if (existsSync(link)) {
    if (realpathSync(link) === realpathSync(from)) return
    throw new Error('Refusing to replace an existing package '+link)
  }
  symlinkSync(process.platform === 'win32' ? realpathSync(from) : relative(dirname(link), from), link,
    process.platform === 'win32' ? 'junction' : 'dir')
}
function discoverWorkspace(src) {
  const map = new Map()
  function scan(dir, levels) {
    if (!existsSync(dir)) return
    const json = join(dir, 'package.json')
    if (existsSync(json)) {
      const {name} = readJSON(json)
      if (name?.startsWith('@deepseek-ai/')) map.set(name, dir)
    }
    if (levels) for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory() && !['.git','node_modules','lib','dist','src','tests'].includes(e.name)) scan(join(dir,e.name),levels-1)
    }
  }
  scan(join(src,'vendor'),2); scan(join(src,'packages'),2)
  return map
}
function realDependency(src, name, version) {
  // Prefer pnpm's public dependency links in their real workspace importers.
  // The fallback intentionally does not derive pnpm directory names: peer suffixes
  // and hashed path lengths can differ between Windows and macOS.
  const exact=k=>existsSync(join(k,'package.json')) && readJSON(join(k,'package.json')).version===version
  const canonical=[src,join(src,'apps/cli'),join(src,'packages/mcp/mcp-client'),
    join(src,'packages/client/ui-tool')].map(k=>join(k,'node_modules',name)).find(exact)
  if (canonical) return realpathSync(canonical)
  const store=join(src,'node_modules','.pnpm')
  const found = [...new Set(readdirSync(store,{withFileTypes:true})
    .filter(k=>k.isDirectory() && k.name!=='node_modules')
    .map(k=>join(store,k.name,'node_modules',name)).filter(exact).map(k=>realpathSync(k)))]
  if (found.length !== 1) throw new Error('Missing/ambiguous locked PAIR overlay dependency '+name+'@'+version+
    ' ('+found.length+' matches); prepare the full native DSH workspace with its frozen lock.')
  return found[0]
}
function npmCommand() {
  const bin = dirname(process.execPath)
  const paths = [process.env.npm_execpath,join(bin,'node_modules','npm','bin','npm-cli.js'),
    join(bin,'..','lib','node_modules','npm','bin','npm-cli.js')]
  const npm = paths.find(p=>p && basename(p)==='npm-cli.js' && existsSync(p))
  if (!npm) throw new Error('The pinned Node installation must include npm.')
  return npm
}
const writeJSON=(p,x)=>writeFileSync(p,JSON.stringify(x,null,2)+'\n')

// Optional outDir/expose=false permits isolated component builds without altering
// a reference workspace. The product flow uses both defaults on its owned checkout.
export function rc3BrandAssetSource(source, roster) {
  if(createHash('sha256').update(source).digest('hex')!=='68ddda4a9744c1932e84f574de93d602969cfe40e7b39e80bd2889d73939773f'||
     createHash('sha256').update(roster).digest('hex')!=='6066ff1622888c00cff64127a84f1c59924831254fb0d232a93013409cb06957')
    throw Error('RC3 brand connector ownership source drift')
  const names=JSON.parse(roster).assets.map(e=>e.file).sort()
  const hits=[...source.matchAll(/^  'connectors\/([^']+)': '[^']+',\n/gm)].map(m=>m[1]).sort()
  if(names.length!==25||JSON.stringify(hits)!==JSON.stringify(names))throw Error('RC3 brand connector roster mismatch')
  return source.replace(/^  'connectors\/[^']+': '[^']+',\n/gm,'')
}
export async function buildPlugins({root, upstream, outDir, expose=true, only, rc3HostOnly=false,canonicalSourceOnly=false}) {
  if(rc3HostOnly&&((only&&JSON.stringify(only)!=='["brand"]')||(!only&&(outDir||!expose))))throw Error('RC3 host-only build requires the default exposed stage or exactly isolated brand')
  const selected=only??(rc3HostOnly?['brand','workflow-history']:modules)
  if (!Array.isArray(selected) || !selected.length || new Set(selected).size!==selected.length || selected.some(key=>![...modules,...appearanceModules].includes(key)))
    throw new Error('Invalid native plugin build selection')
  // A component-scoped build never links into the prepared upstream installation.
  if(only && (!outDir || expose))throw new Error('Selected plugin builds require a fresh external outDir and expose:false')
  root=resolve(root); upstream=resolve(upstream)
  if(canonicalSourceOnly){
    await verifyCanonicalWorkspaceLock({upstream})
    const preset=await verifyCanonicalNativeClientPreset({upstream})
    if(preset.originalSha256!==DSH_CLIENT_PRESET)throw new Error('Incorrect original native client ABI.')
  }else if (sha(join(upstream,'pnpm-lock.yaml')) !== DSH_LOCK ||
      sha(join(upstream,'packages/client/tsdown.client.ts')) !== DSH_CLIENT_PRESET)
    throw new Error('Incorrect native upstream lock/client ABI for PAIR Web 0.3.')
  const r=join(root,'plugins')
  if (selected.includes('workflow-history')) verifyWorkflowHistorySource(join(r,'workflow-history'))
  const dest=outDir ? resolve(outDir) : join(upstream,'.pair-plugins')
  if (only) {
    const inside=relative(upstream,dest)
    if (inside==='' || (!isAbsolute(inside) && inside!=='..' && !inside.startsWith('..'+sep)))
      throw new Error('Selected plugin builds cannot write inside the prepared upstream')
  }
  const tsdown=join(upstream,'node_modules','tsdown','dist','run.mjs')
  if (!existsSync(tsdown)) throw new Error('Prepare the upstream locked build dependencies before building PAIR plugins.')
  mkdirSync(dest) // Never erase an existing/partially built workspace.
  const dep=join(dest,'build-deps')
  if (selected.includes('meeting-notes')) {
    copyTree(join(r,'dependencies'),dep)
    execFileSync(process.execPath,[npmCommand(),'ci','--ignore-scripts','--no-audit','--no-fund'],{
      cwd:dep,stdio:'inherit',env: {...process.env, NPM_CONFIG_UPDATE_NOTIFIER:'false'}
    })
  }
  const index=discoverWorkspace(upstream)
  const conf=join(dest,'tsdown.pair.mts')
  writeFileSync(conf,'import { clientBundle } from '+JSON.stringify(pathToFileURL(join(upstream,'packages/client/tsdown.client.ts')).href)+';\n'+
    'import { resolve } from "node:path";\n'+
    'const x = process.env.PAIR_OVERLAY_BUILD_DIR; const u = process.env.PAIR_OVERLAY_BUILD_UPSTREAM; const hostEntry = process.env.PAIR_OVERLAY_BUILD_HOST_ENTRY || resolve(x,"src/index.ts");\n'+
    'export default () => { const [h,c]=clientBundle(x,["src/index.ts"])({env:{}}); return ['+
    '{...h,cwd:x,entry:[hostEntry],target:"node24.22.3",tsconfig:resolve(u,"tsconfig.base.json")},'+
    '{...c,cwd:x,tsconfig:resolve(u,"tsconfig.base.client.json")}] };\n')
  const byName={}
  for (const key of selected) {
    const out=join(dest,key)
    // Complete tracked native plugin sources, including assets and the reviewed Fetch adapter.
    const brandWithoutConnectors=rc3HostOnly&&key==='brand'
    const original=join(r,key)
    copyTree(original,out,brandWithoutConnectors?p=>p===join(original,'assets','connectors'):undefined)
    if(brandWithoutConnectors){
      const source=join(original,'src','assets.ts'),roster=join(original,'assets','connectors','sources.json')
      writeFileSync(join(out,'src','assets.ts'),rc3BrandAssetSource(readFileSync(source,'utf8'),readFileSync(roster,'utf8')))
    }
    const manifest=readJSON(join(out,'package.json')), id=manifest.name
    if(brandWithoutConnectors){if(manifest.version!=='0.2.1-alpha.6')throw Error('RC3 brand source version drift');manifest.version='0.2.1-alpha.7'}
    if (id!=='@pair/'+key) throw new Error('Unexpected native PAIR component '+id)
    if(key==='meeting-notes') manifest.version=upstreamLock.packageVersion+'-pair.1'
    manifest.private=true
    delete manifest.publishConfig
    writeJSON(join(out,'package.json'),manifest)
    const owned=join(out,'node_modules')
    for (const name of new Set([...Object.keys(manifest.dependencies??{}),...Object.keys(manifest.peerDependencies??{}),
      ...Object.keys(manifest.devDependencies??{})])) if (index.has(name)) alias(join(owned,name),index.get(name))
    for (const [name,version] of Object.entries(extVersions[key])) {
      const target=name==='idb-keyval' ? join(dep,'node_modules',name) : realDependency(upstream,name,version)
      alias(join(owned,name),target)
    }
    // The native Cordis FiberState is a TypeScript const enum, not a runtime
    // package export. The two current native owner implementations use it.
    // Typecheck and emit host code before bundling instead of allowing the
    // raw TS transpiler to emit an invalid runtime import.
    let hostEntry
    if(['meeting-notes','skill-center'].includes(key)){
      const cfg=join(out,'tsconfig.native-host.json'),types=join(upstream,'node_modules/@types')
      const paths=key==='meeting-notes'?{ws:[join(types,'ws/index.d.ts')]}:{}
      writeJSON(cfg,{extends:join(upstream,'tsconfig.base.json'),compilerOptions:{paths,composite:false,incremental:false,declaration:false,declarationMap:false,sourceMap:false,rootDir:'src',outDir:'native-host-js',typeRoots:[types],noEmitOnError:true},include:['src/index.ts']})
      const tsc=join(upstream,'node_modules/typescript/bin/tsc')
      execFileSync(process.execPath,[tsc,'-p',cfg],{cwd:out,stdio:'inherit'})
      hostEntry=join(out,'native-host-js/index.js')
      if(!existsSync(hostEntry))throw Error('Missing checked native host output '+id)
    }
    execFileSync(process.execPath,[tsdown,'--config',conf],{cwd:out,stdio:'inherit',
      env:{...process.env,PAIR_OVERLAY_BUILD_DIR:out,PAIR_OVERLAY_BUILD_UPSTREAM:upstream,...(hostEntry?{PAIR_OVERLAY_BUILD_HOST_ENTRY:hostEntry}:{})}})
    const client=readFileSync(join(out,'lib','client.js'),'utf8')
    if (!client.includes('window.__ModuleLoader__.load(') || !client.includes(id))
      throw new Error('Wrong native browser ABI for '+id)
    if (appearanceModules.includes(key)) {
      // Declaration-only emission from the exact current source. This is not
      // a replacement for the independently checked native client tests.
      const cfg=join(out,'tsconfig.appearance-types.json')
      writeJSON(cfg,{extends:join(upstream,'tsconfig.base.json'),compilerOptions:{
        composite:false,incremental:false,rootDir:'src',outDir:'lib/types',typeRoots:[join(upstream,'node_modules/@types')],noCheck:true,noEmit:false,declaration:true,emitDeclarationOnly:true,declarationMap:false,sourceMap:false
      },include:['src/**/*.ts']})
      execFileSync(process.execPath,[join(upstream,'node_modules/typescript/bin/tsc'),'-p',cfg],{cwd:out,stdio:'inherit'})
      for(const file of ['lib/types/index.d.ts','lib/types/client/index.d.ts','cordis.patch.yml'])
        if(!existsSync(join(out,file)))throw Error('Missing standard appearance bundle entry '+id+': '+file)
      // CSS is embedded into the native client factory, not shipped as a
      // separate module. Remove only that exact side-effect declaration.
      const declaration=join(out,'lib/types/client/index.d.ts')
      const raw=readFileSync(declaration,'utf8')
      const cssImport=/^import ['"]\.\/[A-Za-z0-9-]+\.css['"];\r?\n/gm
      if([...raw.matchAll(cssImport)].length!==1)throw Error('Unexpected appearance declaration CSS import '+id)
      writeFileSync(declaration,raw.replace(cssImport,''))
      // Native factory maps are local build evidence, not distributable files.
      if(!manifest.files.includes('cordis.patch.yml')||manifest.files.some(file=>file.endsWith('.map')))
        throw Error('Invalid appearance package files '+id)
    } else {
      // Existing plugin exports remain unchanged; Cordis owns these entries.
      manifest.exports={'.':'./lib/index.js','./client':'./lib/client.js','./package.json':'./package.json'}
    }
    writeJSON(join(out,'package.json'),manifest)
    if (!existsSync(join(out,'lib','index.js'))) throw new Error('Missing Cordis host entry for '+id)
    byName[id]=out
  }
  if (expose) for(const [id,p] of Object.entries(byName)) {
    alias(join(upstream,'node_modules',id),p)
    alias(join(upstream,'apps','cli','node_modules',id),p)
  }
  return {byName,contentRoot:join(dest,'skill-center','content')}
}

// The isolated update panel uses the identical stock native browser compiler.
// Its host source is separately sealed as an original ESM module, so only
// compile the native client face; do not generate a second host implementation.
export async function buildCanonicalUpdatePanelClient({root,upstream,outDir}){
 await verifyCanonicalWorkspaceLock({upstream})
 const preset=await verifyCanonicalNativeClientPreset({upstream})
 if(preset.originalSha256!==DSH_CLIENT_PRESET)throw Error('Incorrect original native client ABI')
 const source=join(root,'distribution/enterprise-update/native-panel'),out=resolve(outDir)
 if(!isAbsolute(outDir)||existsSync(out))throw Error('Fresh native qualification panel build required')
 const r=relative(upstream,out);if(r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)))throw Error('Qualification panel build must be outside upstream')
 copyTree(source,out)
 const manifest=readJSON(join(out,'package.json'))
 if(manifest.name!=='@pair/enterprise-update-qualification'||manifest.private!==true)throw Error('Unexpected qualification panel identity')
 const index=discoverWorkspace(upstream),owned=join(out,'node_modules')
 for(const [name,version] of Object.entries(manifest.peerDependencies)){
   const target=index.get(name)??realDependency(upstream,name,version)
   if(readJSON(join(target,'package.json')).version!==version)throw Error('Qualification panel dependency drift')
   alias(join(owned,name),target)
 }
 const conf=join(out,'tsdown.pair.mts')
 writeFileSync(conf,'import { clientBundle } from '+JSON.stringify(pathToFileURL(join(upstream,'packages/client/tsdown.client.ts')).href)+';\n'+
   'import { resolve } from "node:path";\n'+
   'const x='+JSON.stringify(out)+'; const u='+JSON.stringify(upstream)+';\n'+
   'export default () => { const c=clientBundle(x,["index.mjs"],{cssModuleNamespaces:{"src/client/panel.module.css":"pUpdat"}})({env:{}}).at(-1); return {...c,cwd:x,tsconfig:resolve(u,"tsconfig.base.client.json")} };\n')
 const tsdown=join(upstream,'node_modules','tsdown','dist','run.mjs')
 execFileSync(process.execPath,[tsdown,'--config',conf],{cwd:out,stdio:'inherit'})
 const client=join(out,'lib/client.js'),text=readFileSync(client,'utf8')
 if(!text.includes('window.__ModuleLoader__.load(')||!text.includes(manifest.name))throw Error('Wrong native qualification browser ABI')
 return Object.freeze({packageSha256:sha(join(out,'package.json')),hostSha256:sha(join(out,'index.mjs')),clientSha256:sha(client)})
}
