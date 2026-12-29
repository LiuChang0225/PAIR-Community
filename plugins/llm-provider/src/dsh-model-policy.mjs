// Policy at the DSH host boundary. DSH still owns profile validation,
// persistence, credential lookup, model discovery and transport.
import { listPlatforms } from './core.mjs';

const approved = new Set(listPlatforms().map(({ id }) => id));

export function isPairModelProvider(id) {
  return approved.has(id);
}

export function selectPairModelProfiles(profiles) {
  return Object.fromEntries(Object.entries(profiles).filter(([id]) => isPairModelProvider(id)));
}
