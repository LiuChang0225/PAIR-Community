import type { IncomingMessage, ServerResponse } from 'node:http'

export interface OwnedStandardDocumentOperations {
  catalog(): unknown | Promise<unknown>
  select(input: unknown, signal: AbortSignal): unknown | Promise<unknown>
  documents(input: unknown, signal: AbortSignal): unknown | Promise<unknown>
  inspect(input: unknown, signal: AbortSignal): unknown | Promise<unknown>
  original(input: unknown, signal: AbortSignal): unknown | Promise<unknown>
  versions(input: unknown, signal: AbortSignal): unknown | Promise<unknown>
}

/** All six callbacks must already be bound to the admitted owner and library. */
export function createOwnedStandardDocumentsHttp(
  operations: OwnedStandardDocumentOperations, ownerLifetime: AbortSignal,
): Readonly<{
  handle(req: IncomingMessage, res: ServerResponse, origin: string): Promise<boolean>
}>
