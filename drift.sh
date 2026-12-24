#!/usr/bin/env bash
# Show how far each package is behind its upstream in cc-plugins.
#
# Usage: bash drift.sh
#   CC_PLUGINS=/path/to/cc-plugins   upstream checkout (default: cc-plugins next
#                                    to the main checkout of this repo)
#
# Reads each */package.json's omp.upstream (the upstream commit last synced) and
# compares it with upstream HEAD. Read-only, no network.
# Exit: 0 all in sync; 1 some package behind or removed upstream;
#       2 missing anchor, unknown anchor SHA, or upstream not found.
# Needs bash 3.2 (no declare -A, mapfile, ${var,,}) and jq.

root="$(cd "$(dirname "$0")" && pwd)"

# Package directory here -> directory upstream, when the names differ.
upstream_dir() {
  case "$1" in
    obw) echo obsidian-workspace ;;
    *) echo "$1" ;;
  esac
}

if ! command -v jq >/dev/null 2>&1; then
  echo "drift: jq is required" >&2
  exit 2
fi

up="${CC_PLUGINS:-}"
if [ -z "$up" ]; then
  common="$(cd "$root" && git rev-parse --git-common-dir 2>/dev/null)"
  if [ -n "$common" ]; then
    common="$(cd "$root" && cd "$common" && pwd -P)"
    up="$(dirname "$common")/../cc-plugins"
    up="$(cd "$up" 2>/dev/null && pwd -P)"
  fi
fi
if [ -z "$up" ] || ! git -C "$up" rev-parse --git-dir >/dev/null 2>&1; then
  echo "drift: cannot find the upstream cc-plugins checkout." >&2
  echo "drift: set CC_PLUGINS=/path/to/cc-plugins (default is a cc-plugins directory next to the main checkout of this repo)." >&2
  exit 2
fi

head_sha="$(git -C "$up" rev-parse HEAD)" || exit 2
echo "upstream HEAD: $head_sha ($up)"

behind=0
broken=0
for pj in "$root"/*/package.json; do
  [ -e "$pj" ] || continue
  pkg="$(basename "$(dirname "$pj")")"
  dir="$(upstream_dir "$pkg")"
  anchor="$(jq -r '.omp.upstream // empty' "$pj" 2>/dev/null)"

  if [ -z "$anchor" ]; then
    echo "$pkg: 缺錨點 (package.json has no omp.upstream)"
    broken=1
    continue
  fi
  if ! git -C "$up" cat-file -e "$anchor^{commit}" 2>/dev/null; then
    echo "$pkg: 錨點 $anchor 在上游找不到"
    broken=1
    continue
  fi

  spec=(-- "$dir" ":(exclude)$dir/.claude-plugin" ":(exclude)$dir/tests")

  if ! git -C "$up" cat-file -e "HEAD:$dir" 2>/dev/null; then
    rm_sha="$(git -C "$up" log --diff-filter=D --format=%h -1 "$anchor..HEAD" -- "$dir")"
    echo "$pkg: 上游已移除 (removed upstream in ${rm_sha:-unknown commit}; upstream dir: $dir)"
    behind=1
    continue
  fi

  files="$(git -C "$up" diff --name-only "$anchor" HEAD "${spec[@]}")"
  if [ -z "$files" ]; then
    echo "$pkg: 同步"
    continue
  fi
  behind=1
  echo "$pkg: 落後"
  git -C "$up" log --format='    %h %s' "$anchor..HEAD" "${spec[@]}"
  printf '%s\n' "$files" | sed 's/^/    ~ /'
done

[ "$broken" -eq 1 ] && exit 2
[ "$behind" -eq 1 ] && exit 1
exit 0
