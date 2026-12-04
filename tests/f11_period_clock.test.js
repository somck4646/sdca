// F11: a start date past the data returns an error (not the whole history); lag-0 UI explains the clock mismatch.
const assert = require('assert'); const {E, RAW} = require('./load.js'); const fs = require('fs');
const D = E.prep(RAW);
const r = E.simulate(D, {start:'2030-01-01'}); assert(r.error && /after the last data date/.test(r.error), JSON.stringify(r).slice(0,200)); assert(!r.dates);
assert(E.simulate(D, {start:'2020-01-01', end:'2019-01-01'}).error); assert(E.simulate(D, {start:'2000-01-01', end:'2003-01-01'}).error);
const ok = E.simulate(D, {start:'2000-01-01'}); assert(!ok.error && ok.dates[0] === RAW.dates[1]);   // before the data: starts at the first usable day
// UI shows the error instead of a result
const g = require('./pm_ui_smoke.js')(); g.document.getElementById('pm-start').value = '2030-01-01'; g.PM.run(); g.flush();
assert(/after the last data date/.test(g.document.getElementById('pm-status').textContent));
const html = fs.readFileSync(__dirname+'/../index.html','utf8'); const m = html.match(/<button data-v="0" title="([^"]+)">Same close/); assert(m && /00:00 UTC/.test(m[1]) && /16:00 New York/.test(m[1]) && /3–4 hours/.test(m[1]));
console.log('F11 PASS');
