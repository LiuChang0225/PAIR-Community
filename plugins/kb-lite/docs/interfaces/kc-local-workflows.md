# Native host: original local Pattern Exchange and WikiSkill

PAIR's only additions here are a trusted local selection/staging/review adapter around the pinned original KC 1.4.6 functions. The vendored 165 upstream source files remain unchanged. This is not an independent knowledge engine, generic shell, endpoint that accepts OS paths, or a publisher.

## Trusted caller contract

The actual native owner passes the qualified `kcRoot` and `pythonPath`, its current grant's `signal`, async `guard` (must verify exact current authority), and `jobRoot` (an owner-controlled private scratch directory). All supplied source root arguments are private, host-materialized regular-file projections from an explicit user selection, not actual working checkouts, arbitrary browser paths, external MCP paths, or global profile folders. The adapter makes fresh independent private copies, preserving manifests/digests; it never writes the supplied source or shared roots. Caller owns exclusive job lifetime and must invoke `dispose()` when abandoned, revoked or sealed. No operation writes to an existing published destination. Any eventual publication/import is a separate PAIR transaction, with exact human review, applicable source/destination grant and destination generation/filesystem CAS.

```js
const common = {kcRoot, pythonPath, jobRoot, signal, guard}
const audit = await auditLocalPatternWorkflow({...common, vaultStageRoot})
const candidate = await prepareLocalPatternWorkflow({
  ...common, vaultStageRoot, sharedStageRoot,
  operation: {kind:'share', file:'wiki/concepts/example.md'}
  // or {kind:'share', allClean:true}
  // or {kind:'pull', overwrite:false}
})
```

- Audit calls unmodified original `vault-sync-patterns audit --json`; reports clean, needs-scrubbing and blocked rows. Private audit diagnostics belong only to the authorized source owner.
- For share/pull, the stock CLI prints human output but the original `scripts/sync_patterns.py` functions return structured receipts. The runner's new host-only `structured:true` mode calls the actual pinned `share_pattern`, `pull_patterns`, and `audit_vault` functions (all-clean selection); normal original CLI behavior is untouched. The actual dry run must leave both projections unchanged. A second call applies **only within our fresh scratch copy**, not the shared destination or published vault. The original sanitizer, DLP, permitted concepts/patterns, updated-date precedence, overwrite, metadata and index/log behavior remain upstream's own. A stock blocked share yields `KC_SHARE_BLOCKED`; any attached `privateDiagnostic` is source-owner-only. For all-clean, an earlier actual staged note can affect later sanitization links; any differing upstream receipts are reported as `planChanged`, and a changed intended source set is rejected. The exact applied candidate, not a promise that dry-run alone is a complete diff, governs review.
- The receipt is `{kind,status:'review-required',published:false,upstreamCommit,sourceDigest,destinationBeforeDigest,destinationAfterDigest,reviewDigest,plan,applied,changeCount,changes,changesComplete,...}`. The complete review digest includes all changes and original receipts. The first 128 change rows are metadata only; `readManifest({offset,limit})` pages the rest. `readChange({path,side:'before'|'after',offset,maxBytes})` returns exact base64 byte pages, SHA and matching review digest. No result is silently truncated. Actual structured receipts above the inline 64KiB response budget are signaled with `planComplete/appliedComplete/reportComplete:false`, null inline payload, and full `readOriginalResult({field,offset,maxBytes})` access. This is a per-response page size, not a file/source limit.
- `candidateRoot` is a private host-only directory pointer, never a UI DTO; no raw OS path or review data belongs to a shared recipient. `verifyCandidate()` rechecks exact resulting tree, selected destination snapshot and (for exchange) selected source snapshot under the active grant before the caller seals a change into its own review/CAS path. The adapter cannot approve, publish, push, open PRs, or contact remote services. Root cleanup is restricted to its own private job identity.

## Selected trace and original WikiSkill evaluator

```js
const diagnosis = await analyzeLocalWikiSkillTrace({
  ...common,
  selection: {transcript: selectedRedactedBytes, sha256: expectedSha,
              errors: {bytes: selectedRedactedErrorBytes, sha256: errorSha}},
  verifyRedacted: currentOwnerExactSelectionAndRedactionVerifier
})
const evaluation = await evaluateLocalWikiSkill({
  ...common, stageRoot: explicitPrivateEvaluationProjection,
  selection: {baselineSkill:'inputs/baseline.md',
              candidateSkill:'inputs/candidate.md', evalSuite:'inputs/cases.json',
              applyImpact:true},
  authorizeEvaluation: explicitHumanEvaluationReceiptVerifier
})
```

The trace bytes are the exact user-selected and already redacted subset, never a raw live session or transcript path. The trusted verifier covers the exact selected bytes and SHA (including optional errors), not a claim that upstream redaction alone finds every secret. The original analyzer reads only these temporary files. Its actual `--propose` requires an output folder *outside* any vault: the bridge now maps the typed proposal flag/folder label to an exclusive operation sibling, not `raw/`, Wiki, or the selected vault. The two actual original `latest_proposals.json` / `.md` artifacts are SHA-bound; the original proposal JSON is reconciled against the actual analyzer report. The UI uses normalized `readReport` pages (no temporary paths); exact original artifact bytes are accessible to trusted provenance code only via `readOriginalArtifact`. The selected trace files are removed after successful diagnosis and are never included in a publishable candidate. The proposal stage is not skill installation.

Evaluation uses the actual original `vault-wikiskill-eval` with distinct explicitly selected baseline, proposed skill and test-suite file digests. The mandatory `authorizeEvaluation` trusted callback must validate the human's exact evaluation choice and optional private impact-ledger update. Original ACCEPTED/REJECTED labels and nonzero regression are preserved; neither label activates a skill. `applyImpact:true` generates only the stock `wiki/skill-impact.md` ledger candidate in scratch, never installs, replaces or activates the actual Skill. The original evaluator's own 60-line diff summary is not complete; full selected files are individually SHA-bound and accessible through `readSelectedInput({path,offset,maxBytes})`. Existing source bytes remain unchanged. Caller still needs explicit human approval and an appropriate installed-skill management implementation if activation is ever requested.

## Optional original features

`describeKcLocalWorkflows()` reports original remote/cloud, provider evaluation, URL extraction, remote pattern exchange/PR, upstream registry check, external installation and persistent hooks as discoverable but **not enabled by this adapter**. Separate destination/account/provider authorization and qualified native implementations are required. No network, remote credentials, hooks, installed-profile changes or real LLM evaluation occur here.

## Verification

`test/kc-local-workflows.test.mjs` uses actual pinned upstream Python functions with synthetic locally authorized projections. Coverage: original safe sanitation and explicit blocked pattern; original audit classifications; all-clean selection; old-date precedence and explicit overwrite; actual candidate bytes / source and selected destination retention; complete paged review and exact SHA; source changes and grant revocation; denied trace redaction and evaluation; actual redacted trace proposal artifact/hash, original evaluator acceptance/rejection/rollback and staged ledger, large result paging, optional capabilities visible but disabled. Run with `PAIR_KC_PYTHON` from qualified native environment. The existing original runner test is a separate regression, not a substitute for actual host candidate path acceptance. Complete native browser UI/Agent workflow, shared destination publication and optional remote qualifications remain separate gates.
