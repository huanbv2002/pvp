import {fixes} from './eu-offsets.js';
import {parseTables} from './tables.js';
export function cityTables(input,repair=true){
 const bytes=new Uint8Array(input).slice(),t=parseTables(bytes.buffer),v=new DataView(bytes.buffer);
 const w=t.get('stage.walls'),record=(name,n)=>Array.from({length:n},(_,i)=>v.getInt16(t.get(name).offset+i*2,true));
 const raw=record('stage.walls',8);
 let patched=false;
 if(repair)for(const [name,[origin,prefix,sig]] of Object.entries(fixes)){
  const entry=t.get(name);
  if(!entry||entry.origin!==origin||!sig.every((x,i)=>entry.bytes[i]===x))continue;
  const pos=entry.offset;
  bytes.copyWithin(pos+4,pos,pos+entry.bytes.length-4);
  bytes.set(prefix,pos);v.setUint32(pos-8,origin-4,true);
  if(name==='stage.walls')patched=true;
 }
 return {bytes,info:{source:'engine/tables.okt',origin:w.origin.toString(16),raw,patched,
  effective:record('stage.walls',8),ring:record('stage.ring',4),outer:record('stage.ring_outer',4),
  floor:{file:'ST0.glb',node:'ST0_floor',x:[-5.12,5.12],z:[-5.12,5.12],unitsPerMeter:300}}};
}
export class CityTrace{
 constructor(info){this.info=info;this.events=[];}
 start(stage,s){this.active=stage==='ST0';this.reset(s)}
 reset(s){this.last=[null,null];this.prev=s;this.events=[];}
 tick(s){
  if(!this.active||!s.ring)return;
  const old=this.prev;this.prev=s;
  if(old.round!==s.round||s.frame<old.frame){this.last=[null,null];return}
  for(const e of s.hits)if(!e.guarded){
   const a=s.fighters[e.attacker];
   this.last[e.defender]={frame:s.frame,action:a.action,attackId:a.attackId,...e};
  }
  const [hx,hz]=s.ring;
  const mask=([x,,z])=>(x>hx?1:x< -hx?2:0)|(z>hz?4:z< -hz?8:0);
  s.fighters.forEach((f,i)=>{
   const p=old.fighters[i],cross=mask(f.position)&~mask(p.position);
   if(!cross&&!(f.pastEdge&&!p.pastEdge)&&!(f.ringEvent&&!p.ringEvent)&&!(f.ring_out&&!p.ring_out))return;
   const event={frame:s.frame,player:i+1,round:s.round,hpBefore:p.hp,hpAfter:f.hp,lastHit:this.last[i],
    victimAction:f.action,before:p.position,after:f.position,velocity:f.velocity,knockback:f.knockback,
    edgeNodes:f.edgeNodes,ring_out:f.ring_out,ringEvent:f.ringEvent,pastEdge:f.pastEdge,status:f.status,
    walls:s.walls,lock:s.wallLock,sides:['+X','-X','+Z','-Z'].map((side,k)=>({side,
     crossed:!!(cross&(1<<k)),present:s.walls.hp[k]!==0,brokenNow:s.walls.broke.includes(k)})),tables:this.info};
   this.events.push(event);if(this.events.length>80)this.events.shift();
   console.warn('[City ST0]',event);
  });
 }
}
