# Community core and enterprise extensions

**Community is the single generic product source.** PAIR host, Cordis integration, AgentFactory (Pi default and separately optional SDK engine), shared provider/KB/document/meeting/skill functionality, and generic build and update mechanisms belong here. DSH, KC and Pi retain their original source attribution and terms.

A private enterprise extension pins an immutable reviewed Community commit plus its source inventory. It owns only approved deployment configuration, enterprise-specific integration and branding, distribution policy/trust, and private acceptance. Credentials and personal data remain outside either source repository. Private acceptance artifacts and company identifiers do not move to Community.

The build records two identities: `coreSource` (exact Community commit) and `enterpriseRevision` (the private composition revision, where applicable). A general bug is fixed here, then the downstream version pin changes; company-only behavior is implemented downstream. Avoid recurring parallel copies, private-to-public history merges, and hidden source rewrites.

Community native Windows source qualification is same-repository PR-head or manual, read-only and runs directly here on Windows 2025 x64 and physical C: NTFS. It builds current sources and the current six-component archive cohort, checks exact digest and native authority contracts, and publishes no runtime archives. The resulting receipt is **source-only**, not permission to activate, install or distribute. Enterprise-specific deployment acceptance and rights review are separate.

## Qualification transition

The obsolete encrypted-custody and legacy Windows fresh-install dispatch workflows are retired from current source. Their completed historical runs remain accessible at [custody 52535740687](https://github.com/LiuChang0225/PAIR-Community/actions/runs/52535740687) and [fresh-install 52514758029](https://github.com/LiuChang0225/PAIR-Community/actions/runs/52514758029), with original public revisions intact. This does not delete historical releases or change prior receipts. New current qualification starts with the canonical Windows 2025 source-only lane; full product installation is a later separate gate.
