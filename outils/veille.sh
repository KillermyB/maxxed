#!/bin/bash
# Ce que fait l'app pendant l'ouverture : qui prend la machine, et sur quoi attend le fil principal ?
for n in 1 2 3 4 5 6; do
  sleep 9; echo "=== $n $(date +%T) charge $(sysctl -n vm.loadavg)"
  ps -Aro pid,%cpu,etime,command | head -9 | cut -c1-150
  app=$(pgrep -f "Maxxed.app/Contents/MacOS/Maxxed" | tail -1); node=$(pgrep -f "Maxxed.app/Contents/Helpers/node" | head -1)
  echo "app $app moteur $node, $(curl -m 3 -s -o /dev/null -w '%{http_code} en %{time_total} s' http://127.0.0.1:4747/api/status)"
  [ -n "$app" ] && { sample "$app" 2 -file /tmp/app.txt >/dev/null 2>&1; sed -n '/Call graph/,/Thread_.*[^m]$/p' /tmp/app.txt | cut -c1-170 | head -48; }
  lsof -nP -a -i TCP:4747 2>/dev/null | cut -c1-110 | tail -6
done
