#!/bin/bash
# Runs every behaviour check against one served copy of the page. Ends 0 only if all of them passed.
# usage: run.sh [base url without path, default http://localhost:8765] [folder for screenshots, default checks/shots/]
D="$(cd "$(dirname "$0")" && pwd)"
export YOLO_BASE="${1:-http://localhost:8765}"
export YOLO_SHOTS="${2:-$D/shots/}"
mkdir -p "$YOLO_SHOTS"
cd "$D"
bad=0
for t in "product.js" "hero-reveal.js" "hero-reveal.js webkit" "states.js" "leave-test.js" "illustration.js" "keys.js" "jump.js 1" "jump.js 0" "away.js"; do
  echo "=== $t"; node $t 2>&1 | grep -E "^(not ok|FAIL|fail)|passed|failed|moved the page|Error|error:" | tail -12
  [ "${PIPESTATUS[0]}" = 0 ] || bad=1
done
set -o pipefail
echo "=== widths.js"; node widths.js 2>&1 | python3 -c "
import sys,json,re
bad=0;n=0
for line in sys.stdin:
    m=re.match(r'\s*(\d+) (\S+)\s+(\{.*\})',line)
    if not m: print(line.rstrip()); bad+=1; continue
    n+=1; w=int(m.group(1)); kind=m.group(2); d=json.loads(m.group(3))
    why=[]
    # The split hero gives the headline up to two lines beside or above the example.
    if d['formClear']<20: why.append('the headline reaches the form')
    if d['headlineOverlapsExample']: why.append('the headline overlaps the permission example')
    if not 1<=d['hookLines']<=2 and (w>=1024 or kind!='bar-nofont'): why.append('the headline is on %d lines'%d['hookLines'])
    if kind!='bar-nofont':
        # (without the page's fonts the rest depends on which fonts the machine has, so it is not judged)
        if d['sw']>d['cw']: why.append('the page scrolls sideways')
        if d['clipped']: why.append('text is cut')
        if [x for x in d['wide'] if x not in ('UL','LI')]: why.append('something is outside the window')
    if why: bad+=1; print('PROBLEM',w,kind,'; '.join(why),d)
print(n,'widths checked, problems:',bad)
sys.exit(1 if bad or n == 0 else 0)" || bad=1
exit $bad
