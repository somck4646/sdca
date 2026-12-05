// market-data.yml: Mon–Fri 23:41 UTC + Tue–Sat 00:41 UTC + manual, own concurrency group, commits only pm_data.json
// when it changed, push retried. sdca.yml: sdca-history runs after update.mjs as a separate continue-on-error step whose
// failure restores sdca_history.json; the daily feed's files are still committed; schedule unchanged from main.
import fs from 'node:fs'; import path from 'node:path'; import cp from 'node:child_process';
import {ROOT, ok, done} from './lib.mjs';
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const md = rd('.github/workflows/market-data.yml'), sd = rd('.github/workflows/sdca.yml');
const retry = /for i in 1 2 3 4 5; do\s+git pull --rebase && git push && exit 0/;
ok(/cron: '41 23 \* \* 1-5'/.test(md) && /cron: '41 0 \* \* 2-6'/.test(md) && /workflow_dispatch/.test(md), 'market-data: 23:41 UTC Mon–Fri, 00:41 UTC Tue–Sat, manual');
ok(/group: market-data/.test(md) && /run: node scripts\/pm-data\.mjs/.test(md), 'market-data: own concurrency group, runs scripts/pm-data.mjs');
ok(/--porcelain -- pm_data\.json/.test(md) && /git add pm_data\.json\n/.test(md) && retry.test(md), 'market-data: commits only pm_data.json, only when changed, retries the push');
const iU = sd.indexOf('node scripts/update.mjs'), iH = sd.indexOf('node scripts/sdca-history.mjs'), iS = sd.indexOf('name: Save if changed');
ok(iU > 0 && iH > iU && iS > iH, 'sdca.yml: sdca-history step after update.mjs, before the save step');
const step = sd.slice(sd.lastIndexOf('- name:', iH), iH);
ok(/continue-on-error: true/.test(step) && /id: history/.test(step), 'sdca-history step is continue-on-error (its failure cannot fail the feed job)');
ok(/if: steps\.history\.outcome != 'success'\s+run: git checkout -- sdca_history\.json/.test(sd), 'a failed history build restores sdca_history.json before the save step');
ok(/git add sdca_data\.json sdca_data\.js history\.jsonl sdca_history\.json/.test(sd) && retry.test(sd), 'save step commits the feed files plus sdca_history.json, push retried');
const crons = s => (s.match(/cron: '[^']+'/g) || []).join('|');
let main = null; try { main = cp.execSync('git show origin/main:.github/workflows/sdca.yml', {cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore']}).toString(); } catch (e) {}
ok(!main || crons(main) === crons(sd), 'sdca.yml schedule unchanged from main');
done('test_workflows');
