// Applies only to an explicitly designated reproducible *source* worktree, never a running install.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const here=path.dirname(fileURLToPath(import.meta.url)), [flag, input, mode, ...tail]=process.argv.slice(2);
if(flag!=='--source'||!input||!['--check','--apply'].includes(mode)||tail.length)throw Error('Usage: node apply.mjs --source <composed SDK source worktree> --check|--apply');
const root=fs.realpathSync(path.resolve(input)),filesDir='packages/client/ui-settings-models/src/client';
for(const d of [root,path.dirname(root),path.dirname(path.dirname(root))])for(const file of ['carrier.json','runtime.manifest.json','runtime-manifest.json'])if(fs.existsSync(path.join(d,file)))throw Error('Runtime/installer path is not a development source worktree');
if(!fs.existsSync(path.join(root,'pnpm-workspace.yaml'))||!fs.existsSync(path.join(root,'.git'))||!fs.existsSync(path.join(root,'apps/cli/src/args.ts')))throw Error('Expected a composed SDK source git worktree');
const hash=b=>createHash('sha256').update(b).digest('hex');
const lock=JSON.parse(fs.readFileSync(path.join(here,'source-lock.json'),'utf8'));
const bytes=fs.readFileSync(path.join(here,'compact-primary.patch'));
if(hash(bytes)!==lock.patchSha256)throw Error('Source patch checksum mismatch');
const files=Object.entries(lock.files).map(([name,{inputSha256,outputSha256}])=>{
  if(!/^[\w.-]+$/.test(name))throw Error('Invalid source path');
  const p=path.join(root,filesDir,name);
  if(!fs.lstatSync(p).isFile()||fs.realpathSync(p)!==p)throw Error('Unsafe source file '+name);
  return {name,p,input:inputSha256,output:outputSha256,old:hash(fs.readFileSync(p))};
});
if(files.every(x=>x.old===x.output)){console.log('Already applied: all source hashes matched.');process.exit(0);}
for(const f of files)if(f.old!==f.input)throw Error('Mismatched or partial pinned source at '+f.name+'; no files changed.');
const git=(args)=>{const run=spawnSync('git',['-c','core.autocrlf=false','-c','core.eol=lf','apply','--no-index','--whitespace=error',...args,'-'],{cwd:root,input:bytes,encoding:'utf8'});if(run.status!==0)throw Error('git apply rejected the source delta: '+String(run.stderr).slice(0,450));};
git(['--check']);
if(mode==='--check'){console.log('Pinned source inputs and git patch verified; no files changed.');process.exit(0);}
git([]);for(const f of files)if(hash(fs.readFileSync(f.p))!==f.output)throw Error('Post-apply source checksum mismatch: '+f.name);
console.log('Pinned native settings source patch applied and verified. Rebuild the normal host candidate.');
