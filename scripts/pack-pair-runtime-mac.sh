#!/bin/sh
# Builder-only; a physical Mac runtime stage must already pass its own verify.
# The archive is not promoted out of .partial until complete stream verification.
set -eu
test "$(uname -s)" = Darwin
test "$#" = 2
script_dir="$(cd "$(dirname "$0")" && pwd -P)"
stage="$(cd "$1" && pwd -P)"
out_dir="$(cd "$(dirname "$2")" && pwd -P)"
out="$out_dir/$(basename "$2")"
case "$out" in "$stage"/*) echo "Archive cannot be inside runtime stage" >&2; exit 1;; esac
test ! -e "$out" && test ! -L "$out" || exit 1
partial="$out.partial"
test ! -e "$partial" && test ! -L "$partial" || exit 1
# bsdtar's --no-mac-metadata only suppresses AppleDouble; explicit flags also
# suppress provenance xattrs, ACLs and filesystem flags. Normalize owner fields.
# The gzip test + exact manifest member check catches either pipe leg failing.
(
  cd "$(dirname "$stage")"
  COPYFILE_DISABLE=1 /usr/bin/tar --no-mac-metadata --no-xattrs --no-acls --no-fflags \
    --uid 0 --gid 0 --uname root --gname root -cf - "$(basename "$stage")" | /usr/bin/gzip -1
) > "$partial"
/usr/bin/gzip -t "$partial"
python3 "$script_dir/verify-pair-runtime-archive.py" "$stage" "$partial" --normalized-owner
mv -n "$partial" "$out"
test ! -e "$partial"
