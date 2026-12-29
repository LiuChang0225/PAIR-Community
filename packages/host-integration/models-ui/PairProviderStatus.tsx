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

type AccountState = 'loading' | 'unknown' | 'in' | 'out'
export function PairAccountBadge({ provider, operations, revision, t }: {
  provider: AccountProvider; operations?: ProviderAccountOperations | undefined; revision: unknown; t: (key: keyof typeof en) => string
}) {
  const [state, setState] = useState<AccountState>('loading')
  useEffect(() => {
    const capability = operations as (ProviderAccountOperations & { supports?: (id: AccountProvider) => boolean }) | undefined
    if (!capability || capability.supports?.(provider) === false) { setState('unknown'); return }
    const request = new AbortController()
    const publish = (s: AccountState) => { if (!request.signal.aborted) setState(s) }
    publish('loading')
    void capability.status(provider, request.signal).then(
      result => publish(result.authorized ? 'in' : 'out'), () => publish('unknown'))
    return () => request.abort()
  }, [provider, operations, revision])
  return state === 'loading' || state === 'unknown'
    ? <span className={styles['rowTag']}>{t(state === 'loading' ? 'pairChecking' : 'pairUnknown')}</span>
    : <span className={styles[state === 'in' ? 'accountStatus' : 'credentialMissing']}>
        <span aria-hidden="true" className={[styles['credentialDot'], styles[state === 'in' ? 'credentialDotConfigured' : 'credentialDotMissing']].join(' ')} />{t(state === 'in' ? provider === 'github-copilot' ? 'copilotSavedAccount' : 'accountSignedIn' : 'pairSignedOut')}
      </span>
}
