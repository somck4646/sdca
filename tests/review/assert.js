let fails = 0, passes = 0;
function ok(cond, msg){ if(cond){ passes++; console.log('  ok   ' + msg); } else { fails++; console.log('  FAIL ' + msg); } }
function done(name){ console.log((fails ? 'FAILED ' : 'PASSED ') + name + ' (' + passes + ' ok, ' + fails + ' failed)'); process.exit(fails ? 1 : 0); }
module.exports = {ok, done};
