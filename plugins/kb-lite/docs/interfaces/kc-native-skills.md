# Original KC Skills in a native PAIR Agent scope (KC v1.4.6)

This is an additive native integration of the actual 10 Google Knowledge Compiler Skill definitions from pinned commit `a7b246202aee57cfbda1174646aff7ea5ee2b3ca`. It does not rewrite their knowledge workflows or silently substitute simplified PAIR prompts. It neither grants permissions nor enables global installation, remote services or persistent hooks.

## Contract

```js
const disposeSkills = await installOriginalKcSkills({
  agent,       // exact current official PAIR Agent, not a task ID or browser-supplied identity
  kcRoot,      // host-configured verified original KC source; default is bundled vendor roster
  signal,      // active authorized task/session grant's AbortSignal
  scopeOf      // exact trusted runtime's @deepseek-ai/dsh-scope function
})
// Bind this disposer to the existing native Agent/task owner lifetime.
disposeSkills()
```

The host bridge verifies all 165 original source files through `inspectOriginalKc` and loads the exact original bodies via `readOriginalSkill`. Each registered definition has:

- `kc-<original-id>` as alias (does not replace independent Skills such as `ingest`);
- original folded `description` from the pinned upstream frontmatter;
- `source: runtime`, `provider: pair-kb-lite-kc`, and explicit user/model invocation;
- metadata with original relative path, original ID, source SHA-256, repository/version/commit;
- a separate clearly delimited PAIR integration note, followed byte-for-byte by the complete original `SKILL.md` text, including the original frontmatter. The existing native original-source tool may additionally return raw original text without the PAIR prefix;
- no absolute filesystem path or resource directory that would let the model resolve original CLI/vault paths directly.

The loader uses the native RC4 service's `register`, `snapshot` and `get` contract. `scopeOf(agent.ctx) === agent` is required. The underlying official source is `vendor/dsh/packages/core/scope/src/index.ts:137,154`, `vendor/dsh/packages/skill/skill/src/index.ts:460` and `vendor/dsh/packages/core/agent-loop/src/agent.ts:146`. Unscoped/preset contexts would otherwise register in an inappropriate layer and are rejected. A conflicting existing alias or incomplete collision check fails before any replacement; a competing first-wins registration is detected by verifying the exact native loaded definitions. All effects are rolled back on failure or cancellation; the returned disposer and scope/lease abort remove only this mount's own effects. The host must still revalidate actual authority on every tool call. Revocation cannot erase Skill instructions or evidence already delivered to past conversation messages.

## Actual aliases and routing

All aliases retain the original workflow, but operational authority is PAIR-owned. The native note directs the Agent to the current catalog of typed tools and explicit private drafts, not the raw commands shown in the upstream Skill examples:

| Alias | Normal PAIR integration |
|---|---|
| `kc-ingest` | Choose authorized exact-version sources, inspect/extract via current native helpers or its normal document tools on issued attachments, submit private page proposals. |
| `kc-distill-session` | The source excerpt explicitly selected and confirmed by the user; no implicit transcript scan. |
| `kc-knowledge-compiler` | Current authorized vault/purpose/index; original initialization and maintenance through native staged operations. |
| `kc-vault-query` | Actual native KC list/query/reader and permitted typed original query, including explicit raw access; synthesis proposal remains a candidate. |
| `kc-vault-correct` | Actual original correction plan, followed by a private operation candidate and human review. |
| `kc-vault-lint` | Actual original audit and optional reviewed repair/migration/deduplication. |
| `kc-vault-graph` | Authorized native workbench / graph summary / available export. |
| `kc-vault-pull` | Explicitly selected authorized local shared snapshot and reviewed original pull; network/Git destination separate consent. |
| `kc-vault-share` | Reviewed original audit/sanitization on the explicitly selected shared snapshot; no unapproved outbound publication. |
| `kc-wikiskill` | Explicitly selected trace, redacted diagnosis and original candidate evaluation; no unapproved installation or profile/hook updates. |

The presence of an alias is not a claim that every optional native route is implemented, activated or authorized. If a relevant typed tool/stage/view is absent or the grant is denied, the original Skill must report that boundary and not emulate success, independently run arbitrary console commands, access unapproved source paths, use another task's data or call external services. A staged proposal is not publication; separate exact human review stays outside the Agent's write capabilities. Further UI/route and complete Agent journey acceptance is tracked separately.

## Verification

`test/kc-native-skills.test.mjs` runs against the installed, qualified official Cordis 4.3.0 and DSH 0.4.0-rc.1 native scope, Skills registry, ToolsService, original native `tool-skill` and actual Agent pre-step event dispatch. The test uses synthetic scoped Agent identity/session fixtures (not a live account/model or production PAIR profile). It asserts the original SHA of every loaded body, exact aliases/metadata, individual scope isolation, collision refusal, mid-registration abort rollback, disposal/rebinding, original native `skill` tool loading, native slash invocation (only a real user-source gesture), and catalog delivery. No global/second unapproved task lookup loads any of the original registered bodies. Set `PAIR_LITE_NATIVE_PREFIX` and `PAIR_KC_NATIVE_UPSTREAM` to the exact qualified runtime before running; an absent runtime skips this specialized test and is not acceptance.


### Native sealed-component coverage (PAIR 0.4 RC1)

Native registration and WikiSkill activation of a reviewed installed Skill
are distinct operations. The ten scoped original KC Skill aliases use
the stock native registry's in-memory registration API, not a filesystem
write, a Creator install, or an additional parser/runtime. They may all be
loaded via the stock `skill` tool and user slash gestures on the current
authorized Agent, without changing user or global Skills.

For genuine native regression on a prepared sealed candidate, set the
QA-only environment to the trusted paths selected by the package test:
`PAIR_LITE_NATIVE_PREFIX` is the candidate's actual runtime CLI package
root, `PAIR_KC_NATIVE_UPSTREAM` its actual bundled stock module root,
`PAIR_KC_NATIVE_PLUGIN` its physical staged `@pair/kb-lite` package root
(with original pinned KC tree) and `PAIR_KC_REQUIRE_NATIVE=1`. Run
`node --test --test-concurrency=1 plugins/kb-lite/test/kc-native-skills.test.mjs`
with the candidate's own Node and isolated synthetic QA environment.
The strict flag forbids silently skipped real-host tests. The test loads
the staged adapter itself, checks all ten exact original bodies and
hashes, and exercises the actual native Skill tool and each user slash
gesture. Alternate Agent, non-user gestures, colliding aliases and
revocation are denied without global or sibling registration changes.
This is a component test of the candidate's compiled host, not a
full profile, installer or company-device acceptance.
