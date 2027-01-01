# Project principles

## P-01 · Approved ownership boundary

PAIR Community owns the generic core and plugin source. A private enterprise extension consumes an immutable reviewed Community revision, adding only deployment-specific configuration and authorized enterprise extensions. Generic fixes go to Community first. Do not merge private Git history, company identity, secrets or qualification data into Community.

## P-02 · Provenance and evidence

Preserve original third-party licenses and source attribution. Compile-only evidence does not establish native operation, installer compatibility or distribution rights. Material changes use actual evidence and independent review; routine changes use focused checks.

When a canonical public native host API changes, run the original host Typert generation gate (`node --import tsx/esm scripts/generate-typert.ts`) against the exact assembled source before hosted CI. A standalone TypeScript check is not a substitute.

Qualification fixtures must use the exact generated native contract and observed lifecycle/data evidence, not assumed request fields, immediate UI states or process exit alone. If a native failure repeats, isolate the smallest real-platform mechanism before another full build where feasible; retain the exact same-job full acceptance gate.
