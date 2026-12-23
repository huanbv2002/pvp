import {fixture} from './fixture.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {choices,Replay} from '../web/replay.js';
const c=await fixture(),d=JSON.parse(readFileSync('web/move-lists.json'));
c.init('YUG','ALI','ST0',false);
const results=[];
for(const m of choices('YUG',d.YUG)){
 let best;
 for(const gap of [m.gap]){
  c.e.br_training_reset();let s=c.json();
  const r=new Replay(m,gap);
  while(!r.result){const p=s;s=c.step(...r.pads(p));r.record(p,s)}
  const v={name:m.title,gap:m.timing||gap,hits:r.hits,max:r.max,damage:r.damage,drive:r.drive,firstRestartTick:r.drop||null,result:r.result};
  if(!best||v.result==='PASS'||v.max>best.max||v.max===best.max&&v.hits>best.hits)best=v;
  if(v.result==='PASS')break;
 }
 results.push(best);console.log(Object.values(best).join(' '));
}
writeFileSync('scripts/yugo-result.json',JSON.stringify(results,null,2));

if(results.some(v=>!v.name.startsWith('Yugo')&&!v.name.startsWith('ANI')&&v.result!=='PASS'))throw Error('Verified combo regression');
