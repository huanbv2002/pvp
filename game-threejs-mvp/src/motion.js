// Scalar projection of fight/physics.rs onto the 2.5D fight axis.
// Positions are in world units, velocities in PSX 1/128 game units.
export class Trig {
  constructor(table,rsqrt,atan,sqrt){
    this.sqrtTable=sqrt?new Int16Array(sqrt.bytes.buffer,sqrt.bytes.byteOffset,sqrt.bytes.byteLength/2):null;this.table=new Int16Array(table.bytes.buffer,table.bytes.byteOffset,table.bytes.byteLength/2);
    this.atanTable=atan?new Int16Array(atan.bytes.buffer,atan.bytes.byteOffset,atan.bytes.byteLength/2):null;
    this.rsqrtTable=rsqrt?new Int16Array(rsqrt.bytes.buffer,rsqrt.bytes.byteOffset,rsqrt.bytes.byteLength/2):null;}
  sqrt0(v){
    if(!v)return 0;
    if(!this.sqrtTable)throw Error('Missing math.sqrt');
    const lz=Math.clz32(v>=0?v:~v),e=lz&~1,sh=(31-e)>>1;
    const m=e>=24?v<<(e-24):v>>(24-e);
    return (this.sqrtTable[Math.max(0,Math.min(191,m-64))]<<sh)>>>12;
  }
  rsqrt(k){if(!this.rsqrtTable)throw Error('Missing math.rsqrt');return this.rsqrtTable[Math.max(0,Math.min(191,k))];}
  sin(a){
    a=Math.trunc(a);let i=a&0x3ff;if(a&0x400)i=0x400-i;
    return (a&0x800?-1:1)*this.table[i];
  }
  cos(a){return this.sin(a+0x400);}
  atan2(a,b){
    if(!a&&!b)return 0;
    if(!this.atanTable)throw Error('Missing math.atan');
    let base=0,v=0x800,neg=false;
    if(b<=0){b=-b;neg=!neg;v=-0x800;}
    if(a<0){a=-a;neg=!neg;base=v;}
    let num;
    if(a<b){num=a*4096;a=b;neg=!neg;base=v>>1;}
    else num=b*4096;
    const idx=Math.max(0,Math.min(1024,Math.trunc(num/a)>>2));
    return base+(neg?-1:1)*this.atanTable[idx];
  }
}
const trunc=Math.trunc;
export const wrap12=a=>((Math.trunc(a)+0x800)&0xfff)-0x800;
export function autoTurn(f,other){
  const vm=f.vm,fl=vm.flags;
  let a=wrap12(f.opponentAngle+(vm.poseYaw||0));
  const set=(bit,on)=>{if(on)fl[2]|=bit;else fl[2]&=~bit;};
  set(0x400000,Math.abs(a)>=0x401);
  set(0x400,Math.abs(a)>=0x2ab);set(0x100000,Math.abs(a)>=0x556);
  let turn=0;
  if(!(other.vm.flags[3]&0x4000000)&&(fl[2]&0x20000)){
    let go=false;
    if(fl[2]&0x8000000){
      if((vm.registers.turnLimit||0)<Math.abs(a)||(vm.registers.turnFrames&0x80)){
        a=wrap12(a-0x800);go=true;
      }
    }else if(Math.abs(a)<(vm.registers.turnLimit||0)||(vm.registers.turnFrames&0x80))go=true;
    if(go)turn=Math.abs(a)<0xb7?a:Math.sign(a)*0xb6;
  }else if(!(other.vm.flags[3]&0x4000000)&&(fl[3]&0x2000000)){
    let go=Math.abs(a)<0x156;
    if(!go&&Math.abs(a)>=0x6aa){a=wrap12(a-0x800);go=true;}
    if(go)turn=Math.abs(a)<0x23?a:Math.sign(a)*0x22;
  }
  if((vm.registers.turnFrames||0)&0x7f){
    vm.registers.turnFrames--;
    if(!(vm.registers.turnFrames&0x7f))fl[2]&=~0x20000;
  }
  if(turn){f.yaw=wrap12(f.yaw+turn);f.turn=wrap12(f.turn+turn);f.opponentAngle=wrap12(f.opponentAngle-turn);}
}
export function composeYaw(f){
  f.yawBase=wrap12(f.yawBase+f.turn);f.turn=0;
  f.yaw=wrap12(f.yawBase+(f.vm.animYaw||0));
  f.opponentAngle=wrap12((f.opponentBearing??f.facing*0x400)-f.yaw);
}
export class Motion {
  constructor(){this.frac=[0,0];this.knock=0;this.drag=0;this.knockAngle=0;this.ground=true;}
  polar(angle,speed,trig){
    if(!speed)return [0,0];
    const x=((speed*trig.sin(angle)+0x800)>>12)+this.frac[0]+0x40;
    const z=((-speed*trig.cos(angle)+0x800)>>12)+this.frac[1]+0x40;
    this.frac=[(x&127)-0x40,(z&127)-0x40];
    return [x>>7,z>>7];
  }
  step(f,trig){
    const m=f.vm.motion;
    let [dx,dz]=this.polar(f.yawBase+m.angle,m.speed,trig);
    if(m.speed){
      const v=m.speed+m.decay;
      if((m.speed>0&&v<0)||(m.speed<0&&v>0)){m.speed=0;m.decay=0;}else m.speed=v;
    }
    if(this.knock){
      const [x,z]=this.polar(this.knockAngle,this.knock,trig);dx+=x;dz+=z;
      this.knock=trunc(this.knock*this.drag/128);
    }
    const yUnits=-f.y*300,vy=m.vertical,g=m.gravity;
    if(yUnits!==0||(vy|g)!==0){
      if(!(f.vm.flags[3]&0x2000)&&((vy|g)!==0)){
        const [x,z]=this.polar(f.yawBase+m.sideAngle,m.sideSpeed,trig);dx+=x;dz+=z;
        if(m.sideSpeed){
          const v=m.sideSpeed+m.decay;
          if((m.sideSpeed>0&&v<0)||(m.sideSpeed<0&&v>0)){m.sideSpeed=0;m.decay=0;}else m.sideSpeed=v;
        }
      }
      const stop=vy<=0?(f.vm.flags[3]&0x800):(f.vm.flags[3]&0x1000);
      if(!stop){f.y-=Math.floor(vy/128)/300;m.vertical=vy+g;}
    }
    f.x+=dx/300;f.z=(f.z||0)-dz/300;f.velocityX=dx;f.velocityZ=dz;
    const was=this.ground;
    f.vm.flags[2]&=~0x180;
    if(f.y!==0||m.vertical||m.gravity)f.vm.flags[2]|=0x80;
    if(f.y<=0&&!(f.vm.flags[1]&0x1000000)){
      if(f.vm.flags[2]&0x80)f.vm.flags[6]|=0x80000;
      f.vm.flags[2]&=~0x80;f.y=0;m.vertical=0;m.gravity=0;this.ground=true;
    }else {this.ground=false;if(m.vertical>0)f.vm.flags[2]|=0x100;}
    return !was&&this.ground;
  }
  receiveKnock(level,mass,angle){
    // hit.rs: o_b2 = level*96+0x800; o_b4 = 0x68; mass scaling.
    this.knock=Math.min(0x6000,trunc((level*96+0x800)*500/Math.max(1,mass)));
    this.drag=0x68;this.knockAngle=angle||0;
  }
}
