// fight/physics.rs::root_angle, body_measure, opponent_angles
import {wrap12} from './motion.js';
const s16=v=>(v<<16)>>16;
export function measurePair(fs,views){
  const t=fs[0].trig;if(!t)return;
  const th=t.atan2(Math.trunc(((fs[1].z||0)-(fs[0].z||0))*300),Math.trunc((fs[1].x-fs[0].x)*300));
  const points=views.map((v,i)=>{
    const read=(n,fallback)=>{const obj=v.boneIndex(n);if(!obj)return fallback;
      const p=obj.getWorldPosition(v.root.position.clone());return [Math.trunc(p.x*300),Math.trunc(-p.y*300),Math.trunc(-p.z*300)];};
    const f=fs[i],root=[Math.trunc(f.x*300),Math.trunc(-f.y*300),Math.trunc(-(f.z||0)*300)];
    return {head:read(2,root),hips:read(4,root)};
  });
  const [a,b]=points,s=t.sin(th),c=t.cos(th);
  const dx=s16(Math.trunc(((b.head[0]+b.hips[0])-(a.head[0]+a.hips[0]))/2));
  const dz=s16(Math.trunc(((b.head[2]+b.hips[2])-(a.head[2]+a.hips[2]))/2));
  const dy=s16(b.hips[1]-a.hips[1]),pz=s16(Math.max(-32768,Math.min(32767,(-s*dx+c*dz)>>12)));
  fs.forEach((f,i)=>{
    f.opponentBearing=wrap12(th+i*0x800);f.opponentAngle=wrap12(f.opponentBearing-f.yaw);
    f.opponentDistance=s16(Math.abs(pz));f.heightDifference=i?-dy:dy;f.headPosition=points[i].head;f.hipY=points[i].hips[1];f.hipPosition=points[i].hips;
    const x=Math.trunc(f.x*300),z=Math.trunc(-(f.z||0)*300);
    f.centreAngle=wrap12(t.atan2(z,-x)-f.yaw);f.centreDistance=Math.trunc(Math.sqrt(x*x+z*z));
  });
  return {th,pz,dy,points};
}
