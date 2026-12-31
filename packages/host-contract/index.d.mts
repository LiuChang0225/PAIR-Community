/** PAIR qualification facade; the native Cordis ABI remains authoritative. */
export interface NativeHostMetadata {
  readonly name: string
  readonly version: string
}
export interface NativeAppBootCompatibility {
  getDshRuntimeVersion(): string
  evaluatePluginCompatibility(manifest: object, exemptions: Readonly<Record<string, readonly string[]>>, runtimeVersion: string): unknown | undefined
}
export interface NativeContribution {
  readonly name: `@pair/${string}`
  readonly clientModules: readonly string[]
  readonly hostServices: readonly string[]
  readonly uiSlots: readonly string[]
  readonly entry: `./${string}`
  readonly clientEntry: `./${string}`
}
export interface NativePluginReceipt {
  readonly schema: 1
  readonly plugin: string
  readonly pluginVersion: string
  readonly hostSdk: string
  readonly cordis: string
  readonly patch: string
  readonly entry: string
  readonly clientEntry: string
  readonly observedNativePackages: Readonly<Record<string,string>>
  readonly compatibility: 'native-compatible'
  readonly activation: 'not-observed'
}
export const nativeHostContract: Readonly<{schema:1;hostSdk:'0.4.0-rc.1';cordis:'4.3.0';schemastery:'3.21.0'}>
export const meetingNativeContribution: NativeContribution
export function checkNativeContribution(options: {
  native: NativeAppBootCompatibility
  resolveHostPackage(name: string): NativeHostMetadata | undefined
  manifest: object
  contribution: NativeContribution
}): NativePluginReceipt
