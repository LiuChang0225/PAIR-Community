# PAIR default-directory preparation (D2 first slice)

This is a source ownership transition, not a second WorkspaceRegistry or a
new plugin. Two entire PAIR-authored files previously created by
`patches/dsh/workspace-default-preparation.patch` now live here, pinned
byte-for-byte by `source-lock.json`. The lock records the original absence
of these files from DSH RC1, the historical patch and lock hashes, and the
current exact path/digest mapping. The existing DSH package still imports
these files in the prepared source tree. `compose.mjs` materializes their
exact bytes with guarded physical-path and source checks; it does not patch
or replace an original file, modify pristine vendor or create runtime wrappers.

The original Registry, Controller and SessionStore adapted hooks, tests and
documentation stay in the remaining default-preparation patch. Manual picker
UI remains its existing separate patch. Registry owner, durable record schema,
default path, explicit Documents override, deadline, remote namespace and
existing session/workspace contracts are unchanged; migration of the relevant
Registry/controller ownership requires separate data, permission and UI
qualification. No active package/SDK identity or public interface changes.
