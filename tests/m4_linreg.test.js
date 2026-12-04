// M4: linreg must return Pine ta.linreg(src,len,0) = fitted value at the CURRENT bar.
const assert = require('assert'); const c = require('./_load_mtpi.js')({ noInit: true });
const near = (a, b) => Math.abs(a - b) < 1e-9;
assert.ok(near(c.run('linreg([1,2,3,4,5],2).slice(-1)[0]'), 5), 'linear series: fit at current bar = 5');
assert.ok(near(c.run('linreg([1,2,3,4,5],5).slice(-1)[0]'), 5));
// [2,3,10] len 3: x=0,1,2 -> slope 4, intercept 1 -> current 9
assert.ok(near(c.run('linreg([1,2,3,10],3).slice(-1)[0]'), 9), 'got ' + c.run('linreg([1,2,3,10],3).slice(-1)[0]'));
// offset 1 = one bar back on the line
assert.ok(near(c.run('linreg([1,2,3,10],3,1).slice(-1)[0]'), 5));
// len 2 equals the current close (two points define the line)
assert.ok(near(c.run('linreg([7,3,9,4],2)[3]'), 4) && near(c.run('linreg([7,3,9,4],2)[2]'), 9));
console.log('m4_linreg: PASS');
