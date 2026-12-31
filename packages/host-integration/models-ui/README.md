# Native Models panel for PAIR Web 0.3 (source development)
The settings page is built together with DSH's real browser components. It is not a standalone mock app. Source inputs:

- Official DSH `22a53e17f6b4c38096bfa655da76c46f2f9887b3`: the existing editor, settings store, account remote protocol and local UI.
- Model-adapter integration sources are maintained in [the monorepo](../../../plugins/llm-provider/). Read the current [source preparation requirements](../../../docs/pair-web/from-source.md); never supply a private login or repository token to a Community build.
- PAIR's [reviewed logo source patch](model-provider-logos.patch) supplies the four bundled provider glyphs and their attribution. No remote images. The versioned PAIR integration adds visible redacted account/key status, labels, and enterprise host/login fields in the corresponding native card. Stored settings and sign-in still use the native host: GitHub Copilot and Azure OpenAI are account routes; Qwen AI and OpenCode Go use API keys. On a fresh configuration the first three are shown and OpenCode Go is the sole provider in Add.
- `prepare-models-ui.mjs` checks hashes of both stock TSX and private inputs, performs the narrowly scoped port to 0.3, then checks the output source digests. `outputs.json` describes editable sources (not platform bundles). The package-local tsdown config extends DSH's normal preset to find the pinned JavaScript account helper in `src` when it bundles the TypeScript-emitted entry. The source build is not the exact 2026-12-15 Mac loader bytes. It does not add the separate Go Test/Save feature or change login protocols, token budgets or timeouts. No external account or real model is required merely to boot PAIR.

After the standard source preparation, the optional component gate is:

```text
node packages/host-integration/models-ui/verify-status.mjs <prepared-DSH-source-directory> --bundle
```

The bundle check reads the real DSH Client loader and source map. The component tests deliberately simulate redacted account/key state and cancellation. It does not prove live sign-in/provider inference. Follow the top-level cross-platform startup steps for a real runtime/browser test.

Current canonical Community source builds the maintained native Models owner against the pinned SDK and current Provider wire. Public source and platform qualification are separate from installation and actual account approval.
