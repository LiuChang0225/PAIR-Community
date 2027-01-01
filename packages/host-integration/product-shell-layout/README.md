# Native shell document title and rightbar layout (D2.8)

Four complete DSH-derived MIT native UI layout files maintain the existing
PAIR document-title seat renderer, typed slot and native declaration,
together with the existing rightbar auto-size policy and preference store.
All bytes equal the exact prior D2.7 adapted output. Brand plugin
registration, stock document title fallback, 29% auto width bounded by
300–400px, and explicit drag width preference all stay unchanged.
No new user-facing copy, preferences, session behavior, permissions,
protocol IDs, dependency or attribution change is introduced.

Source lock retains pristine upstream and adapted output hashes, the
D2.7 18db6dd0a0907f614058f83d222a64c1ca796b08 24-file residual patch
and lock digests, and the retained 20-file patch and lock. The 20 hunks
are byte-identical. Earlier 27/30/36 residual history and twelve prior
source pins remain exact. Normal and RC3 common native composer and KB
native QA retain all 36 original outputs (20 residual + 6 preset identity
+ 3 chat status + 3 sidebar brand + 4 shell layout), no overlap. The
four-file cohort rejects unknown or mixed inputs before writes.

Native test/source qualification is not an installed browser, company
Windows, signed product build, production data or release acceptance.

## Native presentation seam — isolated candidate

User-approved goal: compare substantially different PAIR visual designs on
one original client, without changing its Agent, session, plugin, permission
or update authority. This is a visual prototype under P-01/P-02, not a change
to the Windows qualification goals, installation or release evidence.

A design's Cordis client may inject the existing layout/themes/slots services
and register a `PairAppearanceRecipe` through its own `ctx.effect`:
`id`, label, contract version 1, both-mode token pairs, `column` or native
`drawer` navigation, and a bounded canvas inset. The original layout service
owns registration, one active presentation, the separately persisted local
appearance id, and exactly one native theme override layer. The PAIR brand
contributes the default visual token baseline; the alternative's overrides
win independent of registration order, and its CSS uses the active body
attribute. Stock DSH without the optional appearance capability retains
the original brand-layer path. Default Workbench/Panels/Icons selectors
keep their specificity and run only when no alternative is active. Identity,
native routes, typing, theme modes, fonts and width preferences are retained.
Plugins must not replace the root or whole native sidebar/conversation
seats. An optional visual contribution can use the existing additive
`shell.overlay` seat under the selected contributor's Cordis effect.
This client API is not a security sandbox for arbitrary plugins.

The first mounted proof lives in `tests/presentation-seam.client.spec.tsx`.
It uses actual native source-mode Cordis, renderer/SlotRegistry, theme,
shortcuts and the maintained AppFrame. Two independent fixture plugin
fibers exercise real inset and native drawer geometry, active-only overlay,
palette precedence including late base registration, listener-failure
isolation, default reset on selected contributor disposal, local appearance
preference, stable native root/store/scoped content and unsent draft, focus
for the non-drawer switch and original responsive calculation. Model and
Session service backing data are an isolated synthetic client scope; this
does not prove persistence of a real host Session, actual full product
plugin views, installation, a browser screenshot or Windows operation.

Exact base 1aaaaaf3cbf364ddff7c54125b11b087a14e2b21: same mounted proof is
red (no appearance capability). Candidate passes. Native layout/app-frame,
columns and store stock tests staged from that same upstream: baseline
105/129 pass and 24 old failed assertions; candidate 106/130 pass with the
new proof and the identical 24 failing names (no old assertions changed).
A focused strict TypeScript source closure comparison produced identical
17 owner-local diagnostics (247 aggregate), so no new diagnostic is claimed
but this is not a full product compile. The old expected input and real
current four source-lock hashes were checked. No default profile or G
release source is changed; this is not a distributable package.

For an independent repeat, use the source-mode native client Vitest
configuration on the exact reviewed upstream input, with the maintained four
layout source files applied in a small isolated stage and an alias for
`@deepseek-ai/dsh-client-ui-layout/client` to the candidate. The test requires
the actual native Cordis, themes, slots, renderer, Session scope renderer,
React and jsdom, not a mocked layout. The QA stage and receipts are kept
separately; do not import packed loader-format client bundles into ordinary
Node. The three independently installable design packages and actual matched
native product/browser proof on each design remain separate work.

Independent geometry review found that a presentation-forced wide drawer
could still reserve the ordinary left column in the native rightbar owner
calculation. The expanded mounted proof reproduced false rightbar
ineligibility at viewport 1100 (sidebar preference 420, auto right 319),
and at viewport 1280 a 650px grid track paired with a 460px owner width/
820px handle, causing a 30px native pointer drag to persist 430px.
For a forced wide drawer only, the normal rightbar calculation now uses
the same zero sidebar-track reservation as the actual grid. The native
owner reports 319/650px; the drag starts at 650px and persists 620px with
the correct corresponding handle. Switching to ordinary columns clamps
the displayed width to 460px while preserving the 620px preference;
switching back restores 620px. The original narrow (710px) rule remains
unchanged. Root identity, native scoped draft and mounted content still
satisfy the original proof. Exact first candidate was red, successor
green; no new failed stock assertion or owner-local type diagnostic.


### Native General settings design selector

The existing PAIR brand contributor registers one compact localized
`settings.general.item` row (id `pair-design`) between Appearance and
Fonts when the optional native layout capability is present. The
browser-native select projects only registered design ids and labels;
PAIR is always the default, and there is no install/authorization or
new Session action. The existing native theme row continues to own
Light/Dark/System and font choices. A missing saved id displays PAIR
and an availability status while contributors register; the user can
explicitly forget that id even when the default is already displayed.
Disabling the active design resets the same separate local appearance
preference, reports fallback, and cannot silently reselect on re-enable.
The stock host without the optional capability retains its old brand
path and has no selector.

The mounted `tests/presentation-selector.client.spec.tsx` proof uses
the actual brand apply, layout, native GeneralGroup, renderer, theme,
and persisted client snapshot store in jsdom. The surrounding settings
seat and Session backing data are synthetic. A cold saved choice is
read before the two independent recipe fibers register; both late
restoration and explicit forget are tested through the actual row,
along with focused native select changes, stale action refusal, active
disposal, real native color-mode controls, same editor instance and
unsent draft, slot-owner removal/reload, and brand teardown. Changing
design writes only the existing separate local appearance preference.
UA popup and physical keyboard traversal, full browser visuals, real
host/profile and Windows are not established by this fixture.
