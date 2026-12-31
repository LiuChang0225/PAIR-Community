---
name: empirical-research
description: Use when assessing an upstream feature, investigating a defect, comparing implementations, running a benchmark, testing a hypothesis, or checking whether an engineering or agent change actually works.
---

# Empirical research

A fact must be traceable to the thing observed. Choose the least expensive observation that can actually contradict the claim; use larger experiments only when cheaper evidence cannot decide.

First load the project’s canonical principles, goals and relevant existing research named in its agent entry. Cite applicable P/G IDs, explain any gaps, and seek actual evidence rather than assume prior conclusions still hold.

1. Frame a question and a falsifiable prediction: if the suspected mechanism is real, what will differ? Name the alternative explanation and what result would disprove the claim.
2. Locate the authoritative implementation or documentation and pin the revision, artifact, runtime and relevant environment. Trace actual call paths, not just feature names. Separate source facts, observed behavior, inference and unknowns.
3. Test the smallest realistic path that distinguishes the hypotheses. Reproduce the baseline before changing it; include a relevant failing/negative control where a false pass is possible. A mock proves only its contract; compilation and logs alone do not prove product behavior.
4. Compare on matched, pinned scenarios with stable measurement and guardrails. Repeat enough to resolve meaningful noise; account for exclusions and failed runs. Prefer deterministic checks. For subjective evaluation, retain matched unlabeled outputs and consistent criteria; use controls against order or verbosity bias when that could affect the decision.
5. Select a verdict: **adopt** (supported), **adapt** (modified approach), **reject** (contradicted or incompatible), **ask** (owner judgment needed), or **inconclusive** (evidence cannot decide). Record applicable P/G IDs, decisive evidence, limits and next action in existing research/decision history when the finding is durable. An experiment may support proposing a principle or goal amendment, not override owner-approved constraints or grant authority. Keep accepted changes when the measured outcome improves without breaking guardrails; revert or revise unsupported candidates. Preserve a reproducible command or concise receipt where later verification matters.

When evaluating an agent skill or process, use authentic requests and assess its decisions or resulting artifacts against the intended outcome. Include a no-skill control and a simple task where the method should not add overhead. Predefine meaningful criteria; distinguish structural validity from measured benefit. If both variants already succeed, call it inconclusive rather than claim uplift.

Example: one synthetic measurement suggests a caching change speeds document extraction, but the workload may differ and extraction recall fell. Do not call it a win. Repeat on matched representative inputs, report warm/cold cases, accuracy and variation, then decide against the agreed floor.

Escalate evidence only when it can affect the decision. Avoid repeated full builds, broad review loops and excessive reports after sufficient qualifying evidence. Respect data, credential, distribution and access limits; report missing real-environment checks rather than weakening a gate.
