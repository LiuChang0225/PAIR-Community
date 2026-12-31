---
name: pace-coordination
description: Coordinate substantive work across multiple agents, owners or dependent tasks when explicitly requested or the task already requires a team. Not for routine edits or ordinary single-agent development; use only when the host supports authorized team delegation.
---

# PACE Coordination

Core PACE skills stay independently usable. Read only the relevant project facts and judgment skill(s). If the host has no team capability, explain that coordination cannot execute there; continue the authorized work directly where possible. Do not create a second scheduler or assume delegation authority.

1. Read the operator's goal, existing backlog/issues, plans, dependencies, active owners and in-flight revisions, available capacity and recent failures. Keep the current task authority; do not duplicate work. Nothing actionable means report the blocker.
2. Split the current order and proceed within approved scope.
   - Select the highest-priority actionable, shippable outcome as the current order.
   - Sequence necessary dependencies and shared contracts.
   - Delegate truly disjoint work only within capacity. Coupled work has one owner.
   - Choose the least costly capable worker.
   - Give each worker [worker.md](worker.md), goal, bounded scope, base revision, actual acceptance and evidence pointer.
   - Within existing authorization, delegate and implement autonomously; consequential work still receives independent review. Share the split when the operator requests review or a material scope decision would benefit from it. Ask only for a changed authority, an important unresolved operator decision, or an approval that is actually required.
3. Execute, review, integrate, and adapt to evidence.
   - Execute using the relevant engineering method.
   - For consequential work, an independent reviewer checks the exact candidate, behavior, failure cases and evidence.
   - Stale or failed reviews return to the responsible owner.
   - One designated integration owner checks the existing project gates (including PACE Guard where used) and integrates only within approved authority. No automatic merge.
   - After two repeated failures, re-evaluate the root assumption; change strategy, narrow or split the work, or park it. Three consecutive failures signal a deeper systemic issue: investigate before another attempt. Never retry an unchanged approach without new evidence.
   - Continue only when real evidence warrants another step and authorization permits it; honor any explicit project/operator limits. Record the failed approach, evidence and remaining blocker. Escalate only a necessary blocker or operator decision; no fixed review-count quota or endless retries.
4. After substantial work, reflect on durable changes only: update existing facts/issues, retain real evidence, consolidate redundant guidance and encode repeatable mechanical errors in focused checks instead of more prose. Evaluate substantive skill changes against the unchanged skill on held-out work; owner approval is required before changing active guidance. Hand off current state, evidence and next blocker when useful.

Routine edits remain direct and need only their focused check. No Noodle runtime is required.

Source inspiration: Noodle [schedule](https://github.com/poteto/noodle/blob/82d2921c52370f23f29086de81ccfb600939c037/.agents/skills/schedule/SKILL.md), [execute](https://github.com/poteto/noodle/blob/82d2921c52370f23f29086de81ccfb600939c037/.agents/skills/execute/SKILL.md), [quality](https://github.com/poteto/noodle/blob/82d2921c52370f23f29086de81ccfb600939c037/.agents/skills/quality/SKILL.md), [reflect](https://github.com/poteto/noodle/blob/82d2921c52370f23f29086de81ccfb600939c037/.agents/skills/reflect/SKILL.md), [meditate](https://github.com/poteto/noodle/blob/82d2921c52370f23f29086de81ccfb600939c037/.agents/skills/meditate/SKILL.md); pstack [worker and mode](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/poteto-mode/SKILL.md), [shipping](https://github.com/cursor/plugins/blob/af458a9b16b38f5777f6961c27cd628910380dfa/pstack/skills/poteto-mode/playbooks/shipping.md).
