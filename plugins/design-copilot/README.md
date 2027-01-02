# PAIR Copilot (experimental)
An independent opt-in native Cordis presentation recipe based on publicly
observable Copilot Desktop product screenshots and Primer documentation.
The independent desktop app was at expired device authorization; no authenticated
work-state inspection is claimed. No closed-source assets or code copied.
The original PAIR logo, semantic status colors, Agent/session/permissions,
native layout preferences, slots and input stay under the existing owners.
It is inert when the optional presentation API is absent and does not select
itself. All CSS is active-appearance scoped; theme colors have both modes.
This does not choose the proposed PAIR brand green palette.
Sources: https://github.com/features/copilot ; https://primer.style/product/components/

Standard Cordis bundle: this package activates its one presentation registration
through cordis.patch.yml, remains opt-in and inert without the optional PAIR
appearance API. Compatibility is pinned to the actually tested DSH runtime
0.4.0-rc.1; stock DSH without the PAIR seam does not expose this appearance.
No package-owned runtime dependencies or second renderer.
