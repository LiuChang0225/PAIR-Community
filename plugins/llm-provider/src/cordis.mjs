import { createProviderService } from './core.mjs';

export const pairLlmProvider = {
  name: 'pair-llm-provider',
  apply(ctx, { register, service = createProviderService() }) {
    ctx.effect(() => {
      const release = register(service);
      if (typeof release !== 'function') throw new TypeError('PAIR_PROVIDER_DISPOSER_REQUIRED');
      return release;
    });
  },
};
