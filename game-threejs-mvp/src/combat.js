import {Vector3} from 'three';
import {hitMove,reactionFlags} from './reactions.js';
import {launch,launchKind} from './launch.js';
import {StageWalls,ringWalls} from './stage.js';
import {normal} from './skeleton.js';
import {measurePair} from './measure.js';
import {wrap12} from './motion.js';
const a=new Vector3(),b=new Vector3();
const scale=(v,m)=>Math.trunc(v*m/128);
export function comboScale(n,v){
  return n<=1?v:n>=10?Math.trunc(v/10):Math.trunc(v*(11-n)/10);
}
export function resolveHit(att,def,av,dv){
  if(!att.active||def.hp<=0)return null;
  const vm=att.vm,flags=vm.flags[4];
  const d=def.vm.flags[1],d5=def.vm.flags[2];
  if(def.vm.hittable===-1||(def.vm.flags[3]&4)||(d5&0x80080000))return null;
  if(flags&0x80){if((d&0x30)===0x20)return null;}
  else if(flags&0x40){if(d&0x4000)return null;}
  else if((flags&0x100)&&(d&0x30))return null;
  const lying=!!(d&0x40000)||!!((d&0x30000)&&!(d&0x8000000)&&(d5&0x80000080)!==0x80);
  if(lying&&!(flags&0x1000))return null;
  const dir=wrap12(def.yaw-(att.yaw+att.opponentAngle)-0x800);
  const direction=(dir>=0?4:8)|(Math.abs(dir)<0x155?1:Math.abs(dir)>=0x4e4?2:0);
  def.vm.flags[5]=direction;
  const hurt=def.data.spheres(def.beast);
  let kind=0;
  for(const h of vm.spheres){
    if(h.radius===1){
      if(!(d5&0x40080)&&Math.abs(att.opponentDistance)<0x300){kind=4;break;}
      continue;
    }
    const bone=av.boneIndex(h.node);if(!bone)continue;
    bone.getWorldPosition(a);
    for(const s of hurt){
      const other=dv.boneIndex(s.node);if(!other)continue;
      other.getWorldPosition(b);
      if(a.distanceTo(b)*300<h.radius+s.radius){kind=1;break;}
    }
    if(kind)break;
  }
  if(!kind)return null;
  let attackFlags=flags,attackDamage=vm.damage;
  if(kind===4){
    attackDamage=(Math.trunc(attackDamage*(0x300-att.opponentDistance)/512))&255;
    if(attackDamage>=0x14)attackFlags|=0x1000000;
  }
      const air=def.y>0,d58=def.vm.flags[1];
      const blocked=!(attackFlags&0x4000)&&!!(d5&1)&&
        (attackFlags&0x40 ? air?!(d5&0x40000000):d58&0x10?true:d58&0x20?false:!!(d58&1)&&!!(attackFlags&0x80)
          : attackFlags&0x180 ? air?!(d5&0x40000000):!(d58&0x20)&&!!(d58&1) : false);
      // hit.rs::multiplier / apply, normal hit and guard paths.
      const counter=(d|0)<0&&!!(def.vm.startup||def.vm.active);
      let mult=counter?0x99:0x80;
      if((d&0x20)&&(attackFlags&0x40)&&!(d&0x10))mult*=2;
      else if((direction&2)||(d&8)||d===0x402)mult=scale(mult,153);
      const count=d5&0x20000000?Math.min(255,(att.comboCount||0)+1):1;
      let damage=scale(attackDamage,mult),level=scale(vm.level,mult);
      let s0=direction|(counter?0x8000000:0);
      s0|=attackFlags&0x40?0x100000:attackFlags&0x100?0x400000:attackFlags&0x80?0x200000:0;
      let s5=blocked?0x42000000:0;
      if(blocked&&(d5&2)&&(s5&0x2000000))s5|=4;
      if((attackFlags&0x20000)&&!(s5&4)){
        if(s5&0x2000000)damage=Math.trunc(damage/2);else s0|=0x80400;
        s5&=0xbdffffff;
      }
      if(!blocked){
        level=Math.max(1,comboScale(count,level));damage=comboScale(count,damage);
        damage=scale(scale(damage,att.data.param(att.beast?9:8)),def.data.param(def.beast?11:10));
        if((d5&0x20000000)&&(d&0x100))damage=Math.trunc(damage/2);
        else if(!(d&0x800)&&(d&0x8030000)&&!(attackFlags&0x1000))damage=Math.trunc(damage*3/4);
        damage=Math.max(1,damage);
        s0&=~0x340;s0|=level+6>=27?0x200:level+6>=22?0x100:0x40;
        s0|=reactionFlags(attackFlags,d,d5,counter);s5=0x24000000;
      }else{
        s0&=~0x340;s0|=level>=26?0x200:level>=21?0x100:0x40;
      }
      const launchType=launchKind(s0);
      const angle=wrap12(att.yaw+((s0&0x80400)===0x80400&&vm.knockback?vm.knockbackAngle:att.opponentAngle));
      return {att,def,damage,level,blocked,s5,launchType,s0,sound:def.hitSound,
        count,flags:attackFlags,angle,probeDamage:scale(vm.damage,mult),chip:blocked&&att.beast?-Math.trunc(scale(attackDamage,mult)/10):0,reaction:blocked?0x39:hitMove(attackFlags,d,d5,counter,!!(direction&2),def.commands.pad.long)};
}
export function selectTrades(hits){
  if(hits[0]&&hits[1]){
    if(hits[0].probeDamage<hits[1].probeDamage)hits[0]=null;
    else if(hits[1].probeDamage<hits[0].probeDamage)hits[1]=null;
  }
  return hits.filter(Boolean);
}
export function applyHit(h){
  h.att.vm.attackState=-1;
  h.def.receive(h.damage,h.level,h.blocked,h.sound,{level:h.level,absoluteAngle:h.angle,reaction:h.reaction});
  if(h.chip)h.def.queuedDamage=h.chip;
  h.att.comboCount=h.count;
  if(h.launchType!=null)launch(h.att,h.def,h.launchType,h.def.trig);
  h.def.vm.flags[5]=h.s0;
  h.def.vm.flags[2]=(h.def.vm.flags[2]&0xf9ffffff)|h.s5;
  h.att.vm.flags[2]|=h.blocked?0x20:8;
  if(!h.blocked&&!h.att.beast&&!(h.att.vm.flags[6]&0x8000))
    h.att.gaugeQueue=(h.att.gaugeQueue||0)+((h.att.vm.damage>>1)*60);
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
  if(!views||!ring)return;
  const measured=measurePair(fs,views);if(!measured)return;
  const {th,pz,dy}=measured,t=fs[0].trig;
  const at=(i,n)=>{const node=views[i].boneIndex(n);if(!node)return null;
    const p=node.getWorldPosition(new Vector3());return [Math.trunc(p.x*300),Math.trunc(-p.y*300),Math.trunc(-p.z*300)];};
  const shifts=[[0,0],[0,0]];
  const shift=(i,x,z)=>{fs[i].x+=x/300;fs[i].z=(fs[i].z||0)-z/300;shifts[i][0]+=x;shifts[i][1]+=z;};
  const [a,b]=fs;
  for(const f of fs)f.vm.flags[2]&=~0x800000;
  if(Math.abs(pz)<0x181&&Math.abs(dy)<0x141&&!((a.vm.flags[3]|b.vm.flags[3])&0x200000)){
    const down=fs.some(f=>(f.vm.flags[1]&0x30000)&&!(f.vm.flags[1]&0x8000000));
    const bodies=fs.map(f=>f.data.spheres(f.beast,0).filter((_,i)=>down?i===0:i>0));
    const sn=t.sin(th),cs=t.cos(th),row=p=>((-sn*p[0]+cs*p[2])>>12);
    let pen=0;
    for(const sa of bodies[0])for(const sb of bodies[1]){
      const pa=at(0,sa.node),pb=at(1,sb.node);if(!pa||!pb)continue;
      const d=pb.map((v,k)=>v-pa[k]),r=sa.radius+sb.radius;
      if(d.some(v=>Math.abs(v)>=r)||d.reduce((s,v)=>s+v*v,0)>=r*r)continue;
      pen=Math.max(pen,row(pb)+sb.radius-row(pa)+sa.radius);
    }
    if(pen){
      for(const f of fs)f.vm.flags[2]|=0x800000;
      pen=Math.trunc(Math.min(0xc8,pen)*3/4);
      const locked=fs.map(f=>Number(!!(f.vm.flags[2]&0x8000)));
      const weights=locked.some(Boolean)?locked:fs.map(f=>f.data.param(2+Number(f.beast)));
      const sum=weights[0]+weights[1],pa=a.prevRoot,pb=b.prevRoot;
      if(sum&&pa&&pb){
        const s16=v=>(v<<16)>>16,n=normal([s16(pb[0]-pa[0]),0,s16(pb[2]-pa[2])],t);
        for(let i=0;i<2;i++){
          const m=Math.trunc((pen<<7)*weights[1-i]/sum),sign=i?1:-1;
          shift(i,sign*((n[0]*m)>>19),sign*((n[2]*m)>>19));
        }
      }
    }
  }
  if(ring.wallState&&ring.kind===0){
    const pushes=fs.map((f,i)=>ringWalls(f,fs[1-i].hp<=0?0x81:1,f.data.spheres(f.beast,0),n=>{
      const p=at(i,n);if(p){p[0]+=shifts[i][0];p[2]+=shifts[i][1];}return p;
    },ring,ring.wallState));
    const thrown=((a.vm.flags[1]&0x40000000)&&(b.vm.flags[1]&0x100000))||
      ((b.vm.flags[1]&0x40000000)&&(a.vm.flags[1]&0x100000));
    if(thrown&&(pushes[0].t0||pushes[1].t0)){
      for(let i=0;i<2;i++)shift(i,pushes[0].px+pushes[1].px,pushes[0].pz+pushes[1].pz);
    }else for(let i=0;i<2;i++)shift(i,pushes[i].px,pushes[i].pz);
    ring.wallState.update();
  }
}
export function readRing(tables){
  const t=tables.get('stage.ring'),b=new DataView(t.bytes.buffer,t.bytes.byteOffset,t.bytes.byteLength);
  const walls=tables.get('stage.walls'),w=walls?new DataView(walls.bytes.buffer,walls.bytes.byteOffset,walls.bytes.byteLength):null;
  return {kind:b.getUint16(0,true),drop:b.getInt16(2,true),hx:b.getInt16(4,true),hz:b.getInt16(6,true),r2:b.getUint32(4,true),
    walls:w?[0,1,2,3].map(i=>w.getInt16(8+2*i,true)!==0):[false,false,false,false],
    wallState:new StageWalls(w?[0,1,2,3].map(i=>w.getInt16(2*i,true)):[-1,-1,-1,-1],
      w?[0,1,2,3].map(i=>w.getInt16(8+2*i,true)):[0,0,0,0])};
}
