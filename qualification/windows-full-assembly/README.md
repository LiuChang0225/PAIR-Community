# Windows 0.4 RC1 full source assembly (internal qualification only)

This lane assembles the actual reviewed PAIR source graph, instead of combining
an older compiled core artifact with a passive component outside that graph.
It does not authorize installation, product start, KB Lite storage, release
signing, or company use. There is no additional end-user package.

1. The dedicated Windows-hosted workflow checks the exact clean PAIR commit,
   existing frozen DSH/Provider/Factory inputs, and current Windows deny gate.
2. It obtains the same original pinned W0 CPython 3.14.11 distribution and ten
   parser wheels, checks the complete manifest and signed executable/DLL bytes,
   and uses one shared component, not system Python or a second KC interpreter.
   A native Node-builder signature observation runs before compilation and
   records the actual publisher results. It uses the same official Windows
   PowerShell 7 builder edition and Get-AuthenticodeSignature API already
   used in successful native W0 verification, at the [standard installed
   builder location](https://learn.microsoft.com/en-us/powershell/scripting/install/install-powershell-on-windows).
   It changes neither module paths nor execution policy and fails closed.
   The build-only observer is not part of the end-user runtime dependency or
   launch path.
3. Native `pair-web prepare` with the explicit assembly-only option runs the
   existing complete native build and gates, stages both current
   `@pair/document-processing` and `@pair/kb-lite`, and verifies that the
   actual CLI installation graph resolves exactly one copy of each. Original
   KC 1.4.6 (165 files) and its provenance/license remain unchanged.
4. The existing materializer seals actual native package contents, shared
   document/Python inventory (929 files), original KC source, native overlays
   and dependency graph. Existing native delivery evidence includes exact
   signed Node 24.22.3, source identity, licenses and SBOM. The scope is
   `win32-x64-full-source-assembly-private-qualification`.
5. An ephemeral archive in runner scratch is relocated into a Unicode path and
   fully byte-verified through the existing native archive/launcher. The
   relocated publisher signatures and actual stock CLI resolution are checked.
   The existing stock credential scanner has all six source/compiled members
   checked and its real staged qualification runs a benign/positive synthetic
   self-test using the independently reviewed shared diagnostic; no scanner
   setting or permission is changed. Missing/mismatched scanner input yields
   a failed diagnostic, not a successful assembly receipt.
   Source start, sealed launch and generating installer pins must still refuse
   the assembly-only scope. The actual Host is not launched.
6. Only after successful complete assembly and scanner receipts, the already
   independently reviewed ordinary synthetic WikiSkill intent/CAS/recovery
   proof runs using this exact relocated full graph, same Node and Python,
   actual recorded KC and stock helper. Its two-case receipt is independently
   bound to this PAIR commit and verified manifest, after a second full-byte
   verification confirms the synthetic proof left the sealed graph unchanged. A failed scanner or
   incomplete prerequisite prevents the journal test and is still a failure.
   The result does not establish a production mutation path, an ordinary
   standard-user installation, general Windows storage, or power-loss durability.
7. An additional ordinary linked-writer primitive qualification uses the
   already reviewed three-case proof on the same exact graph after another
   complete verification. The cases independently finish a reviewed synthetic
   update or restore retained originals after a controlled application-worker
   exit. A failed journal does not mask this separate result, but any failed
   assembly or scanner, changed graph, or cancellation prevents the test.
   The runner records the relocated Python child's actual token elevation
   without granting privileges, and again verifies all sealed bytes. The
   separate receipt does not qualify the production linked/shared writer,
   other metadata, ordinary enterprise access, or power-loss recovery.
8. Only metadata receipts and hashes are retained in private CI, including
   failure diagnostics when available. The scratch ZIP is never an Actions
   upload, GitHub Release, or user package.

This uses the ordinary signed interpreter and ordinary native verification.
No execution policy, ACL, endpoint protection, trust metadata or company
settings are changed. A failure is evidence to investigate, not a reason to
disable checks. The existing Mac candidate and default Windows core-only
source preparation retain their modes. The independent W0 and advanced
feature receipts offer complementary scope, not full product admission.
Outstanding qualification includes actual Windows storage and authorization,
code/package security review (including the recorded W0 Pillow advisory),
complete product startup and profile mounting, and end-to-end acceptance
through the existing local Web install/update/shortcut/uninstall path. A
future reviewed change must establish those before any full public or
private installer release.
