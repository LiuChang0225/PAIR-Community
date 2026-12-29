# Native Windows product composition: boundary before activation

This is a source contract, not a launch path or an installer. The full Windows
assembly qualification remains unlaunchable and cannot produce carrier pins.
The distinct product graph uses the existing reviewed sealed carrier trust model; a separately reviewed actual native host admission and end-to-end observation remain required before shipping.

- **Existing host/lifecycle:** the carrier validates the previously installed
  exact runtime, full install receipt, and physically separate per-user data.
  Its child receives the verified runtime and profile base; the launcher checks
  the manifest/IPC authorization and uses the existing loopback-only in-process
  Windows CLI with the installation-owned Node/pnpm and Stop/Ready protocol.
  The private component binder is shared before the platform-specific
  boot. Only the distinctly verified full product manifest supplies native
  component binding; ordinary core/passive scope never mounts them. The
  product still requires the existing exact manifest pin and actual supervisor
  authorization; direct source/runtime invocation is not its supported startup.
- **Normal composition:** reuse the existing native composition, not a new
  daemon or Agent. Binding must come from the trusted
  verified complete descriptor, not inherited paths, profile settings, or a
  browser/agent request. Because Windows invokes CLI in-process, future
  cleanup must remove inherited component overrides from that actual child
  environment, not merely omit them from an environment copy. Apply the
  existing document overlay before KB Lite.
  The shared document service resolves the one sealed interpreter using its
  verified manifest and existing stock runtime resolver; KC obtains that
  service, not a second Python. Original KC remains the same packaged vendor.
- **Profile boundary:** the carrier's physical personal data base owns the
  existing work/profile, workspace and managed workspaces; the document and KB
  data remain separate children of the actual personal profile. The reviewed
  Windows profile observer must independently admit and recheck the exact
  current physical KB directory (no alternate roots or new permission grant).
  Per-task/human/source/connector authorization and recovery contracts remain
  separate. A private QA receipt or directory shape is not product admission.
- **Integrity:** existing core fast start verifies seven bootstrap files and
  one pnpm junction, and the carrier expects eight progress entries. Before
  supporting real mounted Windows native components, the reviewed direct
  bootstrap inventory and carrier progress contract must cover the additional
  actually loaded overlays/entries and descriptor pins. The exact inventory helper enumerates the fixed document/KB direct files and
  both actual package aliases. The existing reviewed native payload admission
  generates the immutable twenty-entry count only for the complete product
  descriptor; existing ordinary core retains eight. The actual host preflight
  must report precisely the generated count. Full Setup/Repair and
  explicit strict verification remain; the shared interpreter checks on use
  remain. Do not reuse an internal assembly or skip the new direct checks.

The regression test below records the normal source-pin/owner boundary without
invoking a native Host:
`node --test qualification/windows-product-wiring/contract.test.mjs`.

The in-process Windows CLI may read the launcher module's read-only current
verified product context (actual canonical runtime/profile and both exact
manifest pins). The module-private frozen record is only set after ordinary
verified carrier authorization, before importing the actual CLI, and is absent
on a bare import, core path, failed startup or disconnected supervisor. This is
an observation of launcher composition, not an ownership/operation approval or
OS authorization. The plugin must still qualify the actual ordinary profile and
use existing owner/Agent/task/consent. Windows start is invoked immediately but
not top-level-awaited, so the CLI can import the same evaluated module without
an ESM cycle; the original initial Stop listeners and fatal nonzero exit behavior
are preserved. Mac and verify-only commands keep their existing lifecycle.
