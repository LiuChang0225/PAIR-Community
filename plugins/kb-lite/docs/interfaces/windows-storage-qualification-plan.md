# Windows KB Lite — native storage and parity acceptance (W1–W3)

**Proposal only; Windows enablement remains HOLD.** This expands the [W0–W3 handoff](windows-native-qualification.md) at `c80f1cbb25a65ae1d405451dca0d82031d98f65d`. The reviewed Mac source is `1ff39878d6f099e27b08ac8a247c8f6c6365c7ef`; the separate Windows core-only source is `b97466c0ad6e02ddd3cbfbee7678c552393140d9` (Actions run 52095575255, core-only native qualification; not a Lite or company-device acceptance). W0 determines the exact supported, verified Windows Python and compatible package closure. This plan is interpreter-version independent. No implementation, production profile changes, policy changes, CI enablement or publication is authorized by this document.

## W1 — one narrow Windows storage provider

**Scope:** an explicitly authorized, fresh per-user PAIR fixture root on normal local fixed NTFS, under a standard unelevated desktop account. Use only synthetic files. Windows Server hosted CI and a real Win11 device are separate evidence. Reject unsupported or unverified filesystem/owner/access conditions, cloud placeholders and reparse-backed or remote/network directories. Do not traverse, repair or alter an existing user or enterprise hierarchy; report a clear unavailable reason. An intentionally selected import may supply authorized source bytes through the existing PAIR flow; the Agent may not supply a new unrestricted path.

Maintain the early denial in `host/native-qualification.mjs`, `host/pair-native-plugin.mjs`, and `host/native-bootstrap.mjs` until the complete reviewed platform gate passes. No config, environment or browser opt-in can waive qualification. The fixture harness is a separately invoked internal test, not the product bootstrap.

### Reuse and gaps

| Existing capability | Decision |
| --- | --- |
| RC1 Cordis/PAIR authority, workspace/session identity, native picker, Skill lifecycle and scoped file permissions | Reuse the native user/Agent interaction and scope contracts unchanged. |
| Stock `vendor/dsh/packages/fs/fs-local/src/index.ts` and `fsio.ts` | Continue using the ordinary host filesystem for ordinary explicitly authorized document/Agent operations. Its realpath identity deliberately follows aliases, and cwd is not a containment boundary. It is not sufficient for the Lite vault storage boundary. |
| Stock `fs-local/src/win32.ts`, Koffi 3.1.1 (package's locked dependency) | Relevant native Windows descriptor/replacement precedent; not a qualified vault provider. Evaluate reuse of its existing dependency if desired, with exact native binding, provenance, permission and failure-isolation review. Do not repurpose ACL diagnosis/repair, change existing ACLs or weaken the user's policy. |
| Node `fs` / Python `os` POSIX implementation | Keep existing qualified Mac behavior. Do not infer Windows ownership, file identities, no-follow or durability from mode bits, path canonicalization, Node dev/ino or the Windows `syncDir` early return. |
| Original Google KC v1.4.6 and PAIR document Skills | Preserve the locked original vendor source. Use the W0 single reviewed shared interpreter (when authorized) and the existing tools; no new dependency island, service or mandatory intermediate parser. |

**Provider choice:** first qualify a small PAIR-owned internal storage prototype using the W0 shared interpreter's documented OS interop, as proposed in A1. Alternatively review the stock host's already locked native interop before choosing one implementation; do not build two providers for the same platform. Do not introduce an additional interpreter, unsigned helper, generic command interface, privileged process or endpoint-policy exception. If permitted documented capabilities or their dependencies cannot be proven, stop and keep HOLD; review any future signed helper separately.

Use stable opened-handle identities, ownership and current access restrictions as the basis for admission rather than trusting text paths. Microsoft documents [relative directory-handle file access](https://learn.microsoft.com/en-us/windows/win32/api/winternl/nf-winternl-ntcreatefile), [volume and full File ID](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_id_info), [handle security information](https://learn.microsoft.com/en-us/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo) and [file rename information](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_rename_info). These are feasibility references, not proof that a specific deployment or filesystem is authorized. Private fixture/staging directories use normal restricted per-user creation and verification, without changing any preexisting access restriction. An administrator or SYSTEM has OS-defined rights; do not claim isolation from them. Fail before opening unrelated data when actual effective scope is not positively demonstrated.

### Internal test contract

The following are conceptual, typed operation groups, **not a new API for tools, Agent or browser**. Bind them only to an admitted root, the current authority, approved operation, and existing bounded sizes/counts. The caller may not supply arbitrary filesystem operations or commands. Maintain identity and authority for the lifetime of one finite read/projection/transaction; a helper, if selected, is on demand and ends with its job.

| Group | Required semantics |
| --- | --- |
| Root and member admission | Explicit native scope, ordinary supported directory/member types, volume and stable full file identity, expected access conditions; reject unsupported types and stale or ambiguous names. |
| Read/enum/projection | Bounded admitted file/member traversal; exact byte count, source hash and snapshot pin; only selected content; no unrelated content or original modification. |
| Owned stage/write | New private job, exclusive creation, bounded content, exact file/parent identity and verified byte/hash receipt. A denied operation does not broaden authority or retry in another directory. |
| Commit/cleanup | Same verified local storage transaction, existing scope and compare-before-commit semantics; bounded contention and cancellation; only owned cleanup, no arbitrary recursive delete. Close all relevant handles/workers and record safe cleanup errors rather than claiming success. |

Use synthetic native test fixtures only. Exercise positive read/enum/create/commit and reopen, Unicode and spaces, ordinary local disk choice, Windows case/filename validation, inaccessible or unsupported fixture paths (or an explicit test double where the OS will not permit creating a fixture), bounded sizes, exact identities and source SHA. Test cancellation and withheld authority/user scope; leave unrelated sentinel fixtures and immutable originals unchanged. Under standard policy, inability to exercise a case is a coverage gap, not a reason to alter security settings. Report each case, including skipped cases, and native platform evidence. W1 does not mount KB Lite.

## W2 — whole KC storage and transactional parity

The filesystem seam is broader than the parser. Inventory and review **every** persistent or temporary direct file operation in these modules; adapt only the platform-specific storage behavior, not KC business logic:

- `core/common.mjs`, `core/registry.mjs`, `core/binding-admission.mjs`, `core/ingestion.mjs`, `core/raw-registration.mjs`, `core/kc-parity-vault.mjs`, `core/kc-read-results.mjs`, `core/kc-shared-writeback.mjs` — approved registry/source/draft/version lifecycle, scope, hashes, journal and CURRENT authority.
- `host/project-bindings.mjs`, `host/bridge.mjs`, `host/kc-local-workflows.mjs`, `host/kc-local-federation.mjs`, `host/kc-share-candidates.mjs`, `host/kc-wikiskill-activation.mjs` and associated grants/persistence — project/task/document references, bounded private jobs, external-vault import/export, correction/sharing and generated Skill lifecycle. The current WikiSkill activation's Darwin-only admission is separately unqualified.
- `runtime/read_adapter.py`, `runtime/extract_adapter.py`, `runtime/kc-original-runner.mjs`, `runtime/kc-tree-copy.py`, `runtime/kc-writeback.py`, `runtime/kc-local-federation.py` — approved private projections and exact parser/reader execution. POSIX relative descriptor and private staging semantics cannot be replaced by a path check.
- Recheck original KC's roster, source files and license against `runtime/kc-original-source-lock.json` (165 locked files; original v1.4.6 `a7b246202aee57cfbda1174646aff7ea5ee2b3ca`). No edits inside original KC. Native PAIR integrations remain additive.

### Transaction acceptance (hard gates)

CURRENT is the single approved authority. Preserve existing compare-and-commit, immutable versions, human reviewed snapshot, exact content/source pins, single logical commit and the existing truthful warning/reporting semantics. A staged candidate is not an approved publication. Before admission, canceled or stale work must not publish. After actual commit admission, return the real result and warnings; never label a committed write as a failed attempt to retry automatically. Keep existing Mac provider and normal authorized Agent tools isolated from the new implementation.

File synchronization, a normal rename return, or successful process reopen do **not** prove sudden-power-loss durability. Prove normal same-directory/same-volume commit and recovery on native Windows, using applicable documented APIs ([SetFileInformationByHandle](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-setfileinformationbyhandle), [FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers)). If persistence/ordering guarantees are not established, retain the appropriate explicit capability HOLD rather than silently treating a missing directory flush as verified. State the exact interruption model that was tested.

Minimum native test groups:

1. Same source SHA, versions, approved note hashes; immutable originals and old snapshots unchanged. Draft, preview, manual edit, template, approved correction, archive/restore and recreate/reopen.
2. Concurrent legitimate writers, finite contention, stale draft/scope/version, cancellation before/after publication boundary, deterministic controlled worker interruption and healthy application reopen. The visible state must be the last approved or complete newly committed snapshot; no partial mixed snapshot, phantom success or duplicate receipt.
3. Selected documents and original evidence only; project/task/session switch, revocation and rollback of unapproved candidate, finite job lifetime, safe owned cleanup. All envelope and grant semantics remain native PAIR.
4. Inventory original KC functionality and exercise its unchanged tools: ingest and index; Wiki/graph/read/Search Hub/linked navigation and raw evidence as authorized; session distillation, correction/audit/repair, sharing/federation, pull/writeback, Skill evolution/activation, and OKF portability. Include all native options retained by the prior reviewed Mac baseline (sample selector, ACE, import settings, batch/folder import, 2D/3D workflow). A feature left platform-disabled is not a completed full-parity Windows build.

## W3 — native CI, UI and packaging

From an explicitly reviewed exact source commit, run the normal Windows-native jobs on a dedicated branch using standard policy, the W0 single physical interpreter, pinned Node 24.22.3 and isolated synthetic fixture data. Preserve ordinary core UI, Workspace/Agent/Creator, Office and document Skills. Verify real parser use (PDF/DOCX/PPTX/XLSX/MD/TXT), exact/partial/scan limitations and independent native Office, not a forced text-only parsing route. Phase W1 receipt cannot qualify the parser or KC on its own.

Native UI and product tests must include create/import/reopen, templates, library selection, background/task Agent and native Ask panel, document reference, graph/Wiki/evidence, correction/review/history, authority/cancellation and profile persistence, theme and UI behavior, normal native Creator and plugin lifecycle, normal install/update/uninstall/shortcuts/cold start/stop, and no leaked owned jobs/listeners. Use deterministic local model fixtures, **not** actual model credentials, personal files or company materials. Confirm exact sealed package roster and original licenses; track disk, payload, start/stop and RSS on Windows independently of Mac. Run Mac regression on its own platform. The old Windows core-only job, Linux tests or Windows condition simulated on Mac do not replace these tests.

| Independent acceptance scope | Required next decision |
| --- | --- |
| W0 package/loader and W1 storage | Review both before W2 integration. |
| W2 complete native KC parity and W3 actual UI/transaction/package | Explicit independent review of receipts; no feature amputation to pass. |
| Actual Win11/corporate deployment | Separate authorized real device tests and existing normal security policy; stop/report any IT restriction. No company approval implied by hosted CI. |
| External local MCP/connector | Separate A3 native Windows transport/owner and session-scope qualification; not implicitly enabled by filesystem qualification. |
| Formal release | Separate explicit reviewed release decision; keep hold/qualification labels accurate. |

A durable private CI receipt records exact commit/platform, source/lock/manifest digests, actual component identities, scopes, pass/fail/skip with explanations, stage timings and clean stop/recovery. Publish no candidate, change no production gate, and claim no Windows Lite completion before these decisions.
