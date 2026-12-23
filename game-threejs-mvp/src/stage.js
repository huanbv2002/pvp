// fight/stage/mod.rs::Stage::round_init, update; physics.rs::ring_walls
const s16=v=>(v<<16)>>16;
export class StageWalls {
  constructor(models,hp){this.defaults={models:[...models],hp:[...hp]};this.reset();}
  reset(round=0,need=2){
    this.model=this.defaults.models.map((m,i)=>this.defaults.hp[i]===0?-1:m);
    this.hp=[...this.defaults.hp];this.pow=[0,0,0,0];this.st=[0,0,0,0];
    this.offset=[0,0,0,0];this.broke=[];this.lock=Number(round+1<need*2-1);
  }
  update(paused=false){
    this.broke=[];
    for(let i=0;i<4;i++){
      this.offset[i]=0;
      if(this.hp[i]<=0)continue;
      if(this.st[i]===0){
        this.hp[i]=Math.max(1,s16(this.hp[i]-Math.trunc(this.pow[i]/2)));
        this.st[i]=0x100;
      }else if(this.st[i]<0){
        this.hp[i]=s16(this.hp[i]-this.pow[i]);
        if(this.hp[i]<=0){
          if(this.pow[i]===10000&&this.lock===0){
            this.model[i]=-1;this.hp[i]=0;this.lock=1;this.broke.push(i);continue;
          }
          this.hp[i]=1;
        }
        this.st[i]=0x100;
      }
      const off=(this.st[i]&3)<2?Math.min(this.pow[i],0x80):0;
      if(!paused){
        this.st[i]=s16(this.st[i]+1);this.pow[i]=s16(Math.trunc(this.pow[i]*7/8));
        if(this.pow[i]===0)this.st[i]=0;
      }
      this.offset[i]=i%2===0?off:-off;
    }
    return this.broke;
  }
  slam(side,power=10000){
    if(side<0||side>=4||this.hp[side]===0)return;
    this.pow[side]=s16(power);this.st[side]=-1;
  }
}
export function ringWalls(f,opponentStatus,bodies,point,ring,w){
  const fl=f.vm.flags,s=fl[1];
  let mask=15;
  if(s&0x100000){}
  else if((s&0x8000)||((s|0)<0&&(fl[4]&0x1000)&&opponentStatus>=0x81)){
    mask=0;for(let i=0;i<4;i++)if(w.hp[i]!==0)mask|=1<<i;
  }else if((fl[3]&0x20000000)||(fl[2]&0x80000))mask=0;
  let t0=0,t1=0,px=0,pz=0;
  for(const b of bodies.slice(1)){
    const n=point(b.node);if(!n)continue;
    const x=Math.trunc(n[0]),z=Math.trunc(n[2]),r=b.radius;
    if(x>=0){
      const e=ring.hx-(x+r);if(e<0x40)t1|=1;
      if(e<0&&(mask&1)){t0|=1;px=Math.min(px,e);}
    }else{
      const e=-ring.hx-(x-r);if(e> -0x40)t1|=2;
      if(e>0&&(mask&2)){t0|=2;px=Math.max(px,e);}
    }
    if(z>=0){
      const e=ring.hz-(z+r);if(e<0x40)t1|=4;
      if(e<0&&(mask&4)){t0|=4;pz=Math.min(pz,e);}
    }else{
      const e=-ring.hz-(z-r);if(e> -0x40)t1|=8;
      if(e>0&&(mask&8)){t0|=8;pz=Math.max(pz,e);}
    }
  }
  fl[6]&=~255;fl[2]&=~0x1000000;
  const vx=f.velocityX||0,vz=f.velocityZ||0;
  const bit=Math.abs(vx)>=Math.abs(vz)?vx>0?1:vx<0?2:0:vz>0?4:vz<0?8:0;
  if(t0&bit)fl[2]|=0x1000000;
  if(!(fl[3]&0x20000000))fl[6]|=t0|(t1<<4);
  if(t0){
    const ax=Math.min(Math.abs(px),128),az=Math.min(Math.abs(pz),128);
    for(let i=0;i<4;i++)if((t0&(1<<i))&&w.st[i]===0)
      w.pow[i]=s16(Math.trunc(f.data.param(2+Number(f.beast))*(i<2?ax:az)/1280));
  }
  return {t0,px,pz};
}

 // fight/move_decision/mod.rs: airborne hit reaction and wall impact.
 export function wallReaction(f,ring){
   const flags=f.vm.flags,s=flags[1],fp=flags[2],w=ring?.wallState;
   if(!(s&0x6000000)||!(fp&0x1000000)||!w)return null;
   const back=f.vm.motion.sideAngle===0x800;
   if(s&0x4000000){
     w.lock=0;
     if(f.hp<=0){
       for(let i=0;i<4;i++)if(flags[6]&(1<<i))w.slam(i,10000);
       return null;
     }
     if(f.hipY< -0x100){
       const power=Math.trunc(f.data.param(2+Number(f.beast))/10);
       for(let i=0;i<4;i++)if(flags[6]&(1<<i))w.slam(i,power);
       return back?0x61:0x62;
     }
     return 0x8a;
   }
   if(f.motion.knock!==0||Math.abs(f.vm.motion.sideSpeed)>=0x400)
     return f.hipY< -0x100?(back?0x61:0x62):0x8a;
   return null;
 }
