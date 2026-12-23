import {Vector3} from 'three';
import {hitMove} from './reactions.js';
import {wrap12} from './motion.js';
const a=new Vector3(),b=new Vector3();
const scale=(v,m)=>Math.trunc(v*m/128);
function comboScale(n,v){
  return n<=1?v:n>=10?Math.trunc(v/10):Math.trunc(v*(11-n)/10);
}
export function resolveHit(att,def,av,dv){
  if(!att.active||def.hp<=0)return null;
  const vm=att.vm,flags=vm.flags[4];
  const d=def.vm.flags[1],d5=def.vm.flags[2];
  if(def.vm.hittable===-1||(def.vm.flags[3]&4)||(d5&0x80080000))return null;
  if((flags&0x80)&&((d&0x30)===0x20))return null;
  else if((flags&0x40)&&(d&0x4000))return null;
  else if(!(flags&0xc0)&&(flags&0x100)&&(d&0x30))return null;
  const lying=!!(d&0x40000)||!!((d&0x30000)&&!(d&0x8000000)&&(d5&0x80000080)!==0x80);
  if(lying&&!(flags&0x1000))return null;
  const dir=wrap12(def.yaw-(att.yaw+att.opponentAngle)-0x800);
  const direction=(dir>=0?4:8)|(Math.abs(dir)<0x155?1:Math.abs(dir)>=0x4e4?2:0);
  def.vm.flags[5]=direction;
  const hurt=def.data.spheres(def.beast);
  for(const h of vm.spheres){
    if(h.radius===1)continue;
    const bone=av.boneIndex(h.node);if(!bone)continue;
    bone.getWorldPosition(a);
    for(const s of hurt){
      const other=dv.boneIndex(s.node);if(!other)continue;
      other.getWorldPosition(b);
      if(a.distanceTo(b)*300>=h.radius+s.radius)continue;
      const air=def.y>0,d58=def.vm.flags[1];
      const blocked=!(flags&0x4000)&&!!(d5&1)&&
        (flags&0x40 ? air?!(d5&0x40000000):d58&0x10?true:d58&0x20?false:!!(d58&1)&&!!(flags&0x80)
          : flags&0x180 ? air?!(d5&0x40000000):!(d58&0x20)&&!!(d58&1) : false);
      // hit.rs::multiplier / apply, normal hit and guard paths.
      let mult=0x80;
      if((d|0)<0&&(def.vm.startup>0||def.vm.active>0))mult=0x99;
      if((d&0x20)&&(flags&0x40)&&!(d&0x10))mult*=2;
      else if((def.vm.flags[5]&2)||(d&8)||d===0x402)mult=scale(mult,153);
      const count=d5&0x20000000?Math.min(255,(att.comboCount||0)+1):1;
      const level=blocked?scale(vm.level,mult):Math.max(1,comboScale(count,scale(vm.level,mult)));
      let damage=comboScale(count,scale(vm.damage,mult));
      damage=scale(scale(damage,att.data.param(att.beast?9:8)),def.data.param(def.beast?11:10));
      if((d5&0x20000000)&&(d&0x100))damage=Math.trunc(damage/2);
      else if(!(d&0x800)&&(d&0x8030000)&&!(flags&0x1000))damage=Math.trunc(damage*3/4);
      return {att,def,damage:Math.max(1,damage),level,blocked,sound:def.hitSound,
        count,flags,reaction:blocked?0x39:hitMove(flags,d,d5,(d|0)<0&&(def.vm.startup>0||def.vm.active>0),!!(direction&2),def.commands.pad.long),angle:0x800};
    }
  }
  return null;
}
export function applyHit(h){
  h.att.vm.attackState=-1;
  h.def.receive(h.damage,h.level,h.blocked,h.sound,{level:h.level,angle:h.angle,reaction:h.reaction});
  h.att.comboCount=h.count;
  h.def.vm.flags[2]=(h.def.vm.flags[2]&0xf9ffffff)|(h.blocked?0x42000000:0x24000000);
  if(!h.blocked&&!h.att.beast)h.att.gauge=Math.min(0x1e00,h.att.gauge+((h.att.vm.damage>>1)*60));
}
export function comboFlags(fs){
  for(const f of fs){
    const flags=f.vm.flags;
    if(!(flags[1]&0x48000)&&!(flags[2]&0x4000000))flags[2]&=~0x20000000;
    if(!(flags[1]&0x10000000)&&!(flags[2]&0x2000000))flags[2]&=0xbfffdfff;
  }
  for(let i=0;i<2;i++)if(!(fs[1-i].vm.flags[2]&0x60000000))fs[i].comboCount=0;
}
export function constrain(fs,ring,views){
  const limit=ring?.kind===0?ring.hx/300:Math.sqrt(ring?.r2||0)/300;
  if(!Number.isFinite(limit)||limit<=0)return;
  for(const f of fs){
    const x=f.x,flags=f.vm.flags;
    flags[6]&=~0xff;flags[2]&=~0x1000000;
    if(x>limit){flags[6]|=1;flags[2]|=0x1000000;}
    if(x< -limit){flags[6]|=2;flags[2]|=0x1000000;}
    f.x=Math.max(-limit,Math.min(limit,x));
  }
  if(!views)return;
  const [a,b]=fs;
  if(Math.abs(a.x-b.x)*300>=0x181||Math.abs(a.y-b.y)*300>=0x141||
     ((a.vm.flags[3]|b.vm.flags[3])&0x200000))return;
  const down=fs.some(f=>(f.vm.flags[1]&0x30000)&&!(f.vm.flags[1]&0x8000000));
  const bodies=fs.map(f=>f.data.spheres(f.beast,0).filter((_,i)=>down?i===0:i>0));
  const pos=[new Vector3(),new Vector3()];let pen=0;
  for(const sa of bodies[0])for(const sb of bodies[1]){
    const na=views[0].boneIndex(sa.node),nb=views[1].boneIndex(sb.node);
    if(!na||!nb)continue;
    na.getWorldPosition(pos[0]);nb.getWorldPosition(pos[1]);
    if(pos[0].distanceTo(pos[1])*300>=sa.radius+sb.radius)continue;
    const sign=a.x<=b.x?1:-1;
    pen=Math.max(pen,(pos[0].x-pos[1].x)*sign*300+sa.radius+sb.radius);
  }
  if(!pen)return;
  pen=Math.min(0xc8,pen)*3/4/300;
  const wa=a.data.param(2+Number(a.beast)),wb=b.data.param(2+Number(b.beast)),sum=wa+wb;
  if(sum<=0)return;
  const sign=a.x<=b.x?1:-1;
  a.x=Math.max(-limit,Math.min(limit,a.x-sign*pen*wb/sum));
  b.x=Math.max(-limit,Math.min(limit,b.x+sign*pen*wa/sum));
}
export function readRing(tables){
  const t=tables.get('stage.ring'),b=new DataView(t.bytes.buffer,t.bytes.byteOffset,t.bytes.byteLength);
  const walls=tables.get('stage.walls'),w=walls?new DataView(walls.bytes.buffer,walls.bytes.byteOffset,walls.bytes.byteLength):null;
  return {kind:b.getUint16(0,true),drop:b.getInt16(2,true),hx:b.getInt16(4,true),hz:b.getInt16(6,true),r2:b.getUint32(4,true),
    walls:w?[0,1,2,3].map(i=>w.getInt16(8+2*i,true)!==0):[false,false,false,false]};
}
