// shared helpers for the live-data tests (full synthetic page boot: ../review/boot.js + run3.js)
const full = require('../review/run3.js'), F = require('./fixtures.js');
let ok = 0, bad = 0;
const t = (name, cond, info) => { if(cond){ ok++; } else { bad++; console.log('FAIL', name, info === undefined ? '' : JSON.stringify(info).slice(0, 400)); } };
async function settle(g, p, rounds){ let done = false, val, err; Promise.resolve(p).then(v => { done = true; val = v; }, e => { done = true; err = e; }); for(let k = 0; k < (rounds || 400) && !done; k++) await g.tick(25); if(err) throw err; return val; }
const end = name => { console.log((bad ? 'FAILED ' : 'PASSED ') + name + ': ' + ok + ' ok, ' + bad + ' fail'); process.exit(bad ? 1 : 0); };
module.exports = {full, F, t, settle, end};
