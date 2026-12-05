#!/bin/bash
# Live-data & fixes tests (plain node, full synthetic page boot). Exit code != 0 if any fails.
cd "$(dirname "$0")"; rc=0
for f in test_*.js; do echo "== $f"; node "$f" > /tmp/live_test.out 2>&1 || { rc=1; cat /tmp/live_test.out; }; tail -1 /tmp/live_test.out; done
exit $rc
