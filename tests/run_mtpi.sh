#!/bin/sh
# Runs the MTPI fix tests (plain node, no deps, no network).
cd "$(dirname "$0")" || exit 1
fail=0
for f in t1_weight_default m4_linreg m4_totales_volume m4_sigmoid_adaptive m4_volwhma_start m4_vidya_cap m3_stats m2_alignment m7_totales_degraded m8_sources m9_stale m10_small hc_mtpi_rows; do
  timeout 180 node "$f.test.js" || { echo "FAIL $f"; fail=1; }
done
exit $fail
