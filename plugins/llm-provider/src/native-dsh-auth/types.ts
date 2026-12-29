// Host-only public options and notices: never include an access token.
export interface AzureLoginOptions {
  tenantId?: string
  clientId?: string
  resource?: string
  loginMode?: 'browser'|'device-code'
}
export interface AzureSsoOptions extends AzureLoginOptions {
  autoLogin?: boolean
  refreshBufferMs?: number
  entraAccount?: { tenantId:string; clientId:string; user:string; accountFingerprint:string; subscriptionId?:string }
  subscriptionId?: string
}
export type AzureLoginUpdate={kind:'notice';url?:string;code?:string}|{kind:'authorized'}
export type AzureSsoStatus={authorized:boolean}
