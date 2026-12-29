#!/bin/bash
# Development-only Mac local QA. Both the actual source marker and shared
# document runtime are verified again by native-qa-launch.mjs. New synthetic
# profile/cwd is always outside the source checkout; no daily profile is reused.
set -euo pipefail
[ "$#" -eq 2 ] || { echo 'Usage: run-source-reader-qa.sh <prepared source build> <unique QA name>' >&2; exit 2; }
export PAIR_NATIVE_QA_SOURCE_BUILD="$1"
name="$2"
[[ "$name" =~ ^[A-Za-z0-9_-]+$ ]] || exit 2
cd "$(dirname "$0")/../../.."
marker="$PAIR_NATIVE_QA_SOURCE_BUILD/pair-source-build.json"
R=$(node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1]));if(j.status!=="ready"||!j.kbLite?.prepared)process.exit(1);console.log(j.documentRuntime.runtimeRoot)' "$marker")
N="$R/bin/node"; [ -x "$N" ] || exit 2
export PAIR_NATIVE_QA_DISPOSABLE=YES PAIR_NATIVE_QA_KC_PARITY=YES PAIR_NATIVE_QA_KC_TEST_PICKER=YES
export PAIR_KC_PYTHON="$R/native/document-processing/dependencies/python/bin/python3.13"
export PAIR_KC_UPSTREAM="$PAIR_NATIVE_QA_SOURCE_BUILD/upstream/.pair-plugins/kb-lite/vendor/knowledge-compiler"
export PAIR_TEST_CHROMIUM="${PAIR_TEST_CHROMIUM:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
export PAIR_TEST_PLAYWRIGHT_ENTRY="$PAIR_NATIVE_QA_SOURCE_BUILD/upstream/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs"
export PAIR_TEST_RC4_REACT="$PAIR_NATIVE_QA_SOURCE_BUILD/upstream/packages/client/ui-react/lib" PAIR_LITE_NATIVE_PREFIX="$PAIR_NATIVE_QA_SOURCE_BUILD/upstream/node_modules/.pnpm" PAIR_TEST_KC_UPSTREAM="$PAIR_KC_UPSTREAM"
mkdir -p plugins/kb-lite/.lab
log="plugins/kb-lite/.lab/source-reader-$name.log"
[ ! -e "$log" ] || exit 3
"$N" plugins/kb-lite/scripts/native-qa-launch.mjs "$PAIR_NATIVE_QA_SOURCE_BUILD/upstream/apps/cli/lib/bin.js" "$N" "$PAIR_KC_PYTHON" "$PAIR_KC_UPSTREAM" > "$log" 2>&1 &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
for i in $(seq 1 420); do if grep -q PAIR_NATIVE_QA_READY "$log"; then break; fi; if ! kill -0 "$pid" 2>/dev/null; then echo QA_START_FAILED; exit 1; fi; sleep 0.3; done
grep -q PAIR_NATIVE_QA_READY "$log" || { echo QA_START_TIMEOUT; exit 1; }
job=$(sed -n 's/^PAIR_NATIVE_QA_ROOT //p' "$log" | tail -1)
[ -d "$job" ] || exit 3; printf 'QA_JOB=%s\n' "$job"
"$N" plugins/kb-lite/test/native-wiki-context-reader-browser-qa.mjs "$job"
