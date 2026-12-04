// node --check every inline script block of index.html
const {blocks} = require('./lib/load.js'); const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
let bad = 0; blocks().forEach((b, i) => { const f = path.join(os.tmpdir(), 'wtlive_blk_' + i + '.js'); fs.writeFileSync(f, b);
  try{ cp.execFileSync(process.execPath, ['--check', f], {stdio: 'pipe'}); }catch(e){ bad++; console.log('block', i, 'FAILS\n', String(e.stderr).slice(0, 800)); } });
console.log(bad ? 'PARSE FAIL' : 'all script blocks parse'); process.exit(bad ? 1 : 0);
