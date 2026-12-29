# Existing native Skill: explicit WikiSkill activation and rollback (Mac qualification)

Original KC v1.4.6 `skills/wikiskill/SKILL.md` calls for evaluating an isolated candidate, retaining the baseline on failure, keeping the original impact history, and applying an accepted candidate to the user's real Skill only after human review. The persistent pattern/impact ledger transaction is separate from this installed-Skill change. A stock ACCEPTED evaluator report is not authority to mutate a Skill.

## Actual qualified PAIR integration seam

The pinned PAIR RC4 runtime (e49) `packages/skill/skill-filesystem/lib/index.js` `FileSystemSkillProvider.list/get/observeHostMutation` is a discovery/parser/watcher provider, not an install/update API. Its native registry `snapshot/get` reads the winning scoped Skill. PAIR product `plugins/skill-center/src/index.ts` `action('add-skill')` rejects an already installed local item; `install` uses a published catalog item. The original Creator page workflow `packages/extensions/creation-recommendations` builds new independent plugins, not a safe update of an existing managed Skill. Do not invent a Creator update API or edit managed Skill Center content directly.

The qualified RC4 native `packages/fs/fs-sandbox/lib/index.js` supplies atomic `writeBytes` through the original SandboxedFileSystem, inheriting the native local filesystem's exact-byte publication hooks. The existing `FsWriteIntent={kind:'replaceIfVersion',version}` is mandatory. The current actual `ctx.sandboxPolicy.resolve({session:agent.session})` standing policy travels with every mutation; no mode override, write-root registration, escalation, or separate privileged filesystem writer. An ordinary user-approved file update must still be permitted by the current session. The actual native filesystem provider validates both exact baseline and candidate bytes in a detached, short-lived Cordis context before admission, and the active scoped native registry must load the actual new Skill definition after update. It never registers a duplicate runtime Skill to simulate activation.

Only existing winning native provider `filesystem` Skills from **exact current workspace** .agents/skills or .dsh/skills are eligible initially. Parent-directory roots, unmanaged global home roots, managed Skill Center, bundled/runtime/market, custom or remote-execution providers are not writable through this adapter. No symbolic links or hardlinks as targets, and no duplicate same-name eligible local definitions; actual registry winning path and the separate original provider's local duplicate discovery must agree. The current skill's original invocation settings and name must remain unchanged. An explicitly configured isolated PAIR user profile root is optional: native bootstrap may supply `trustedProfileRoot` (canonical actual isolated owner profile, not OS home) and exact `profileSkillRoots:[{source:'user-dsh'|'user-agents',path}]` under it, with transaction root contained in that profile. The existing current sandbox policy must independently authorize the target root. Default profile list is empty; no broadening access or moving a Skill into another root. Creating a new Skill is a separate ordinary native Creator/Skill workflow, not automatic here.

## Trusted-only asynchronous host API

    const service = await createWikiSkillActivation({
      transactionRoot, // private native owner profile storage, not a workspace Skill root
      Context, FileSystemSkillProvider, scopeOf, // actual qualified RC4 modules
      resolveAuthority, // current exact native owner/session authority resolver
      profileSkillRoots: [], // optional qualified isolated profile roots
      // trustedProfileRoot: knownIsolatedNativeProfile
    })

Every method takes server-only `{authorityRef,signal,guard}`. `authorityRef` is the actual opaque current trusted native service scope object, never a browser ID or Agent argument. The trusted `resolveAuthority({authorityRef,signal})` returns the current actual `{principal,project,agent,cwd}` for this exact authorized peer/session; not a mutable global "current" peer. The module verifies actual native scope identity and local working directory, scoped registry/filesystem, current native standing session mode and workspace. During a mutating request it rechecks the same actual Agent authority. Across restart rollback uses a freshly authorized actual owner/current project and exact target identity, not a stale task lease. Read-only, unknown, unqualified or remote scopes fail closed.

- `listTargets({authorityRef,signal,guard})` returns existing eligible winning native filesystem rows: {targetId,name,source,description}. Opaque target ID binds actual owner/project, registered Skill source/name/path and canonical root/parent identity. No private paths returned; no arbitrary path option.
- `prepare({authorityRef,targetId,wikiSkill,wikiContext:{scope,taskSignal,guard},evaluationId,reviewId,expectedEvaluationDigest,expectedReviewReceiptDigest,authorizeSelection,signal,guard})` requires the actual already-existing native WikiSkill service and genuine current ACCEPTED evaluation + human retain-candidate review. Re-reads exact selected baseline/candidate bytes via the trusted service's existing bounded pages, not client file bytes or arbitrary paths. The current installed file must equal evaluated baseline SHA. Candidate name and invocation properties must survive actual native parser. The selected actual Skill and both SHA/byte counts bind the explicit preparation consent. This writes a durable private before/after record, not the installed Skill. The exact user evaluation review remains current at activation time. A merely prepared record after task loss cannot activate from expired evaluator consent.
- `readVersion({authorityRef,targetId,activationId,role:'baseline'|'candidate',offset,maxBytes,signal,guard})` returns complete exact selected version bytes over bounded base64 pages {encoding,data,offset,nextOffset,totalBytes,sha256,reviewDigest}. It reads only the current owner-authorized target's private immutable version record.
- `activate({authorityRef,targetId,activationId,reviewDigest,wikiSkill,wikiContext,authorizeHuman,signal,guard})` needs a separate exact human final approval (current and new SHA, actual target name/source, original evaluation receipt, private review digest). Rechecks actual same current accepted evaluation, target and standing policy; journal durable admission before original native CAS. Native registry must actually reload matching new definition; CAS or reload uncertainty leaves explicit recovery-required state, never blind reapplication.
- `history({authorityRef,targetId,signal,guard})` returns metadata array grouped by actual target. `status({authorityRef,targetId,activationId,signal,guard})` returns metadata plus {recoveryRequired,recoveryBlocked,activeActivationId,currentSha256} (and recoveryError on malformed/unqualified journal); does not automatically repair. Exact immutable baseline/candidate bytes and original evaluation digest/receipt are retained in the native private owner profile across restart.
- `rollback({authorityRef,targetId,activationId,reviewDigest,authorizeHuman,signal,guard})` requires a **separate** human exact candidate→baseline review. Only an installed file with the exact originally activated candidate SHA and already recorded activation is eligible, and actual current standing native policy must grant it. New live external changes are conflicts, never overwritten. Uses original guarded write and actual registry reload. A rolled-back version remains in the durable history.
- `recover({authorityRef,targetId,activationId,reviewDigest,confirmRecoveryExclusive,authorizeHuman,signal,guard})` operates only on a matching admitted private journal. A trusted noninteractive `confirmRecoveryExclusive` must establish actual owner/profile exclusivity and no other known live writer at both boundaries, in addition to the adapter's same-process active-operation exclusion. The user confirms the exact observed before/after SHA separately. No third-party lock assumption or browser-only assertion. If the native composition cannot establish prior writer has stopped, leave pending recovery, not a fabricated success. Recovery does **not** mutate/replay the Skill: it observes the exact unchanged or after SHA and genuine native registry, then resolves journal only. Unknown changed bytes remain conflict; an original rollback intent that never touched the file leaves the existing activated record. An unavailable/invalid native catalog or malformed private journal must fail, not claim success.

Metadata: {activationId,targetId,name,source,status:'prepared'|'activated'|'rolled-back'|'unchanged',baselineSha256,candidateSha256,evaluationReviewDigest,evaluationDecision,evaluationReceiptDigest,reviewDigest,createdAt,activatedAt,rolledBackAt,activationReceipt,rollbackReceipt}. Actual mutation/recovery adds {committed,activated,rolledBack,warnings}. Durable activation and rollback receipts bind exact choice, owner reviewer, reviewDigest, before/after SHA, admitted timestamp, approvalDigest of those fields, and actual committed state. No raw trace, candidate evaluator suite contents, credentials, installed resource files, or model logs persisted. Only the two immutable explicit selected Skill Markdown versions are private local backups. The journal persists exact admission until native file and registry state are established. Admission writes the **complete** canonical intent to a private same-directory stage, fsyncs it, then publishes the complete inode at active.json with the native exclusive hardlink-create primitive (never overwrites an existing entry). It removes only its exact known staging alias, fsyncs the directory and verifies the complete single-link active bytes before invoking the actual native Skill write. Any failure before that point leaves the Skill unchanged. A process stopping between exclusive link and staging unlink may leave a complete two-link journal; this is recognized only when both links are the same regular private inode and the stage name is exactly derived from the verified approval digest. Explicit owner/exclusive recovery may remove that exact known alias, after resolving observed native state; no automatic native write or deletion of unknown entries. A legacy partial JSON, unexpected link, malformed or unrecognized journal reports `recoveryBlocked:true,recoveryRequired:true,recoveryError:'KC_WIKISKILL_ACTIVATION_JOURNAL_INVALID'` and refuses both activation and recovery. Ambiguous errors after valid admission retain recovery status. No silent overwrite of stale current original source.

## Actual qualification boundary

Native tests run on isolated Mac fixed SSD synthetic workspaces with real pinned RC4 Cordis, official Skills registry, official filesystem provider/actual watcher, real SandboxedFileSystem, real native sandbox-policy and session projection services, actual native `skill` tool, actual pinned native scanner, actual unmodified KC evaluator. Synthetic trusted owner callbacks and in-memory Agent/session identities only. Tests cover original ACCEPTED→private human review→native CAS→actual native skill tool using exact candidate→fresh Cordis host/reload→durable history→separate reviewed rollback→fresh host and original tool body; actual stock REJECTED, wrong scope/authority object, declined human consent, external content conflict, read-only policy, changed Skill identity, duplicate local native definitions; isolated profile root inaccessible without policy, separately qualified explicit standing root grant with actual native write/rollback. Controlled interrupted-journal fixture uses genuine prepared immutable record, actual native CAS and recreated native host; explicit recovery verifies actual after/unchanged state and doesn't replay. Deterministic publication collision after actual complete private staging preserves a competing legacy partial journal byte-exact, proves no native Skill write (original SHA and native skill tool body unchanged), and refuses recovery after fresh native host. A second controlled interruption leaves the actual exclusive complete two-link intent before removing its exact staging alias; denied recovery retains both links, explicit recovery removes the known pair without replay and records unchanged native baseline. This is not a destructive process-crash or power-loss test. No live user Skills/credentials/remote, no actual Creator install or global policy change. Product native browser/route/owner composition and profile deployment require separate integrated qualification; Windows disabled until native proof.


### Windows qualification boundary (PAIR 0.4 RC1)

The ordinary original KC native Skill registration uses the existing
in-memory scoped registry and does not depend on this installed-Skill
mutation service. Its ten source-pinned aliases, original evaluator and
approved review workflows remain distinct from actually rewriting
an existing user-owned local `SKILL.md`.

The stock RC1 filesystem provides guarded version replacement via
`fs-sandbox` / `fs-local` and an explicit Windows replacement
implementation that preserves replaced-file ACL/metadata. That is the
correct native target write to reuse; it is not permission to bypass the
current standing workspace policy or to overwrite a stale installed Skill.

The initial activation service used a qualified POSIX journal:
private regular files, complete exclusive intent before the native
write, identity-verified recovery, and confirmed namespace durability.
The existing `core/common.mjs::syncDir` explicitly reports false on
Windows. A successful rename/readback or a flushed file alone is not a
confirmed parent-directory flush. The existing W1 synthetic observations
do not qualify sudden-power-loss directory durability, and NTFS POSIX
mode emulation is not a private-owner ACL check.

The initial Windows integration also required a composition change:
`host/native-bootstrap.mjs` constructs activation whenever the native
WikiSkill evaluator and genuine provider are supplied. The initial
Darwin-only admission error prevented broader Windows admission alone
from mounting the plugin. See the actual gated source composition below.
`host/lite-service.mjs` already distinguishes the current evaluator
capability `kcWikiSkill` from `kcWikiSkillActivate`. Preserve that
distinct capability and make an unqualified activation status explicit
during qualification, not an accidental startup failure or a success
claim for an omitted mutation. The production gate is unchanged here.

Keep the installed-Skill activation/rollback/recovery qualification
gate closed until a separately reviewed native private transaction
contract can establish equivalent intent retention and recovery
semantics under normal Windows permissions. That contract must prove
supported local volume and real owner/private access, identity and
complete bytes of the journal and staging alias, fail-closed publication
collisions, cancellation at admission, retained/reopened intent across
process failure, no unknown partial-state success, and actual stock
guarded write with genuine provider reload and explicit rollback/recovery
consent. If necessary, redesign the private transaction format only with
a reviewed equivalently durable Windows protocol rather than treating
warnings as successful flushes. Do not weaken the Mac durability or
human-consent contracts, modify the target through another path,
change ACLs/policies, or infer completion from subprocess exit.
Company-device acceptance remains independent. This is an outstanding
platform acceptance requirement for the mutation feature, not a
justification for silently removing it or claiming full Windows parity.

A subsequent RC1 source review found a narrower existing host precedent:
`session-persistence-jsonl/src/win32.ts` and
`session-persistence-sqlite/src/win32.ts` already use staged local
write-through, no-overwrite native publication for new session
directory entries and routing/log records. The stock source helper is
available through the package's declared `./src/*` export but not the
compiled main namespace. Evaluate a reviewed stable host contract for
that primitive; do not copy the native binding, couple production to
the TypeScript path, use the unrelated derived index or add a second
database of knowledge. It is preferable to a separate database if
real native evidence meets the intent and recovery requirements.
The qualification-only fixture under
`qualification/windows-wikiskill-intent/` uses the exact pinned packed
helper on Windows, and a POSIX comparison on Mac, with actual original
KC evaluation and RC1 native guarded file write/provider reload under
the synthetic current authority. It publishes only new immutable
intent/observation records and exercises controlled worker exit before
and after actual native write, successful/declined observation and
explicit rollback; ordinary process-exit recovery cannot establish
power-loss safety or equivalent NTFS private access. No production
gate or mutation behavior is changed by that qualification fixture.

Primary technical reference:
[Microsoft MoveFileExW](https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-movefileexw),
[Microsoft FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers).

### Windows source candidate: append-only private activation journal

The same installed-Skill activation adapter now has a Windows-specific
private journal candidate behind the existing closed product gate.
The trusted native composition must supply the exact real CLI
module root and an independently qualified host-only private-storage
capability for the existing transaction root and its ordinary
physical child entries. This capability must observe current
owner/access and identity, not change ACLs or grant write authority.
A path string, browser flag, synthetic return value in production,
POSIX-mode emulation, or selected-folder identity alone is not that
proof. The native bootstrap now composes this real observation behind the
unchanged Windows admission gate. It receives the module root from the
existing native host and the interpreter from the existing verified
shared document-runtime service; no independent configuration or caller
request can select another runtime or transaction root. The transaction
root remains the existing fixed `dataRoot/kc-wikiskill-activation` inside
the actual trusted per-user PAIR profile. After checking the existing
profile identity it prepares an ordinary empty directory if needed, then
queries actual private owner/DACL/current-token access and physical entry
identity. No file payload is published before this observation, and no
ACL is changed. Native startup fails closed if the actual observation is
unavailable, with no alternate profile, fallback or false success.

The source candidate uses the same stock package declared physical
`./src/win32.ts` subpath verified on native Node 24.22.3, with exact
package version and source digest. The internal shared
`host/windows-private-publication.mjs` routine bounds new names to an
already observed private root, checks actual empty file privacy before
writing approved bytes, flushes them and uses the stock no-overwrite
publication. An existing independently approved linked/shared
coordinator may reuse that host-only primitive; it is not a broad
filesystem API or a permission predicate. The native host publication
routine exclusively publishes a prepared directory with complete
flushed baseline/candidate/record bytes, and exclusively publishes
complete immutable target sequence intent and observed-result
receipts. Each receipt is bound to its exact intent digest and
prior sequence, and each recorded action is associated with the
actual immutable prepared reviewed record. A pending intent cannot
be overwritten or silently discarded. The existing human preparation,
exact evaluation, final activation/rollback consent, actual native
standing policy, version-guarded CAS and actual registry reload
remain the original single control path. Recovery still requires
trusted current exclusive-owner observation and separate human
consent; it only records unchanged/changed native content, never a
replayed write. Original Mac journal, completion behavior and data
remain unchanged. Windows ordinary observed completion retains
`COMMIT_DURABILITY_UNCONFIRMED` rather than claiming abrupt OS or
power-loss durability. Complete immutable source bytes and receipts
are retained in the user's approved private storage.

The actual ordinary Windows stock namespace/CAS fixture is not yet
an end-to-end product activation admission. Native verification of
the real private entry observation and current authority, exact
service-level activation/reopen/recovery, rollback, conflicts and
ordinary final product UI/owner composition remain required before
product availability. The existing UI does not currently expose
the direct service's exclusive recovery operation; it must receive
genuine reviewed native exclusive-owner composition before enabling
it, and must never represent a client assertion as exclusive proof. The
existing local owner/current-session lease is not evidence that prior
processes or other writers ceased. Ordinary existing activate/rollback,
status/history and explicit review use the same current owner/Agent
authority and approval callbacks; interrupted intents remain pending
if an actual exclusive recovery authority cannot be established.
