#!/bin/sh
# Full sealed PAIR with a fresh isolated HOME/profile per loopback. No credential files copied.
set -eu
q="$1"; which="$2"; revision="${3:-alpha6}"; case "$revision" in alpha[0-9]*) :;; *)exit 2;;esac; test -f "$q/.pair-provider-test-fixture"; case "$which" in qwen-bailian) f=addon-loopback-proof.patch.yml;; opencode-go) f=addon-opencode-loopback-proof.patch.yml;; *)exit 2;;esac
src="$q/work/profile/profiles/web"
t=$(mktemp -d "$q/route-$which-XXXXXXXX"); printf '%s' "$t" >"$q/route-$revision-$which-dir"
touch "$t/.pair-provider-test-fixture"; cp "$q/source-runtime" "$t/source-runtime"
d="$t/work/profile/profiles/web"; mkdir -p "$t/home" "$t/azure" "$d"
for n in cordis.yml package.json pnpm-lock.yaml pnpm-workspace.yaml; do cp "$src/$n" "$d/$n";done
cp -cR "$src/node_modules" "$d/node_modules"
# Bring forward only native installation architecture guards/header; every private profile is synthetic.
cp cordis-bundle/adapter/"$f" "$d/cordis.patch.yml";cp cordis-bundle/adapter/addon-loopback-proof.mjs "$d/addon-loopback-proof.mjs"
port=$(node -e 'const s=require("node:net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
PAIR_PROVIDER_FIXTURE_ENDPOINT="http://127.0.0.1:$port/v1" PAIR_PROVIDER_FIXTURE_RECEIPT="$t/receipt.json" PAIR_PROVIDER_FIXTURE_CANONICAL="$which" scripts/qualification/run-native-provider-fixture.sh pair "$t" "$revision" proof & shell=$!
trap 'kill -TERM "$shell" 2>/dev/null || :' EXIT HUP INT TERM
i=0;until [ -s "$t/receipt.json" ];do sleep 1;i=$((i+1));[ $i -lt 95 ];done
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));if(r.failed){console.error(r);process.exit(1)}console.log(r);' "$t/receipt.json"
