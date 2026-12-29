// Stage only the exact graph that the already frozen build resolves (all roots
// specified by the caller). Never copy a complete pnpm store or download or run
// dependency install scripts. Validate all edges again against the finished tree.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
const manifest=at=>JSON.parse(readFileSync(join(at,'package.json')))
const requireAt=at=>createRequire(join(at,'package.json'))
const allowed=/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/
const isHost=n=>n.startsWith('@deepseek-ai/')||['react','react-dom','electron','typescript'].includes(n)
function locate(dir,n){assert(allowed.test(n)&&!n.startsWith('.')&&!n.includes('..'));for(const p of requireAt(dir).resolve.paths(n)||[]){const d=join(p,n);if(existsSync(join(d,'package.json')))return realpathSync(d)}}
export function stageClosure(compiled,physicalStore,out,roots){
  const nodes=new Map(),first=new Map(),vendored=new Map()
  function graph(dir,name){
    assert(dir&&dir.startsWith(physicalStore+sep),'Not in pinned pnpm store: '+name)
    if(nodes.has(dir))return nodes.get(dir)
    const p=manifest(dir);assert.equal(p.name,name);assert(!isHost(name),'Do not bundle host/framework '+name)
    const node={dir,p,edges:new Map()};nodes.set(dir,node);if(!first.has(name))first.set(name,node)
    assert(nodes.size<250,'Unexpected dependency graph size')
    const optional={...p.optionalDependencies,...p.peerDependenciesMeta}
    for(const n of [...new Set([...Object.keys(p.dependencies||{}),...Object.keys(p.optionalDependencies||{}),...Object.keys(p.peerDependencies||{})])].sort()){
      const rel=locate(dir,n)
      if(!rel){assert(n in (p.optionalDependencies||{})||optional[n]?.optional===true,'Missing required '+n+' for '+name);continue}
      node.edges.set(n,graph(rel,n))
    }
    return node
  }
  for(const [name,version] of Object.entries(roots)){const node=graph(locate(compiled,name),name);assert.equal(node.p.version,version)}
  // Two deep packages in this lock have conflicting versions. Hoist one; lay
  // out the other where an importer truly needs it. No symlinks in the .tgz.
  function put(node,dest){
    if(vendored.has(dest)){assert.equal(vendored.get(dest),node);return}
    assert(dest.startsWith(out+sep)&&vendored.size<500);vendored.set(dest,node);mkdirSync(dirname(dest),{recursive:true})
    cpSync(node.dir,dest,{recursive:true,errorOnExist:true,force:false,filter:(f)=>f===node.dir||!['node_modules','.git','.bin'].includes(basename(f))})
  }
  for(const [name,node] of first)put(node,join(out,'node_modules',name))
  for(const [dest,node] of vendored){
    for(const [name,want] of node.edges){
      const actual=locate(dest,name);if(actual&&vendored.get(actual)===want)continue
      put(want,join(dest,'node_modules',name))
    }
  }
  for(const [dest,node] of vendored)for(const [name,want] of node.edges)assert.equal(vendored.get(locate(dest,name)),want,'Incorrect staged edge '+node.p.name+' -> '+name)
  return [...nodes.values()].map(({p})=>({name:p.name,version:p.version,license:p.license||null})).sort((a,b)=>a.name.localeCompare(b.name,'en')||a.version.localeCompare(b.version,'en'))
}
