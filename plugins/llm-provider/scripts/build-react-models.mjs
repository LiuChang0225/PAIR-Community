// Produce the npm's optional React entry from the same pinned source inputs
// used for the native PAIR Models loader, without launching any application.
import {execFileSync} from 'node:child_process';
import {cp,mkdir,mkdtemp,rename,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const [modules,...extra]=process.argv.slice(2);
if(!modules||extra.length)throw Error('Usage: npm run build:react -- PINNED_DSH_NODE_MODULES');
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=join(root,'dist');
await mkdir(dist,{recursive:true});
const scratch=await mkdtemp(join(dist,'.pair-react-'));
const built=join(scratch,'package');
const next=join(scratch,'next');
const previous=join(scratch,'previous');
const target=join(dist,'react');
let moved=false;
try{
  execFileSync(process.execPath,[fileURLToPath(new URL('./stage-dsh-native-models.mjs',import.meta.url)),resolve(modules),built,'--with-react'],{stdio:'inherit'});
  await cp(join(built,'react'),next,{recursive:true,errorOnExist:true,force:false});
  try{await rename(target,previous);moved=true;}catch(error){if(error?.code!=='ENOENT')throw error;}
  try{await rename(next,target);}catch(error){if(moved){await rename(previous,target);moved=false;} throw error;}
}finally{
  await rm(scratch,{recursive:true,force:true});
}
