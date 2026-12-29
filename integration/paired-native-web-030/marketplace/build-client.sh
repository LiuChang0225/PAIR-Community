#!/bin/sh
# Use the native 0.3 browser preset only; never bundle or copy a second skill host.
set -eu
umask 077
: "${PAIR_DSH_SRC:?Set an absolute path to the pinned native 0.3 build workspace}"
: "${PAIR_SKILL_DEPS:?Set an absolute path to the prepared skill-center node_modules}"
here=$(CDPATH='' cd -P "$(dirname "$0")" && pwd)
repo=$(CDPATH='' cd -P "$here/../../.." && pwd)
source="$repo/integration/paired-native-web-030/source-dev/plugins/skill-center"
case "$PAIR_DSH_SRC:$PAIR_SKILL_DEPS" in /*:/*) ;; *) exit 64;; esac
if [ "$#" != 1 ] || [ -e "$1" ] || [ -L "$1" ]; then
  echo "Usage: build-client.sh NEW_OUTPUT_DIRECTORY" >&2; exit 64
fi
node - <<'NODE'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const sha = file => require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const src = process.env.PAIR_DSH_SRC
assert.equal(process.versions.node.split('.')[0], '24')
assert.equal(sha(src+'/pnpm-lock.yaml'), 'c1ec56ed7a58bb5b2442993f060e02b7c1ceaebbc2e4c404b7ebc015161a27d6')
assert.equal(sha(src+'/packages/client/tsdown.client.ts'), 'cb400f1e0425ad3c91b1a17296b7c15816c93142141e17204ce779fbdc3aafb1')
assert.equal(require(src+'/node_modules/tsdown/package.json').version, '0.22.2')
assert.equal(require(fs.realpathSync(src+'/node_modules/tsdown')+'/../rolldown/package.json').version, '1.1.1')
assert.equal(require(src+'/node_modules/lightningcss/package.json').version, '1.33.0')
assert.equal(require(process.env.PAIR_SKILL_DEPS+'/clsx/package.json').version, '2.1.1')
NODE
mkdir "$1"
cd "$1"
mkdir target
cp -R "$source/src" "$source/package.json" target
ln -s "$PAIR_SKILL_DEPS" target/node_modules
node "$here/check-types.mjs"
"$PAIR_DSH_SRC/node_modules/.bin/tsc" -p tsconfig.native.json --pretty false
export PAIR_SKILLS_OVERLAY="$PWD/target"
"$PAIR_DSH_SRC/node_modules/.bin/tsdown" --config "$here/build.mts" > build.log 2>&1 || { head -c 1600 build.log >&2; exit 1; }
node - <<'NODE'
const fs = require('node:fs')
const bundle = fs.readFileSync('target/lib/client.js','utf8').replace(/\/\/# sourceMappingURL=client\.js\.map\s*$/, '')
if (!bundle.includes('@deepseek-ai/dsh-pair-skill-center') || !bundle.includes('按来源筛选')) throw Error('Wrong skill-center client')
fs.writeFileSync('client.js', bundle, {flag:'wx'})
NODE
node --check client.js
shasum -a 256 client.js
wc -c client.js
