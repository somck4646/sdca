// F6: PM and Trend show the data as-of date and a staleness banner when > 3 trading days old.
const assert = require('assert'); const {E, RAW, X} = require('./load.js'); const fs = require('fs');
const ms = d => Date.parse(d+'T12:00:00Z');
assert.strictEqual(E.missedSessions('2026-11-27', ms('2026-11-30'), 'us'), 0);   // Fri data, Mon -> nothing missed
assert.strictEqual(E.missedSessions('2026-11-27', ms('2026-12-01'), 'us'), 1);   // Mon session missed
assert.strictEqual(E.missedSessions('2026-11-27', ms('2026-12-03'), 'us'), 3);   // Mon-Wed -> not yet stale
assert.strictEqual(E.missedSessions('2026-11-27', ms('2026-12-04'), 'us'), 4);   // stale
assert(E.missedSessions('2026-11-27', ms('2026-12-04'), 'us') > E.STALE_SESSIONS);
assert.strictEqual(E.missedSessions('2026-11-30', ms('2026-12-02'), 'crypto'), 1);
const miss = E.missedSessions(RAW.dates.at(-1), ms('2026-12-02'), 'us'); console.log('PM_DATA ends', RAW.dates.at(-1), '-> missed sessions on 2026-12-02:', miss); assert(miss > 3);
const ui = fs.readFileSync(X.find('PORTFOLIO MANAGEMENT — UI'),'utf8'), tm = fs.readFileSync(X.find('TREND MONITOR'),'utf8');
assert(/Data as of <b[^>]*>\$\{last\}<\/b> US close/.test(ui) && /miss > E\.STALE_SESSIONS/.test(ui) && /STALE/.test(ui));
assert(/staleBanner\(last, lastT\)/.test(tm) && /PE\.missedSessions\(lastT, now, 'us'\)/.test(tm));
console.log('F6 PASS');
