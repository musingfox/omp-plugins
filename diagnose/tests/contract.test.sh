#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
METHOD="$ROOT/docs/method.md"
SKILL="$ROOT/skills/diagnose/SKILL.md"
COMMAND="$ROOT/commands/diagnose-now.md"

# Worktrees must be outside the repository and carry tracked edits.
grep -q 'WORK="\${TMPDIR:-/tmp}/diagnose-' "$METHOD"
grep -q 'git -C "$REPO" diff --binary HEAD | git -C "$WORK" apply' "$METHOD"
if grep -q 'WORK=.*REPO/' "$METHOD"; then echo "contract.test.sh:$LINENO: forbidden match" >&2; exit 1; fi

# Evidence-only handoff: one failing test, then the main session; no fix application.
grep -q 'Stop. The fix is the main session' "$METHOD"
grep -q '^Test: <sha>' "$METHOD"
grep -q '^Cherry-pick <sha>' "$METHOD"
grep -q 'it never applies the fix' "$METHOD"
if grep -qF '/cf' "$METHOD" "$COMMAND"; then echo "contract.test.sh:$LINENO: forbidden match" >&2; exit 1; fi

# OMP package and interaction/resource mappings; reject Claude-only contracts.
grep -q '"omp": {' "$ROOT/package.json"
grep -q 'OMP `ask`' "$SKILL"
grep -q '\${OMP_PLUGIN_ROOT}' "$COMMAND"
if grep -R -qE 'CLAUDE_PLUGIN_ROOT|AskUserQuestion|disable-model-invocation|TaskStop|Monitor' "$ROOT/skills" "$ROOT/commands" "$ROOT/docs" "$ROOT/scripts"; then echo "contract.test.sh:$LINENO: forbidden match" >&2; exit 1; fi

# Narrow trigger: the cause-finding loop, not any broken thing; manifest records the upstream sync.
grep -q 'Find the confirmed cause of a bug' "$SKILL"
grep -q 'not for a quick fix' "$SKILL"
if grep -q 'throwing, failing, or slow' "$SKILL"; then echo "contract.test.sh:$LINENO: forbidden match" >&2; exit 1; fi
grep -qE '"upstream": "[0-9a-f]{7,40}"' "$ROOT/package.json"

printf 'diagnose contract fixtures: ok\n'
