// Server-side example. Mount behind the host's existing authenticated settings
// routes and CSRF protection. Never expose provider credentials to the browser.
export function createModelSettings({
  getProviderService, canManageModels, authorizeModel, getDefault, saveDefault,
}) {
  for (const dependency of [getProviderService, canManageModels, authorizeModel, getDefault, saveDefault]) {
    if (typeof dependency !== 'function') throw new TypeError('MODEL_SETTINGS_HOST_DEPENDENCY_REQUIRED');
  }

  async function forSettings(principal) {
    if (!principal || (await canManageModels(principal)) !== true) {
      throw new Error('MODEL_SETTINGS_FORBIDDEN');
    }
    // The authenticated request selects the service; never accept an arbitrary
    // provider endpoint, account ID, or credential as a request parameter.
    return getProviderService(principal);
  }

  async function ownedCatalog(service, principal, platform, signal) {
    const row = service.resolvePlatform(platform);
    const result = await service.listModels(row.id, { signal });
    const models = [];
    for (const model of result.models) {
      if (await authorizeModel(principal, row.id, model.id) === true) models.push(model);
    }
    return { ...result, models };
  }

  return Object.freeze({
    async view(principal, platform, { signal } = {}) {
      const service = await forSettings(principal);
      const providers = service.listPlatforms().map(({ id, label, auth }) => ({ id, label, auth }));
      return {
        providers,
        selection: await ownedCatalog(service, principal, platform, signal),
        newSessionDefault: await getDefault(principal),
      };
    },

    async testConnection(principal, platform, model, { signal } = {}) {
      const service = await forSettings(principal);
      try {
        const budget = AbortSignal.timeout(15_000);
        const bounded = signal ? AbortSignal.any([signal, budget]) : budget;
        const selection = await ownedCatalog(service, principal, platform, bounded);
        if (selection.state !== 'ready') return { state: selection.state };
        if (!selection.models.some(row => row.id === model)) return { state: 'model-unavailable' };
        let hasReply = false;
        let completed = false;
        for await (const event of service.streamText({
          platform, model, text: 'Reply with OK.', signal: bounded,
        })) {
          if (event.type === 'text-delta' && event.text.trim()) hasReply = true;
          if (event.type === 'done' && event.reason === 'stop') completed = true;
        }
        return { state: hasReply && completed ? 'connected' : 'no-complete-reply' };
      } catch (error) {
        if (signal?.aborted) throw error;
        if (['signin-required', 'unreachable', 'unconfigured'].includes(error?.state)) {
          return { state: error.state };
        }
        return { state: 'connection-failed' };
      }
    },

    async setNewSessionDefault(principal, platform, model, { signal } = {}) {
      const service = await forSettings(principal);
      const selection = await ownedCatalog(service, principal, platform, signal);
      if (!selection.models.some(row => row.id === model)) throw new Error('MODEL_SETTINGS_MODEL_UNAVAILABLE');
      // Persist the preference used only when creating a new conversation.
      // The host must not mutate an active/existing session from this operation.
      await saveDefault(principal, { platform, model });
      return { platform, model };
    },
  });
}
