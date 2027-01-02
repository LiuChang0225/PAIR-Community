# PAIR Console

An opt-in presentation recipe, not another PAIR frontend/runtime. Console favors a neutral,
compact command workspace, a flat readable transcript, thin control-plane dividers, a single real
composer and a restrained settings window. The PAIR emblem stays green; ordinary navigation,
selection and primary actions deliberately do not. The native neutral interaction accent is separate from positive status and blue link text. The original semantic success/warning/error
tokens and user-selected fonts are not overridden.

The client registers one appearance through the optional native `ctx.layout.appearance` contract.
It neither selects itself nor registers a second root, sidebar, settings, editor, session service,
RPC, model or host API. Every CSS selector is scoped to the appearance owner's active marker.
Switching or unloading restores the other recipe through the original owner. The existing native
panel/launcher/approval/update/model workflows, keyboard operations, width preferences and
responsive/drawer behavior are retained.

Reference: official [Vercel Geist](https://vercel.com/geist/introduction),
[colors](https://vercel.com/geist/colors), [typography](https://vercel.com/geist/typography),
[materials](https://vercel.com/geist/materials), [Menu](https://vercel.com/geist/menu),
[Command Menu](https://vercel.com/geist/command-menu), [Modal](https://vercel.com/geist/modal),
[Combobox](https://vercel.com/geist/combobox), and [2026 dashboard design](https://vercel.com/changelog/dashboard-navigation-redesign-rollout).
Actual official demo interactions: live command filtering and keyboard selection, anchored menu
dismissal/focus return in light/dark themes, native modal and combobox choice. Observed 32/36/40px
buttons, 6/6/8px corner radius, 14/14/16px type, 12px floating material. PAIR adapts those principles;
does not copy vendor component implementations or import fonts/assets from Vercel.

## Isolated qualification

Use the native source-mode client test environment with the maintained layout source alias for
the appearance seam. Enable Vitest CSS processing for `/Console\.css/` so the raw stylesheet
test exercises the real rules, not an empty CSS stub. The tests cover the actual Cordis
client fiber, native theme, slots, original AppFrame, switch/default/unload, narrow responsive
geometry, local appearance preference, unchanged user font sizes and the same mounted synthetic
scope textarea/draft. CSS parsing independently confirms that every style rule is scoped and
that a composer-card surface reverts outside Console. A dedicated solid 3px composer focus ring
is contrast-checked against both-mode canvas and adjacent surfaces; the original forced-color
Highlight outline remains active. This is native renderer source-mode
qualification with synthetic backing data, not a whole product browser or Windows proof.

Standard Cordis bundle: this package activates its one presentation registration
through cordis.patch.yml, remains opt-in and inert without the optional PAIR
appearance API. Compatibility is pinned to the actually tested DSH runtime
0.4.0-rc.1; stock DSH without the PAIR seam does not expose this appearance.
No package-owned runtime dependencies or second renderer.
