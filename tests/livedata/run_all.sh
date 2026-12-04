#!/bin/bash
# Live-data job tests (pm_data.json / sdca_history.json; plain node, no deps). Exit code != 0 if any fails.
cd "$(dirname "$0")"; rc=0
for f in test_*.mjs; do echo "== $f"; node "$f" > /tmp/livedata_test.out 2>&1 || { rc=1; cat /tmp/livedata_test.out; }; tail -1 /tmp/livedata_test.out; done
exit $rc
