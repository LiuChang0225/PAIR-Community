# Original WikiSkill persistent dossier / existing impact ledger preparation

Upstream v1.4.6 skills/wikiskill/SKILL.md:69–117 requires persistent pattern dossiers, an isolated proposed Skill, actual original evaluator and Accepted/Rejected impact ledger (including rejected proposals), plus index/log evolution entries. Merely scoring a proposed Skill or recording a task-local rollback choice is not complete original persistence. This helper reuses the actual native selected/redacted WikiSkill receipts and actual original evaluator; no new analyzer, parser, ledger formatter, installation logic, or second knowledge store.

## Trusted native contract (not a generic browser or Agent API)

After explicit local redacted diagnosis and evaluation in the same native owner/task scope:

1. Current user explicitly selects one or more actual original normalized proposal IDs within the genuine diagnosis receipt for a persistent pattern dossier. The current native Agent receives only those selected original redacted proposals and the original WikiSkill instruction, never the selected raw JSONL/transcript/error bytes or arbitrary paths. It proposes original OKF dossier note(s) under wiki/patterns/ and the original master index/log changes. The host records the exact diagnosis review digest, selected original proposal IDs and proposal/instruction SHAs from the actual native owner consent lease, native Agent proposal ID and SHA-256 of normalized change list. No Agent-provided impact-ledger bytes are admitted.
2. Re-open the exact authorized current canonical KC snapshot through existing core. The trusted helper receives the private materialized source projection, source snapshot id and canonical digest from core, and actual previous diagnosis/evaluation receipt and exact privately selected baseline/candidate/suite bytes (not another upload or client assertions). The native owner must verify these exact scoped receipts including the actual native Agent proposal, not accept an arbitrary public proof.
3. Explicit human consent prepares this exact persistence candidate. The stock evaluator is re-run offline on the same selected inputs, with the current existing skill-impact.md bytes copied exactly into a private evaluation stage (or true absence); the actual original --apply-impact chooses Accepted or Rejected. The actual deterministic decision, validation results, per-case results and diff summary must match the previous exact approved original evaluation. The resulting exact new ledger SHA and complete after bytes come from original evaluation, not the Agent. Both genuine Accepted and Rejected are valid, baseline stays untouched, and the prior ledger contents are retained according to actual original updater semantics.

    const result = await prepareWikiSkillPersistence({
      kcRoot, pythonPath, jobRoot,
      vaultStageRoot, expectedSnapshotId, expectedSnapshotDigest,
      diagnosisProof, evaluationProof, evaluationReportBytes,
      selectedEvaluationInputs: {
        baseline: {bytes, sha256},
        candidate: {bytes, sha256},
        suite: {bytes, sha256}
      },
      selectionProof: {selectedProposalIds, selectedProposalsSha256, instructionSha256},
      dossierChanges: [{path:'wiki/patterns/name.md',markdown},
                       {path:'index.md',markdown},
                       {path:'log.md',markdown}],
      dossierProof: {
        kind:'native-agent', proposalId,
        diagnosisReviewDigest,
        changeDigest // sha256(jsonBytes(normalized {path,markdown} list))
      },
      scanner: qualifiedNativeMaskScanner,
      verifyCurrentSource, verifyReceipts, authorizePersistence, signal, guard
    })

diagnosisProof is the actual native diagnosis DTO (kind, candidateId, reviewDigest, originalReviewDigest, reportSha256, inputs, artifactDigests, proposalCount, upstreamCommit). No raw trace bytes are accepted here. evaluationProof is the actual native evaluation DTO (kind/candidateId/decision/accepted/input receipts/linked diagnosisReviewDigest, originalReviewDigest, reviewDigest, reportSha256/upstreamCommit), with complete normalized report bytes matching its report SHA. selectedEvaluationInputs is the trusted owner-only access to the exact prior selected baseline/candidate/suite; not an HTTP input or raw Skill path. Required selectionProof comes only from the trusted current native lease recheck; the helper validates original proposal ID form/unique nonempty selection, expected count and digest shape, and the actual owner verifyReceipts callback checks the exact selected original IDs and proposal/instruction digests. Dossier change list includes original index/log as proposed by Agent; unchanged index markdown is acceptable when a pattern is already catalogued (normal core diff omits identical bytes). The helper refuses raw, installed skill, arbitrary paths, ledger authored by Agent, duplicates or delete operations in this typed workflow. The actual qualified scanner is applied conservatively to selected evaluation inputs, the previous actual report, Agent-proposed markdown, and actual new ledger. Human confidentiality review remains necessary.

guard verifies exact authorized live owner/task. verifyCurrentSource({snapshotId,snapshotDigest}) must verify actual current vault revision, not merely unchanged detached files. verifyReceipts(binding) is a trusted owner callback validating source snapshot, scoped actual diagnosis/evaluation, exact selected proposal IDs and proposal/instruction digests in binding.dossier, and exact Agent proposal digest. authorizePersistence(binding) is the explicit actual human preparatory consent for the current ledger, exact selected input digests and dossier proposal. It does not authorize publication/install. All callbacks fail closed after scope change. Job/source roots must not overlap in a way that writes into the source. Selected evaluation bytes and ledger stage are private and cleaned on disposal. Raw trace is not stored in candidate provenance.

## Existing canonical transaction and durable provenance

The returned receipt is:

    {
      kind:'wikiskill-persistence', status:'review-required',
      published:false, activated:false,
      expectedSnapshotId, expectedSnapshotDigest, proposalDigest,
      changes:[...exactAgentDossierChanges, {path:'wiki/skill-impact.md', markdown:actualOriginalLedgerAfter}],
      provenance, verifyCandidate, dispose
    }

provenance binds kind/version/current snapshot ID/digest/upstream revision, diagnosis review and original report SHA, proposal artifact digests/selected trace digests (no trace contents), previous actual evaluation review/report and input digests/decision/metric counts, actual recheck review/report SHA, Agent proposal ID/changeDigest, and exact user-selected original proposal IDs/selectedProposalsSha256/instructionSha256 in provenance.dossier (not the text, which remains private to the authorized selection/Agent); existing ledger before/after SHA and every exact changed Markdown path/before/after SHA. proposalDigest hashes the complete provenance object using the existing jsonBytes serialization. verifyCandidate() rechecks both trusted receipt/snapshot callbacks, actual exact source projection/previous ledger, the original private evaluator candidate and all resulting change hashes; returns the same exact sealed fields (no machine paths). Caller must dispose after sealing/abandonment.

The canonical transaction owner consumes this through its distinct trusted WikiSkill persistence preparation callback inside the existing write lock/CAS, verifies exact current source snapshot, actual before/after ledger SHA, dossier provenance and all change bytes, and records the proof in kcOperation of the ordinary private native draft. Use the same actual canonical diff, exact human final approval, standard publication and existing physical-bound-vault writeback/recovery path; no alternate mutable KB store. An original REJECTED decision still admits the reviewed ledger and pattern dossier, never the proposed installed Skill. The persisted core receipt can provide restart/audit evidence; task-only analyzer/evaluator review receipt is not itself durable history until this transaction is actually approved. No automatic publication or activation within this helper. Installed Skill/Creator change requires its separately authorized exact version and human approval with real rollback qualification.

## Verification

Mac synthetic tests reuse the real pinned native credential scanner, actual selected redacted native diagnosis and actual original evaluator, then actual evaluator recheck against a byte-exact existing ledger or absent ledger and real original Accepted/Rejected append. Synthetic trusted native Agent dossier/index/log proposals validate the bridge contract; they do not stand in for actual interactive Pi Agent dossier generation. Verify existing acceptance history retained, true rejected ledger appendix with correct regression, exact output SHA/provenance, no source changes, forged previous evaluation report caught by actual upstream re-eval, wrong selected bytes/proof/receipt or altered selected original proposal IDs/proposal digest/Agent instruction digest, denied prep, raw/ledger Agent edit, stale snapshot/ledger, revoked guard and overlapping output root refusal. Integration in core canonical draft/human publish, real Agent authoring in authorized native shell, and restart proof remain independent acceptance gates.
