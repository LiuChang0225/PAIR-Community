# Pair-KB Standard: managed Windows add-on preflight

Source-only isolated work based on PAIRNEW
34a9e68ff99b705a6259f9829c5df4b02a7ae5b3. This does not change its existing
macOS owner admission or start Standard. The inspector returns metadata, not
a capability. Manager and resolver semantics come from the original
[DSH 0.3.0-alpha.1 source](https://github.com/deepseek-ai/deepseek-harness/tree/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90).
The ordinary PAIR Win Web product has no Standard dependency or 30 overlay.

## Existing Cordis bundle and Manager

- Keep the reviewed standalone bundle manifest: dsh.bundle.patch points to
  ./cordis.patch.yml, inserting exactly id pair-kb-standard and name
  @pair/kb-standard. Root and /cordis select the same ./cordis.mjs; retain
  native Cordis/WebServer peers. No installer scripts. The already verified
  seven-file fixture carries neither platform payload nor release admission.
- Independently verify an approved **local** tgz hash/package/version and its
  approved resources before install. Call the genuine native Manager:
  installBundle(absoluteLocalTgz, {enabled:false, saveExact:true,
  expected:{name:'@pair/kb-standard',version:'0.1.0'}}). Do not write the
  dependency, lock or profile selection by hand; no remote fallback.
  [installBundle](https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/boot/plugin-manager/src/index.ts#L1043-L1189)
  defaults to **enabled** when enabled:false is omitted. A bundle manifest
  has no field that changes that default. Verify the actual Manager list:
  profile-owned, exact version, installed and disabled, no active row/error.
  The earlier Mac fixture passed install-disabled, cold reopen and removal;
  it is not Windows or active owner evidence.
- At explicit activation, pass the already loaded native profile and exact
  same effective native patch context to the separate preflight, not the
  embedded 30 overlay. DSH
  [collectProfileScopePackages](https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/boot/app-boot/src/profile.ts#L630-L642)
  deletes the bundle itself from entries.
  [mergeBundlePlugins](https://github.com/deepseek-ai/deepseek-harness/blob/741a7ae1a55f760398cf93ae3fd9dbd97cb07e90/packages/boot/app-boot/src/profile.ts#L473-L497)
  cannot create a self binding unless the bundle declares its own dependency.
  The direct managed package must therefore be selected from localPackageNames
  by the real PluginPackages service at the exact profile's cordis.yml.
  An installation-table, profile-table, foreign-bundle, external-linked, or
  patch-row shadow is rejected. Do not weaken the existing embedded Mac guard.

## Windows authority and pipeline still required

1. Current production.ts:167–177 accepts Darwin arm64 with solely its existing
   approved outer CDHash and inner codesign. Add a separate Windows issuer
   only when the genuine outside approval exists. The approval binds the
   exact reviewed outer publisher/signer certificate (an approved SHA-256
   certificate or governed equivalent pin, not a publisher display string),
   trust/timestamp/revocation policy, **post-signing** launcher and engine
   SHA-256, PE AMD64, Standard 0.9.1/source-tree 52d378d4..., tgz, code file map
   and full platform payload descriptor. Pin the current profile and one
   explicit activation in the trusted owner continuation. No profile flag,
   pnpm lock, receipt within the package, CLI/env value or URL grants this.
   If no exact approved current identity exists, do not fall back to an old
   copy. A signed descriptor must bind version even if the PE itself has no
   Windows version-resource entry.
2. Use the normal OS [WinVerifyTrust Authenticode policy](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-winverifytrust)
   with exact zero success, compare the approved publisher using the trusted
   [signer state](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-wthelperprovdatafromstatedata),
   and bind verification/hashes to the same protected physical executable and
   files. For offline activation the documented
   [cache-only retrieval flag](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/ns-wintrust-wintrust_data)
   is separate from revocation/timestamp policy: incomplete trust evidence
   refuses activation, does not drop checks or use a network/registry fallback.
   Revalidate the binding before import/start under an approved OS-protected
   immutable payload and owned profile lease. This mutable-profile snapshot
   preflight does not supply that protection. The unsigned f4b6e956... engine
   is evidence of a cross-build, not an acceptable production executable.
3. The future Win owner needs its own same-user restricted process/IPC and
   storage identity, exact child handles under an
   [owned Job Object](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects),
   loopback readiness, clean bounded drain, and cleanup of only its children.
   Do not port Darwin lsof/process-group kills, sandbox-exec, .node lease,
   POSIX executable modes or /usr/bin/openssl by replacing path strings. A
   protected named-pipe implementation can carry local owner exchange, not
   convey trust from a guessed pipe/path. Use existing Cordis snapshot
   staging only from the genuine owner, through the **same module instance**
   that native runProfile will load. Keep the owner/route/store guards and
   actual native Plugin Manager disable/uninstall behavior. Win11 empty
   store acceptance comes before any real library or model usage.

## Platform payload, separate from ordinary PAIR

This is the proposed Win32-x64 resource map for the independent installer,
not a released assembly. Keep the Windows payload and exact per-file digest
manifest out of mandatory ordinary PAIR. The current seven-file code
preflight intentionally admits no added resource subtree until an approved
platform verifier can validate that whole subtree. A complete Manager
delivery must later bind both reviewed code and platform resources in the
same approved install workflow, not tell the user to hand-copy files.

| Proposed path under payload root | Real input and pending step |
|---|---|
| native-knowledge/win32-x64/standard-091/weknora-standard.exe | PE AMD64 f4b6e956… (277,984,256 B), private ZIP a55f5a45…; only Windows system/UCRT imports. No signed PE or Win native acceptance. |
| native-knowledge/win32-x64/standard-091/{LICENSE,config/config.yaml,migrations/sqlite/,jieba-dict/} | Reuse reviewed 3b source assets; lock their Windows sibling layout. Writable config/state go in the selected private store, not the sealed package. |
| native-knowledge/win32-x64/docreader/{docreader-loopback.py,reader-resources.json,runtime/…} | Exact Reader ZIP 8476c5ae… (324,132,294 B, 12,150 paths); use the verified AMD64 CPython 3.11.18 executable named by the Windows index. Mac runtime/bin/python and POSIX manifest verifier aren't the Windows owner. |
| native-knowledge/win32-x64/graph/{java/,neo4j/,apoc.jar} | Existing Windows Temurin e15ee1e5… (49,108,427 B), Neo4j 6dc9c890… (205,215,980 B), APOC 17d5d5c3… (3,116,500 B). Normalize vendor roots; retain java.exe, actual Neo4j Windows wrappers/config and native log XMLs. Need exact merged graph digest and Windows process/readiness proof. |
| dist/workbench/pair/{knowledge-native/,wiki-native/} | 97-file approved native Vue/PDF build including workers/Wasm, plus checked Wiki assets. Preserve exact bytes, rebinding Windows owner routes. No generic UI fallback. |
| Approved Windows descriptor and managed payload | A separate trusted verifier/owner or sealed caller is required. Reuse PAIR's official Node 24.22.3 and native Cordis singleton, not duplicated in ordinary PAIR. |

Run: node --test integration/paired-native-web-030/windows/standard-plugin/inspect-managed-profile.test.mjs

Four tests use source-derived runtime shapes and an isolated filesystem
refusal before importer loading, not an actual Windows/native loader run.
Next meaningful fixture: use the real ordinary carrier already known to
accept the disabled local bundle. Explicitly enable only its no-engine
fixture; it must remain inert. In a new preflight process with no active
PluginPackages interception, inspect its already loaded profile using genuine
app boot and then validate actual native load, disable and removal. Do not
reapply the old embedded 30 overlay or use a real corpus.
