#!/usr/bin/env bash
# Tests for drift.sh using a fake upstream repo and a fake omp-plugins repo.
# Usage: bash drift.test.sh
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d "${TMPDIR:-/tmp}/drift-test.XXXXXX")"
trap 'rm -rf "$T"' EXIT

PASS=0; FAIL=0
ok() { PASS=$((PASS + 1)); }
bad() { FAIL=$((FAIL + 1)); echo "  ✗ $1"; }
eq() { if [ "$1" = "$2" ]; then ok; else bad "$3: want [$1] got [$2]"; fi; }
has() { case "$1" in *"$2"*) ok ;; *) bad "$3: missing [$2] in: $1" ;; esac; }
lacks() { case "$1" in *"$2"*) bad "$3: unexpected [$2] in: $1" ;; *) ok ;; esac; }

G() { git -c core.hooksPath=/dev/null -c user.name=t -c user.email=t@t -c commit.gpgsign=false "$@"; }
# commit_all REPO MSG
commit_all() { G -C "$1" add -A >/dev/null && G -C "$1" commit -q -m "$2" && G -C "$1" rev-parse HEAD; }
put() { mkdir -p "$(dirname "$1/$2")"; printf '%s\n' "$3" > "$1/$2"; }
pkg() { # REPO DIR ANCHOR(empty = none)
  if [ -n "$3" ]; then
    put "$1" "$2/package.json" "{\"name\":\"$2\",\"omp\":{\"upstream\":\"$3\"}}"
  else
    put "$1" "$2/package.json" "{\"name\":\"$2\",\"omp\":{}}"
  fi
}

# ---- scenario base: fake upstream ----
UP="$T/cc-plugins"
mkdir -p "$UP"; G -C "$UP" init -q
for d in synced behind removed obsidian-workspace quiet noisy; do put "$UP" "$d/a.txt" one; done
A0="$(commit_all "$UP" base)"
put "$UP" behind/a.txt two;                 commit_all "$UP" "behind: change a" >/dev/null
put "$UP" behind/new.txt x;                 commit_all "$UP" "behind: add new" >/dev/null
put "$UP" obsidian-workspace/a.txt two;     commit_all "$UP" "obw: change" >/dev/null
put "$UP" quiet/a.txt two;                  commit_all "$UP" "quiet: change" >/dev/null
put "$UP" quiet/a.txt one;                  commit_all "$UP" "quiet: revert" >/dev/null
put "$UP" noisy/.claude-plugin/x.json '{}'; put "$UP" noisy/tests/t.sh t
commit_all "$UP" "noisy: excluded dirs only" >/dev/null
G -C "$UP" rm -rq removed;                  REMOVED_SHA="$(commit_all "$UP" "drop removed")"
HEAD_SHA="$(G -C "$UP" rev-parse HEAD)"
SHORT_REMOVED="$(G -C "$UP" rev-parse --short "$REMOVED_SHA")"

# ---- fake omp-plugins ----
mkomp() { # DIR  -> repo with all packages anchored at A0
  mkdir -p "$1"; G -C "$1" init -q
  for d in synced behind removed obw quiet noisy; do pkg "$1" "$d" "$A0"; done
  cp "$HERE/drift.sh" "$1/drift.sh"
  commit_all "$1" init >/dev/null
}
OMP="$T/omp"; mkomp "$OMP"
snap_before="$(G -C "$UP" rev-parse HEAD; G -C "$UP" status --porcelain)"

out="$(CC_PLUGINS="$UP" bash "$OMP/drift.sh" 2>&1)"; rc=$?
eq 1 "$rc" "exit 1 when behind/removed"
has "$out" "$HEAD_SHA" "prints upstream HEAD"
line() { printf '%s\n' "$out" | grep -E "^[^ ]*$1([ :]|\$)" | head -1; }
has "$(printf '%s\n' "$out" | grep 'synced')" "同步" "synced pkg"
has "$out" "落後" "behind label present"
has "$out" "behind: change a" "commit subject listed"
has "$out" "behind: add new" "second commit listed"
has "$out" "behind/new.txt" "changed file listed"
has "$out" "上游已移除" "removed label"
has "$out" "$SHORT_REMOVED" "removing commit sha"
has "$out" "obw: change" "obw maps to obsidian-workspace"
eq 1 "$(printf '%s\n' "$out" | grep -c 'quiet.*同步')" "net-empty diff counts as synced"
eq 1 "$(printf '%s\n' "$out" | grep -c 'noisy.*同步')" "excluded dirs not counted"
lacks "$out" "excluded dirs only" "excluded commit not listed"
eq "$snap_before" "$(G -C "$UP" rev-parse HEAD; G -C "$UP" status --porcelain)" "upstream untouched"

# ---- exit 0: everything synced ----
OMP0="$T/omp0"; mkdir -p "$OMP0"; G -C "$OMP0" init -q
for d in synced quiet noisy; do pkg "$OMP0" "$d" "$A0"; done
cp "$HERE/drift.sh" "$OMP0/drift.sh"; commit_all "$OMP0" init >/dev/null
out="$(CC_PLUGINS="$UP" bash "$OMP0/drift.sh" 2>&1)"; rc=$?
eq 0 "$rc" "exit 0 all synced"

# ---- exit 2: missing anchor (still reports a lagging pkg, exit 2 wins) ----
OMP2="$T/omp2"; mkdir -p "$OMP2"; G -C "$OMP2" init -q
pkg "$OMP2" synced ""; pkg "$OMP2" behind "$A0"
cp "$HERE/drift.sh" "$OMP2/drift.sh"; commit_all "$OMP2" init >/dev/null
out="$(CC_PLUGINS="$UP" bash "$OMP2/drift.sh" 2>&1)"; rc=$?
eq 2 "$rc" "exit 2 missing anchor"
has "$out" "缺錨點" "missing anchor reported"
has "$out" "落後" "lagging pkg still printed"

# ---- exit 2: unknown anchor SHA ----
OMP3="$T/omp3"; mkdir -p "$OMP3"; G -C "$OMP3" init -q
pkg "$OMP3" synced "0123456789012345678901234567890123456789"
cp "$HERE/drift.sh" "$OMP3/drift.sh"; commit_all "$OMP3" init >/dev/null
out="$(CC_PLUGINS="$UP" bash "$OMP3/drift.sh" 2>&1)"; rc=$?
eq 2 "$rc" "exit 2 unknown anchor"
has "$out" "找不到" "unknown anchor reported"

# ---- exit 2: no upstream; CC_PLUGINS unset ----
OMP4="$T/lonely/omp"; mkdir -p "$OMP4"; G -C "$OMP4" init -q
pkg "$OMP4" synced "$A0"; cp "$HERE/drift.sh" "$OMP4/drift.sh"; commit_all "$OMP4" init >/dev/null
out="$(env -u CC_PLUGINS bash "$OMP4/drift.sh" 2>&1)"; rc=$?
eq 2 "$rc" "exit 2 no upstream"
has "$out" "CC_PLUGINS" "explains CC_PLUGINS"

# ---- sibling discovery, from the main checkout and from a worktree ----
SIB="$T/sib"; mkdir -p "$SIB"; G clone -q "$UP" "$SIB/cc-plugins"
mkdir -p "$SIB/omp"; G -C "$SIB/omp" init -q
pkg "$SIB/omp" synced "$A0"; cp "$HERE/drift.sh" "$SIB/omp/drift.sh"; commit_all "$SIB/omp" init >/dev/null
out="$(env -u CC_PLUGINS bash "$SIB/omp/drift.sh" 2>&1)"; rc=$?
eq 0 "$rc" "sibling discovery (checkout)"
G -C "$SIB/omp" worktree add -q "$T/wt" -b wt >/dev/null 2>&1
out="$(cd "$T/wt" && env -u CC_PLUGINS bash drift.sh 2>&1)"; rc=$?
eq 0 "$rc" "sibling discovery (worktree)"

echo "drift.test.sh: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
