---
name: project-goals
description: Use when defining a project objective, planning a nontrivial feature, assigning parallel work, evaluating progress, accepting a release, or tuning a measurable outcome.
---

# Project goals

Optimize the result a person needs, not the amount of agent activity. Every material workstream must connect to an outcome that can change an engineering or acceptance decision.

Load the canonical project goals, principles and relevant decision evidence named in the project entry. Before meaningful work, identify the existing G ID(s) served and state:

- **Outcome:** who benefits and what becomes observably better.
- **Baseline:** current version, scenario, measurement and evidence; say unknown if not yet measured.
- **Target:** measurable acceptance, measurement procedure and supported environment.
- **Guardrails:** properties that cannot worsen (correctness, safety, compatibility, data retention, cost or scope).
- **Decision:** stop, continue, or change direction based on evidence; identify the remaining unverified conditions and owner.

Maintain stable G IDs in the project’s canonical goals file, with every subsystem outcome tracing to a parent project goal. Use existing goals, issues or plans; amend only what changes. When requirements are clear, start. When an essential metric is missing, measure a baseline or propose an explicit provisional target rather than silently inventing success. For true trade-offs needing user authority, ask a focused question while independent work continues.

Update observed baselines and progress as evidence arrives; a durable top-level target, guardrail or scope change is proposed with evidence for owner approval, not silently reset. Keep an achieved or superseded goal identified by its original ID, date and outcome. Agents can settle reversible subsystem implementation details within the agreed target and constraints.

Each agent receives an outcome, bounded ownership, interface constraints and a real acceptance case. Agents may parallelize independent work, but one accountable integration owner checks the assembled behavior. Count tasks, commits or passed tests only as supporting evidence; they never establish product acceptance by themselves.

For iterative improvements, hold the evaluation workload and guardrails fixed, compare with the baseline, and keep changes only when they improve the target beyond measurement noise without violating the guardrails. Stop when the accepted outcome is demonstrated, further work is not worthwhile, or an external blocker remains; don't manufacture iteration quotas.

Example: a software upgrade is slow. Measure the complete user journey from requesting the update to usable restart in the relevant environment. Preserve user data and verify failure recovery. Download size and passing unit tests alone do not establish practical update speed. Report observed timing, tested environments, and remaining qualifications separately.

Use empirical-research when evidence is incomplete. A trivial correction needs only the relevant focused check; no project plan is required.
