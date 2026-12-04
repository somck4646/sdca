// Trend page renders in a fake DOM with the ETF snapshot (no live crypto): board, staleness banner, probable-range card text.
const assert = require('assert'); const X = require('./extract.js'); const {make} = require('./fakedom.js');
const g = make(); g.load(X.find('window.PM_DATA=')); g.load(X.find('PORTFOLIO MANAGEMENT ENGINE')); g.load(X.find('TREND MATH')); g.load(X.find('TREND MONITOR'));
g.TM.show(); g.flush(); const el = id => g.document.getElementById(id);
const board = el('tm-board').innerHTML; assert(/RSI\(24\) and its vote/.test(board) && /Switches \/ yr/.test(board) && /<b>VT<\/b>/.test(board), board.slice(0, 400));
const ser = g.TM._ser(); assert(ser.VT && ser.VT.bt && isFinite(ser.VT.bt.switchesPerYr) && ser.VT.bt.cost === 0.002);
assert(/ETFs to 2026-10-23/.test(el('tm-asof').textContent));
const stale = el('tm-stale'); assert(stale && /STALE DATA: ETF snapshot ends 2026-10-23/.test(stale.textContent), 'stale banner');
console.log('VT trend-follow Sharpe', ser.VT.bt.shS.toFixed(2), 'switches/yr', ser.VT.bt.switchesPerYr.toFixed(1), 'halves', ser.VT.bt.h1.shS.toFixed(2), ser.VT.bt.h2.shS.toFixed(2));
console.log('TREND UI PASS');
