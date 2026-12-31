// PAIR host integration: display only the read-only status reported by Cordis.
// Never infer that a configured route is authenticated; never read the key.
import { useEffect, useState } from 'react'
import type { en } from './locales.ts'
import type { ProviderRow } from './store.ts'
import type { AccountProvider, ProviderAccountOperations } from './ProviderAccountControl.tsx'
import styles from './ModelsSection.module.css'

export function pairKeyStatus(row: ProviderRow): 'configured' | 'missing' | 'unbound' | 'unknown' | null {
  if (!['opencode-go', 'qwen-bailian'].includes(row.entry.provider)) return null
  const explicit = row.apiKeyEnv
  const checks = explicit === undefined
    ? (row.entry.nativeAuth?.env ?? []).filter(name => !row.entry.baseURLEnv?.includes(name)).map(name => row.credentialChecks?.[name]?.configured)
    : [(row.credential ?? row.credentialChecks?.[explicit])?.configured]
  if (checks.includes(true)) return 'configured'
  if (checks.includes(undefined)) return 'unknown'
  if (explicit === undefined && row.derivedCredential?.configured) return 'unbound'
  return checks.length || row.derivedCredential?.configured === false ? 'missing' : 'unknown'
}

type AccountState = Awaited<ReturnType<ProviderAccountOperations['status']>>
export function pairAccountStatusLabel(provider: AccountProvider, status: AccountState): keyof typeof en {
  if (status.state==='unknown') return status.reason==='timeout'?'pairAzureCliTimeout':status.reason==='network'?'pairAzureCliNetwork':'pairUnknown'
  if (status.state==='matched') return 'pairAzureAccountMatched'
  if (status.state==='missing') {
    if (status.reason==='not-installed') return 'pairAzureCliNotInstalled'
    if (status.reason==='unsupported-account') return 'pairAzureCliUnsupported'
    if (status.reason==='account-changed') return 'pairAzureAccountChanged'
    if (status.reason==='reauth-required'||status.reason==='signed-out') return 'pairAzureReauthRequired'
    return 'connectionCredentialMissing'
  }
  // Legacy responses do not contain a verified model call either.
  if(provider==='azure') return status.authorized?'connectionConfigured':'pairUnknown'
  return status.authorized?'copilotSavedAccount':'pairSignedOut'
}
export function PairAccountBadge({ provider, operations, revision, t }: {
  provider: AccountProvider; operations?: ProviderAccountOperations | undefined; revision: unknown; t: (key: keyof typeof en) => string
}) {
  const [label,setLabel]=useState<keyof typeof en>('pairChecking')
  useEffect(() => {
    const capability = operations as (ProviderAccountOperations & { supports?: (id: AccountProvider) => boolean }) | undefined
    if (!capability || capability.supports?.(provider) === false) { setLabel('pairUnknown'); return }
    const request = new AbortController()
    const publish = (s:keyof typeof en) => { if (!request.signal.aborted) setLabel(s) }
    publish('pairChecking')
    void capability.status(provider, request.signal).then(result=>publish(pairAccountStatusLabel(provider,result)),()=>publish('pairUnknown'))
    return () => request.abort()
  }, [provider, operations, revision])
  // Azure account metadata is deliberately neutral, even when matched.
  // Only the explicit selected-model connection test can verify inference.
  if(provider==='azure'||label==='pairChecking'||label==='pairUnknown')
    return <span className={styles['rowTag']}>{t(label)}</span>
  const ready=label==='copilotSavedAccount'
  return <span className={styles[ready?'accountStatus':'credentialMissing']}>
    <span aria-hidden="true" className={[styles['credentialDot'],styles[ready?'credentialDotConfigured':'credentialDotMissing']].join(' ')} />{t(label)}
  </span>
}
