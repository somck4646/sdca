// Extract script blocks from the worktree's index.html (no deps).
const fs = require('fs'), path = require('path');
const HTML = path.join(__dirname, '..', '..', '..', 'index.html');
function blocks(){
  const s = fs.readFileSync(HTML, 'utf8'); const out = [];
  const re = /<script[^>]*>/g; let m;
  while((m = re.exec(s))){ const e = s.indexOf('</script>', m.index + m[0].length); out.push({off:m.index, src:s.slice(m.index+m[0].length, e)}); re.lastIndex = e; }
  return out;
}
function find(pred){ return blocks().find(b => pred(b.src)); }
module.exports = { blocks, find,
  rsps: () => find(s => s.includes('window.RSPS = (function(){')).src,
  pm: () => blocks().find(b => b.src.includes('PORTFOLIO MANAGEMENT ENGINE')).src,
  trend: () => blocks().find(b => b.src.includes('TREND MATH')).src };
if(require.main === module){ blocks().forEach((b,i)=>console.log(i, b.off, b.src.length)); }
