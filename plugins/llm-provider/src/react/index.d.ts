import type {ReactNode} from 'react';

export type ProviderId='github-copilot'|'azure'|'qwen-bailian'|'opencode-go';
export type CredentialState={configured:boolean;source?:string;[key:string]:unknown};
export type ProviderRow={
  entry:{provider:ProviderId;displayName:string;settingsNs:string;settingsPath:readonly string[];active:boolean;
    declared?:boolean;defaultBaseURL?:string;baseURLEnv?:readonly string[];nativeAuth?:unknown;error?:string};
  configured:boolean;removable:boolean;adapterNs:string;apiKeyEnv:string|undefined;
  credential:CredentialState|undefined;derivedCredential?:CredentialState;
  credentialChecks?:Readonly<Record<string,CredentialState>>;
};
export type NamespaceView={ns:string;revision:number;schema:unknown;[key:string]:unknown};
export type ModelsSnapshot={
  status:'idle'|'loading'|'ready'|'error';error:string|null;credentialError:string|null;writable:boolean;
  rows:readonly ProviderRow[];namespaces:ReadonlyMap<string,NamespaceView>;
};
export type SettingsPathOperation={op:'set';path:string[];value:unknown}|{op:'unset';path:string[]};
export type SettingsWriteOutcome={kind:'written';view:NamespaceView}|{kind:'conflict'|'refused';message:string};
export type ModelDiscoveryOutcome={kind:'found';models:readonly {[field:string]:unknown}[]}|{kind:'refused';message:string};
export type AccountProvider='github-copilot'|'azure';
export type AccountEvent={kind:'device';provider:AccountProvider;label:string;url:string;code?:string}|
  {kind:'outcome';status:'authorized'|'cancelled'|'failed'};
export interface ProviderModelsHost {
  getSnapshot():ModelsSnapshot;
  subscribe(listener:()=>void):()=>void;
  load():Promise<unknown>;
  schema:{
    rehydrate(serialized:unknown):unknown;
    validate(schema:unknown,draft:unknown):string|undefined;
    nodeAtPath(schema:unknown,path:readonly string[]):unknown;
    getPath(value:unknown,path:readonly string[]):unknown;
    hasPath(value:unknown,path:readonly string[]):boolean;
    setPath(value:Record<string,unknown>,path:readonly string[],next:unknown):Record<string,unknown>;
    deletePath(value:Record<string,unknown>,path:readonly string[]):Record<string,unknown>;
  };
  operations:{
    storeCredential(ref:string,value:string):Promise<string|undefined>;
    removeCredential(ref:string):Promise<string|undefined>;
    writeSettings(ns:string,ops:SettingsPathOperation[],expectedRevision:number|undefined):Promise<SettingsWriteOutcome>;
    discoverModels(ns:string,request:object):Promise<ModelDiscoveryOutcome>;
    accounts?:{
      status(provider:AccountProvider,signal:AbortSignal):Promise<{authorized:boolean}>;
      login(provider:AccountProvider,signal:AbortSignal):Promise<AsyncIterable<AccountEvent>>;
    };
  };
}
export function ProviderModelsSettings(props:{host:ProviderModelsHost;language?:'en'|'zh'}):ReactNode;
export function createProviderModelsSchema():ProviderModelsHost['schema'];
