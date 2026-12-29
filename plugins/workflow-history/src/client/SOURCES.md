# PAIR workflow history (read-only compatibility)

Origin: DeepSeek Harness MIT-licensed 0.3.0-rc.4, exact source
`22a53e17f6b4c38096bfa655da76c46f2f9887b3`
(`https://github.com/deepseek-ai/deepseek-harness/tree/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/client/ui-workflow-run/src/client`).
The files in this directory derive from that original
`packages/client/ui-workflow-run/src/client/` browser renderer, as stored
in PAIR's verified 6da6b717 vendor tree. See the unmodified
`UPSTREAM-LICENSE.txt` for the MIT copyright and license notice.

PAIR-specific adaptation: DSH 0.4.0-rc.1 preserves four retired
`tool-workflow/*` records in its Session event map and persistence tests,
but no longer includes the workflow execution packages. The historical
node reads these stored records under a separate `workflow-history` key,
retains original grouping and recorded member outcomes, and labels absent
terminal evidence as "No recorded outcome" rather than a live workflow.
The UI has no execution, live-status lookup, child-session navigation,
model, credential, filesystem, tool or Job action. No old record is replayed.

This compatibility client is not an implementation or acceptance of a
working workflow executor. Do not mount a conflicting active renderer for
the same retired event family without an explicit, tested ownership decision.
