#!/usr/bin/env bash
# bin/zen-agent asks lsof about zen processes only, and stop returns once the process has exited.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"
trap 'kill "${fakepid:-}" 2>/dev/null; rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"

# A stand-in for Zen: a process that outlives the port until osascript quits it.
sleep 60 & fakepid=$!
touch "$tmp/port"

# lsof sees the port only when asked about zen processes, as the real one would
# find nothing among zen's if the listener were someone else's.
cat >"$tmp/bin/lsof" <<SH
#!/bin/bash
echo "\$*" >>"$tmp/lsof.args"
case " \$* " in *" -c zen "*) ;; *) exit 1 ;; esac
[ -e "$tmp/port" ] || exit 1
case " \$* " in *" -t "*) echo $fakepid ;; esac
SH
# osascript closes the port at once; the process lets go a moment later.
cat >"$tmp/bin/osascript" <<SH
#!/bin/bash
rm -f "$tmp/port"
(sleep 1; kill $fakepid) >/dev/null 2>&1 &
SH
chmod +x "$tmp/bin/lsof" "$tmp/bin/osascript"

fail=0
check() {
  if [ "$2" = "$3" ]; then echo "ok: $1"; else echo "FAIL: $1 (got '$3', want '$2')"; fail=1; fi
}

zen() { PATH="$tmp/bin:$PATH" ZEN_AGENT_BIDI_PORT=19333 "$HERE/../bin/zen-agent" "$@"; }

zen status >/dev/null 2>&1
check "status runs lsof" "1" "$([ -s "$tmp/lsof.args" ] && echo 1 || echo 0)"
check "every lsof call is limited to zen" "0" "$(grep -vc -e '-c zen' "$tmp/lsof.args")"

zen stop >/dev/null 2>&1
if kill -0 "$fakepid" 2>/dev/null; then alive=alive; else alive=exited; fi
check "stop returns after the process exited" "exited" "$alive"
exit $fail
