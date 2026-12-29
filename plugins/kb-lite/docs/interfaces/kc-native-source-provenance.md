# PAIR KB Lite: native Cordis integration source

The PAIR product source of truth is this directory, `plugins/kb-lite/`, in the official PAIR repository. The initial seed is an import, not a claim of complete KC feature parity or of qualification on any platform.

| Source | Exact revision | Bytes imported here |
| --- | --- | --- |
| PAIR host | `625d4289cacb05ddcb64e6b41ebd30c80aeccd01` | Parent of the integration branch; no host code changed by the seed |
| Previously qualified PAIR KB Lite donor | `2740a4d4f89d602e4af9e9103ee05269a0e45dda` | All Git-tracked files at that commit copied to the plugin root; no private profile, QA working tree, cache or dependency directory |
| GoogleCloudPlatform/knowledge-compiler | v1.4.6, `a7b246202aee57cfbda1174646aff7ea5ee2b3ca` | Unmodified official source archive SHA-256 `0fb4616e5e1ce4d16703c602f45cb6be88a96b871d61eeae966f939cb77edcc5`, preserved beneath `vendor/knowledge-compiler/` |

Upstream: <https://github.com/GoogleCloudPlatform/knowledge-compiler/tree/v1.4.6>. The upstream license is retained in `vendor/knowledge-compiler/LICENSE` along with its existing copyright notices and all original Skills, command-line tools, starter assets, tests, configuration, documentation, and optional integrations. The existing PAIR adapter attribution is in `NOTICE`. Vendoring does not enable remote providers, global lifecycle hooks, deployments, or credential access. Compare future updates against the pinned tag, and document which files are unchanged upstream and which are PAIR adapters.

This seed changes packaging location, not the verified donor semantics. The original offline reference acceptance and later Cordis product acceptance are separate gates.

### Windows portability: upstream Git identity is not an execution permission

The [original Git commit](https://api.github.com/repos/GoogleCloudPlatform/knowledge-compiler/git/commits/a7b246202aee57cfbda1174646aff7ea5ee2b3ca) names tree `3a214b875c35259c2a2964f2dc94557d483fdc8e`. PAIR's checked-in vendor tree has that exact ID. The 165 regular files total 6,918,963 bytes. Exactly three entries carry upstream Git mode `100755`: `sidecars/vault_graph/server.py`, `skills/ingest/scripts/extract_source.py`, and `skills/wikiskill/scripts/analyze_trace.py`. All others are `100644`. The repository test checks the complete Git tree, every entry's original mode, and the checked-out bytes against the SHA-256 lock. Git is a maintainer/test dependency for this check, not an end-user dependency.

The product's reviewed local entrypoints run via an explicitly selected executable from the one shared PAIR Python runtime, never a .py association or shell search. A Git executable bit is upstream provenance, not authority to run a file on Windows. Do not fake a POSIX executable bit or chmod a user's system to satisfy a check. The runner verifies the pinned source-lock SHA-256 and recomputes the stage's physical per-file content roster, including the original Git modes in its digest. POSIX runtimes additionally check actual executable bits; NTFS is never treated as evidence of them. This is the same `git-tree-and-physical-bytes/v1` source receipt expected of the package builder. On Windows it still does not authorize an interpreter, a file operation or product activation. This source check alone neither qualifies a destination directory nor enables Lite.
