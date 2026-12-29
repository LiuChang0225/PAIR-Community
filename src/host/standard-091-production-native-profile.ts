import {lstat,readFile,realpath} from 'node:fs/promises';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {createRequire} from 'node:module';
import {basename,dirname,isAbsolute,join,relative,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {
  bootReviewedStandard091Production, type Standard091ProductionBootRequest,
} from './standard-091-production-boot.ts';
import {orderedStandard091Shutdown} from './standard-091-owned-shutdown.ts';

type Admitted = Parameters<Parameters<typeof bootReviewedStandard091Production>[1]>[0]['composition'];
type NativeOptions = Readonly<{
  environment: object;
  profile: string;
  resolvedProfile: Readonly<{installAnchor: string; profile: unknown}>;
  patchFiles: readonly string[];
  args: readonly string[];
}>;
type NativeRun = {
  ctx: {effect(attach:()=>()=>void, label:string):unknown};
  shutdown: {shutdown(code:number):Promise<void>};
};
type OwnedNativeProfile = Readonly<{ctx:NativeRun['ctx']; close():Promise<void>}>;
type OwnedRun = Readonly<{
  kind: 'standard-091-owned';
  lifetime: AbortSignal;
  current(): boolean | Promise<boolean>;
  documents: null | {handle(request:IncomingMessage,response:ServerResponse,origin:string):boolean | Promise<boolean>};
  verifyEmptyCatalog?(signal:AbortSignal):Promise<boolean>;
  close(): void | Promise<void>;
}>;
type StartRequest = Standard091ProductionBootRequest & Readonly<{
  // The trusted launcher chooses the sealed install before touching user state.
  installAnchor: string;
  // Function only: profile selection/loading is behind production admission.
  prepareProfile(installAnchor:string, hostLifetime:AbortSignal):NativeOptions | Promise<NativeOptions>;
  // Real Standard owner manager, not credentials, a URL, or a PID from discovery.
  // It must abort and reap its own children if start fails before returning a run.
  startOwned(composition:Admitted, lifetime:AbortSignal):OwnedRun | Promise<OwnedRun>;
}>;

const invalid=()=>Error('KNOWLEDGE_STANDARD_091_NATIVE_PROFILE_INVALID');
async function inSealedResources(root:string,path:string):Promise<string>{
  const sub=relative(root,path);
  if(!sub||sub==='..'||sub.startsWith('..'+sep)||isAbsolute(sub)||
     await realpath(path)!==path||!(await lstat(path)).isFile())throw invalid();
  return path;
}

const standardPackage='@pair/kb-standard';
const shadowed=()=>Error('KNOWLEDGE_STANDARD_091_NATIVE_PACKAGE_SHADOWED');

type ProfileResolution = Readonly<{
  profileDir?:string;
  entries:readonly Readonly<{name:string;packageDir:string;version?:string;declarer:string;scope:string}>[];
  localPackageNames:readonly string[];
  bundlePlugins:readonly Readonly<{name:string;bundleDir:string}>[];
}>;

/**
 * Read-only preflight of the one sealed package slot from the exact importer
 * native runProfile uses. This does not run a profile, grant release/owner
 * admission or import the selected KB plugin. In particular, an undeclared
 * local candidate can precede the installation entry, so a table-only check
 * would not be sufficient.
 */
export async function assertStandard091NativeProfileBinding(
  resourcesRoot:string, installAnchor:string, profile:unknown,
):Promise<void>{
  if(!profile||typeof profile!=='object'||!('dir' in profile)||
     typeof profile.dir!=='string'||!isAbsolute(profile.dir))throw invalid();
  const profileDir=profile.dir;
  const anchor=await inSealedResources(resourcesRoot,installAnchor);
  if(basename(anchor)!=='package.json')throw invalid();
  const product=dirname(anchor);
  const declared=createRequire(anchor);
  const expected=await inSealedResources(resourcesRoot,join(product,'packages/pair-kb-standard/cordis.mjs'));
  if(declared.resolve(standardPackage)!==expected||declared.resolve(standardPackage+'/cordis')!==expected)throw invalid();
  const expectedManifest=await inSealedResources(resourcesRoot,join(dirname(expected),'package.json'));

  const profileBoot=await inSealedResources(resourcesRoot,join(product,'lib/profile-boot.js'));
  const fromBoot=createRequire(profileBoot);
  const appBoot=await inSealedResources(resourcesRoot,fromBoot.resolve('@deepseek-ai/dsh-app-boot'));
  const core=await inSealedResources(resourcesRoot,fromBoot.resolve('@deepseek-ai/cordis'));
  // The temporary metadata service, like native runProfile, must share the
  // sealed Cordis module that its real PluginPackages class was built against.
  if(createRequire(appBoot).resolve('@deepseek-ai/cordis')!==core)throw invalid();
  const [{createRuntimeResolution,ProfileRuntimeResolution,PluginPackages},{Context}]=await Promise.all([
    import(pathToFileURL(appBoot).href),import(pathToFileURL(core).href),
  ]);
  if(typeof createRuntimeResolution!=='function'||typeof ProfileRuntimeResolution!=='function'||
     typeof PluginPackages!=='function'||typeof Context!=='function')throw invalid();
  const resolution:ProfileResolution=await createRuntimeResolution({installAnchor:anchor,profile});
  if(!(resolution instanceof ProfileRuntimeResolution)||resolution.profileDir!==profileDir)throw invalid();
  if(resolution.localPackageNames.includes(standardPackage)||
     resolution.bundlePlugins.some(row=>row.name===standardPackage))throw shadowed();
  const [entry,...other]=resolution.entries.filter(row=>row.name===standardPackage);
  if(!entry||other.length||entry.scope!=='installation'||entry.declarer!==anchor||
     entry.version!=='0.1.0'||await realpath(entry.packageDir)!==dirname(expected))throw invalid();

  // Reuse native PluginPackages rather than recoding the original ESM routing.
  // It installs only its own in-process resolver/worker metadata, and disposal
  // restores those in the same pre-boot scope. It loads no row or service.
  const probe=new Context();
  try{
    await probe.plugin(PluginPackages,{resolution}).await();
    const service=probe.get('pluginPackages');
    if(!(service instanceof PluginPackages)||service.resolution!==resolution)throw invalid();
    const selected=service.packageOf(standardPackage,pathToFileURL(join(profileDir,'cordis.yml')).href);
    if(!selected||selected.name!==standardPackage||selected.version!=='0.1.0'||
       await realpath(selected.manifestPath)!==expectedManifest)throw shadowed();
  }finally{await probe.fiber.dispose();}
}

/**
 * In-process entry for a separately reviewed native PAIR 0.3 installation.
 * It owns no issuer or Standard engine implementation and is not executable
 * from CLI, environment, web, saved state or IPC. Importing it does nothing.
 */
export async function startReviewedStandard091NativeProfile(request:StartRequest):Promise<OwnedNativeProfile>{
  const {resourcesRoot,externalReview,hostLifetime,installAnchor,prepareProfile,startOwned}=request;
  return await bootReviewedStandard091Production({resourcesRoot,externalReview,hostLifetime},
    async({composition,hostLifetime})=>{
      if(typeof startOwned!=='function'||typeof prepareProfile!=='function')throw invalid();
      const anchor=await inSealedResources(resourcesRoot,installAnchor);
      if(basename(anchor)!=='package.json')throw invalid();
      const manifest=JSON.parse(await readFile(anchor,'utf8'));
      if(manifest?.name!=='@pair/agent-runtime'||manifest.version!=='0.3.0-alpha.1')throw invalid();

      const product=dirname(anchor), installed=createRequire(anchor);
      const standard=installed.resolve('@pair/kb-standard');
      if(standard!==installed.resolve('@pair/kb-standard/cordis'))throw invalid();
      const [profileBoot,cordis,knowledgePatch]=await Promise.all([
        inSealedResources(resourcesRoot,join(product,'lib/profile-boot.js')),
        inSealedResources(resourcesRoot,standard),
        inSealedResources(resourcesRoot,join(product,'pair-overlays/30-knowledge.patch.yml')),
      ]);
      const [{runProfile},{stageOwnedStandard091Profile}]=await Promise.all([
        import(pathToFileURL(profileBoot).href),import(pathToFileURL(cordis).href),
      ]);
      if(typeof runProfile!=='function'||typeof stageOwnedStandard091Profile!=='function')throw invalid();
      hostLifetime.throwIfAborted();
      const options=await prepareProfile(anchor,hostLifetime);
      hostLifetime.throwIfAborted();
      if(options.resolvedProfile?.installAnchor!==anchor||options.patchFiles.includes(knowledgePatch))throw invalid();
      await assertStandard091NativeProfileBinding(resourcesRoot,anchor,options.resolvedProfile.profile);
      hostLifetime.throwIfAborted();

      const stage=stageOwnedStandard091Profile(options.environment,{
        composition,hostLifetime,startOwned:(signal:AbortSignal)=>startOwned(composition,signal),
      }) as {active():boolean;withdraw():void;drain():Promise<void>};
      let running:NativeRun|undefined;
      const close=orderedStandard091Shutdown(()=>stage.drain(),()=>{
        const owned=running;
        if(owned)return Promise.resolve().then(()=>owned.shutdown.shutdown(0));
      });
      // The approved outer owner awaits the same close() and gets its error;
      // abort listeners themselves do not leak a rejected promise.
      const onAbort=()=>{void close().catch(()=>{});};
      const unwatch=()=>hostLifetime.removeEventListener('abort',onAbort);
      hostLifetime.addEventListener('abort',onAbort,{once:true});
      try{
        hostLifetime.throwIfAborted();
        running=await runProfile({...options,patchFiles:[...options.patchFiles,knowledgePatch]}) as NativeRun;
        hostLifetime.throwIfAborted();
        if(!stage.active())throw invalid();
        running.ctx.effect(()=>unwatch,'pair-kb-standard: native host lifetime');
        return Object.freeze({ctx:running.ctx,close});
      }catch(error){
        unwatch();
        try{await close();}catch(cleanup){throw new AggregateError([error,cleanup],'PAIR native Standard startup and shutdown failed');}
        throw error;
      }finally{stage.withdraw();}
    });
}

type FirstRunRequest=Omit<StartRequest,'startOwned'> & Readonly<{
  firstRun:Readonly<{mode:'initialize-new-store';emptyDirectory:string}>;
}>;

/** The outside review is still mandatory. There is no default first-run selection,
 * release issuer, active-profile adoption or startup side effect on import. */
export async function startReviewedStandard091FreshNativeProfile(request:FirstRunRequest):Promise<OwnedNativeProfile>{
  const {firstRun,...installation}=request;
  return await startReviewedStandard091NativeProfile({...installation,startOwned:async(composition,lifetime)=>{
    if(firstRun?.mode!=='initialize-new-store')throw invalid();
    const {bootReviewedFreshStandard091,takeFreshStandard091CordisRun}=await import('./standard-091-fresh-owner.ts');
    const run=await bootReviewedFreshStandard091(composition,{
      mode:firstRun.mode,emptyDirectory:firstRun.emptyDirectory,lifetime,
    });
    try{return takeFreshStandard091CordisRun(run);}
    catch(error){
      try{await run.close();}catch(cleanup){throw new AggregateError([error,cleanup],'PAIR first Standard owner could not be bound');}
      throw error;
    }
  }});
}
