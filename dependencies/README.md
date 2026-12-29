# Build dependencies

The pnpm bootstrap is a real pinned public npm input (its own exact lock is here). Normal dependency resolution is not replaced with an unreviewed mirror.

- DSH/Cordis source and workspace lock: [vendor](../vendor/README.md).
- Pi compiler and engine locks: [agent-factory](../packages/agent-factory).
- Pair-LLM-Provider source revision, output digests and approved private CI mirror: [host-integration](../packages/host-integration/provider).
- Pair-KB is not activated by the current product profiles. P2 integration must pin and test the separately maintained plugin and service.

The generated release source identity collects these authoritative locks, without defining a second version of their content. Use `node scripts/pair-release-manifest.mjs source <PAIR tag>` in an exact, committed source checkout. This is not runtime or enterprise acceptance evidence.
