#!/bin/bash
# Runs every RSPS-region test (plain node, no deps). Exit code != 0 if any fails.
cd "$(dirname "$0")"; rc=0
for f in test_*.js; do echo "== $f"; node "$f" || rc=1; done
exit $rc
