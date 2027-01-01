// A build diagnostic, not a grant to redistribute. Operates only on the exact
// sealed candidate and the separately verified embedded archive rosters.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,realpathSync,lstatSync,writeFileSync} from 'node:fs'
import {resolve,join,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
const sha=b=>createHash('sha256').update(b).digest('hex')
import {standardSeedOrder,modelsSeedOrder} from '../../apps/pair-web/standard-profile-seeds.mjs'
import {canonicalStandardProfileInventory} from '../../apps/pair-web/canonical-product-cohort.mjs'
const prohibitedName=n=>/^(?:@anthropic-ai\/(?:claude-agent-sdk|claude-code)(?:-|$)|@openai\/codex(?:-|$)|@deepseek-ai\/dsh-subagent-(?:claude-code|codex)$)/i.test(n)
const prohibitedPath=p=>/(?:^|\/)(?:@anthropic-ai[+/](?:claude-agent-sdk|claude-code)(?:@|-|\/|$)|@openai[+/]codex(?:@|-|\/|$)|@deepseek-ai[+/]dsh-subagent-(?:claude-code|codex)(?:@|\/|$)|(?:claude|codex)(?:\.exe|\.cmd|\.bat|\.app)?$)/i.test(p)
const pathOK=p=>typeof p==='string'&&!p.includes('\\')&&!p.startsWith('/')&&p.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!/[\x00-\x1f:]/u.test(x))
export function inspectDistribution({components,files,rosters,commit,profileSchema=1}){
 assert(/^[0-9a-f]{40}$/.test(commit));assert(Array.isArray(components)&&components.length>0);assert(Array.isArray(files)&&files.length>0)
 const declarations=[],others=[],physicalPaths=new Set(files)
 for(const c of components){
  const name=c.group?c.group+'/'+c.name:c.name;assert(typeof name==='string'&&name&&typeof c.version==='string');assert(!prohibitedName(name),'Disallowed platform/SDK package in candidate')
  const licenses=(c.licenses??[]).map(x=>x.license?.id??x.license?.name??x.expression)
  const noticeProp=(c.properties??[]).find(x=>x.name==='pair:license.notice.paths'),notices=noticeProp?JSON.parse(noticeProp.value):[]
  assert(Array.isArray(notices)&&notices.every(p=>pathOK(p)&&physicalPaths.has(p)),'Notice outside candidate manifest')
  if(/^@deepseek-ai\/libreoffice-kit(?:-|$)/.test(name)){
   assert(licenses.includes('MPL-2.0'),'Office component no longer declares the reviewed MPL terms')
   assert(notices.length>0,'MPL license/notice missing from physical Office component')
   declarations.push({name,version:c.version,notices})
  }
  if(!licenses.length||licenses.some(l=>typeof l!=='string'||/(?:UNKNOWN|UNLICENSED|SEE LICENSE|NON[- ]COMMERCIAL|PROPRIETARY)/i.test(l)))others.push({name,version:c.version})
 }
 assert(declarations.some(x=>x.name==='@deepseek-ai/libreoffice-kit'),'OfficeKit missing; do not cut features to pass qualification')
 assert([1,2].includes(profileSchema));assert.deepEqual(rosters.map(x=>x.name),profileSchema===2?modelsSeedOrder:standardSeedOrder)
 const queues=[files,...rosters.map(x=>x.files)];let checked=0
 for(const paths of queues){assert(Array.isArray(paths)&&paths.length);for(const path of paths){assert(pathOK(path),'Invalid manifest path');assert(!prohibitedPath(path),'Disallowed platform/SDK payload appeared in candidate file roster');checked++}}
 return {schema:'pair-community-binary-inventory/v'+profileSchema,commit,componentCount:components.length,fileAndNestedMemberCount:checked,embeddedStandardBundles:rosters.length,officeSourceUpstream:'https://github.com/deepseek-ai/dsh-libreoffice-kit',officeMplComponents:declarations,unresolvedPackageTerms:others,releaseQualified:false,redistributionAuthorized:false,
   pending:['Verify corresponding source commits, modifications, notices and access for every shipped Office engine.','Resolve missing/uncertain terms and inspect embedded or renamed binaries, fonts, data and other non-package content against the actual candidate before distribution.','Verify Windows installation and product-specific data/release identity. Buy-in from the upstream owner to different distribution terms is not a downstream grant.']}
}
export function inventoryFromStage(dir){
 const root=realpathSync(dir);assert.equal(root,resolve(dir))
 const load=(p,expected)=>{assert(pathOK(p));const f=join(root,...p.split('/')),rel=relative(root,f);assert(rel&&!isAbsolute(rel)&&!rel.startsWith('..')&&lstatSync(f).isFile()&&realpathSync(f)===f);const b=readFileSync(f);if(expected)assert.equal(sha(b),expected,'Candidate indexed member digest differs');return JSON.parse(b)}
 const m=load('pair-runtime-prototype.json'),files=Object.keys(m.files),key='release-info/runtime-sbom.json'
 assert.equal(m.releaseQualified,false);assert(m.files[key]);const sbom=load(key,m.files[key].sha256)
 const profileSchema=m.profileStandardBundles.schema;assert([1,2].includes(profileSchema));if(profileSchema===2){assert.equal(m.platformScope,'win32-x64-canonical-standard-profile-candidate');canonicalStandardProfileInventory(m.profileStandardBundles,'win32-x64')}
 const rosters=m.profileStandardBundles.packages.map(p=>{assert(m.files[p.memberRoster]);assert.equal(p.memberRosterSha256,m.files[p.memberRoster].sha256);const r=load(p.memberRoster,p.memberRosterSha256);const files=Object.keys(r.files);assert.equal(files.length,p.memberCount);assert.equal(r.memberCount,p.memberCount);return {name:p.name,files}})
 return inspectDistribution({components:sbom.components,files,rosters,commit:m.pair,profileSchema})
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const [stage,out,extra]=process.argv.slice(2);assert(stage&&out&&!extra);const r=inventoryFromStage(stage);writeFileSync(out,JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log('Community binary inventory only:',r.componentCount,'components and',r.embeddedStandardBundles,'bundles. No publication or distribution grant.')}
