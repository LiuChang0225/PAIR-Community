# Project goals

## G-01 · Native Windows generic source qualification

- Baseline: Community already has a public source repository and manual Windows qualification. The current canonical host/Factory and six-component source preparation are a separate, newer source target.
- Target: direct same-repository PR-head or manual qualification from a reviewed public commit on Windows Server 2025 x64, build 26100+, physical C: NTFS. Compile actual canonical source, build the six-component closure, and run the original native NTFS tests.
- Guardrails: no private source dependency, company or user data, credentials, installed profile, runtime artifact upload or release authorization. Preserve Pi default and external official SDK boundary.
- Measurement: exact public commit and source/Factory/catalog digests; real native 8 pass + 2 explicit platform-negative skips; all installation/release/production flags false.
- Status: the public canonical source and native Windows qualification passed; ordinary setup, six-component initialization, first start/stop and cold start/stop passed on the exact merged source tree (Community PR #2, run 52937340202). That ordinary milestone does not establish release authorization; the separate update acceptance is recorded under G-02. G-01 was revalidated in the 2027-01-01 native run below.

## G-02 · Complete native Windows component update qualification

- Baseline: the reviewed Community core has passed ordinary Windows setup/start/stop; the actual native metadata publication capability passed both file roles and negative cases (run 52951847524).
- Target: use the existing owner/Carrier and native plugin manager to prepare only a signed changed Meeting component, stop and restart the same installed host, preserve original seed identity and actual synthetic session/meeting/PCM data, verify cold recovery, and validate the rollback path in a separate disposable profile in the same native CI job.
- Guardrails: no private source, real user or company data, credentials, production authority, generated package release, duplicate model prompt, unverified fallback, or new competing runtime owner. Keep exact artifact/source provenance and old compatible paths.
- Measurement: actual native Windows success and rollback receipts with the changed component identity, physical data preservation, no unsolicited prompt attempts, and explicitly bounded browser-origin continuity. Separate isolated CI qualification from actual production/sharepoint installation and final distribution review.
- Status (2027-01-01): achieved for the specified disposable native Windows Meeting-component update and rollback on exact source `248bd6aa265409045a7111267c9b3a7b192e5c1e`, [run 53123792570](https://github.com/LiuChang0225/PAIR-Community/actions/runs/53123792570). Same-origin draft continuity is verified; draft continuity across different origins is unverified. Formal package provenance, distribution rights, authorized installation and actual enterprise deployment remain separate gates.
