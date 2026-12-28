#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

fail() { echo "  ✗ $*"; exit 1; }
script="$PWD/spec/scripts/spec.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/verify-stdin.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/lib"
for pair in "a:cat" "b:false" "c:true"; do
  id=${pair%%:*}
  cat > "$tmp/lib/$id.md" <<EOT
---
id: $id
status: accepted
scope:
  - "src/**/*.ts"
verify: check:${pair#*:}
---
Body for $id.
EOT
done

set +e
SPEC_DIR="$tmp/lib" bash "$script" verify >"$tmp/out"
rc=$?
set -e
[ "$rc" -eq 1 ] || fail "failing later spec exits 1, got $rc"
grep -q '^PASS  a$' "$tmp/out" || fail "stdin-reading check reports PASS"
grep -q '^FAIL  b' "$tmp/out" || fail "later failing spec still reports FAIL"
grep -q '^PASS  c$' "$tmp/out" || fail "last spec still verified"

printf 'verify-stdin tests passed\n'
