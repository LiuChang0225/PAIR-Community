/** Local editing and explicit submission of MCP connection settings. @module */
import { useId, useState, type ReactNode } from 'react'
import { Button, IconLoadingOutlineRegular, Input, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ConnectorConfig, ContentItemView, SkillCenterAction } from '../types.ts'
import type { SkillCenterKey } from './locales.ts'
import type { Translate } from './presentation.ts'
import css from './SkillCenterPage.module.css'

type Transport = ConnectorConfig['transport']

function initialTransport(item: ContentItemView, hint?: Transport): Transport {
  const configured = item.installation?.connector
  if (configured !== undefined) return configured.transport
  if (hint !== undefined) return hint
  if (item.install.kind === 'http') return 'streamable-http'
  return item.id === 'filesystem-mcp' ? 'filesystem' : 'stdio'
}

/** Edit connection values; credential material never comes back from the Host.
 * @param props - Selected installation, initial unsaved transport hint, localized fields and one action callback.
 * @returns The inline form; a saved connector always takes precedence over the transport hint.
 */
export function ConnectorForm({ item, busy, configuring = false, transportHint, perform, t }: {
  item: ContentItemView
  busy: boolean
  configuring?: boolean
  transportHint?: Transport | undefined
  perform: (action: SkillCenterAction) => Promise<boolean>
  t: Translate
}): ReactNode {
  const id = useId()
  const configured = item.installation?.connector
  const [transport, setTransport] = useState<Transport>(() => initialTransport(item, transportHint))
  const [directory, setDirectory] = useState(configured?.transport === 'filesystem' ? configured.directory : '')
  const [command, setCommand] = useState(configured?.transport === 'stdio' ? configured.command : '')
  const [args, setArgs] = useState(configured?.transport === 'stdio' ? configured.args.join('\n') : '')
  const [cwd, setCwd] = useState(configured?.transport === 'stdio' ? configured.cwd : '')
  const [url, setUrl] = useState(configured?.transport === 'streamable-http' ? configured.url : item.install.kind === 'http' ? item.install.path : '')
  const [headerName, setHeaderName] = useState(configured?.transport === 'streamable-http' ? configured.headerName : 'Authorization')
  const [secret, setSecret] = useState('')
  const [error, setError] = useState<SkillCenterKey | null>(null)
  const transports: { value: Transport; label: string }[] = [
    { value: 'filesystem', label: t('transport.filesystem') },
    { value: 'stdio', label: t('transport.stdio') },
    { value: 'streamable-http', label: t('transport.streamable-http') },
  ]
  const credentialSaved = configured?.transport === 'streamable-http' && configured.credentialConfigured === true

  const submit = async (): Promise<void> => {
    if (busy) return
    let connector: ConnectorConfig
    switch (transport) {
      case 'filesystem':
        if (directory.trim() === '') { setError('fieldRequired'); return }
        connector = { transport, directory: directory.trim() }
        break
      case 'stdio':
        if (command.trim() === '' || cwd.trim() === '') { setError('fieldRequired'); return }
        connector = { transport, command: command.trim(), args: args.split('\n').filter(value => value !== ''), cwd: cwd.trim() }
        break
      case 'streamable-http': {
        let address: URL
        try { address = new URL(url.trim()) } catch (_error) {
          // The native URL parser rejects invalid string addresses with TypeError.
          setError('fieldUrl'); return
        }
        if (address.protocol !== 'http:' && address.protocol !== 'https:') { setError('fieldUrl'); return }
        if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(headerName.trim())) { setError('fieldHeader'); return }
        connector = { transport, url: url.trim(), headerName: headerName.trim() }
        break
      }
    }
    setError(null)
    const accepted = await perform({ action: 'configure', id: item.id, connector, ...transport === 'streamable-http' && secret !== '' ? { secret } : {} })
    if (accepted) setSecret('')
  }

  return <section className={css.detailSection}>
    <h3>{t('configure')}</h3>
    <p className={css.hint}>{t('configureIntro')}</p>
    <form className={css.form} onSubmit={(event) => { event.preventDefault(); void submit() }}>
      <span className={css.fieldLabel}>{t('transport')}</span>
      <SegmentedControl id={`${id}-transport`} className={css.transport} label={t('transport')} value={transport} options={transports}
        disabled={busy} onChange={(value) => { setTransport(value); setSecret(''); setError(null) }} />
      <div role="tabpanel" id={`${id}-transport-${transport}-panel`} aria-labelledby={`${id}-transport-${transport}`} className={css.form}>
        {transport === 'filesystem' ? <label className={css.field}>
          <span>{t('directory')}</span>
          <Input value={directory} aria-label={t('directory')} aria-describedby={`${id}-directory-hint`} required disabled={busy} autoComplete="off" placeholder={t('directoryPlaceholder')} onChange={(event) => { setDirectory(event.currentTarget.value) }} />
          <small id={`${id}-directory-hint`} className={css.hint}>{t('directoryHint')}</small>
        </label> : transport === 'stdio' ? <>
          <label className={css.field}><span>{t('command')}</span>
            <Input value={command} required disabled={busy} autoComplete="off" placeholder={t('commandPlaceholder')} onChange={(event) => { setCommand(event.currentTarget.value) }} />
          </label>
          <label className={css.field}><span>{t('args')}</span>
            <textarea className={css.textarea} rows={3} disabled={busy} spellCheck={false} value={args}
              onChange={(event) => { setArgs(event.currentTarget.value) }} />
          </label>
          <label className={css.field}><span>{t('cwd')}</span>
            <Input value={cwd} required disabled={busy} autoComplete="off" onChange={(event) => { setCwd(event.currentTarget.value) }} />
          </label>
        </> : <>
          <label className={css.field}><span>{t('url')}</span>
            <Input type="url" value={url} required disabled={busy} autoComplete="off" onChange={(event) => { setUrl(event.currentTarget.value) }} />
          </label>
          <label className={css.field}><span>{t('headerName')}</span>
            <Input value={headerName} required disabled={busy} autoComplete="off" onChange={(event) => { setHeaderName(event.currentTarget.value) }} />
          </label>
          <label className={css.field}><span>{t('secret')}</span>
            <Input type="password" aria-label={t('secret')} value={secret} disabled={busy} autoComplete="new-password" placeholder={credentialSaved ? t('secretSaved') : t('secretPlaceholder')}
              onChange={(event) => { setSecret(event.currentTarget.value) }} />
            {credentialSaved ? <small className={css.hint}>{t('secretSaved')}</small> : null}
          </label>
        </>}
      </div>
      <div className={css.formError} role={error === null ? undefined : 'alert'}>{error === null ? null : t(error)}</div>
      <Button type="submit" variant="outline" size="sm" disabled={busy} aria-busy={configuring}
        icon={configuring ? <IconLoadingOutlineRegular size={14} className={css.spinner} /> : undefined}>
        {t(configuring ? 'testingConnection' : 'saveConnection')}
      </Button>
    </form>
  </section>
}
