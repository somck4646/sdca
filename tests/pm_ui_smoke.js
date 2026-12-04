// Runs the PM UI end-to-end in the fake DOM and returns the context (used by several tests).
const X = require('./extract.js'); const {make} = require('./fakedom.js');
module.exports = function(){
  const g = make();
  g.load(X.find('window.PM_DATA=')); g.load(X.find('PORTFOLIO MANAGEMENT ENGINE')); g.load(X.find('PORTFOLIO MANAGEMENT — UI')); g.load(X.find('TREND MATH'));
  if(!g.PM.init()) throw new Error('PM init failed'); g.PM.run(); g.flush();
  return g;
};
if(require.main === module){ const g = module.exports(); const st = g.PM._state(); console.log('status:', g.document.getElementById('pm-status').textContent.slice(0,200)); console.log('asof:', g.document.getElementById('pm-asof').innerHTML.slice(0,300)); console.log('ti-hint:', g.document.getElementById('pm-ti-hint').textContent); }
