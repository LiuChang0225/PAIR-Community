# PAIR-owned source monorepo, independently versioned components

Decision: keep self-developed extensions together for review while versioning and delivering each independently. This is a source-layout decision, not evidence of an OS release.

## Decision

Keep one canonical PAIR repository for PAIR-authored product modules:
- `plugins/llm-provider/`: full independent Provider source, SDK package, its own npm lock, Cordis bundle source, build and native host integration adapters.
- `plugins/kb-lite/`: Knowledge Compiler integration; preserve the pristine KC 1.4.7 upstream tree and its license.
- `plugins/document-processing/`: the shared on-demand document toolbox. No duplicated interpreter or independent mandatory parser.
- `plugins/meeting-notes/`, `plugins/skill-center/`: native meeting records, engineering skills and PAIR connector catalog. The latter's two surfaces share the same package/service.
- Existing `plugins/brand/`, `plugins/workflow-history/`, `packages/agent-factory/` and `packages/host-integration/` are host/integration components, not forcibly promoted to separately installable plugins.

`vendor/dsh/`, `patches/dsh/`, dependency pins and upstream package names/attribution/permissions remain independent upstream boundaries. Agent engine and native ABI remain explicit. This is not license concealment, not an enterprise approval, not a package-manager conversion, not a runtime replication. Existing upstream experimental plugins stay at their actual upstream boundaries.

## Packaging is separate from source ownership

See [independent package entrypoints and release gates](../pair-web/monorepo-plugin-builds.md) and [Community release gates](../pair-web/release-engineering.md). Preserve original package exports and private/default identifiers; a native plugin's registry ID, credential reference, profile data and ordinary SDK subpath have different ownership. A change of repository URL is not an ABI migration; release only after independent package-level tests and actual host entrypoint verification.

The source import does not replace installation-owned old canonical provider or embedded features; canonical Provider route IDs, ASR, user selected models, KB data, runtime manifest and Windows security gates remain authoritative. The existing stock additive bundle does not own the four legacy PAIR route IDs. First-time upgrade and future plugin-only update must be verified through real native resolver and signed/verified product state before a new RC3 artifact is offered. Do not claim this ADR as a finished delivery.
