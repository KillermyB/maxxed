#!/bin/bash
# Ce que fait l'app pendant l'ouverture : la charge, et la pile entière de son fil principal.
for n in 1 2 3 4 5 6; do
  sleep 6; app=$(pgrep -f "Maxxed.app/Contents/MacOS/Maxxed" | tail -1)
  echo "=== $n $(date +%T) charge $(sysctl -n vm.loadavg) app $app, moteur $(curl -m 3 -s -o /dev/null -w '%{http_code} en %{time_total} s' http://127.0.0.1:4747/api/status)"
  [ -n "$app" ] && { sample "$app" 2 -file /tmp/app.txt >/dev/null 2>&1; awk '/com.apple.main-thread/{p=1; print; next} p&&/^    [0-9]+ Thread_/{exit} p' /tmp/app.txt | cut -c1-190 | head -60; }
done
