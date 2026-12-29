# Pair-KB Standard Windows: read-only signature and payload inspector

Source-only on private PAIR integration/current-pair, base
5d8e059a14997fd3d050af3a2be6df328f49f6ed. No changes to the ordinary PAIR
launcher, macOS production guard, the Manager, or any validated archive.
There is no CLI, child start, credential input, installer, default-on bundle
or owner-admission issuer in this package.

## What it does and does not establish

- A **future already trusted in-process owner launcher** supplies the
  independently authenticated organization's release catalog/approval and the
  current native managed-profile preflight metadata. Do not create the
  expectation from candidate files, a caller's untrusted flags/config, or a
  digest returned by this inspection. Missing review is rejected; blank or
  different publisher pins, version, source tree, profile and code identity
  are rejected. The inspector **does not authenticate that external catalog
  itself** and its result cannot be used as an owner/library grant.
- Bind the exact active manager-selected profile and profile-local package
  directory, including the actual manifest SHA-256 and package name/version
  @pair/kb-standard@0.1.0. Reuse the existing native resolver preflight for
  selection, provenance, code file map and shadow/alias checks; the Windows
  inspector does not redo the Manager installation or infer selection from a
  writable manifest. It checks the current protected launcher's actual
  executable path and the profile's separately selected package manifest.
- Require the release catalog to bind Standard 0.9.1 and patched tree
  52d378d421c0d0167f8e8a2ab998fa09e0b6ff01 to the exact **post-signing**
  full launcher/engine SHA-256 and sizes. Check PE32+ AMD64, executable
  (non-DLL), entry and embedded signature directory on the actual read-only
  locked handle. No self-reported version command or process launch. A PE
  VERSION resource is not assumed if the catalog already binds those bytes.
- Use Windows [WinVerifyTrust](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-winverifytrust)
  with the normal Authenticode action, exact zero success, no UI, cache-only
  certificate retrieval and chain revocation (excluding the root). Match the
  approved publisher by the SHA-256 fingerprint of the DER code-signing leaf
  read from the [verified primary signer state](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-wthelpergetprovsignerfromchain),
  not by display name or an arbitrarily attached certificate. Release that
  state. Load WinTrust only via the Windows System32 search flag. Do not retry
  with another issuer, the registry, online certificate retrieval, a legacy
  release or reduced revocation/security policy if trust information is
  unavailable. The external release catalog is not a substitute for
  embedded executable Authenticode.
- Scan the exact externally reviewed payload file/empty-directory inventory.
  Check sizes and full SHA-256, normal local fixed-drive canonical paths,
  no reparse points, no case/Windows device-name aliases, and no alternate
  hardlinked payload PE/files; the profile's PNPM code manifest is inspected
  separately. Full tree verification includes the exact Reader/Python and
  Neo4j entry names already pinned by the reviewer, not guessed path
  fallbacks. Unapproved/missing files and directories fail. Result is a
  read-only snapshot, not a persistent ACL or a lifetime capability: before
  actual activation the future Windows owner must protect/recheck these same
  exact files and profile under its authorized lease, process/IPC identity and
  bounded shutdown. The original Darwin CDHash/codesign gate stays intact.

## Existing tests and organization inputs still needed

Offline Go tests exercise the review/profile/version shape, manifest version,
exact streamed bytes, whole inventory, path alias rejection and unknown
publisher/no-Windows behavior. Windows AMD64 tests cross-compile, including
the linked native WinTrust implementation and a Windows-only negative case
with no approved publisher. That case has **not** run on a Windows host.
The ABI/policy constants were compared by a compile-only probe against the
existing verified AMD64 UCRT SDK headers. No certificate was created or used.

A real acceptance run needs all of the following:

1. Normal Win11 x64 organization-approved staging machine, using existing
   Defender/ASR and enterprise trust policy, an isolated current PAIR profile,
   the actual Manager installation identity, and no real library data.
2. A genuine outside approval from the authorized organization's signing or
   release reviewer: independently authenticated release catalog; exact
   publisher leaf certificate SHA-256 (explicit code-signing use) for each
   owned PE; approved certificate chain, timestamp and available revocation
   evidence under normal system policy; and exact **signed** launcher/engine
   hashes and sizes bound to Standard version/source. The existing unsigned
   f4b6e956… development engine and its tested archive are retained unchanged,
   not used as if they passed signing. No private signing keys are requested.
3. The full reviewed platform inventory (engine/config/migrations/dictionaries,
   Reader, JRE/Neo4j/APOC, Vue/Wiki/PDF plus exact interpreter and Neo4j paths)
   and the actual local package/manifest epoch from the separately approved
   profile. First prove Windows positive trust and failure for missing
   approval, wrong publisher, unsigned or altered PE, wrong selected profile,
   or changed extra file. Missing cached chain/revocation evidence remains a
   recorded failure; do not change device policy. Only a subsequent,
   separately reviewed Windows owner and true native Manager enable/stop test
   can establish runtime/installation acceptance.
