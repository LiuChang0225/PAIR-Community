# Existing linked/share update: ordinary local operation proof only

This test accompanies the interface plan in
[Windows linked writeback](../../plugins/kb-lite/docs/interfaces/windows-linked-writeback-plan.md)
and the original KC [reviewed transaction](../../plugins/kb-lite/core/registry.mjs)
and [existing share coordinator](../../plugins/kb-lite/core/kc-shared-writeback.mjs).
It does not call either production coordinator on Windows or make their
write path available. There is no additional product filesystem API,
new data store, executable installer option, or authorization change.

Use the same pinned installed native CLI prefix and packed stock session
persistence source as [the previous new-intent qualification](../windows-wikiskill-intent/).
The runner supplies absolute values of `PAIR_LITE_NATIVE_PREFIX`
(the package's actual `upstream/apps/cli`) and `PAIR_KC_NATIVE_UPSTREAM`
(the package's actual `upstream`). Then run the proof with the package's
own exact Node 24.22.3:

```
<installed-node> qualification/windows-linked-writer/proof.mjs
```

It accepts no user library/destination argument. It creates and later
removes its own unique temporary fixture. The package's fixed stock
new-name publication is only used for ordinary new names. For Windows,
the test uses the existing Koffi dependency for a single ordinary
[ReplaceFileW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew)
case, with default metadata handling and a retained original backup.
No ignored error flags or unsupported write-through flag. The Mac
comparison uses ordinary private local backup copy and replacement, not
an imitation of Windows metadata behavior.

Three independent controlled process interruptions:

| Before exit | Fresh-process observation | Explicit resolution |
|---|---|---|
| Complete immutable reviewed intent, no original file changed | Exact old content, no outcome | Complete the synthetic approved update |
| One approved note replaced with a retained preimage | Exact mixed contents, no outcome | Complete remaining reviewed additions/removal |
| All reviewed file changes visible, no outcome | Exact candidate, no outcome | Restore original retained bytes, retaining the reviewed after-images |

Every new process reads the same exact immutable intent; final observations
compare actual live hashes and the untouched synthetic note, and repeated
readback compares the same immutable outcome. The named backup contents
are verified; rollback moves only the fixture's known files. The Windows
replacement case observes distinct original/staged creation timestamps
and requires preservation of the original creation time.

This is ordinary synthetic **application-process** interruption and
reopen, not a sudden-power-loss or forced device interruption test.
The native primitive is not a production writer: full physical root
identity and authorization, platform metadata beyond the measured
case, pending artifacts on native replace errors, approved empty
directory changes, real registry CURRENT and shared transaction
receipt semantics, process recovery and independently reviewed
product integration remain separate. Report the actual runner
token/elevation context from the native runner envelope; this test
does not infer it from a successful file write. Even a successful
native receipt deliberately leaves storage/release and product
activation qualification false.
