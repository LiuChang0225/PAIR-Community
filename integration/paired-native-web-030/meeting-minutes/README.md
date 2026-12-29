# Meeting minutes prompt

The native meeting overlay summarizes the transcript with its existing
model, session and input limits. This patch changes only its system prompt
in `src/summary.ts`: brief summary, agreed outcomes, explicit actions, and
remaining questions. No new UI, actions workflow, tools, or changed model.
Apply the patch to the native 0.3 overlay rooted in original PAIR donor
`d36c16d46479f739df0a4d912c5a0546de00cdac`, after its existing host adaptation.

A concise recap and follow-up distinction is visible in
[Teams Recap](https://support.microsoft.com/en-us/teams/meetings/recap-in-microsoft-teams);
[Granola](https://docs.granola.ai/help-center/getting-started/granola-101)
documents short structured templates. Neither vendor is a runtime dependency.

One synthetic model acceptance: ask whether to release 50 samples; propose
50, later explicitly decide 20 conditional on the lab report. One explicit
assignee commits to checking the report “before the next meeting”; a second
explicit task has no assignee or deadline. Check that the minutes show the
final 20-unit decision and condition, preserve the relative deadline, mark
the missing fields, and cite only given timestamps. Do not treat a proposal
or an uncertain owner as an assignment.
