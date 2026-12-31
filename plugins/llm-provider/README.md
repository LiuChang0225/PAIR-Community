# PAIR LLM Provider

The provider connects PAIR to an explicitly configured model account. It handles model configuration, authentication and model calls; the PAIR host owns conversations, tool approval, agent execution and user preferences. Merely installing the plugin does not connect an account, start an inference request or grant cloud permissions.

## Code map

- [Core entry](src/core.mjs) and [package exports](package.json) for Node hosts; [HTTP interface](src/http.mjs) and [Python example](examples/python/README.md) for application integrations. Standalone and hosted adapters are distinct; do not assume identical feature coverage.
- [Settings reference](examples/frontend-reference/) is an offline example. [Native settings integration](integrations/primary-settings/README.md) and [Azure setup](integrations/azure-shared-flow/README.md) use the host’s own settings window. Personal access, real credentials and subscription identifiers are not examples or requirements for local tests.
- [Cordis bundle](cordis-bundle/) follows the plugin lifecycle; [canonical host composition](../../packages/host-integration/provider/) owns the separate PAIR built-in route. Installing an additive plugin does not override another host’s built-in provider.

Existing provider names identify their respective services. GitHub Copilot, Azure OpenAI, Qwen and OpenCode Go have separate credential and capability contracts. Sign in with an authorized account, select a real deployment where necessary and test a connection only when intended. An inventory entry is not proof you can infer with that model.

## Qualification and license

Use the Node version in the parent repository and the test commands in this component’s [manifest](package.json). Local, mock and syntax checks do not establish whether an enterprise account, MFA policy or Windows package works. Only the Community Release for the tested version can make product-delivery claims. Keep private profiles and diagnostic screenshots out of public history.

PAIR-authored contributions are [MIT](LICENSE); keep [upstream notices](cordis-bundle/adapter/NOTICE.md) and each dependency’s original license. The npm publishing guard is independent of the source license.

## Current Community host candidate

The current canonical source build retains a single host-owned Provider and the native Models settings row. It is compiled using the pinned host SDK and checked-in reviewed source. The six-component cohort verifies current package bytes and paired wire identities. Windows source qualification is separate from real cloud-account testing, private deployment, and redistribution assessment.
