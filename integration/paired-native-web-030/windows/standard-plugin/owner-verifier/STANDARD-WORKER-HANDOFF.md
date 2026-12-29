# Windows Standard: sealed peer check and ordered EOF, not an activation path

This additive source targets original PAIR integration/current-pair
5fc715ec7445e4bd4f23aa36bd4482412b5eed26. It adds no production bootstrap,
TLS trust issuer, Graph readiness claim, Manager hook, new listener, product
switch, macOS change, or ad-hoc file or command ingress.

## What can already be reused

- In the private native Windows worker, borrow **the live created child
  process handle, its held exact executable pin, and the same unnamed
  owned Job**. Do not locate a PID supplied in a request. A TCP connection
  is opened only to 127.0.0.1 on a predetermined service port. Before
  any HTTP/TLS/Bolt bytes, require the exact client and server
  **ESTABLISHED** halves in the same official
  [GetExtendedTcpTable](https://learn.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getextendedtcptable)
  owner-PID table, and require the live exact captured child to still match
  its executable and Job. No listening-port fallback, process discovery,
  alternate endpoint, proxy, or transfer of a proof to a different socket. This proves
  the connected kernel peer, **not** TLS identity or product readiness;
  continue the original TLS+pin and scope/auth checks on that very socket.
- Give the exact approved engine its private inherited EOF pipe using the
  new source tree 62e48fdc43157accfed88cb7a563ca02517e42b8 and
  pairkb_windows_owned tag (not the old 52d engine). The unchanged
  native Windows Reader already waits on its separate pipe and does
  gRPC stop(8). Start and verify the owned Standard Graph and authenticated
  TLS Reader before engine readiness; this patch deliberately issues
  **no** graph/Reader ready indication.
- Have the existing owner serialize drainage and retain the common Job
  and data lease. Request engine drain, wait for its actual exit
  (35 seconds to cover Standard's 30-second native HTTP/cleanup budget),
  and only then close Reader's writer and wait at most 10 seconds. A
  nonzero exit is unclean. If the engine is still alive or unverified,
  do not close Reader/Graph underneath it or discard the owner lease;
  the outer private Job supervisor owns final containment/reap and must
  report that generation unclean. It must not apply its prototype
  two-second grace to this path. On normal stop, the real Graph and all
  remaining Job members must also drain before clean release or state reuse.

## Stop here until the real owner handoff exists

1. **Organization**: authorize a normal Win11 x64 validation machine and
   the actual signed launcher, worker and controlled engine (new 62e4
   source mode), including signer policy, current signed file hashes,
   and independently authenticated full inventory. Do not substitute
   the newly staged unsigned files for reviewed signed files or change
   enterprise device protection.
2. **Trusted transport and state**: bind the original Manager's actual
   applied, explicitly enabled @pair/kb-standard to the authenticated
   native PAIR host. Transport only its approved, one-generation input,
   exact local payload pins and the real protected NTFS lease from the
   owning host. Current PKB1/EOF bootstrap only controls lifetime; it
   does not convey these inputs. Saved selected state, generic remotely
   callable Manager results and a writable JSON/CLI/env cannot stand in.
3. **Actual worker and graph**: drive the fixed Win64 executable, pinned
   Python Reader script/TLS and exact Standard Neo4j 2025.10.1 from this
   admitted context in the same supervised Job. The old Lite launcher
   targets a different (2026.09) Graph and authenticates a listener
   rather than the specific accepted connection; don't inherit that
   shortcut. Check the real accepted peer before sending any credentials.
   Verify actual Reader, Standard, Graph and scoped owner in an isolated
   empty store, then owned shutdown and unclean-stop refusal. No existing
   corpus is needed to validate this step.

A focused offline test checks the exact table ABI interpretation and refuses
ambiguous/foreign peers. The Win64 native fixture is cross-compiled: it opens
one owned fixture listener and one unrelated listener, and expects **no
bytes** to the unrelated side. No native Windows test or real graph
attestation is claimed unless separately run and recorded.
