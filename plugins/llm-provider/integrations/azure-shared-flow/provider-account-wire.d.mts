// Type the literal routes registered by the pinned, schema-validating
// provider-account-wire.mjs. Its generic upstream builder can't infer a
// discriminated method table from dynamically constructed JavaScript keys.
import type { Context } from '@deepseek-ai/cordis'
import type { AccountProvider, CheckProvider, ProviderAccountOperations } from './ProviderAccountControl.tsx'

import type {AzureSetupOperations,AzureSetupInput,SetupAccount} from './AzureSetupControl.tsx'

type SetupReturn<K extends keyof AzureSetupOperations> = Awaited<ReturnType<AzureSetupOperations[K]>>
type SetupReply<K extends keyof AzureSetupOperations> = {ok:true;value:SetupReturn<K>}|{ok:false;error:unknown}

type Client = Context['remote']
type Contribution = Parameters<Client['$mount']>[0]
type Args = { provider: AccountProvider }
type AccountState = Awaited<ReturnType<ProviderAccountOperations['status']>>
type CliState = Awaited<ReturnType<ProviderAccountOperations['azureCliStatus']>>
type CliReply = {ok:true;value:CliState}|{ok:false;error:unknown}
type Feed = Awaited<ReturnType<ProviderAccountOperations['login']>>
type ReadReply = { ok: true; value: AccountState } | { ok: false; error: unknown }
type CheckArgs = {provider: CheckProvider; model: string}
type CheckState = Awaited<ReturnType<ProviderAccountOperations['checkConnection']>>
type CheckReply = {ok:true;value:CheckState}|{ok:false;error:unknown}
type Method<T,A=Args> = { invoke(client: Client, args: A, signal: AbortSignal): Promise<T> }

export declare const accountRemote: Contribution & {
  readonly methods: {
    readonly 'pairProviderAccounts/azureSetupProbe':Method<SetupReply<'azureSetupProbe'>,{setupInput:AzureSetupInput}>
    readonly 'pairProviderAccounts/azureSetupLogin':Method<SetupReturn<'azureSetupLogin'>,{setupInput:AzureSetupInput}>
    readonly 'pairProviderAccounts/azureSetupConfirm':Method<SetupReply<'azureSetupConfirm'>,{setupSession:string;setupAccount:SetupAccount}>
    readonly 'pairProviderAccounts/azureSetupResources':Method<SetupReply<'azureSetupResources'>,{setupBinding:string;setupSubscription:string}>
    readonly 'pairProviderAccounts/azureSetupDeployments':Method<SetupReply<'azureSetupDeployments'>,{setupBinding:string;setupSubscription:string;setupEndpoint:string}>
    readonly 'pairProviderAccounts/azureSetupStage':Method<SetupReply<'azureSetupStage'>,{setupBinding:string;setupSubscription?:string;setupEndpoint:string}>
    readonly 'pairProviderAccounts/azureSetupCommit':Method<SetupReply<'azureSetupCommit'>,{setupTicket:string;setupRevision:number;setupModels:unknown[]}>
    readonly 'pairProviderAccounts/azureSetupCancel':Method<SetupReply<'azureSetupCancel'>,{setupHandle:string}>
    readonly 'pairProviderAccounts/checkConnection': Method<CheckReply,CheckArgs>
    readonly 'pairProviderAccounts/status': Method<ReadReply>
    readonly 'pairProviderAccounts/azureCliStatus': Method<CliReply>
    readonly 'pairProviderAccounts/login': Method<Feed>
  }
}
