/** Connector directory distinguishes actionable Host entries from upstream references. @module */
import { useId, type ReactNode } from 'react'
import clsx from 'clsx'
import { IconApiOutlineRegular, IconChevronRightOutlineRegular, IconLinkOutlineRegular, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { resolveIntegrationAuthor } from '../attribution.ts'
import type { ContentItemView } from '../types.ts'
import { CONNECTOR_IDENTITIES, CONNECTOR_SOURCE_LABELS, type ConnectorIdentity } from './connector-identities.ts'
import { catalogSummary } from './catalog-copy.ts'
import { SkillArtwork } from './SkillArtwork.tsx'
import { readinessTone, type Translate } from './presentation.ts'
import css from './ConnectorDirectory.module.css'

/** Use the same reviewed artwork in the directory and its inspector. */
export function ConnectorMark({ identity }: { identity: ConnectorIdentity }): ReactNode {
  return <span className={clsx(css.mark, identity.markTone === 'dark' && css.markDark,
    (identity.marks?.length ?? 0) > 1 && css.markGroup)} aria-hidden="true">
    {identity.marks?.length ? identity.marks.map(mark => <img key={mark} src={'/pair/connectors/' + mark} alt="" />)
      : identity.fallbackLabel ?? <IconApiOutlineRegular size={22} />}
  </span>
}

function ConnectorTile({ name, description, action, context, artwork, onOpen, selected, guide = false }: {
  name: string
  description: string
  action: string
  context: ReactNode
  artwork: ReactNode
  onOpen: () => void
  guide?: boolean
  selected: boolean
}): ReactNode {
  const id = useId()
  return <li>
    <button type="button" className={clsx(css.card, guide && css.guide)} aria-expanded={selected}
      aria-labelledby={id + '-name ' + id + '-action'} aria-describedby={id + '-desc ' + id + '-state'} onClick={onOpen}>
      {artwork}
      <span className={css.copy}>
        <span className={css.name} id={id + '-name'}>{name}</span>
        <span className={css.description} id={id + '-desc'}>{description}</span>
      </span>
      <span hidden={guide} className={css.meta} id={id + '-state'}>{context}</span>
      <span id={id + '-action'} className={css.cardAction}>
        {action}{guide ? <IconChevronRightOutlineRegular size={13} /> : null}
      </span>
    </button>
  </li>
}

function ConnectorGroup({ name, count, description, children }: {
  name: string
  count: number
  description?: string
  children: ReactNode
}): ReactNode {
  const id = useId()
  if (count === 0) return null
  return <section className={css.group} aria-labelledby={id}>
    <header className={css.groupHead}>
      <h2 id={id}>{name}</h2><span className={css.groupCount}>{count}</span>
      {description === undefined ? null : <p>{description}</p>}
    </header>
    <ul className={css.cards}>{children}</ul>
  </section>
}

/** Browse Host connectors and explicitly unimplemented software references.
 * @param props - Host items, viewing filters and preparation callbacks.
 * @returns Groups with one detail entry per card; opening never installs or connects.
 */
export function ConnectorDirectory({ items, search, connectedOnly, selected, onSelect, onPrepare, t }: {
  items: readonly ContentItemView[]
  search: string
  connectedOnly: boolean
  selected: string | undefined
  onSelect: (item: ContentItemView) => void
  onPrepare: (identity: ConnectorIdentity) => void
  t: Translate
}): ReactNode {
  const query = search.trim().toLocaleLowerCase()
  const matches = (values: readonly string[]): boolean => query === '' || values.some(value => value.toLocaleLowerCase().includes(query))
  const published = items.filter(item => item.type === 'mcp' && (!connectedOnly || item.readiness === 'ready')
    && matches([item.name, item.description, catalogSummary(item, t), item.owner, resolveIntegrationAuthor(item.integrationAuthor),
      ...(item.authors ?? []), ...(item.tags ?? [])]))
  const mine = published.filter(item => item.installation !== undefined)
  const templates = published.filter(item => item.installation === undefined)
  const references = connectedOnly ? [] : CONNECTOR_IDENTITIES.filter(identity => matches([
    t(`connector.${identity.id}.name`), t(`connector.${identity.id}.description`), identity.brand,
    identity.sourceOwner ?? '', ...(identity.requirements ?? []).map(key => t(key)),
  ]))
  const publishedCard = (item: ContentItemView): ReactNode => <ConnectorTile key={item.id}
    name={item.name} description={catalogSummary(item, t)} selected={selected === item.id}
    artwork={<SkillArtwork id={item.id} size={36} fallback={<IconApiOutlineRegular size={21} />} />}
    context={<Tag tone={readinessTone(item.readiness)}>{t(`readiness.${item.readiness}`)}</Tag>}
    action={t(item.installation === undefined ? 'connectorOpenConfig' : 'connectorOpenManage')} onOpen={() => { onSelect(item) }} />
  return <section className={css.directory} aria-label={t('connectorDirectory')}>
    {published.length === 0 && references.length === 0 ? <div className={css.empty}>
      <IconLinkOutlineRegular size={32} aria-hidden="true" />
      <h2>{t(connectedOnly && !query ? 'noConnectedTools' : 'noResults')}</h2>
      <p>{t(connectedOnly && !query ? 'noConnectedToolsHelp' : 'noResultsBody')}</p>
    </div> : null}
    <ConnectorGroup name={t('connectorMine')} count={mine.length}>
      {mine.map(publishedCard)}
    </ConnectorGroup>
    <ConnectorGroup name={t('connectorTemplates')} count={templates.length}>
      {templates.map(publishedCard)}
    </ConnectorGroup>
    <ConnectorGroup name={t('connectorReferences')} count={references.length} description={t('connectorReferencesHint')}>
      {references.map(identity => <ConnectorTile key={identity.id} guide
        name={t(`connector.${identity.id}.name`)}
        description={t(`connector.${identity.id}.description`)}
        artwork={<ConnectorMark identity={identity} />} selected={selected === identity.id}
        context={t(CONNECTOR_SOURCE_LABELS[identity.kind])} action={t('connectorOpenReference')} onOpen={() => { onPrepare(identity) }} />)}
    </ConnectorGroup>
  </section>
}
