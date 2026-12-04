// Loads the PM data, PM engine and TrendMath blocks from ../index.html into this node process.
global.window = globalThis;
const X = require('./extract.js');
require(X.find('window.PM_DATA='));
require(X.find('PORTFOLIO MANAGEMENT ENGINE'));
require(X.find('TREND MATH'));
module.exports = {E: globalThis.PMEngine, RAW: globalThis.PM_DATA, T: globalThis.TrendMath, X};
