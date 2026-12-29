# Native source inputs

This helper builds DSH from **the exact public source commit pinned for the current source candidate**. It is not a second app or launcher. Use the repository's PAIR entrypoint for the product: the upstream build alone is not PAIR.

| Input | Source of truth |
| --- | --- |
| Cordis / DSH host and Web | [DSH 0.4.0-rc.1, a27af8b (candidate)](https://github.com/deepseek-ai/deepseek-harness/tree/a27af8b2726eccfcbdbffc1c79b5100248bb81bc) ([license](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/LICENSE)) |
| Node | 24.22.3 is the PAIR source baseline. Use the ordinary Node distribution, including npm. |
| pnpm | 11.28.5 (see [upstream manifest](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/package.json)); local npm bootstrap pins the same SHA-512 as the upstream lock. No global installation. |
| Dependencies | [DSH lockfile](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/pnpm-lock.yaml); pin verified before and after frozen installation. No lock regeneration or override of upstream supply-chain checks. |
| Compiler/build | [Upstream build tool](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/build.ts), artifact scope plus staged CLI docs. No Desktop signing/packaging or service installation. |

The ordinary source path materializes the exact original commit from the committed pristine [vendor tree](../../../vendor/README.md) and [origin record](../../../vendor/dsh-origin.json). It verifies Git tree identity, original commit bytes, modes, and the workspace lock; it reconstructs a new shallow source checkout with the real upstream HEAD, without fetching DSH from GitHub or adopting a previous installed runtime. The older `PAIR_WEB_DSH_ARCHIVE` override is not accepted. A full PAIR source prepare still requires integrity-pinned registry dependencies and authorized Provider inputs. `PAIR_WEB_PNPM_STORE` may point to a package-content cache, and `PAIR_WEB_OFFLINE=1` requests offline package installation when its exact artifacts are cached; neither changes the lock or supply-chain checks.

The RC1 Stage3 source candidate does not replace the released RC4 product or the separately tested Pi 1.12 candidate. See the [impact and acceptance plan](../../../docs/pair-web/dsh-04-host-upgrade-impact.md) for fixed inputs, dependency contracts, owner responsibilities and release boundaries.
