/** Canonical publication digests and the single latest-evidence rule. @module */
import { createHash } from 'node:crypto'
import type { PublishedEntry, PublishedItem, PublishedUseCase, PublicationEvidence, PublicationTarget } from './publication-types.ts'

type CanonicalValue = object | string | number | boolean

function canonical(value: CanonicalValue): string {
  if (Array.isArray(value)) return `[${value.map((entry: CanonicalValue) => canonical(entry)).join(',')}]`
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, CanonicalValue | undefined>)
      .filter((entry): entry is [string, CanonicalValue] => entry[1] !== undefined)
      .sort(([a], [b]) => a < b ? -1 : 1)
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** Hash a publication value with stable property order.
 * @param value - Parsed publication object.
 * @returns SHA-256 digest.
 */
export function canonicalDigest(value: object): string { return createHash('sha256').update(canonical(value)).digest('hex') }

/** Hash the delivery fields that bind evidence to exact bytes and invocation meaning.
 * @param item - Exact reviewed delivery.
 * @returns Stable delivery fingerprint.
 */
export function itemFingerprint(item: PublishedItem): string { return canonicalDigest({ id: item.id, version: item.version, type: item.type,
  delivery: item.delivery, compatibility: item.compatibility }) }

/** Bind an entry to exact delivery bytes, invocation meaning and the use case's input/output/scope revision.
 * @param useCase - Owning reviewed task definition.
 * @param entry - Entry referencing the reviewed delivery.
 * @param item - Exact delivery record.
 * @returns SHA-256 used by technical and business evidence; display-only titles and authorship are excluded.
 */
export function fingerprintEntry(useCase: PublishedUseCase, entry: PublishedEntry, item: PublishedItem): string {
  return canonicalDigest({ useCaseId: useCase.id, definitionVersion: useCase.definitionVersion, inputs: useCase.inputs,
    outputs: useCase.outputs, scope: useCase.scope, entryId: entry.id, integration: entry.integration,
    delivery: itemFingerprint(item) })
}

/** Decide whether the latest evidence for one exact fingerprint and target is current.
 * @param checks - All technical or business checks associated with an entry.
 * @param fingerprint - Exact use-case/delivery/entry fingerprint.
 * @param target - Exact PAIR version, interfaces and platform.
 * @param at - Evaluation time.
 * @returns Whether the latest check at or before `at` passed and remains valid; tied disagreement is not current.
 */
export function evidenceCurrent(
  checks: readonly PublicationEvidence[], fingerprint: string, target: PublicationTarget, at: string,
): boolean {
  const matching = checks.filter(check => check.fingerprint === fingerprint && canonical(check.target) === canonical(target)
    && Date.parse(check.checkedAt) <= Date.parse(at))
  const latest = Math.max(...matching.map(check => Date.parse(check.checkedAt)))
  const last = matching.filter(check => Date.parse(check.checkedAt) === latest)
  return last.length > 0 && last.every(check => check.result === 'passed' && Date.parse(at) <= Date.parse(check.validUntil))
}
