// v31 (Dec-2026): Balanced reaches full exposure at an MTPI score of 0.80 (was 1.00); saved Balanced configs on the old
// default migrate once, custom values are kept.
const L = require('./lib/load.js'), A = require('./lib/assert.js');
const fresh = L.make({}).__T; const C = fresh.get('CFG');
A.ok(C.expLo === 0.10 && C.expHi === 0.80 && C.cfgVer === 8, 'default ramp 0.10 → 0.80');
const ss = fresh.get('scoreSleeve');
A.ok(ss(0.10) === 0 && Math.abs(ss(0.45) - 0.5) < 1e-9 && ss(0.80) === 1 && ss(0.95) === 1, 'exposure 0% at 0.10, 50% at 0.45, 100% from 0.80');
const mig = L.make({store: {rsps_model_cfg_v4: JSON.stringify({preset: 'Balanced', expLo: 0.1, expHi: 1, cfgVer: 7})}}).__T.get('CFG');
A.ok(mig.expHi === 0.80 && mig.cfgVer === 8, 'saved Balanced config on the old 1.00 default moves to 0.80');
const keep = L.make({store: {rsps_model_cfg_v4: JSON.stringify({preset: 'Balanced', expHi: 0.9, cfgVer: 7})}}).__T.get('CFG');
A.ok(keep.expHi === 0.9, 'a custom value is kept');
A.done('test_exp_full_080');
