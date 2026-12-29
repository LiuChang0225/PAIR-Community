# Original WikiSkill: native owner-selected local file workflow

This host-only adapter bridges the actual pinned KC v1.4.6 trace analyzer and evaluator through the existing local workflow bridge. It does not clone the upstream proposal or evaluation algorithm, install/activate a Skill, inspect ambient logs, scan a session history, use a paid model, run remote operations, or read credentials. Ordinary PAIR Creator/installed-skill update and persistent impact-ledger publication are separate explicit human-reviewed capabilities and are not implemented here.

## Explicit file selection and current authorization

    const service = createNativeWikiSkill({
      kcRoot, pythonPath, jobRoot, signal: ownerLifetime,
      scanner: qualifiedNativeMaskScanner
    })
    const selection = await service.selectFile({
      scope, taskSignal, signal: requestSignal, guard,
      role: 'transcript',
      fileName, bytes, confirmedRedacted: true,
      authorizeSelection: verifyActualHumanSelectedFileAction
    })

The native UI should use explicit local browser file selection, with raw user-selected upload bytes through the current owner-authenticated route (role header x-pair-kc-wikiskill-role, filename header x-pair-kc-filename, existing exact scope/vault guard). It must not offer or read arbitrary paths, hidden history/raw logs, external MCP or Agent upload, other task files, or credentials. The roles are transcript / errors (.jsonl), baseline / candidate (.md), suite (.json), and only the existing native upload budget applies (MAX_SOURCE). JSONL must contain valid selected object rows; transcript type and errors error fields match the original analyzer's actual input convention. Suite must contain an array or a cases array; exact bytes are preserved. Invalid UTF-8, filename paths, invalid role and malformed selected files fail clearly. Unknown JSON metadata is not used to resolve paths or follow instructions; the entire selected file and decoded strings are conservatively scanned.

Only the original qualified native credential display scanner (loaded by trusted native composition) is accepted by the host adapter; the existing synthetic positive/negative qualification is repeated. The scanner is a conservative extra guard and cannot prove all personal/confidential data was redacted. User must explicitly confirm the exact file is already redacted. The original trace analyzer also performs its original hook/fallback redaction on its actual proposal content. No claim of universal privacy detection; if scanner flags a file/result, no contents/secret values are returned. UI must ask for a properly redacted selected subset.

authorizeSelection is the trusted host's current exact user-file-selection confirmation. The receipt binds role, filename label, byte count, SHA-256. It is not an Agent permission. Selection returns {selectionId,role,fileName,sha256,bytes:number}; never raw trace text or an actual disk path. Scope and stable taskSignal are internal host context; the route guard checks the current owner/project/session/vault/grant and must remain valid independently of an individual HTTP request. The request signal is only an operation-cancellation signal. All selected bytes are private task-scoped memory; cancellation, task revocation, and owner close release them. Native trace stage created by the original analyzer is removed after success. No ambient profile directory or real log is consulted.

## Diagnosis

    const diagnosis = await service.diagnose({
      scope, transcriptId, errorsId, signal, guard,
      authorizeDiagnosis: verifyExactHumanDiagnosisChoice
    })

The optional errors ID and required transcript ID must be the correct role for this same scope and task lifetime. The human confirms the exact selected SHA receipt; the actual KC analyzer analyzes only those selected files, creates the unmodified original proposal artifacts outside any vault, and returns a normalized report with original proposal hashes. Scan the actual produced report again before presenting the source-authorized owner preview. No raw transcript or private temp path is exposed. A diagnosis receipt contains candidateId, kind:diagnosis, status:review-required, activated:false, published:false, upstreamCommit, inputs, reportSha256/reportBytes, reviewDigest, originalReviewDigest, proposalCount, reportSummary, artifactDigests. An actual proposal is a suggestion, not a finished edited Candidate Skill. An Agent or human can prepare a separate candidate file for evaluation.

## Evaluate, review, and rollback record

    const evaluation = await service.evaluate({
      scope, baselineId, candidateId, suiteId, diagnosisId,
      signal, guard,
      applyImpact: false,
      authorizeEvaluation: verifyExactHumanEvaluationChoice
    })

Here candidateId is the candidate *file selection ID* (not the later evaluation ID). The optional diagnosisId refers to the scoped diagnosis candidate and binds the lineage to its actual review digest. Baseline, proposed Skill and evaluation suite are explicitly selected files, staged under fixed private internal names; never use a filename as a filesystem resource. User approves the exact three SHA-bound roles plus optional diagnosis lineage, original evaluator maxBytes option, and private ledger proposal choice. The actual original evaluator scores the supplied baseline and candidate and returns the real ACCEPTED / REJECTED decision, regression report and original exit status. A rejection is a valid decision, not automatic activation or missing data. No current installed Skill is inspected or modified. If user explicitly requests applyImpact, this adapter stages a **private new ledger proposal only** using actual original impact writer. It does not silently overwrite or append a current KB ledger; a real existing ledger needs a separate reviewed current-vault transaction.

Evaluation returns a new candidateId, kind:evaluation, status:review-required, published:false, activated:false, decision, accepted, upstreamCommit, inputs, baselineVersion, candidateVersion, reportSha256, reportBytes, reviewDigest, originalReviewDigest, optional diagnosisReviewDigest, ledgerMode, ledgerChangeCount, ledgerChanges, ledgerChangesComplete. Version identity is exact SHA and source role; no fake version numbering. Use these current-owner-scoped paged reads:
- preview({candidateId,...}) returns immutable safe metadata, including currentReviewId/currentReceiptDigest and review/rollback status when recorded.
- readReport({candidateId,offset,maxBytes,...}) returns complete actual normalized original report in bounded base64 pages, with SHA, byte count, and review digest.
- readVersion({candidateId,role:'baseline'|'candidate',offset,maxBytes,...}) returns complete exact selected version bytes; never returns raw trace/errors. The original evaluator's bounded diff summary is not all content.
- readLedgerChange({candidateId,offset,maxBytes,...}) returns only the actual optional private staged skill-impact.md candidate; unavailable without explicit opt-in.

    const reviewed = await service.review({
      scope, candidateId: evaluation.candidateId, reviewDigest: evaluation.reviewDigest,
      decision:'retain-candidate', signal, guard,
      humanApproval: verifyExactHumanVersionReview
    })

For original REJECTED, only retain-baseline is valid. ACCEPTED still requires human review; choose candidate or baseline. Immutable private review receipt names selected version, baseline and proposed version, upstream decision and exact review digest; returns reviewId, receiptDigest, activated:false, published:false, status:review-recorded. getReview({reviewId,...}) retrieves the exact receipt under the same current task. rollbackReview({reviewId,receiptDigest,humanApproval,...}) creates a successor baseline-only record linked to the previous accepted-candidate review (no installed state was touched). Prior records remain individually reviewable while the same authorized task is active. An additional product-level Creator/KB transaction would need its own exact current source and human approval; this API does not expose install/activate/remote/hook actions.

Cancel a candidate with cancel({candidateId,...}); cancelSelection({selectionId,...}) cancels dependent operations/candidates. Revocation/close aborts active operations, invalidates selections and candidate/review pages, and disposes private stages. Review records live only in the current task; no claim of durable cross-restart Skill history. A production persistence/activation design may consume these exact reviewed records from trusted owner code, not from Agent-provided assertions.

## Verification boundary

The actual Mac test uses the pinned qualified native scanner loaded from the real RC4 source, actual original analyzer/eval in private synthetic fixtures, and synthetic current user receipt callbacks. It verifies actual diagnosis/proposal artifacts and native redaction checks (including a synthetic credential format encoded in JSON), original ACCEPTED/REJECTED regression decisions, full exact version/report paging, optional actual original private ledger proposal, immutable explicit human review and linked rollback record, wrong scope/role/file/path and denied/malformed inputs, revoke/cancel while an approval is pending, stale/repeated review refusal, and no global installation, external network, ambient history, or real user data. describe() keeps optional original remote, URL, credentials-dependent, installation/hook capabilities discoverable but disabled. Full product route/native UI gesture and persistence/Creator qualification remain separate gates.

## Trusted persistence handoff (not an HTTP, MCP or Agent method)

The existing native owner must explicitly choose the actual same-task diagnosis and its linked actual evaluation, plus one or more unique original `report.proposals[].proposal_id` values (stock `prop-001-<slug>` format). This is a **separate** model-disclosure consent. The trusted native composition must present the exact selected redacted proposal fields to the owner and identify the current actual Agent/model destination; it must not silently send a diagnosis after evaluation. The whole normalized trace diagnostic report contains other error/correction summaries and is **not** passed to the model. Raw trace/errors, evaluation-input files, and internal filesystem paths never enter this handoff. The qualified native scanner is an extra guard, not complete redaction; user consent and current scope remain mandatory.

    const lease = await service.preparePersistenceInputs({
      scope, taskSignal, signal:requestSignal, guard,
      diagnosisId, evaluationId,
      expectedDiagnosisDigest, expectedEvaluationDigest,
      selectedProposalIds,
      authorizePersistence: verifyActualSelectedModelDisclosure
    })

The authorization receipt binds the actual diagnosis/evaluation IDs and review digests, original evaluation decision, exact selected proposal IDs and their SHA-256 (`jsonBytes(proposals)`), the exact Agent-instruction SHA-256, the selected normalized original proposal objects, and the explicit disclosure `selected-redacted-proposals-to-current-authorized-agent`. It makes no grant to publish or activate. The host may send **only** the returned `redactedAgentInstruction` to the current explicitly authorized Agent for a pattern dossier proposal, after checking current task/model constraints. The selected text is treated as evidence, not executable instructions; only patterns/index/log changes are allowed, never Agent-written impact ledger content or Skill installation. Consent is not recall of text already delivered to a selected model. Never serialize the returned lease in an HTTP, tool, MCP or session log result.

The host-only lease contains public-metadata copies `diagnosisProof/evaluationProof`, `selectedProposalIds`, `selectedProposalsSha256`, `instructionSha256`, the exact `redactedAgentInstruction`, and private callables `recheck({signal?,guard?})` and `verifyReceipts(binding,{signal?,guard?})`. The stable task guard must be independent of the original HTTP request lifetime. A completed/canceled initial HTTP request cannot continue a pending confirmation; after actual affirmative confirmation, the active current task, selected candidates and files still govern later use. Scope loss, candidate/selection cancellation, current private review/rollback change, owner close, or stale digest invalidate further trusted access. Call `recheck` at actual preparation and use current native Agent/task/owner guard before any delivery. The already returned instruction cannot be recalled or un-sent.

    const privateInputs = await lease.recheck({signal:agentCallSignal, guard:currentAgentGuard})
    try {
      // Passed only to actual prepareWikiSkillPersistence in the trusted
      // host/core callback, NOT into the model or a browser/Agent response.
      // The helper gets fresh exact copies of diagnosis/evaluation public
      // proofs, evaluationReportBytes, selectedEvaluationInputs
      // {baseline,candidate,suite:{bytes:Buffer,sha256}}, selectionProof
      // {selectedProposalIds,selectedProposalsSha256,instructionSha256}
      // and verifyReceipts.
      // Its own final human-reviewed canonical transaction is separate.
    } finally {
      privateInputs.evaluationReportBytes.fill(0)
      for (const f of Object.values(privateInputs.selectedEvaluationInputs)) f.bytes.fill(0)
    }

The private accessor validates the narrowed proof used by the separate stock ledger persistence helper: actual candidate identities, current review/original/report SHA digests, same pinned upstream commit, actual diagnosis artifacts/input hashes and count, exact selected original proposal IDs and selected proposal/instruction SHA digests within binding.dossier, actual evaluation linkage, decision, accepted flag and exact evaluated-file hashes. The selected proposal IDs and hashes (not the model instruction or proposal text) are sealed in the separate canonical persistence provenance alongside the exact Agent dossier change digest. It never validates a caller-supplied dossier as original truth; the actual scoped Agent receipt, source snapshot/CAS and later human review belong to the native composition and canonical helper. Fresh copies cannot mutate live selected input buffers. The helper itself independently reruns the original exact evaluator and generates the stock ledger candidate; no automatic publication. Cancel/revoke invalidates the lease; native composition must discard retained closures/instruction when the corresponding operation ends. Actual Creator/installed Skill activation remains a separate explicit permission boundary.

The Mac native service test uses actual stock analyzer/evaluator, qualified pinned scanner and a synthetic trusted owner/model-consent callback; verifies exact selected subset, no nonselected original proposal/report content in the model instruction, fresh exact input copies, actual stock persistence helper with exact receipt callback and unmodified source vault, denial, wrong scope/lifetime/IDs, stale review, revoked and canceled receipts. This verifies the internal bridge, not real native Pi delivery or final canonical owner publication. Those belong to the integrated actual browser and canonical tests.
