#!/bin/sh
# Ordinary local PAIR Web only. No development preview or Standard admission.
set -eu
if [ "$#" -ne 0 ]; then
    echo 'This launcher uses the fixed ordinary PAIR Web profile.' >&2
    exit 64
fi
if [ -z "${DSH_HOME-}" ]; then
    echo 'Set the explicit PAIR profile directory before launch.' >&2
    exit 64
fi
case "$DSH_HOME" in
    /*) ;;
    *) echo 'PAIR profile directory must be absolute.' >&2; exit 64;;
esac
root=$(CDPATH='' cd -P "$(dirname "$0")" && pwd -P)
if [ "$(basename "$root")" != PAIRNEW ]; then
    echo 'Launch from the assembled Resources/PAIRNEW directory.' >&2
    exit 64
fi
# Engineering is part of this installation, not a caller-supplied content root.
engineering="$root/product/packages/pair-rd-skill-center/content"
if ! physical_engineering=$(CDPATH='' cd -P "$engineering" 2>/dev/null && pwd -P) ||
   [ "$physical_engineering" != "$engineering" ]; then
    echo 'The installed PAIR Engineering content directory is missing or not physical.' >&2
    exit 78
fi
PAIR_RND_CONTENT_ROOT="$physical_engineering"
export PAIR_RND_CONTENT_ROOT
exec "$root/runtime/node" "$root/product/lib/bin.js" --profile web \
    --patch "$root/product.patch.yml" \
    --patch "$root/product/pair-overlays/10-engineering.patch.yml" \
    --patch "$root/product/pair-overlays/20-meeting.patch.yml" \
    --no-open --host 127.0.0.1 --port 0
