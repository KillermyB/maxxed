#!/bin/bash
# Ce que fait le moteur pendant l'ouverture : vit-il, sur quoi attend-il, que demande macOS ?
for n in 1 2 3 4 5; do
  sleep 12; echo "=== $n $(date +%T) charge $(sysctl -n vm.loadavg)"
  ps -axo pid,ppid,etime,stat,%cpu,command | grep -E "Maxxed.app|syspolicyd|XprotectService|tccd|WebContent" | grep -v grep
  pid=$(pgrep -f "Maxxed.app/Contents/Helpers/node" | head -1)
  [ -n "$pid" ] && { lsof -nP -p "$pid" 2>/dev/null | grep -E "LISTEN|\.db|REG" | grep -v "\.dylib" | tail -8; sample "$pid" 1 2>/dev/null | sed -n '/Call graph/,/Total number/p' | grep -vE "^ *$" | tail -45; }
  curl -m 3 -s -o /dev/null -w "4747 : %{http_code} en %{time_total} s\n" http://127.0.0.1:4747/api/status
done
log show --last 3m --style compact --predicate '(process == "tccd" AND eventMessage CONTAINS "axxed") OR (process == "syspolicyd" AND eventMessage CONTAINS "axxed")' 2>/dev/null | tail -30
