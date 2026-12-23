// Integer ACT sampler from fight/anim/playback.rs::sample.
const s16=v=>(v<<16)>>16, s10=v=>(v<<22)>>22;
const rec=()=>({dir:[0,0,0],twist:0,stretch:[0,0,0]});
export function lerp16(cur,tgt,frac){
  return s16(cur+Math.trunc((tgt-cur)*frac/4096));
}
export function samplePose(vm){
  const c=vm.clock,clip=vm.clip;
  if(!c||!clip?.source||!clip.offsets.length)return;
  const b=clip.source,p=clip.offsets[Math.min(c.key,clip.offsets.length-1)];
  if(p==null||p+120>b.byteLength)return;
  const frac=16<c.left?Math.trunc(65536/c.left):4096;
  const rfrac=vm.poseSet?frac:4096;
  const lerp=(a,b)=>lerp16(a,b,rfrac),rd=o=>b.getInt16(p+o,true);
  const l3=(a,v)=>{for(let i=0;i<3;i++)a[i]=lerp(a[i],v[i]);};
  vm.pose??=Array.from({length:19},rec);
  vm.poseRoot??=[0,0,0];vm.poseYaw??=0;
  const m=vm.mirror;
  vm.poseYaw=lerp16(vm.poseYaw,m?-rd(0):rd(0),frac);
  const root=[m?-rd(2):rd(2),rd(4),rd(6)];
  for(let k=0;k<3;k++)vm.poseRoot[k]=lerp16(vm.poseRoot[k],root[k],frac);
  const sc=clip.name.startsWith('anim_')?128:vm.data.param(6)||128;
  const y=rd(10);
  l3(vm.pose[1].stretch,[m?-rd(8):rd(8),y>0?(y*sc)>>7:y,rd(12)]);
  l3(vm.pose[4].stretch,[rd(14),m?-rd(16):rd(16),rd(18)]);
  const r=vm.data.map(vm.form,m);
  for(let n=1;n<=16;n++){
    const o=p+20+6*r[n];if(o+6>b.byteLength)continue;
    const w=b.getUint32(o,true),neg=m&&n!==1;
    let tw=b.getInt16(o+4,true);
    l3(vm.pose[n].dir,[(neg?-1:1)*s10(w&1023)*32,s10((w>>>10)&1023)*32,s10((w>>>20)&1023)*32]);
    if(neg)tw=-tw;
    vm.pose[n].twist=lerp(vm.pose[n].twist,s16(tw*2));
  }
  for(let n=17;n<=18;n++){
    let tw=s16(b.getUint16(p+0x54+2*r[n],true)*2);
    if(m)tw=-tw;
    vm.pose[n].twist=lerp(vm.pose[n].twist,tw);
  }
  for(let q=p+120,k=0;k<32&&q+4<=b.byteLength;k++,q+=4){
    const slot=b.getUint8(q);if(slot===255)break;
    const n=slot<r.length?r[slot]+1:slot;
    if(n>=vm.pose.length)continue;
    const v=[1,2,3].map(i=>b.getInt8(q+i)*16);
    if(m)v[0]=-v[0];l3(vm.pose[n].stretch,v);
  }
  vm.poseSet=true;vm.animYaw=vm.poseYaw;
}
