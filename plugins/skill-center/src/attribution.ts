/** Product default for integration display attribution, separate from identity and source verification. @module */
/** Default explicitly selected by the product owner; not a fabricated PublicationPerson record. */
export const defaultIntegrationAuthor = 'PAIR Team'

/** Resolve the displayed integration author without replacing an explicit declaration.
 * @param author - Declared internal integration author, never a brand, source owner or inferred maintainer.
 * @returns The exact nonblank declaration, or the product default when unspecified.
 */
export function resolveIntegrationAuthor(author?: string | null): string {
  return author?.trim() ? author : defaultIntegrationAuthor
}
