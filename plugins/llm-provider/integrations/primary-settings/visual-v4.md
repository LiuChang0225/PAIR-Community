# Native Settings: return to V4's design

The accepted mock is V4 (small Settings → Models shell). The first canonical implementation proved the native row/editor contract and safety gates, but flattened the intended hierarchy into a plain stock form. This revision restores V4's grouped, compact appearance within the real host dialogue, not a stand-alone design screen.

| V4 intention | Native realization |
| --- | --- |
| Grouped provider rows with logo, description and state | One bordered group, slim row dividers, real provider icons and authentication type; model count is from the configured array; account/key state still uses the native redacted state operations. |
| Readable provider settings | Native same-window breadcrumb and provider identity, visible configuration/account/model-response status with current/unknown distinctions, account/connection group headings, two-column fields on adequate widths and one column on narrow screens. |
| Model list with in-line details | One group, actual draft count, native Fetch and Manual add, explicit input modality declarations (unknown or static-only capability hints remain unbadged), existing validation, capacity, reasoning and removal/reorder actions. Controls and fields remain wired to the native model list. |
| Bottom actions | Keep explicit Apply/Cancel and draft state, remove the tall pseudo-element that formerly filled the rest of the screen when moved outside the old card. |
| Design language | RC2 `DESIGN.md` in PAIR a828d361 / PR #169: same system typography, neutral settings surface and controls, 8px controls/12px groups, existing semantic green/red only, no new windows. |

Not introduced: a mock per-provider or model enable switch unsupported by the canonical schema; fabricated subscription/model inference success; fictitious Azure resource selector; an extra long page. Existing discovery and authorization remain native. The independent Cordis add-on's Azure ARM selection is a separate path; this visual change does not promote that path into canonical Azure.

The native overview does **not** hide actual route errors. Configuration status is never proof of a paid inference test. Model count is only the explicit configured array, not a guess about available deployments or remote quotas.
