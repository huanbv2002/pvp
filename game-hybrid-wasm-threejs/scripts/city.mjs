import {fixture,root} from './fixture.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const raw=await fixture(true),fixed=await fixture();
for(const c of [raw,fixed])c.init('YUG','ALI','ST0',false);
assert.deepEqual(fixed.city.info.effective,[0,1,3,2,180,180,180,180]);
for(const file of ['ST0','ST0_ot_v2']){
 const b=readFileSync(root+'stages/'+file+'.glb'),g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 const mesh=g.meshes[g.nodes.find(n=>n.name.endsWith('_floor')).mesh];
 const a=mesh.primitives.map(p=>g.accessors[p.attributes.POSITION]);
 for(const i of [0,2])assert.deepEqual([Math.min(...a.map(x=>x.min[i])),Math.max(...a.map(x=>x.max[i]))],[-5.12,5.12]);
}
const warn=console.warn;
console.warn=(tag,...args)=>{if(tag!=='[City ST0]')warn(tag,...args)};
function run(c,side,dist,button){
 let s=c.reset(),hits=[],peak=0,trace=[];
 for(let i=0;i<340;i++)s=c.step(0,0);
 c.e.br_city_setup(side,dist);
 for(let i=0;i<200;i++){
  const [a,b]=s.fighters;
  const forward=f=>f.facingLeft?32768:8192;
  const p=i>=24&&i%16===8?(button&255)|(button&8192?forward(a):0):0;
  s=c.step(p,i>=18?forward(b):0);
  const v=s.fighters[1];peak=Math.max(peak,Math.abs(v.position[0]),Math.abs(v.position[2]));
  if(s.hits.length)hits.push([s.frame,s.hits[0].guarded,s.fighters[0].action,v.position]);
  trace.push({frame:s.frame,position:v.position,hp:v.hp,walls:s.walls.hp,status:v.status});
  if(v.ring_out)break;
 }
 return {side,dist,button,hits,peak,events:c.city.events,trace};
}
let before;
outer:for(const dist of [180,240,310,420])for(const key of [0x2040,128,64,0x2080,32]){
 const a=run(raw,2,dist,key);
 console.log('raw',dist,key,a.hits.slice(0,2),a.peak,a.events.length);
 if(a.events.some(e=>e.ring_out&&e.lastHit&&a.peak>1536)){before=a;break outer}
}
assert.ok(before);
const after=[2,3,0,1].map(side=>run(fixed,side,before.dist,before.button));
writeFileSync(new URL('city-result.json',import.meta.url),JSON.stringify({before,after},null,2));
console.log(before.events.map(e=>[e.frame,e.before,e.after,e.velocity,e.hpBefore,e.ring_out,e.lastHit?.action]));
for(const a of after){
 console.log('fixed',a.side,a.hits.length,a.peak,a.events.length);
 assert.ok(a.hits.some(h=>!h[1]));assert.equal(a.events.length,0);assert.ok(a.peak<=1536);
}

