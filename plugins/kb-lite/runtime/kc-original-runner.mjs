// Host-only adapter for original, pinned KC. This module is not an HTTP handler, shell, or ACL.
// The caller must own a current task grant and an exclusive private copy/projection of its vault.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { chmod, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep, posix, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pythonSystemEnvironment } from '../core/common.mjs';

const DEFAULT_KC = fileURLToPath(new URL('../vendor/knowledge-compiler/', import.meta.url));
const DISPATCH = fileURLToPath(new URL('./kc-original-dispatch.py', import.meta.url));
const HASH = b => createHash('sha256').update(b).digest('hex');
const C = (code, message) => Object.assign(new Error(message), { code });

// Fixed upstream Git metadata (including original modes), not Windows execution
// authorization. Same receipt as the native stage verifier; no user-supplied
// location, mode map, shell command, credential or Git executable is necessary.
const SOURCE = Object.freeze({
  kind: 'git-tree-and-physical-bytes/v1',
  upstreamCommit: 'd79386923d6ada7de9c1deb3a5ae93e5a688bd59',
  upstreamTree: '97027392376cfc639fc09b6a0ef3d6e7b0e77d05',
  sourceLockSha256: 'ea3dcc0314a4ac96717b54008452b72d5dd78b394b9fa6656f5aa82cb006875a',
  rosterSha256: '80478ba7fe165d85a38f4a08d463049f1bd3e9da5e673f13a38c82b369cf5910',
  fileCount: 165
});
const lockBytes = await readFile(new URL('./kc-original-source-lock.json', import.meta.url));
if(HASH(lockBytes)!==SOURCE.sourceLockSha256)throw C('KC_SOURCE_MISMATCH','Pinned original KC source lock differs.');
const LOCK = JSON.parse(lockBytes.toString('utf8'));
const bad = m => { throw C('KC_INVALID_OPERATION', m); };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const obj = x => x && typeof x === 'object' && !Array.isArray(x) && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const input = (o, allowed) => {
  if (!obj(o) || Object.keys(o).some(k => !allowed.includes(k))) bad('Unsupported parameters for the selected KC operation.');
};
const str = (s, label) => { if (typeof s !== 'string' || !s.trim() || s.includes('\0')) bad('Invalid '+label+'.'); return s; };
const flag = (o, k) => { if (own(o,k) && typeof o[k] !== 'boolean') bad('Invalid '+k+'.');return o[k]===true; };
const num = (n, label, min=1) => { if (!Number.isSafeInteger(n) || n<min) bad('Invalid '+label+'.');return n; };
const within = (root, path) => {const d=relative(root,path);return !d || (!isAbsolute(d) && d!=='..' && !d.startsWith('..'+sep));};
const stageRef = x => {str(x,'vault-relative reference');if (/^[A-Za-z]:|^\/|\\|[\u0000-\u001f]/.test(x) || x.split('/').some(v=>!v || v==='.' || v==='..' || v==='.git')) bad('Reference must be a canonical path in the authorized stage.');return x;};
const ref = (stage, x) => join(stage,stageRef(x));
const need = (g,k) => {if(g?.[k]!==true) throw C('KC_GRANT_REQUIRED', 'This operation needs a current '+k+' grant.');};
const pending = reason => {throw C('KC_EXPLICIT_OPT_IN_REQUIRED',reason);};
const shared = (ctx,g) => {need(g,'shared');if (!ctx.shared) bad('An authorized local shared snapshot is required.');return ctx.shared;};
const help = (t, spec) => ({command:t,module:spec.split(':')[0]});
const skipGenerated = name => name==='__pycache__' || name==='.DS_Store';
async function directory(path, label) {
  str(path,label);if(!isAbsolute(path)) bad(label+' must be an absolute host-issued directory.');
  const actual=await realpath(path);
  if(!((await lstat(path)).isDirectory() && (await stat(actual)).isDirectory())) bad('Invalid '+label+'.');
  return actual;
}
// Verification never trusts the vault, sys.path, a plugin id, or a caller-supplied parser manifest.
export async function inspectOriginalKc({kcRoot=DEFAULT_KC,signal}={}) {
  signal?.throwIfAborted();const root=await directory(kcRoot,'KC root'),found=new Map();
  async function walk(rel='') {
    const list=await readdir(join(root,rel),{withFileTypes:true});
    for(const item of list) {
      signal?.throwIfAborted();const id=rel?rel+'/'+item.name:item.name;
      if(skipGenerated(item.name)){if(item.isSymbolicLink())throw C('KC_SOURCE_MISMATCH','Unexpected source link.');continue;}
      if(item.isDirectory()){await walk(id);continue;}
      const expected=LOCK.files[id],p=join(root,id);
      if(!expected || expected.type!=='file' || !item.isFile())throw C('KC_SOURCE_MISMATCH','Unexpected entry in pinned KC source: '+id);
      const st=await lstat(p);
      if(!st.isFile()||st.isSymbolicLink()||st.size!==expected.bytes)throw C('KC_SOURCE_MISMATCH','Pinned KC source differs: '+id);
      // POSIX permission bits are physically meaningful only on POSIX. Every
      // OS checks the actual bytes AND the immutable upstream Git-mode roster.
      if(process.platform!=='win32'&&Boolean(st.mode&0o111)!==(expected.mode==='100755'))throw C('KC_SOURCE_MISMATCH','Pinned KC executable mode differs: '+id);
      const bytes=await readFile(p),digest=HASH(bytes);
      if(bytes.length!==expected.bytes||digest!==expected.sha256)throw C('KC_SOURCE_MISMATCH','Pinned KC source differs: '+id);
      found.set(id,[id,bytes.length,digest,expected.mode]);
    }
  }
  await walk();
  const rows=[...found.keys()].sort().map(name=>found.get(name));
  if(LOCK.commit!==SOURCE.upstreamCommit||found.size!==SOURCE.fileCount||HASH(JSON.stringify(rows))!==SOURCE.rosterSha256)
    throw C('KC_SOURCE_MISMATCH','Incomplete or mismatched pinned KC source tree.');
  const toml=await readFile(join(root,'pyproject.toml'),'utf8'),section=toml.match(/^\[project\.scripts\]\s*\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m)?.[1]??'';
  const entrypoints=Array.from(section.matchAll(/^([a-z0-9-]+)\s*=\s*"(scripts\.[a-z_]+:main)"/gm),m=>help(m[1],m[2]));
  const skills=Object.keys(LOCK.files).filter(n=>/^skills\/[^/]+\/SKILL\.md$/.test(n)).map(path=>({id:path.split('/')[1],path,sha256:LOCK.files[path].sha256}));
  if(entrypoints.length!==13||skills.length!==10)throw C('KC_SOURCE_MISMATCH','Unexpected upstream Skill/CLI contract.');
  return {version:LOCK.version,commit:LOCK.commit,archiveSha256:LOCK.archiveSha256,source:LOCK.source,regularFiles:found.size,sourceProvenance:SOURCE,entrypoints,skills,mcp:{module:'scripts.mcp_stdio',tools:['kc_list_notes','kc_query_vault','kc_read_note','kc_lint_vault','kc_get_graph_summary'],indexResource:'okf://vault/index.md'},optional:{remoteCloudRun:'deploy/cloudrun-mcp — tenant/auth/GCS/remote streamable-HTTP deployment, not configured',remoteMcpApp:'deploy/cloudrun-mcp/mcp_server.py — original bidirectional graph MCP App and remote read/write/capture/optional compile worker',remoteGraphTier:'scripts/vault_graph.py — original optional remote-tier hook; private ACE connector not part of this public upstream distribution',remoteUrl:'vault-extract <URL> — explicit external source retrieval, not enabled',upstreamRegistry:'vault-lint --check-okf-upstream — explicit registry network check, not enabled',realHarnessInstall:'kc-install-plugin — install to another actual harness profile, not enabled',persistentHooks:'vault-hooks — original lifecycle hook configuration, default off',gitShared:'vault-sync-patterns — original Git-backed repository clone/pull/push and local Git lifecycle; local folder exchange currently qualified separately',pr:'vault-sync-patterns share --open-pr — external publication, not enabled',providerEval:'vault-eval --llm-eval — actual external model evaluation, not enabled',scope:'Not enabled by installing or reading this plugin.'}};
}
export async function readOriginalSkill({kcRoot=DEFAULT_KC,skill,signal}={}) {
  const info=await inspectOriginalKc({kcRoot,signal}),s=info.skills.find(v=>v.id===skill);if(!s)bad('Unknown original Skill.');
  const bytes=await readFile(join(kcRoot,s.path));if(HASH(bytes)!==s.sha256)throw C('KC_SOURCE_MISMATCH','Skill changed before read.');
  return {...s,markdown:bytes.toString('utf8')};
}
export async function readOriginalWorkspaceRule({kcRoot=DEFAULT_KC,signal}={}) {
  await inspectOriginalKc({kcRoot,signal})
  const path='rules/AGENTS.md',bytes=await readFile(join(kcRoot,path))
  if(HASH(bytes)!==LOCK.files[path].sha256)throw C('KC_SOURCE_MISMATCH','Original workspace rule changed before read.')
  return {path,sha256:LOCK.files[path].sha256,markdown:bytes.toString('utf8')}
}
async function validateStage(root,write,signal) {
  async function walk(dir) { for(const e of await readdir(dir,{withFileTypes:true})){
    signal?.throwIfAborted();const path=join(dir,e.name);
    if(e.name==='.git' || e.isSymbolicLink() || (!e.isDirectory()&&!e.isFile())) throw C('KC_STAGE_NOT_PRIVATE','Only materialized regular files are accepted in a private KC stage.');
    if(e.isDirectory()) await walk(path);else if(write&&(await lstat(path)).nlink!==1) throw C('KC_STAGE_NOT_PRIVATE','Writable stages must not contain hard-linked original files.');
  }}await walk(root);
}
function plan(c,o,g,ctx,info){
 const v=ctx.vault,stage=()=>need(g,'writeStage'),a=[],add=(key,spelling)=>{if(flag(o,key))a.push(spelling);},sv=(name,s)=>a.push(name+'='+str(s,name)),path=(name,s)=>a.push(name+'='+ref(v,s));
 const ep=info.entrypoints.find(e=>e.command===c);
 if(ctx.structured && c!=='vault-sync-patterns')bad('Structured exchange is only available for the original pattern share/pull functions.');
 if(c!=='mcp'&&!ep)bad('Unknown KC entry point.');
 if(o.help===true){if(ctx.structured)bad('Use command help separately.');input(o,['help']);if(!ep)bad('Use upstream MCP initialize/tools/list/resources/list.');return {module:ep.module,argv:['--help']};}
 if(c==='vault-init'){input(o,['force']);stage();a.push('--target='+v,'--json');add('force','--force');}
 else if(c==='vault-query'){
  input(o,['query','limit','includeRaw','expandHops','federated','checkDuplicate']);a.push('--vault='+v,'--json');
  if(flag(o,'includeRaw')){need(g,'raw');a.push('--include-raw');}
  if(o.limit!==undefined)a.push('--limit='+num(o.limit,'limit'));
  if(o.expandHops!==undefined){if(![0,1].includes(o.expandHops))bad('KC v1.4.7 supports zero or one typed graph hop.');a.push('--expand-hops='+o.expandHops);}
  if(flag(o,'federated'))a.push('--federated','--patterns-path='+shared(ctx,g));add('checkDuplicate','--check-duplicate');a.push('--',str(o.query,'query'));
 } else if(c==='vault-extract'){
  input(o,['ref','force','maxRows','rebuildCache']);stage();need(g,'raw');a.push('--vault='+v);add('force','--force');add('rebuildCache','--rebuild-cache');
  if(o.maxRows!==undefined)a.push('--max-rows='+num(o.maxRows,'maxRows'));
  const s=o.ref??'raw';if(typeof s==='string'&&/^https?:\/\//i.test(s))pending('Remote URL import requires separate destination and network approval.');
  a.push('--',s==='all'||s==='raw'?s:ref(v,s));
 } else if(c==='vault-correct'){
  input(o,['fact','stale','target','replacement','mode','auto']);if(o.mode!==undefined&&!['plan','apply'].includes(o.mode))bad('Unknown correction mode.');
  if(o.mode==='apply')stage();a.push('--vault-path='+v,'--json',o.mode==='apply'?'--apply':'--dry-run');
  add('auto','--auto');
  // Original dry-run accepts omitted stale claim and title/path discovery;
  // actual apply still requires explicit stale text (stock CLI contract).
  if(o.mode==='apply'&&o.stale===undefined)bad('The original KC apply requires an explicit stale claim.');
  if(o.stale!==undefined)sv('--stale',o.stale);
  if(o.target!==undefined)sv('--target',stageRef(o.target));
  if(o.replacement!==undefined)sv('--replacement',o.replacement);a.push('--',str(o.fact,'corrected fact'));
 } else if(c==='vault-lint'){
  input(o,['fix','migrateSources','migrateV03','portableLinks','strict','strictDrift','mentions','dedupManifest','applyManifest','approveHuman','checkOkfUpstream']);
  if(flag(o,'checkOkfUpstream'))pending('Checking the upstream registry needs explicit network approval.');
  if(flag(o,'fix')||o.dedupManifest||o.applyManifest||o.approveHuman)stage();
  for(const [k,arg] of Object.entries({fix:'--fix',migrateSources:'--migrate-sources',migrateV03:'--migrate-v03',portableLinks:'--portable-links',strict:'--strict',strictDrift:'--strict-drift',mentions:'--mentions'}))add(k,arg);
  if(o.dedupManifest)path('--dedup-manifest',o.dedupManifest);if(o.applyManifest)path('--apply-manifest',o.applyManifest);
  if(o.approveHuman){need(g,'humanApproval');if(typeof g.actor!=='string'||!/^human:[^\s:]+$/.test(g.actor))bad('A verified human actor is required.');path('--approve-human',o.approveHuman);sv('--actor',g.actor);}
  a.push('--json','--',v);
 } else if(c==='vault-graph'){
  input(o,['mode','target']);const mode=o.mode??'json';
  if(mode==='json')a.push('--json');else if(mode==='export'){const name=stageRef(o.target??'graph.html');if(name.includes('/')||!name.toLowerCase().endsWith('.html'))bad('Use a single HTML artifact filename.');ctx.artifact=join(ctx.tmp,name);a.push('--export='+ctx.artifact);}
  else if(mode!=='summary')bad('Use the separately scoped native workbench for live service/sidecar.');a.push('--',v);
 } else if(c==='mcp'){
  input(o,['method','params']);const params=o.params??{};if(!obj(params))bad('Invalid MCP parameters.');
  if(!['initialize','tools/list','tools/call','resources/list','resources/read','ping'].includes(o.method))bad('Unknown local MCP method.');
  if(o.method==='tools/call'){
    if(!info.mcp.tools.includes(params.name))bad('Unknown upstream local MCP tool.');
    const args=params.arguments??{};if(!obj(args))bad('Invalid tool arguments.');
    if(own(args,'include_raw')&&typeof args.include_raw!=='boolean')bad('Invalid raw selection.');
    if(args.include_raw)need(g,'raw');
    if(params.name==='kc_read_note'){const p=stageRef(args.path);if(p.startsWith('raw/'))need(g,'raw');}
  }
  return {module:info.mcp.module,argv:[],wire:{jsonrpc:'2.0',method:o.method,params,id:1}};
 } else if(c==='vault-sync-patterns'){
  input(o,['operation','file','output','allClean','mode','overwrite','openPR']);const op=str(o.operation,'pattern operation');
  if(flag(o,'openPR'))pending('Publishing to Git/PR needs a separately approved destination.');
  const mode=o.mode??'plan';if(!['plan','apply'].includes(mode))bad('Unknown pattern mode.');
  if(ctx.structured&&!['share','pull'].includes(op))bad('Structured exchange requires share or pull.');
  if(op==='audit')a.push('audit','--vault='+v,'--json');
  else if(op==='sanitize'){a.push('sanitize');if(o.output){stage();path('--output',o.output);}a.push('--',ref(v,o.file));}
  else if(op==='init-repo'){const sh=shared(ctx,g);need(g,'writeSharedStage');a.push('init-repo','--no-git','--',sh);}
  else if(op==='pull'||op==='share'){
    const sh=shared(ctx,g);a.push(op,'--vault='+v,'--repo-dir='+sh);
    if(mode==='plan')a.push('--dry-run');else if(op==='share')need(g,'writeSharedStage');else stage();
    if(op==='pull'){a.push('--no-auto-clone','--no-git-pull');add('overwrite','--overwrite');}
    else if(flag(o,'allClean'))a.push('--all-clean');else a.push('--',ref(v,o.file));
    if(ctx.structured)return {module:ep.module,argv:a,structuredExchange:{operation:op,dryRun:mode==='plan',...(op==='pull'?{overwrite:flag(o,'overwrite')}:{allClean:flag(o,'allClean'),...(o.allClean===true?{}:{file:stageRef(o.file)})})}};
  }else bad('Unknown pattern operation.');
 } else if(c==='vault-sanitize-check'){
  input(o,['targets','strict','fix']);a.push('--repo-root='+(ctx.shared?shared(ctx,g):v),'--vault='+v,'--json');add('strict','--strict');
  if(flag(o,'fix')){if(ctx.shared)need(g,'writeSharedStage');else stage();a.push('--fix');}
  if(o.targets!==undefined){if(!Array.isArray(o.targets)||!o.targets.length)bad('Choose at least one scoped target.');a.push('--',...o.targets.map(x=>ref(ctx.shared??v,x)));}
 } else if(c==='vault-analyze-trace'){
  input(o,['transcript','errorLog','proposalDir','propose']);need(g,'selectedTrace');path('--transcript',o.transcript);if(o.errorLog)path('--error-log',o.errorLog);
  if(flag(o,'propose')||o.proposalDir!==undefined){
    // Upstream explicitly forbids producing proposal files inside any vault.
    // Resolve a simple relative proposal label in this operation's private
    // sibling job, not the vault/stage. No installed Skill is ever written.
    const name=stageRef(o.proposalDir??'proposals');if(name.includes('/'))bad('Use a single proposal folder label.');
    const dir=join(ctx.tmp,name);a.push('--propose','--proposal-dir='+dir);
    ctx.proposals=[['latest_proposals.json','application/json'],['latest_proposals.md','text/markdown']].map(([file,mimeType])=>({path:join(dir,file),name:file,mimeType}));
  }a.push('--json');
 } else if(c==='vault-wikiskill-eval'){
  input(o,['baselineSkill','candidateSkill','evalSuite','maxBytes','applyImpact']);path('--baseline-skill',o.baselineSkill);path('--candidate-skill',o.candidateSkill);path('--eval-suite',o.evalSuite);
  a.push('--vault='+v,'--json');if(o.maxBytes!==undefined)a.push('--max-bytes='+num(o.maxBytes,'maxBytes'));if(flag(o,'applyImpact')){stage();a.push('--apply-impact');}
 } else if(c==='vault-eval'){
  input(o,['suite','scaleNodes','topologyOnly','llmEval','markdownOut','jsonOut','failBelowMrr','failBelowMultihop','failBelowDupF1','failBelowDeprecationWin']);if(flag(o,'llmEval'))pending('Real evaluation models require explicit provider, billing and data consent.');
  a.push('--vault='+v,'--json');if(o.suite)path('--suite',o.suite);if(o.scaleNodes!==undefined){const sizes=Array.isArray(o.scaleNodes)?o.scaleNodes:[o.scaleNodes];if(!sizes.length)bad('Empty synthetic scale sizes.');a.push('--scale-nodes='+sizes.map(n=>num(n,'scaleNodes')).join(','));}
  for(const [k,argument] of Object.entries({failBelowMrr:'--fail-below-mrr',failBelowMultihop:'--fail-below-multihop',failBelowDupF1:'--fail-below-dup-f1',failBelowDeprecationWin:'--fail-below-deprecation-win'})){if(own(o,k)){if(typeof o[k]!=='number'||!Number.isFinite(o[k]))bad('Invalid evaluation threshold.');a.push(argument+'='+o[k]);}}add('topologyOnly','--topology-and-scale-only');if(o.markdownOut){stage();path('--markdown-out',o.markdownOut);}if(o.jsonOut){stage();path('--json-out',o.jsonOut);}
 } else if(c==='vault-hooks'){
  input(o,['action','group','isolatedProfile','profilePlugin','settingsDir']);const action=o.action??'status';if(!['status','enable','disable'].includes(action))bad('Unknown lifecycle hook action.');const isolated=flag(o,'isolatedProfile');
  if(action!=='status'){if(!isolated)pending('Enabling or disabling real lifecycle hooks requires separate user and scope approval.');need(g,'isolatedProfile');stage();}
  if(isolated)need(g,'isolatedProfile');
  const group=o.group??'all';if(!['all','sync','wikiskill'].includes(group))bad('Unknown hook group.');a.push(action,'--hooks='+group,'--scope=workspace','--config-dir='+(isolated?ref(v,o.settingsDir??'isolated-settings'):ctx.tmp),'--plugin-dir='+(isolated?ref(v,o.profilePlugin??'isolated-plugin'):ctx.kc),'--vault='+v,'--json');
 } else if(c==='kc-install-plugin'){input(o,['mode','target','agents']);if(o.mode!=='isolated-prepare')pending('Global harness installation changes external agent profiles and requires explicit approval.');need(g,'isolatedProfile');stage();const allowed=['none','antigravity','auto','all','cursor','gemini','claude','codex','copilot','opencode','hermes','openclaw'];const ag=o.agents??['none'];if(!Array.isArray(ag)||!ag.length||ag.some(n=>!allowed.includes(n)))bad('Unknown isolated harness selection.');a.push('--repo-root='+ctx.kc,'--target-dir='+ref(v,o.target??'isolated-plugin'),'--agents='+ag.join(','));}
 return {module:ep.module,argv:a};
}
async function tempHome(parent){
 const p=await mkdtemp(join(parent,'.pair-kc-op-'));
 try{
  await chmod(p,0o700);
  for(const n of ['tmp','cache','data','state','config','empty-shared','pycache'])await mkdir(join(p,n),{mode:0o700});
  await writeFile(join(p,'empty.gitconfig'),'',{flag:'wx',mode:0o600});
  return p;
 }catch(e){await rm(p,{recursive:true,force:true});throw e;}
}
function checkedSignal(signal){if(signal!==undefined&&typeof signal?.throwIfAborted!=='function')bad('Invalid cancellation signal.');signal?.throwIfAborted();}
// Product invocation uses only the current OS. Platform arguments here allow a
// cross-platform directory-layout contract test, never choosing a Python binary.
export function originalJobEnvironment(ctx,platform=process.platform,host=process.env){
 const j=platform==='win32'?win32.join:posix.join,t=ctx.tmp,scratch=j(t,'tmp'),data=j(t,'data'),config=j(t,'config'),patterns=ctx.shared??j(t,'empty-shared');
 return {
  ...pythonSystemEnvironment(platform,host),
  ...(platform==='win32'?{USERPROFILE:t,TEMP:scratch,TMP:scratch,LOCALAPPDATA:data,APPDATA:config}:{PATH:'/usr/bin:/bin'}),
  HOME:t,TMPDIR:scratch,LANG:'en_US.UTF-8',LC_ALL:'en_US.UTF-8',
  XDG_CACHE_HOME:j(t,'cache'),XDG_CONFIG_HOME:config,XDG_STATE_HOME:j(t,'state'),XDG_DATA_HOME:data,
  KC_DATA_DIR:data,PLUGIN_DATA:data,KC_VAULT_PATH:ctx.vault,OBSIDIAN_VAULT_PATH:ctx.vault,
  OKF_PATTERNS_PATH:patterns,OKF_PATTERNS_REPO:patterns,
  GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:j(t,'empty.gitconfig'),GIT_TERMINAL_PROMPT:'0'
 };
}
async function runChild(python,payload,ctx,signal,files){return await new Promise((yes,no)=>{
 let error;const child=spawn(python,['-I','-B','-X','utf8','-X','pycache_prefix='+join(ctx.tmp,'pycache'),DISPATCH],{cwd:ctx.vault,env:originalJobEnvironment(ctx),stdio:['pipe',files[0].fd,files[1].fd],shell:false,windowsHide:true});
 const abort=()=>{try{child.kill('SIGKILL');}catch{}};
 if(signal){signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();}
 child.on('error',e=>{error=e;});child.on('close',(code,sig)=>{signal?.removeEventListener('abort',abort);if(signal?.aborted)return no(signal.reason??C('KC_ABORTED','KC operation was cancelled.'));if(error)return no(C('KC_PROCESS_UNAVAILABLE','Cannot start the qualified Python runtime.'));if(sig)return no(C('KC_PROCESS_TERMINATED','Original KC process terminated before returning an exit status.'));yes(code??1);});
 child.stdin.on('error',e=>{if(e.code!=='EPIPE')error=e;});child.stdin.end(JSON.stringify(payload));
});}
// Large stdout is spooled, never silently truncated; file-backed results are host-only and must be disposed.
export async function runOriginalKc({kcRoot=DEFAULT_KC,pythonPath,stageRoot,sharedStageRoot,command,options={},signal,grant={},structured=false,inlineBudgetBytes=2**20}={}){
 checkedSignal(signal);if(typeof structured!=='boolean')bad('Invalid structured exchange selection.');if(!obj(options)||!obj(grant))bad('Invalid command or trusted grant.');str(command,'original command');num(inlineBudgetBytes,'inlineBudgetBytes',0);
 str(pythonPath,'qualified Python');if(!isAbsolute(pythonPath))bad('Use a configured absolute Python interpreter, not PATH.');const py=await realpath(pythonPath);if(!(await stat(py)).isFile())bad('Invalid interpreter.');
 const kc=await directory(kcRoot,'KC root'),v=await directory(stageRoot,'private vault stage'),s=sharedStageRoot?await directory(sharedStageRoot,'private shared stage'):undefined;
 if(within(kc,v)||within(v,kc)||s&&(within(v,s)||within(s,v)||within(kc,s)||within(s,kc)))bad('The runtime and distinct staging roots must be independent.');
 const info=await inspectOriginalKc({kcRoot:kc,signal});await validateStage(v,grant.writeStage===true,signal);if(s){need(grant,'shared');await validateStage(s,grant.writeSharedStage===true,signal);}
 const tmp=await tempHome(dirname(v)),ctx={kc,vault:v,shared:s,tmp,structured},paths=[join(tmp,'stdout'),join(tmp,'stderr')];let keep=false;
 try{
  const argv=plan(command,options,grant,ctx,info);let out,err,code;
  try{out=await open(paths[0],'wx',0o600);err=await open(paths[1],'wx',0o600);code=await runChild(pythonPath,{...argv,command,kcRoot:kc,stageRoot:v,sharedStageRoot:s,operationRoot:tmp,writeStage:grant.writeStage===true,writeSharedStage:grant.writeSharedStage===true},ctx,signal,[out,err]);}
  finally{await Promise.all([out?.close(),err?.close()]);}
  const sizes=await Promise.all(paths.map(async p=>(await stat(p)).size));
  const result={exitCode:code,ok:code===0,upstreamCommit:info.commit,stdoutBytes:sizes[0],stderrBytes:sizes[1]};
  for(let i=0;i<2;i++){result[i?'stderr':'stdout']=sizes[i]<=inlineBudgetBytes?await readFile(paths[i],'utf8'):null;}
  result.data=null;if(result.stdout!==null){try{result.data=JSON.parse(result.stdout);}catch{}}
  let fileArtifact=false;if(ctx.artifact&&code===0){const st=await stat(ctx.artifact);fileArtifact=st.size>inlineBudgetBytes;result.artifact={name:basename(ctx.artifact),mimeType:'text/html',bytes:st.size,body:fileArtifact?null:await readFile(ctx.artifact)};}
  const proposalFiles=new Map();
  if(ctx.proposals&&code===0){result.artifacts=[];for(const f of ctx.proposals){
    const st=await lstat(f.path);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1)throw C('KC_SOURCE_MISMATCH','Unexpected original proposal artifact.');
    const spooled=st.size>inlineBudgetBytes;const dto={name:f.name,mimeType:f.mimeType,bytes:st.size,body:spooled?null:await readFile(f.path)};
    if(spooled)proposalFiles.set(dto,f.path);result.artifacts.push(dto);
  }}
  if(result.stdout===null||result.stderr===null||fileArtifact||proposalFiles.size){
    keep=true;let closed=false;
    if(fileArtifact)result.artifact.open=()=>{if(closed)bad('Unavailable operation artifact.');return createReadStream(ctx.artifact);};
    for(const [dto,path] of proposalFiles)dto.open=()=>{if(closed)bad('Unavailable original proposal artifact.');return createReadStream(path);};
    result.openOutput=(which='stdout')=>{if(closed||!['stdout','stderr'].includes(which))bad('Unavailable operation output.');return createReadStream(paths[which==='stdout'?0:1]);};
    result.dispose=async()=>{if(!closed){closed=true;await rm(tmp,{recursive:true,force:true});}};
  }
  return result;
 }finally{if(!keep)await rm(tmp,{recursive:true,force:true});}
}
