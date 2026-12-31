---
name: design-principles
description: Use when choosing architecture, component boundaries, interfaces, migrations, dependency ownership, or resolving recurring engineering mistakes and competing design options.
---

# Design principles

A principle earns its place by changing a decision when two reasonable choices conflict. Prefer lasting design constraints over preferences about the current implementation.

For decisions with meaningful impact, first load the project’s canonical principles and goals named in its agent entry (normally `PRINCIPLES.md` and `GOALS.md`), plus relevant evidence and prior decisions from `EVIDENCE.md` or the existing decision history. If missing, gather facts and propose only what is needed; do not turn assumptions into project policy.

1. Find the relevant project facts and constraints: authoritative sources, existing interfaces, user goals, allowed data access, downstream consumers and invariants. Don't invent a missing project principle.
2. Compare the straightforward alternatives against those constraints. State the chosen trade-off and what it sacrifices. Prefer proven, simpler native paths before adding adapters or patches.
3. Keep one authority for each invariant, permission, identity or lifecycle. Make supported boundaries hard to misuse; don't gain convenience through an alternate route that evades the authority. Preserve compatibility unless a migration explicitly changes it.
4. When a recurring mistake is predictable, remove the cause in design or the interface first. If it cannot be prevented there, express it in types, schema, a targeted static check or a behavior test as appropriate. Document only the remaining judgment. Verify the guard catches the original failure, and give a useful remediation message.
5. Locate ownership of shared changes and reconcile contracts before independent work begins. Let parallel work converge on one authoritative interface and compatible evidence, not three independently invented solutions.

Give durable principles stable P IDs; cite only those deciding a substantive choice. Record a lasting decision only when it matters: **P ID / choice and rationale / rejected option / invariant / evidence or enforcement / revisit condition**. Reuse the existing decision history, not a new ADR for each task. Resolve conflicts by the documented project priority or explicit owner judgment.

Repeated evidence can challenge an existing principle: propose the amendment, preserve the original ID and approved rationale or mark it retired (never recycle the ID). Project owner approval governs durable principles; agents can make minor reversible choices within the approved boundary. Avoid relitigating approved choices without changed evidence.

Example: an update shortcut would skip authoritative package verification. Keep that authority; reduce work through verified component reuse or staging. Demonstrate speed and integrity on the actual path. An isolated demo may be labeled as such but must not redefine supported production behavior.

Use the project-goals skill for outcome measures and empirical-research for disputed technical premises. Existing security, licensing, approval, and project requirements remain in force.
