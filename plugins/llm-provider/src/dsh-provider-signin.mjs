// Model settings transport: only official device sign-in notices cross the
// boundary. Cordis AuthorizationService remains the single owner of the flow.
const routes = new Set(['github-copilot', 'azure']);
const pages = {
  'github-copilot': new Set(['https://github.com/login/device']),
  azure: new Set(['https://microsoft.com/devicelogin', 'https://www.microsoft.com/devicelogin',
    'https://login.microsoftonline.com/common/oauth2/deviceauth']),
};
const labels = { 'github-copilot': 'GitHub Copilot', azure: 'Azure OpenAI' };

export function nativeProviderSignin({begin, keyFor, status, signal: lifetime}) {
  const route = (provider) => {
    if (!routes.has(provider)) throw new Error('PAIR_ACCOUNT_PROVIDER_UNSUPPORTED');
    return provider;
  };
  return {
    async status(provider, signal) {
      const selected = route(provider);
      const active = signal ? AbortSignal.any([signal,lifetime]) : lifetime;
      active.throwIfAborted();
      const authorized = await status(selected,active);
      active.throwIfAborted();
      if(authorized&&typeof authorized==='object'&&['matched','missing','unknown'].includes(authorized.state))
        return {authorized:authorized.state==='matched',state:authorized.state,reason:authorized.reason};
      return {authorized: authorized === true};
    },
    async *login(provider, request) {
      const selected = route(provider);
      const stop = new AbortController();
      const signal = AbortSignal.any([stop.signal,lifetime,request]);
      signal.throwIfAborted();
      let pending;
      let result;
      let changed = Promise.withResolvers();
      const wake = () => changed.resolve();
      let displayed = '';
      const interaction = {
        notify(notice) {
          if(signal.aborted) return;
          const url = typeof notice?.url === 'string' && notice.url.length < 300 ? URL.parse(notice.url) : null;
          if (!url || url.username || url.password || url.search || url.hash || !pages[selected].has(url.href)) return;
          // Pi may put GitHub's device code in the instruction string; extract
          // only its exact formatted code, never forward free-form notices.
          const code = [notice.code, typeof notice.message === 'string' ? notice.message.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/u)?.[0] : undefined]
            .find(value => typeof value === 'string' && /^[A-Z0-9-]{4,18}$/u.test(value));
          if (!code && displayed.startsWith(url.href+'|')) return;
          const marker = url.href+'|'+(code??'');
          if (marker === displayed) return;
          displayed=marker;
          pending={kind:'device',provider:selected,label:labels[selected],url:url.href,...(code&&{code})};
          wake();
        },
        prompt() { throw new Error('PAIR_ACCOUNT_DEVICE_FLOW_REQUIRES_OFFICIAL_SITE'); },
      };
      signal.addEventListener('abort',wake,{once:true});
      try {
        void Promise.resolve().then(() => begin({key:keyFor(selected),method:'oauth',interaction,signal}))
          .then((value) => {result=value?.status==='authorized'?'authorized':'cancelled';wake();},
            () => {result=signal.aborted?'cancelled':'failed';wake();});
        while (!signal.aborted) {
          if(pending){const next=pending;pending=undefined;yield next;continue;}
          if(result){yield {kind:'outcome',status:result};return;}
          changed=Promise.withResolvers();await changed.promise;
        }
      } finally {
        signal.removeEventListener('abort',wake);
        stop.abort();
      }
    },
  };
}
