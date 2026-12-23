import {fixture} from './fixture.mjs';
import {yugo,Replay} from '../web/replay.js';
import {writeFileSync} from 'node:fs';
const c=await fixture(),e=c.e;c.init('YUG','ALI','ST0',false);
let runs=0;
const all=[]; for(const m of yugo){
 e.br_training_reset();
 const s=c.json(),r=new Replay(m,12);
 for(const x of r.frames){if(x.i>=0)break;const p=r.pads(s);r.tick++;Object.assign(s,c.step(...p));}
 e.br_checkpoint(0,1);
 let start=s.fighters.map(f=>f.facingLeft);
 const groups=[];let g=[];
 for(const b of m.buttons){g.push(b);if(/[PKBQ]/.test(b)){groups.push(g);g=[]}}
 const bits={2:16384,5:0,P:128,K:64,B:32,Q:4};
 function test(gaps,n,full=false){
  runs++;e.br_checkpoint(0,0);
  let [l,h]=start,t=0,hits=[],events=[],act=-1,drive=0,flag=0;
  for(let i=0;i<n;i++){
   let a=groups[i],b=a.at(-1),hold=m.ref===4&&b==='3+P'?Math.min(5,(gaps[i]||12)-1):1;
   for(let j=0;j<a.length-1+(i===n-1?(b==='Q'?180:68):gaps[i]);j++){
    let token=a[j]??(j<a.length-1+hold?b:b==='3+P'?'3':'5');
    let pad=0;for(let k of token.split('+'))pad|=bits[k]??((k==='1'||k==='3'?16384:0)|((k==='1'||k==='4')===!!l?8192:32768));
    const ptr=e.br_probe(pad,h?32768:8192),v=new Int32Array(e.memory.buffer,ptr,16);l=v[10];h=v[11];t++;
    if((v[7]&32768)&&!flag)drive++;flag=v[7]&32768;
    if(act!==v[0]||v[3])events.push([t,v[0],v[3]?v[2]:0,i+1]);
    act=v[0];
    if(v[3]){hits.push([t,v[0],v[2]]);}
   }
  }
  if(!full&&(hits.length<n||drive<groups.slice(0,n).filter(a=>a.includes('Q')).length||hits.some((x,j)=>x[2]!==j+1)))return null;
  const pre=hits.findIndex((x,j)=>x[2]!==j+1),prefix=pre<0?hits.length:pre;
  const score=prefix*10000+drive*1000+hits.length*50+Math.max(0,...hits.map(x=>x[2]))*5-new Set(gaps).size;
  return {gaps,hits,events,score,drive,prefix};
 }
 const scans=[];
 const n=[4,6].includes(m.ref)?3:2;
 for(let delay=2;delay<=105;delay++){
  const g=n===3?[3,delay]:[delay], v=test(g,n,true);
  const z=v.hits[n-1];
  scans.push({delay,next:z,drive:v.drive,acts:v.events.filter(e=>!e[2]).map(e=>[e[0],e[1]])});
 }
 const first=scans.find(x=>x.next),earliest=scans.filter(x=>x.next).sort((a,b)=>a.next[0]-b.next[0])[0];
 console.log(m.ref,JSON.stringify({first,earliest,drive:scans.find(x=>x.drive>0),passed:scans.filter(x=>x.next?.[2]>=n).length}));
 all.push(scans);
}
writeFileSync('scripts/cancel-scans.json',JSON.stringify(all));
