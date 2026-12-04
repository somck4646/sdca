// F4: Trend labels/tooltips come from the actual params (24/31/35/22), not the script defaults 14/21/12.
const assert = require('assert'); const {T, X} = require('./load.js'); const fs = require('fs');
assert.deepStrictEqual([T.DEFAULTS.rsiLen, T.DEFAULTS.sdRsiLen, T.DEFAULTS.sdLen, T.DEFAULTS.momRsiLen], [24, 31, 35, 22], 'code values must stay 24/31/35/22');
const tm = fs.readFileSync(X.find('TREND MONITOR'),'utf8'), tmath = fs.readFileSync(X.find('TREND MATH'),'utf8');
const html = fs.readFileSync(__dirname+'/../index.html','utf8');
for(const bad of ['title="RSI(14) and its vote"', 'RSI(21) − stdev(RSI,35): the lower band (RSI 21', 'title="RSI(12) × EMA9/EMA21"']) assert(!tm.includes(bad), 'hard-coded label: '+bad);
assert(!/RSI\(14\) > 50|RSI\(21\) − stdev|RSI\(12\) × EMA/.test(tmath), 'TrendMath header still documents 14/21/12 as the lengths');
assert(!html.includes('(RSI 14, RSI Standard Deviation 21/35, Momentum RSI 12'), 'Notes still say 14/21/12');
assert(/RSI\(\$\{C\.params\.rsiLen\}\)/.test(tm) && /C\.params\.momRsiLen/.test(tm));
// render the header template with the defaults and check the numbers that appear
const C = {pa:'0', tf:'D', cost:0.2, params: T.DEFAULTS}; const hdr = tm.match(/let h = `<thead>[\s\S]*?<\/thead><tbody>`;/)[0].slice(8, -1);
const out = Function('C', 'return `'+hdr.slice(1, -1)+'`')(C);
assert(out.includes('RSI(24) and its vote') && out.includes('RSI(31) − stdev(RSI,35)') && out.includes('RSI(22) × EMA9/EMA21'), out);
console.log('F4 PASS');
