# Bot physical owner, isolated Darwin evidence only

This qualification does not change product source, enable a profile, create a live
Session/Agent, invoke a model, replace SessionPersistence, or create another
database or physical root. It uses the actual existing native owner and
`sessions-v5` / versioned workspace metadata. The patch is applied only to exact
Git blobs copied into a disposable test directory. This is an experiment, not a
ready product patch or permission boundary.

- RED: the existing typed V5 Pi writer accepts an extra Bot option but persists
  no owner binding; the existing untyped read accepts the header.
- GREEN: the same original materializer, root gate, native flock, fsync and
  readback publish canonical, strict empty Bot-bound physical headers before
  normal flush. Two synthetic Bot IDs with the same workspace and Pi/preset have
  distinct session IDs and immutable bindings. Duplicate IDs/intents and invalid
  owner or observation are rejected. No workspace attachment or live SessionStore
  publication occurs. Only typed cold reopen is permitted; no Bot event append
  or repair is supported.
- The exact previous combined owner implementation refuses the new field and
  cannot activate the profile. Its direct pre-activation persistence operations
  refuse. The original stock RC1 V4 reader is tested at its ordinary `sessions`
  root only; list/stat/open cannot see the Bot IDs and reserveDeletion has no
  effect on the sibling. All physical headers, existing legacy logs, and both
  workspace metadata files are byte-identical afterwards. The ordinary V4 and
  historical unbound V5 Pi writer/read/cold mount controls still pass.
- The retained canonical Mac dependency donor is not the full exact current
  product; 14/22 relevant canonical source-lock target rows match the current
  source, including the physical JSONL owner source. The remaining eight
  differences are explicitly recorded, not waived or claimed equal. The
  original upstream RC1 stock V4 inputs are independently pinned to 17 compiled
  entries, 138 exact Git source files and four native flock pins. Both donors
  remain read-only. No whole transitive artifact, Windows or distribution claim.

Run on Darwin with a separately verified Node 24.22.3 and those retained native
input directories:

```sh
python3 qualification/harness-v03/bot-owner/run-native.py \
  <node> <RC1-stock-native-donor> <retained-canonical-Mac-donor> <scratch-parent>
```

The runner requires the intended original assertion failure and two actual
positive native tests. It makes only disposable fixture-owned profiles and
removes its own temp directory.

Not proven: BotRegistry, true actor/Bot grants, public list/feed/cache/retain/
resume/SessionReference filtering, placement and crash reconciliation, Pi bound
runtime, old concurrent installations/direct arbitrary-path readers, malicious
same-user raw file mutation, Windows physical owner, shipping behavior. The
new physical ownership is only canonical data, not an authentication credential.
An old direct JSONL backend deliberately pointed at the protected sibling is
not the old supported default reader. Product remains HOLD until these separate
owner and access contracts are designed and tested.
