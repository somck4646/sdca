// Runs every tests/*.test.js; exits non-zero on any failure. Also checks that every script block parses.
const fs = require('fs'), cp = require('child_process'), path = require('path');
let bad = 0; try{ cp.execFileSync('node', [path.join(__dirname,'extract.js')], {stdio:'pipe'}); console.log('PASS parse all script blocks'); }catch(e){ bad++; console.log('FAIL parse', String(e.stdout)); }
for(const f of fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js')).sort()){
  try{ cp.execFileSync('node', [path.join(__dirname, f)], {stdio:'pipe', timeout: 600000}); console.log('PASS', f); }
  catch(e){ bad++; console.log('FAIL', f, '\n', String(e.stderr || e.stdout).slice(0, 1500)); } }
console.log(bad ? bad+' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
