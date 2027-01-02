#!/bin/bash
# Runs every audit test suite against ../index.html. Exit code != 0 if any fails.
cd "$(dirname "$0")"; rc=0
echo "### MTPI";        bash run_mtpi.sh   || rc=1
echo "### Live/SDCA";   bash run_all.sh    || rc=1
echo "### PM/Trend";    node run_all.js    || rc=1
echo "### RSPS/lab";    bash rsps/run_all.sh || rc=1
echo "### Universe";    bash universe/run_all.sh || rc=1
echo "### Live UI";      bash live/run_all.sh || rc=1
echo "### Live files";   bash livedata/run_all.sh || rc=1
echo "### GRID proxy";   node grid/test_grid.mjs && node grid/test_grid_page.mjs || rc=1
echo; [ $rc = 0 ] && echo "ALL SUITES PASS" || echo "SOME SUITES FAILED"; exit $rc
