#!/bin/sh
# QA only: clone an approved Mac assembly into a NEW directory, start a clean
# ordinary localhost profile, exercise real state transitions, stop that host.
set -eu
umask 077
: "${PLAYWRIGHT_DIR:?Absolute path to the prepared playwright package}"
if [ "$#" != 3 ] || [ -e "$3" ] || [ -L "$3" ] || [ "$(uname)" != Darwin ]; then
  echo "Usage: verify-mac.sh MAC_ASSEMBLY/PAIRNEW BUILT_CLIENT_JS NEW_SCRATCH_ON_SAME_APFS_VOLUME" >&2; exit 64
fi
here=$(CDPATH='' cd -P "$(dirname "$0")" && pwd)
donor=$(CDPATH='' cd -P "$1" && pwd)
client=$2
case "$client" in /*) ;; *) client="$PWD/$client";; esac
[ -f "$client" ]
mkdir "$3"
cd -P "$3"
root=$PWD
case "$root/" in "$donor/"*) echo 'Keep scratch outside donor' >&2; exit 64;; esac
mkdir PAIRNEW home data tmp workspace
app="$root/PAIRNEW"
cp -cR "$donor/product" "$donor/runtime" "$donor/product.patch.yml" "$donor/launch-native-web.sh" "$app/"
cd "$app"
# Reject a linked staging path or a substituted server, data source or launcher.
sub=product/packages/pair-rd-skill-center
test "$(cd -P "$sub/lib" && pwd)/client.js" = "$app/$sub/lib/client.js"
test ! -L "$sub/lib/client.js"
shasum -a 256 -c - <<'DIGESTS'
ba7073582822078d8c90bca3facacc46690bc5366fab4b815aeef9148cd6e854  runtime/node
b315f1d1e54b58d70326b9ea950c4d94f36f004b7611aea30259f484377ede7a  launch-native-web.sh
373c6b8f075ded2db747dda88d9f0bb3aadeb6df940ec80f46e5f05031ea2dc0  product.patch.yml
d35e3bd512c438ff509e4b0d0a39fc63d07076d340ea9d6a2a848c3a7c7e74ce  product/lib/bin.js
c46e5ef498851d71c6cb6a6b063e031a33bc81e07d8760753fab79478de18625  product/pair-overlays/10-engineering.patch.yml
1081601541c197833a6218f904b15c28a1be998205e47c48f70f3af5aab0fb01  product/pair-overlays/20-meeting.patch.yml
a431debe5d89d3117ad3db2a36ca363d1c4ac14f84bc56b4762ad0c270db17a5  product/packages/pair-rd-skill-center/lib/index.js
972b0b1588340efb4c4b15002dd4b1b66f56c2f280603e8d975c6e5c3a1f6ecb  product/packages/pair-rd-skill-center/content/catalog.json
DIGESTS
cp "$client" "$sub/lib/client.js"
cmp "$client" "$sub/lib/client.js"
cd "$root/workspace"
env -i HOME="$root/home" DSH_HOME="$root/data" PAIR_RND_CONTENT_ROOT="$app/$sub/content" PATH="$app/runtime:/usr/bin:/bin" TMPDIR="$root/tmp" LANG=zh_CN.UTF-8 "$app/launch-native-web.sh" >"$root/host.log" 2>&1 &
pid=$!
cd "$root"
trap 'kill -TERM "$pid" 2>/dev/null || :; wait "$pid" || :; : > host.log' EXIT
for i in $(seq 1 90); do grep -q '127.0.0.1' host.log && break; sleep .15; done
PAIR_SCRATCH_MARKETPLACE=1 node "$here/qa.mjs"
