const boot=require('./boot.js');
module.exports=async function full(opts){const g=boot(opts);await g.tick(2000);g.run('RSPS.autorun()');await g.tick(6000);return g;};
if(require.main===module)(async()=>{const g=await module.exports({});
 const I=g.run('RSPS._internals');console.log(Object.keys(I).join(' '));
 console.log('errs',g.__errs);
 console.log('blockers',JSON.stringify(g.run('RSPS.hld.blockers(RSPS.hld.book())')));
 const tg=g.run('RSPS.hld.targets()');console.log('targets',tg&&JSON.stringify({t:tg.t,inv:tg.inv,m:tg.m,g:{sleeve:tg.g.sleeve,held:tg.g.held,res:tg.g.residual}}));
 console.log('today',JSON.stringify(g.run('RSPS.hld.today()')));
})();
