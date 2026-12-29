# Scoped external MCP invitation: isolated native-Windows qualification

This fixture exercises the private Windows transport sources now staged with
the native plugin, not a separate connector implementation. The product and
external connector admission gates remain closed on Windows. The original
POSIX adapter, owner consent, KC vendor, and separate build authority are
unchanged. A Mac syntax check is not proof of Windows interoperability.

* Existing PAIR code remains the authority: owner consent, approved destination,
  live task/session, actual peer/agent, selected document versions and snapshot,
  separate read/build rights, expiry/revocation, and final human publication.
  The existing private Host child processes MCP; the candidate knows no vault
  path or provider configuration. It opens no network service.
* Normal external clients use the same command contract: one bundled executable
  and two absolute arguments (a fixed stdio launcher; a short-lived descriptor).
  The executable is PAIR's qualified isolated Windows Python, not a system or
  arbitrary interpreter. Its embedded search path contains no site initialization.
  The entry relays only bounded MCP requests/results between stdin/stdout and
  the one explicitly issued local pipe. It takes no shell/command/URL options.
* A new descriptor is exclusively created relative to the trusted, existing,
  ordinary local NTFS PAIR scratch directory; the existing physical directory
  handle traversal checks reject reparse points. The descriptor is regular,
  single-link, same volume, at most 512 bytes, locked against writers, and
  delete-on-close. No persistent credential or source content is saved.
  A restricted security descriptor is supplied **at creation only**, for this
  new file and one fresh pipe instance. The OS identity comes only from the
  current account and logon. The observed owner and protected DACL must match;
  read/write permission is not inferred from a filename. No ACL on any
  existing directory/file, account, device or policy is changed.
* The OS named pipe rejects remote clients, uses a single first instance, and
  checks the client's Windows session. The launcher opens exactly the pipe
  implied by its descriptor and checks its security and server process ID.
  After an exact, short-lived one-use receipt is accepted, the descriptor
  closes before MCP starts. No unauthenticated HTTP, generic proxy, Python
  daemon, external executable installer, or alternate trust path.
* Same-account, same-logon code already authorized by the owner is outside the
  original connector's isolation guarantee. An app/site without a selected
  PAIR grant is not assigned authority. Prior text cannot be recalled. The
  caller supplies a **previously qualified** W0 executable and PAIR-owned
  per-user scratch root, not a path typed by an external client.

## Native evidence required

On a normal Windows x64 runner with a disposable synthetic local NTFS profile,
the Node qualification probe is:

    node --test qualification/windows-external-connector/native.test.mjs

Set PAIR_KC_WINDOWS_CONNECTOR_QUALIFY=1 for the real gate; provide
PAIR_KC_PYTHON (exact packaged W0), PAIR_KC_UPSTREAM (pinned KC) and
PAIR_KC_WINDOWS_STOCK_CORE (the already verified, relocated historical b974
native core fixture, with its official stock MCP client/core 2.2.0, not a new SDK
installation). Set PAIR_KC_NATIVE_PLUGIN to the exact current staged PAIR KB Lite
plugin directory from the verified native consumer fixture. The probe verifies
the complete staged plugin roster and imports the internal transport and
launcher from that physical staged package, without mounting it. It checks the
exact historical manifest and hashes and
resolves the actual installed SDK package entries from its own package anchor.
The SDK uses its documented legacy 2025 initialize flow, with the actual
negotiated protocol checked. Auto discovery can spawn a sibling and consume a
one-use invitation, so it is not used for this single-use contract.
When requested the test **fails**, not skips, for missing prerequisites or OS.
No user KB, API key, account login, remote model or changes to an OS policy.
The synthetic test uses real PAIR KB store, imported original, approved
snapshot, private dispatcher and normal official stdio-client process. It also
uses the previously verified staged document runtime's real resolver and the
existing native metadata-only profile observation on an owned synthetic
launcher-shaped profile, then calls the same private product binding for the
normal SDK read. It sets only test-process profile environment values and
restores them. This is an actual staged transport/profile-runtime fixture with
synthetic identity, deliberately **not** a mounted product or native user UI
qualification.
It checks actual original SHA/writable scope exclusions, normal unused expiry,
owner revocation and receipt removal after use. No exploit or policy tests.

Historical exact-source Windows run 52134313884 successfully completed the
isolated ordinary read invitation; that does not qualify the newly staged
path until it is rerun. Production owner UI, active-scope cancellation and
separately consented prepare/submit/approve lifecycle in Windows delivery
are not claimed here. The product gate remains closed until independently
reviewed and witnessed. Hosted Windows and company-device acceptance differ.

Primary platform contracts: [local pipe security and logon SID](https://learn.microsoft.com/en-us/windows/win32/ipc/named-pipe-security-and-access-rights),
[private first-instance pipe](https://learn.microsoft.com/en-us/windows/win32/api/namedpipeapi/nf-namedpipeapi-createnamedpipew),
[security observed on an opened handle](https://learn.microsoft.com/en-us/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo),
[normal MCP stdio](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports).
