let fails = 0, passes = 0;
function ok(c, msg){ if(c){ passes++; console.log('  ok   '+msg); } else { fails++; console.log('  FAIL '+msg); } }
function near(a, b, tol, msg){ ok(Math.abs(a-b) <= tol, msg+' ('+a+' vs '+b+')'); }
function done(name){ console.log((fails ? 'FAILED ' : 'PASSED ')+name+': '+passes+' ok, '+fails+' fail'); if(fails) process.exitCode = 1; }
module.exports = {ok, near, done};
