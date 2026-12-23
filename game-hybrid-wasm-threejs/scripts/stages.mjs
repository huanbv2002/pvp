import {fixture,root} from './fixture.mjs';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const c=await fixture(),report=[];
for(const {code} of JSON.parse(readFileSync(root+'manifest.json')).stages){
 for(const f of readdirSync(root+'stages'))if(f.startsWith(code)&&f.endsWith('.glb'))c.file('stages/'+f,readFileSync(root+'stages/'+f));
 const init=c.init('YUG','ALI',code,false),row={code,hp:init.walls.hp,bounds:init.ring,edges:[]};
 assert.ok(row.hp.every(x=>x!==0));
 for(let side=0;side<4;side++){
  c.e.br_training_reset();let s=c.json();c.e.br_city_setup(side,180);
  let peak=0,hits=0,contact=false;
  for(let i=0;i<200;i++){
   const [a,b]=s.fighters;
   s=c.step(i>=24&&i%16===8?128|(a.facingLeft?32768:8192):0,i>=18?(b.facingLeft?32768:8192):0);
   hits+=s.hits.filter(e=>!e.guarded).length;
   const v=s.fighters[1];
   peak=Math.max(peak,v.position[side<2?0:2]*(side%2?-1:1));
   contact ||= !!(v.flags[6]&(1<<side))||s.walls.hp[side]!==row.hp[side];
   for(const f of s.fighters)assert.ok(!f.ring_out&&!f.pastEdge&&Math.abs(f.position[0])<=s.ring[0]&&Math.abs(f.position[2])<=s.ring[1],code+' '+side+' '+i);
  }
  assert.ok(contact&&hits>0&&peak>row.bounds[side>>1]-200);
  row.edges.push({side,hits,peak,contact});
 }
 report.push(row);console.log(code,row.hp,row.bounds,row.edges.map(e=>e.hits),row.edges.map(e=>e.contact));
}
assert.equal(report.length,13);
writeFileSync('scripts/stages-result.json',JSON.stringify(report,null,2));
