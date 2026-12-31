export interface NativeSystemPolicy{readonly identity:string;readonly content:string;readonly sha256:string}
export function nativeSystemPolicy(sections:readonly {name:string;order:number;text:string}[]):NativeSystemPolicy
export function sdkNativeSystemConfig(policy:NativeSystemPolicy):Readonly<{mode:'customize';sections:Readonly<{identity:Readonly<{action:'replace';content:string}>}>;content:string}>
export function nativeSystemPolicyFromEvents(events:readonly unknown[]):NativeSystemPolicy
export function isNativeSystemEvent(event:unknown):boolean
