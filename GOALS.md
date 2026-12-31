# Project goals

## G-01 · Native Windows generic source qualification

- Baseline: Community already has a public source repository and manual Windows qualification. The current canonical host/Factory and six-component source preparation are a separate, newer source target.
- Target: direct same-repository PR-head or manual qualification from a reviewed public commit on Windows Server 2025 x64, build 26100+, physical C: NTFS. Compile actual canonical source, build the six-component closure, and run the original native NTFS tests.
- Guardrails: no private source dependency, company or user data, credentials, installed profile, runtime artifact upload or release authorization. Preserve Pi default and external official SDK boundary.
- Measurement: exact public commit and source/Factory/catalog digests; real native 8 pass + 2 explicit platform-negative skips; all installation/release/production flags false.
- Status: local source checks and independent review precede the first public CI run; Windows result remains unverified.
