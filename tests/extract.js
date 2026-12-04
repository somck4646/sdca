// Extract <script> blocks from ../index.html into tests/.blocks/sNN.js; node --check each; export map.
const fs=require('fs'),path=require('path'),cp=require('child_process');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const out=path.join(__dirname,'.blocks'); fs.mkdirSync(out,{recursive:true});
const re=/<script(\b[^>]*)>([\s\S]*?)<\/script>/g; let m,i=0; const blocks=[];
while((m=re.exec(html))){ i++; if(/src=/.test(m[1])&&!m[2].trim()) continue; const f=path.join(out,'s'+String(i).padStart(2,'0')+'.js'); fs.writeFileSync(f,m[2]); blocks.push({i,f,off:m.index,code:m[2]}); }
function find(marker){ const b=blocks.filter(b=>b.code.includes(marker)); if(b.length!==1) throw new Error('marker '+marker+' in '+b.length+' blocks'); return b[0].f; }
module.exports={blocks,find};
if(require.main===module){ let bad=0; for(const b of blocks){ try{ cp.execFileSync('node',['--check',b.f],{stdio:'pipe'}); }catch(e){ bad++; console.log('PARSE FAIL',b.f,String(e.stderr).slice(0,400)); } }
  for(const b of blocks) console.log(path.basename(b.f), b.off, b.code.length, b.code.slice(0,80).replace(/\s+/g,' ')); console.log(bad?'FAIL':'all blocks parse'); process.exit(bad?1:0); }
