# C2.9 native commit-first SessionStore (qualification only)

This is a direct maintained derivative of the MIT DSH RC1 SessionStore at
a27af8b2726eccfcbdbffc1c79b5100248bb81bc, not a patch generator, second live store,
or another session persistence service. SOURCE-LOCK.json preserves source
correspondence. Five helpers are byte-identical upstream. The ordinary Pi
Session.append/prepare path continues to use the native implementation.

The mounted versioned owner exclusively claims one mixed receipt V5 writer.
The typed one-shot claim is consumed by prepareBound; the raw write handle
is not returned. SessionData reads the actual owner history and Session replays
native surface without synthetic seed markers. The bound writer provides
the same C26 text adapter contract. It snapshots and validates a native batch,
reserves the actual session entry, writes through the same physical stream,
and consumes the owner's one-shot verified readback proof. Only then can
the exact committed events enter the real native SessionData, Session, surface
and ordinary session/event callbacks. Native state and projection services
remain authoritative for their derived views. No second native listener persists.

Uncertain write or failed publication quarantines and detaches the live session.
Cold reopen replays only the durable prefix without synthetic repair/replay.
Detach during publication waits for the admitted batch and then disposes.
The actual mounted owner owns a one-shot termination hook, registered before
a bound preparation can escape. Owner shutdown closes admission immediately,
drains any already admitted batch through native publication, and revokes the
exact live entry, including if the physical lease close reports failure.
Prepared but unentered objects cannot enter after owner shutdown. Claim
adoption compares the actual Cordis underlying persistence service object
before consuming the one-shot claim. Prepared entry admission and announcement
also compare the exact original Store, DataService, and persistence object;
foreign or replaced service scopes cannot publish or consume the claim. A
detected live data-scope replacement quarantines without native writes. A failed
owner close remains fail-closed; it does not release the higher metadata lease.
Synchronous append/record, seeded history, arbitrary model/inbox/control,
fork, compaction, non-text and plugin event writes are not qualified. This is
not mounted in a production profile or Factory and does not qualify a full
Copilot Agent driver, tools, real cloud, Windows or release. C2.10 requires
explicit typed idle control records in this same authority and awaited command
facade, followed by actual AgentFactory lifecycle publication.

## Exact native boundary inventory and qualification

| Native surface | Origin/admission and lifetime boundary |
|---|---|
| `VersionedSessionOwner.create/openNativePublication` | Existing owner inventory, physical revision, header, engine and exclusive lease. One private claim; no general raw handle. |
| `take/releaseNativePublicationClaim` | Exact underlying Cordis persistence object checked before claim consumption. Foreign claim remains usable by its real owner. |
| `SessionStore.prepareBound` | Resolve DataService + Persistence together from actual Store context. Recheck exact still-registered Store and services after native read; in-flight preparation drains/rejects and releases owner on Store disposal. |
| `SessionStore.prepare` / `Session.fromData` | Explicitly reject actual bound data and its actual native readonly forwarding view before reconstruction. Ordinary Pi paths remain unchanged. |
| `SessionStore.enter` / `announce` | Exact Store, current DataService and Persistence identity, one-shot entry, available owner, then native attachment/announcement. Foreign context cannot emit creation. |
| `SessionStore.flush` | Shared origin + exact live-entry guard before owner flush; revalidate attachment and origin/availability after await before observer dispatch. Foreign prepared, pending, live and detached objects cannot touch the native inode. |
| `SessionStore.get/list`, `registerMessageProjection` | Store-local memory lookup / Store-owned projection registration, no foreign Session argument or physical I/O. In-flight projection changes already fail closed. |
| Entry detach/dispose | Actual `enter` returns single-shot closure for that exact entry. Native removal compares exact map entry; defer admitted append. Owner close and Store fiber close release the same owner, not another writer. |
| `SessionData.append/fork/flush/close`, native base `append` and `Session.append` / `appendPluginRecord` | Bound instance and native view refuse unsupported operations. Native base writable is true only during private synchronous acceptance; no alternate mutation. |
| `SessionDataService.create/open`, `SessionPersistence.open` | Native service resolves own profile; ordinary open rejects receipt-authoritative rows. No foreign Session object or raw bound writer argument. |
| Readonly data and state/projection reads | Explicit readonly view is an in-memory observation capability. Native state folds remain bound to their original DataService; no physical I/O or write authority is conveyed. |
| Typed bound writer | Exact announced entry and current origin checked before each operation; current owner lease + permit/revision, one write/readback, actual native published state only. |
| Owner/Store disposal | Owner close drains admitted native mutation then revokes exact Session. Store shutdown additionally waits in-flight preparation and closes its bound preparations via that same owner. If Cordis already withdrew the Store before durable readback, do not publish into the withdrawn Store: quarantine, close, and cold reopen the durable truth. No replay. |

The actual two-owner test exercises 34 denied operations with FileHandle
read/write/fsync instrumentation on owner A's exact inode; zero A I/O or
observer mutation and positive A continuation. Also pause an authorized flush
and detach before it resolves, pause native fsync during Store disposal, and
pause native preparation during Store disposal. Ordinary explicit native data
views remain reads, not a sandbox against arbitrary code execution/reflection
in the trusted Host process. No production plugin activation or full SDK Agent.
