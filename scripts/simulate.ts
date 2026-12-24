import RAPIER from '@dimforge/rapier3d-compat';
import { DB } from '../server/db.ts';
import { Room } from '../server/room.ts';
import { MINI } from '../server/minis/index.ts';
await RAPIER.init();
const db=new DB(':memory:');
const N=+(process.argv[2]??8);
for (const id of ['race','boulder','tiles','sumo','toilet']) for(let k=0;k<2;k++){
  const r=new Room('X',false,db); r.bots=N; r.syncBots(); r.rounds=1 as any; r.mode='chaos';
  r.start(); r.order=[id]; r.round=0; r.nextRound();
  let t0=performance.now(), n=0, max=0; const evs:Record<string,number>={}; const quips:string[]=[];
  const os=r.send.bind(r); r.send=(o:any)=>{ if(o.t==='ev') for(const e of o.l){evs[e.k]=(evs[e.k]??0)+1; if(e.k==='event')quips.push('['+e.id+']'); if(e.k==='fx'&&e.f==='boom')evs.boom=(evs.boom??0)+1; if(e.k==='ko')evs['ko:'+e.c]=(evs['ko:'+e.c]??0)+1; if(e.k==='quip')evs['q:'+e.c]=(evs['q:'+e.c]??0)+1;} if(o.t==='round'){console.log(id,'t=',r.sim.t.toFixed(0),'done',r.sim.finishOrder.length,'out',r.sim.outOrder.length,'z',r.sim.players.map(p=>p.pos.z.toFixed(0)).join(' '));} };
  while(r.phase!=='results'&&n<60*200){const a=performance.now();r.step();max=Math.max(max,performance.now()-a);n++;}
  console.log('  ms/tick',((performance.now()-t0)/n).toFixed(3),'max',max.toFixed(1),quips.join(''),JSON.stringify(evs));
}
