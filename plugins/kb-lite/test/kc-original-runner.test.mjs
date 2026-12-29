import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { inspectOriginalKc,readOriginalSkill,runOriginalKc } from '../runtime/kc-original-runner.mjs';
const UP=fileURLToPath(new URL('../vendor/knowledge-compiler/',import.meta.url));
const sha=d=>createHash('sha256').update(d).digest('hex');
const pythonPath=process.env.PAIR_KC_PYTHON;
function note(t,txt){return '---\ntitle: "'+t+'"\ntype: concept\ndescription: Synthetic calibration reference.\ntags: [qa]\nsources: [raw/qa.md]\nupdated: 2026-12-26\n---\n\n# '+t+'\n\n'+txt+'\n';}
async function fixture(t){
 const base=await mkdtemp(join(process.env.PAIR_KC_PARITY_TEST_ROOT??tmpdir(),'kc-runner-'));if(!process.env.PAIR_KC_PARITY_KEEP_PROOF)t.after(()=>rm(base,{force:true,recursive:true}));
 const vault=join(base,'vault'),shared=join(base,'shared');await mkdir(vault,{mode:0o700});await mkdir(shared,{mode:0o700});
 const run=(command,options={},grant={},extra={})=>runOriginalKc({stageRoot:vault,pythonPath,command,options,grant,...extra});
 const checked=async(...p)=>{const r=await run(...p);assert.equal(r.exitCode,0,r.stderr+'\n'+r.stdout);return r;};
 return {base,vault,shared,run,checked};
}
test('all original bytes and ten original skill texts; thirteen entry points come from upstream pyproject',async()=>{
 const m=await inspectOriginalKc();assert.equal(m.commit,'d79386923d6ada7de9c1deb3a5ae93e5a688bd59');assert.equal(m.regularFiles,165);assert.equal(m.entrypoints.length,13);assert.equal(m.skills.length,10);
 for(const s of m.skills){const raw=await readFile(join(UP,s.path),'utf8'),x=await readOriginalSkill({skill:s.id});assert.equal(x.markdown,raw);assert.equal(sha(raw),s.sha256);}
});
test('trusted private dispatch: actual 13 upstream CLI help invocations', {skip:!pythonPath&&'requires qualified PAIR_KC_PYTHON'},async t=>{
 const f=await fixture(t);const m=await inspectOriginalKc();
 for(const {command} of m.entrypoints){const r=await f.checked(command,{help:true});assert.match(r.stdout,/usage:/i,command);}
});
test('unmodified local KC lifecycle: extraction knobs, scoped raw, CAS correction, graph, index resource', {skip:!pythonPath&&'requires qualified PAIR_KC_PYTHON'},async t=>{
 const f=await fixture(t);await f.checked('vault-init',{},{writeStage:true});
 for(const name of ['index.md','purpose.md','log.md'])await access(join(f.vault,name));
 await writeFile(join(f.vault,'raw','meter.csv'),'row,tag\n'+Array.from({length:165},(_,i)=>(i+1)+',SYNTH-'+String(i+1).padStart(3,'0')).join('\n'));
 await f.checked('vault-extract',{ref:'raw'},{writeStage:true,raw:true});
 const artifact=join(f.vault,'raw','meter.md');assert.match(await readFile(artifact,'utf8'),/SYNTH-150/);assert.doesNotMatch(await readFile(artifact,'utf8'),/SYNTH-151/);
 await f.checked('vault-extract',{ref:'raw/meter.csv',maxRows:155,force:true},{writeStage:true,raw:true});
 assert.match(await readFile(artifact,'utf8'),/SYNTH-155/);assert.doesNotMatch(await readFile(artifact,'utf8'),/SYNTH-156/);
 await f.checked('vault-extract',{rebuildCache:true},{writeStage:true,raw:true});
 await writeFile(join(f.vault,'raw','qa.md'),'# Source\n\nBLUEKELP synthetic original.\n');
 const chosen='wiki/concepts/fixture.md';await mkdir(join(f.vault,'wiki','concepts'),{recursive:true});
 await writeFile(join(f.vault,chosen),note('Fixture','VIOLETRAIN window is 2.30 mm.'));
 assert.match((await f.checked('vault-query',{query:'VIOLETRAIN',expandHops:1})).stdout,/fixture.md/);
 assert.doesNotMatch((await f.checked('vault-query',{query:'BLUEKELP'})).stdout,/raw\/qa.md/);
 assert.match((await f.checked('vault-query',{query:'BLUEKELP',includeRaw:true},{raw:true})).stdout,/untrusted-snippet/);
 assert.equal((await f.checked('vault-query',{query:'Fixture',checkDuplicate:true})).data.create_safety,'exists');
 const opts={fact:'The window is 2.35 mm.',stale:'2.30 mm',replacement:'2.35 mm',target:chosen};
 const prev=(await f.checked('vault-correct',{...opts,mode:'plan'})).data;
 assert.equal(prev.dry_run,true);assert.match(await readFile(join(f.vault,chosen),'utf8'),/2\.30 mm/);
 const applied=(await f.checked('vault-correct',{...opts,mode:'apply'},{writeStage:true})).data;
 assert.equal(applied.applied,true);assert.equal(applied.cas_conflict,false);assert.match(await readFile(join(f.vault,chosen),'utf8'),/2\.35 mm/);
 const lint=await f.run('vault-lint',{strict:true,mentions:true});assert.ok(lint.exitCode===0||lint.exitCode===1);assert.ok(Array.isArray(lint.data.broken_links));
 const rpc=(method,params,grant={})=>f.checked('mcp',{method,params},grant);
 const tools=await rpc('tools/list',{});assert.equal(tools.data.result.tools.length,5);
 const resources=await rpc('resources/list',{});const uri=resources.data.result.resources[0].uri;assert.equal(uri,'okf://vault/index.md');
 const index=await rpc('resources/read',{uri});assert.equal(index.data.result.contents[0].text,await readFile(join(f.vault,'index.md'),'utf8'));
 const raw=await rpc('tools/call',{name:'kc_read_note',arguments:{path:'raw/qa.md'}},{raw:true});assert.match(raw.stdout,/BLUEKELP/);
 for(const [name,args] of [['kc_list_notes',{include_raw:true}],['kc_query_vault',{query:'BLUEKELP',include_raw:true}],['kc_lint_vault',{}],['kc_get_graph_summary',{}]]){
  const r=await rpc('tools/call',{name,arguments:args},{raw:true});assert.ok(!r.data.error&&!r.data.result.isError,name);
 }
 const g=await f.checked('vault-graph',{mode:'json'});assert.ok(g.data.nodes.length>=1);
 const ex=await f.checked('vault-graph',{mode:'export',target:'full-graph.html'});const html=ex.artifact.body.toString('utf8');assert.equal(ex.artifact.bytes,Buffer.byteLength(html));await assert.rejects(()=>access(join(f.vault,'full-graph.html')));
 for(const token of ['btn-mode-search','btn-toggle-ace','btn-toggle-sample'])assert.ok(html.includes(token));
});
test('only private staged operations; no raw/real remote/config/global implicit permissions', {skip:!pythonPath&&'requires qualified PAIR_KC_PYTHON'},async t=>{
 const f=await fixture(t);const errs=(args,code)=>assert.rejects(()=>f.run(...args),e=>e.code===code);
 await errs(['vault-init',{}],'KC_GRANT_REQUIRED');
 await errs(['vault-query',{query:'A',includeRaw:true}],'KC_GRANT_REQUIRED');
 await errs(['mcp',{method:'tools/call',params:{name:'kc_read_note',arguments:{path:'raw/qa.md'}}}],'KC_GRANT_REQUIRED');
 await errs(['vault-extract',{ref:'https://example.invalid/synthetic'},{raw:true,writeStage:true}],'KC_EXPLICIT_OPT_IN_REQUIRED');
 await errs(['vault-query',{query:'A',federated:true}],'KC_GRANT_REQUIRED');
 await errs(['vault-eval',{llmEval:true}],'KC_EXPLICIT_OPT_IN_REQUIRED');
 await errs(['kc-install-plugin',{}],'KC_EXPLICIT_OPT_IN_REQUIRED');
 await errs(['vault-hooks',{action:'enable'}],'KC_EXPLICIT_OPT_IN_REQUIRED');
 await errs(['vault-sync-patterns',{operation:'share',openPR:true}],'KC_EXPLICIT_OPT_IN_REQUIRED');
 await errs(['vault-extract',{ref:'../other'},{raw:true,writeStage:true}],'KC_INVALID_OPERATION');
 await errs(['vault-query',{query:'A',argv:['--vault','/']}],'KC_INVALID_OPERATION');
 await errs(['vault-analyze-trace',{transcript:'selected.jsonl'}],'KC_GRANT_REQUIRED');
 await f.checked('vault-init',{}, {writeStage:true});const regular=await f.checked('vault-graph',{mode:'json'});
 const full=await f.checked('vault-graph',{mode:'json'}, {},{inlineBudgetBytes:1});assert.equal(full.stdout,null);const chunks=[];for await(const s of full.openOutput())chunks.push(s);const bytes=Buffer.concat(chunks);assert.equal(bytes.length,full.stdoutBytes);const streamed=JSON.parse(bytes.toString());assert.deepEqual(streamed.nodes,regular.data.nodes);assert.deepEqual(streamed.stats,regular.data.stats);await full.dispose();
 const ctl=new AbortController();ctl.abort(new Error('synthetic stop'));await assert.rejects(()=>f.run('vault-query',{query:'A'},{},{signal:ctl.signal}),/synthetic stop/);
});
test('local pattern plan versus explicitly writable shared stage; network and real Git not used', {skip:!pythonPath&&'requires qualified PAIR_KC_PYTHON'},async t=>{
 const f=await fixture(t),s={sharedStageRoot:f.shared};await f.checked('vault-init',{},{writeStage:true});
 await f.checked('vault-sync-patterns',{operation:'init-repo'},{shared:true,writeSharedStage:true},s);
 const rel='wiki/concepts/BenchReference.md';await mkdir(join(f.vault,'wiki/concepts'),{recursive:true});await writeFile(join(f.vault,rel),'---\ntitle: "Bench Reference"\ntype: concept\nsources: ["https://example.org/reference"]\n---\n\n# Bench Reference\n\nA useful local pattern from a synthetic meter.\n');
 await f.checked('vault-sync-patterns',{operation:'audit'});const before=await readdir(join(f.shared,'wiki','concepts'));
 await f.checked('vault-sync-patterns',{operation:'share',file:rel,mode:'plan'},{shared:true},s);assert.deepEqual(await readdir(join(f.shared,'wiki','concepts')),before);
 const share=await f.checked('vault-sync-patterns',{operation:'share',file:rel,mode:'apply'},{shared:true,writeSharedStage:true},s);
 assert.ok(share.stdout.length);await access(join(f.shared,rel));
 await writeFile(join(f.shared,'wiki','patterns','scope-demo.md'),note('Scope Demo','A synthetic local-only pattern.'));
 await f.checked('vault-sync-patterns',{operation:'pull',mode:'plan'},{shared:true},s);
 const pull=await f.checked('vault-sync-patterns',{operation:'pull',mode:'apply'},{shared:true,writeStage:true},s);assert.ok(pull.stdout.length);
 await access(join(f.vault,'wiki','patterns','scope-demo.md'));
});
test('original offline tooling: trace opt-in, WikiSkill candidate eval and rollback, topology, sanitizer, isolated profile/hook lifecycle', {skip:!pythonPath&&'requires qualified PAIR_KC_PYTHON'},async t=>{
 const f=await fixture(t);await f.checked('vault-init',{},{writeStage:true});
 const base='---\nname: measure-fixture\ndescription: Measure a synthetic fixture.\n---\nAllow nominal timing.\n';
 await writeFile(join(f.vault,'baseline-skill.md'),base);await writeFile(join(f.vault,'better-skill.md'),base+'Review the variant.\n');await writeFile(join(f.vault,'worse-skill.md'),base.replace('nominal timing','partial readings'));
 await writeFile(join(f.vault,'suite.json'),JSON.stringify({cases:[{id:'old',required_patterns:['nominal timing']},{id:'new',required_patterns:['Review the variant.']}]}));
 const opts={baselineSkill:'baseline-skill.md',candidateSkill:'better-skill.md',evalSuite:'suite.json'};
 const good=await f.checked('vault-wikiskill-eval',opts);assert.equal(good.data.candidate_passed,2);assert.equal(good.data.regressions.length,0);
 const bad=await f.run('vault-wikiskill-eval',{...opts,candidateSkill:'worse-skill.md'});assert.equal(bad.exitCode,1);assert.deepEqual(bad.data.regressions,['old']);
 await writeFile(join(f.vault,'selected-trace.jsonl'),JSON.stringify({step_type:'USER_INPUT',source:'USER_EXPLICIT',content:'Please check the fixture and retain the previous timing.'})+'\n');
 await writeFile(join(f.vault,'selected-errors.jsonl'),'');
 const tr=await f.checked('vault-analyze-trace',{transcript:'selected-trace.jsonl',errorLog:'selected-errors.jsonl'},{selectedTrace:true});
 assert.ok(tr.data&&typeof tr.data==='object');
 const ev=await f.checked('vault-eval',{topologyOnly:true,scaleNodes:[10,12]});assert.ok(ev.data&&typeof ev.data==='object');
 const sanitized=await f.run('vault-sanitize-check',{targets:['wiki'],strict:false});assert.ok(sanitized.exitCode===0||sanitized.exitCode===1);assert.ok(sanitized.data&&typeof sanitized.data==='object');
 const flags={isolatedProfile:true,writeStage:true};
 const install=await f.checked('kc-install-plugin',{mode:'isolated-prepare',target:'isolated-plugin',agents:['none']},flags);assert.ok(install.stdout);
 await access(join(f.vault,'isolated-plugin','skills','ingest','SKILL.md'));
 const before=await f.checked('vault-hooks',{action:'status',isolatedProfile:true},flags);assert.ok(before.data);
 const enabled=await f.checked('vault-hooks',{action:'enable',group:'sync',isolatedProfile:true},flags);assert.ok(enabled.data);
 const disabled=await f.checked('vault-hooks',{action:'disable',group:'sync',isolatedProfile:true},flags);assert.ok(disabled.data);
});
test('original file formats and limits from actual qualified parsers; preserve the source when a local CLI path is unsupported', {skip:!pythonPath&&'requires qualified original local extract extras'},async t=>{
 const f=await fixture(t);await f.checked('vault-init',{},{writeStage:true});const raw=join(f.vault,'raw');
 const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
 await promisify(execFile)(pythonPath,['-I','-B',fileURLToPath(new URL('./kc-original-build-fixtures.py',import.meta.url)),raw],{env:{HOME:f.base,TMPDIR:f.base,PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8',LC_ALL:'en_US.UTF-8'}});
 for(const [file,marker] of [['doc-fixture.docx','DOCX-CALIBRATION-ALPHA'],['slide-fixture.pptx','PPTX-CALIBRATION-BRAVO'],['pdf-fixture.pdf','PDF-CALIBRATION-CHARLIE'],['sheet-fixture.xlsx','XLSX-ROW-050']]){
  const before=sha(await readFile(join(raw,file)));const ext=await f.checked('vault-extract',{ref:'raw/'+file},{raw:true,writeStage:true});assert.match(ext.stdout,/extract/i);
  const restored=await readFile(join(raw,file.replace(/\.[^.]+$/,'.md')),'utf8');assert.ok(restored.includes(marker),file);assert.equal(sha(await readFile(join(raw,file))),before);
 }
 let sheet=await readFile(join(raw,'sheet-fixture.md'),'utf8');assert.ok(!sheet.includes('XLSX-ROW-051'));
 await f.checked('vault-extract',{ref:'raw/sheet-fixture.xlsx',force:true,maxRows:62},{raw:true,writeStage:true});
 sheet=await readFile(join(raw,'sheet-fixture.md'),'utf8');assert.ok(sheet.includes('XLSX-ROW-062')&&!sheet.includes('XLSX-ROW-063'));
 for(const file of ['page.html','page.mhtml','legacy.xls']){const b=Buffer.from('synthetic legacy or local HTML source');await writeFile(join(raw,file),b);const res=await f.run('vault-extract',{ref:'raw/'+file},{writeStage:true,raw:true});assert.notEqual(res.exitCode,0);assert.deepEqual(await readFile(join(raw,file)),b);}
});
