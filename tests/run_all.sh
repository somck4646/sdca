#!/bin/sh
# runs every audit-fix test for the live / holdings / SDCA region
cd "$(dirname "$0")/.." || exit 1
fail=0
for t in tests/check_parse.js tests/test_monotone_exposure.js tests/test_sdca_campaign.js tests/test_sdca_rebal1219.js tests/test_rsps_bucket_split.js tests/test_bucket_tables.js tests/test_exp_full_080.js tests/test_trw_portfolio.js tests/test_trw_compare.js tests/test_perf_board.js tests/test_trade_gate.js tests/test_rebalance_rules.js tests/test_sdca_feed.js tests/test_hld_misc.js tests/test_halflag_delay.js tests/test_holdprev_floor.js tests/test_eqgate_multiday.js tests/review/test_r2_sdwhip.js tests/review/test_r2_sdhand.js tests/review/test_r2_resize.js tests/review/test_r2_weight.js tests/review/test_r2_exclude.js tests/review/test_r2_override.js tests/review/test_r2_midnight.js tests/review/test_r2_eqgate.js; do
  node "$t" > /tmp/wtlive_test.out 2>&1 || { fail=1; cat /tmp/wtlive_test.out; }
  tail -1 /tmp/wtlive_test.out
done
exit $fail
