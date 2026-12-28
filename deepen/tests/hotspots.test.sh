#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
fail() { echo "FAIL: $*" >&2; exit 1; }
script="$PWD/deepen/scripts/hotspots.sh"
init() { git -C "$1" init -q -b main; git -C "$1" config user.email test@example.invalid; git -C "$1" config user.name test; }
commit() { mkdir -p "$(dirname "$1/$2")"; printf '%s\n' "$2" > "$1/$2"; git -C "$1" add "$2"; git -C "$1" commit -q -m "test(deepen): add $2"; }
t=$(mktemp -d "${TMPDIR:-/tmp}/hotspots.XXXXXX"); trap 'rm -rf "$t"' EXIT; init "$t"
for i in 1 2 3 4 5 6; do commit "$t" "src/orders/$i.txt"; done
for p in src/billing/a.txt docs/b.md lib/c.txt README.md; do commit "$t" "$p"; done
out="$(cd "$t" && bash "$script")"
printf '%s\n' "$out" | grep -qx 'window: 10' || fail 'window'
printf '%s\n' "$out" | grep -qx 'top-share: 60' || fail 'threshold share'
printf '%s\n' "$out" | grep -qx 'scope: hotspot' || fail 'hotspot scope'
[ "$(printf '%s\n' "$out" | grep -E '^[0-9]+ ' | sed -n '1p')" = '6 src/orders' ] || fail 'ranking'
echo 'ok - hotspot threshold'

# Paths with spaces survive intact.
t2=$(mktemp -d "${TMPDIR:-/tmp}/hotspots-space.XXXXXX"); trap 'rm -rf "$t" "$t2" "${t3:-}" "${t4:-}"' EXIT; init "$t2"
for i in 1 2 3; do commit "$t2" "my app/core code/$i.txt"; done
out="$(cd "$t2" && bash "$script")"
printf '%s\n' "$out" | grep -qx '3 my app/core code' || fail 'path with spaces'
echo 'ok - path with spaces'

# Equal-length CJK directories under core.quotePath=true and a UTF-8 locale.
t3=$(mktemp -d "${TMPDIR:-/tmp}/hotspots-cjk.XXXXXX"); init "$t3"
for i in 1 2 3 4 5 6; do commit "$t3" "src/訂單/$i.txt"; done
for i in 1 2 3; do commit "$t3" "src/帳務/$i.txt"; done
for i in 1 2 3; do commit "$t3" "src/庫存/$i.txt"; done
git -C "$t3" config core.quotePath true
out="$(cd "$t3" && env -u LC_ALL LANG=en_US.UTF-8 bash "$script")"
printf '%s\n' "$out" | grep -qx 'top-share: 50' || fail 'cjk top-share'
printf '%s\n' "$out" | grep -qx '6 src/訂單' || fail 'cjk count 6'
printf '%s\n' "$out" | grep -qx '3 src/帳務' || fail 'cjk count 帳務'
printf '%s\n' "$out" | grep -qx '3 src/庫存' || fail 'cjk count 庫存'
echo 'ok - cjk directories'

# An empty repository is not an error.
t4=$(mktemp -d "${TMPDIR:-/tmp}/hotspots-empty.XXXXXX"); init "$t4"
rc=0; out="$(cd "$t4" && bash "$script")" || rc=$?
[ "$rc" -eq 0 ] || fail "empty repo exit $rc"
printf '%s\n' "$out" | grep -qx 'scope: wide' || fail 'empty repo scope'
echo 'ok - empty repo'
