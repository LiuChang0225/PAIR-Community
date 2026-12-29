# Domain docs

PAIR uses one domain context for the PAIR application. It owns the product workbench and agent integration; dependency specifications and change ownership remain with the corresponding projects.

Before exploring an unfamiliar area:

1. Read the root `GLOSSARY.md` if present. Use its vocabulary in specs, issues and tests. If it is absent, carry on; add definitions only when the relevant terms have been resolved.
2. Read the relevant existing decisions under [docs/adr](../adr). Flag contradictions and their implications rather than silently rewriting a decision. Record new consequential decisions in the same directory.
3. For the current PAIR Web 0.3 development line, start with [source startup](../pair-web/from-source.md), [architecture](../pair-web/architecture.md) and [run and release](../pair-web/run-and-release.md). These distinguish the app, the DSH/Cordis host, the Pi execution integration, and the separate Provider and Pair-KB work. Verify the applicable Git revision rather than using the legacy entry point as evidence for Web 0.3.
