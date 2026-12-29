/** Reconstruct the exact upstream revision from the committed PAIR subtree.
 * Never reads from the DSH network, a dirty vendor tree or another installed app.
 * Uses normal Git checkout (including its native symlink behavior on Windows).
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {realpath,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const gitEnv = () => {
  const env={...process.env,GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_NO_REPLACE_OBJECTS:'1'};
  for(const key of Object.keys(env)) if(/^(?:GIT_DIR|GIT_WORK_TREE|GIT_INDEX_FILE|GIT_COMMON_DIR|GIT_NAMESPACE|GIT_OBJECT_DIRECTORY|GIT_ALTERNATE_OBJECT_DIRECTORIES)$/i.test(key))delete env[key];
  return env;
};
const sha1 = bytes => createHash('sha1').update(bytes).digest('hex');
function wait(child,phase) {
  return new Promise((ok,fail)=>{
    child.once('error',fail);
    child.once('close',(code,signal)=>code===0?ok():fail(Error(phase+' exited '+(signal||code))));
  });
}
async function git(root,args,input) {
  const child=spawn('git',['-C',root,...args],{env:gitEnv(),windowsHide:true,stdio:[input===undefined?'ignore':'pipe','pipe','inherit']});
  const done=wait(child,'Git '+args[0]), chunks=[];
  child.stdout.on('data',chunk=>chunks.push(chunk));
  if(input!==undefined){
    child.stdin.on('error',()=>{}); // any early refusal also closes Git with failure
    child.stdin.end(input);
  }
  await done;
  return Buffer.concat(chunks);
}
const query=async(root,args)=>(await git(root,args)).toString('utf8').trim();
async function requireTopLevel(root) {
  const top=await query(root,['rev-parse','--show-toplevel']);
  assert.equal(await realpath(top),await realpath(root),'Not the intended physical Git checkout');
}
async function requireTree(root,tree,lock) {
  const format=await query(root,['rev-parse','--show-object-format']);
  assert.equal(format,'sha1','Unexpected upstream object format');
  assert.equal(tree,lock.tree,'Subtree differs from the official pinned DSH source tree');
  const listing=(await git(root,['ls-tree','-r','-z',tree])).toString('utf8').split('\0').filter(Boolean);
  const modes={};
  for(const row of listing){
    const mode=row.split(' ',1)[0];modes[mode]=(modes[mode]||0)+1;
  }
  assert.deepEqual(modes,lock.treeModes,'Incomplete or different original Git source modes');
  assert.equal(listing.length,lock.entryCount);
  for(const name of ['LICENSE','THIRD_PARTY_NOTICES.md','pnpm-lock.yaml','pnpm-workspace.yaml','package.json'])
    assert((await query(root,['cat-file','-t',tree+':'+name]))==='blob','Missing original source file '+name);
}
/** Validate metadata before materialization; exporting the original commit
 * body is not a claim that its parent history is present.
 */
export function verifyOriginObject(origin,lock) {
  assert.equal(origin.schema,1);
  assert.equal(origin.repository,lock.repository);
  assert.equal(origin.tag,lock.tag);
  assert.equal(origin.commit,lock.commit);
  assert.equal(origin.tree,lock.tree);
  assert.equal(origin.entryCount,lock.entryCount);
  assert.equal(origin.license,'vendor/dsh/LICENSE');
  assert.equal(origin.notices,'vendor/dsh/THIRD_PARTY_NOTICES.md');
  const body=Buffer.from(origin.commitObjectBase64,'base64');
  assert.equal(body.toString('base64'),origin.commitObjectBase64,'Invalid original commit bytes');
  assert.equal(sha1(Buffer.concat([Buffer.from('commit '+body.length+'\0'),body])),lock.commit,'Original DSH commit object does not reproduce the official SHA');
  assert(body.toString('utf8').startsWith('tree '+lock.tree+'\n'),'Original commit points at another tree');
  return body;
}
async function transferTree(root,dest,tree) {
  const producer=spawn('git',['-C',root,'pack-objects','--stdout','--revs'],{env:gitEnv(),windowsHide:true,stdio:['pipe','pipe','inherit']});
  const consumer=spawn('git',['-C',dest,'index-pack','--stdin'],{env:gitEnv(),windowsHide:true,stdio:['pipe','ignore','inherit']});
  producer.stdin.on('error',()=>{});
  const p=wait(producer,'Pack committed DSH tree'),c=wait(consumer,'Unpack DSH tree into new build repository');
  try {
    producer.stdin.end(tree+'\n');
    await Promise.all([p,c,pipeline(producer.stdout,consumer.stdin)]);
  } catch(e) {
    producer.kill();consumer.kill();await Promise.allSettled([p,c]);throw e;
  }
}
export async function verifyVendoredCheckout(upstream,lock) {
  await requireTopLevel(upstream);
  assert.equal(await query(upstream,['rev-parse','--verify','HEAD']),lock.commit,'Generated DSH checkout no longer points at the reviewed commit');
  assert.equal(await query(upstream,['rev-parse','HEAD^{tree}']),lock.tree,'Generated DSH commit tree differs from the reviewed version');
  assert.equal(await query(upstream,['rev-parse','--is-shallow-repository']),'true','Expected a deliberately shallow DSH source checkout');
  // Use Git objects: a valid Windows checkout may represent original 120000
  // documentation symlinks as link-target files (core.symlinks=false).
  await requireTree(upstream,lock.tree,lock);
}
export async function materializeVendorSource(root,upstream,lock) {
  await requireTopLevel(root);
  const status=await query(root,['status','--porcelain=v1','--untracked-files=all','--','vendor/dsh','vendor/dsh-origin.json']);
  assert.equal(status,'','Vendored DSH source is dirty; commit an independently reviewed snapshot or restore a clean checkout before prepare');
  const tree=await query(root,['rev-parse','HEAD:vendor/dsh']);
  await requireTree(root,tree,lock);
  const rawOrigin=await git(root,['show','HEAD:vendor/dsh-origin.json']);
  const origin=JSON.parse(rawOrigin.toString('utf8')), body=verifyOriginObject(origin,lock);
  // Explicitly create a detached shallow repository; parent repository HEAD
  // can never be mistaken for DSH. Keep Git config local to this build.
  await git(upstream,['-c','init.templateDir=','init','--quiet','--object-format=sha1']);
  await git(upstream,['config','--local','core.autocrlf','false']);
  if(process.platform==='win32')await git(upstream,['config','--local','core.longpaths','true']);
  await transferTree(root,upstream,tree);
  await requireTree(upstream,tree,lock);
  const restored=(await git(upstream,['hash-object','-t','commit','-w','--stdin'],body)).toString('utf8').trim();
  assert.equal(restored,lock.commit,'Restored commit bytes do not equal the official DSH commit');
  const gitDir=await query(upstream,['rev-parse','--absolute-git-dir']);
  await writeFile(join(gitDir,'shallow'),restored+'\n',{flag:'wx'});
  await git(upstream,['checkout','--quiet','--detach',restored]);
  await verifyVendoredCheckout(upstream,lock);
}
