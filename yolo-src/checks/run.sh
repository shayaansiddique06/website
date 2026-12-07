#!/bin/bash
# Runs every behaviour check against one served copy of the page.
# usage: run.sh [base url without path, default http://localhost:8765] [folder for screenshots, default checks/shots/]
D="$(cd "$(dirname "$0")" && pwd)"
export YOLO_BASE="${1:-http://localhost:8765}"
export YOLO_SHOTS="${2:-$D/shots/}"
mkdir -p "$YOLO_SHOTS"
cd "$D"
for t in "states.js" "leave-test.js" "pause.js" "keys.js" "jump.js 1" "jump.js 0" "away.js"; do
  echo "=== $t"; node $t 2>&1 | grep -E "^(not ok|FAIL|fail)|passed|failed|moved the page|Error|error:" | tail -12
done
echo "=== widths.js"; node widths.js 2>&1 | python3 -c "
import sys,json,re
bad=0;n=0
for line in sys.stdin:
    m=re.match(r'\s*(\d+) (\{.*\})',line)
    if not m: print(line.rstrip()); continue
    n+=1; d=json.loads(m.group(2))
    wide=[w for w in d['wide'] if w not in ('UL','LI')]
    if d['sw']>d['cw'] or d['clipped'] or wide or d['hookLines']>2: bad+=1; print('PROBLEM',m.group(1),d)
print(n,'widths checked, problems:',bad)"
