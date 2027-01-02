# Project principles

## P-01 · Approved ownership boundary

PAIR Community owns the generic core and plugin source. A private enterprise extension consumes an immutable reviewed Community revision, adding only deployment-specific configuration and authorized enterprise extensions. Generic fixes go to Community first. Do not merge private Git history, company identity, secrets or qualification data into Community.

## P-02 · Provenance and evidence

Preserve original third-party licenses and source attribution. Compile-only evidence does not establish native operation, installer compatibility or distribution rights. Material changes use actual evidence and independent review; routine changes use focused checks.

When a canonical public native host API changes, run the original host Typert generation gate (`node --import tsx/esm scripts/generate-typert.ts`) against the exact assembled source before hosted CI. A standalone TypeScript check is not a substitute.

## P-03 · Stable dependency baseline and scoped blockers

Pin the most stable, verified compatible upstream release. Upgrade for a demonstrated product benefit or necessary security/compatibility fix, with focused evidence and the affected qualification; do not chase upstream release dates or relax integrity, security or release gates.

A pending external dependency blocks only the outcomes that actually require it. Use current project goals, evidence and PACE Coordination to continue independent ready work, within available ownership and review capacity. Do not rerun unaffected acceptance or manufacture work merely to fill capacity.
