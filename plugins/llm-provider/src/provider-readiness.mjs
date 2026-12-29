export class ProviderNotReadyError extends Error {
  constructor(state) {
    super('PAIR_PROVIDER_NOT_READY');
    this.state = state;
  }
}

export async function readApiKey(getApiKey, signal, isUsable) {
  signal?.throwIfAborted();
  let key, unsubscribe;
  try {
    const pending = getApiKey({ signal });
    // The caller can stop waiting even if the host store cannot cancel a read.
    const cancelled = signal && new Promise((_, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      unsubscribe = () => signal.removeEventListener('abort', abort);
      if (signal.aborted) abort();
    });
    key = cancelled ? await Promise.race([pending, cancelled]) : await pending;
  } catch {
    signal?.throwIfAborted();
    return { state: 'unreachable' };
  } finally {
    unsubscribe?.();
  }
  signal?.throwIfAborted();
  return isUsable(key) ? { state: 'ready', key } : { state: 'signin-required' };
}
