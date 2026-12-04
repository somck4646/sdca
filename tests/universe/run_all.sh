#!/bin/bash
# Dynamic-universe tests (plain node, no deps). Exit code != 0 if any fails.
cd "$(dirname "$0")"; rc=0
for f in test_*.mjs test_*.js; do echo "== $f"; node "$f" > /tmp/univ_test.out 2>&1 || { rc=1; cat /tmp/univ_test.out; }; tail -1 /tmp/univ_test.out; done
exit $rc
