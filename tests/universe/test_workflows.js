// L4: both jobs that write to main retry their push (pull --rebase + push, 5 attempts); the SDCA schedule is unchanged
// from main; the universe job runs at 00:37 UTC with its own concurrency group.
const fs = require('fs'), path = require('path'), cp = require('child_process'); const A = require('../review/assert.js');
const R = path.join(__dirname, '..', '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const retry = /for i in 1 2 3 4 5; do\s+git pull --rebase && git push && exit 0/;
const sd = rd('.github/workflows/sdca.yml'), un = rd('.github/workflows/universe.yml');
A.ok(retry.test(sd) && !/\n\s+git pull --rebase\n\s+git push\n/.test(sd), 'sdca.yml retries its push 5 times');
A.ok(retry.test(un), 'universe.yml retries its push 5 times');
const crons = s => (s.match(/cron: '[^']+'/g) || []).join('|');
let main = null; try{ main = cp.execSync('git show origin/main:.github/workflows/sdca.yml', {cwd: R}).toString(); }catch(e){}
A.ok(!main || crons(main) === crons(sd), 'sdca.yml schedule unchanged from main (' + crons(sd).split('|').length + ' crons)');
A.ok(/cron: '37 0 \* \* \*'/.test(un) && /workflow_dispatch/.test(un) && /group: universe/.test(un) && /group: sdca/.test(sd), 'universe job daily 00:37 UTC + manual, own concurrency group');
A.ok(/git add universe\.json universe_history\.json/.test(un) && /--porcelain -- universe\.json universe_history\.json/.test(un), 'universe job commits only its two files, only when changed');
A.done('test_workflows');
