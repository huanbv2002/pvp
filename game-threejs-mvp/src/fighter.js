import {MoveVM,moveIds} from './original-data.js';
import {throwDecision} from './throws.js';
import {wallReaction} from './stage.js';
import {Commands,logicalPad} from './commands.js';
import {Motion,autoTurn,composeYaw,wrap12} from './motion.js';

function label(move){
  if(move===1)return 'idle';
  if(move===2)return 'forward';
  if(move===3)return 'back';
  if(move===0x13||move===0x14||(move>=0x1a&&move<=0x1c))return 'jump';
  if(move>=0x39&&move<=0x3b)return 'guard';
  if(move===0x5b)return 'ko';
  if(move===0xbe)return 'transform';
  if(move>=0x90)return (move-0x90>=0x10&&move-0x90<0x20)?'kick':'punch';
  if(move>=0x6b&&move<=0x70)return 'knockdown';
  if(move>=0x40)return 'hit';
  return 'move';
}

export class Fighter {
  constructor(id){this.id=id;this.reset();}
  attach(data,trig){this.data=data;this.trig=trig;this.reset();}
  reset(){
    this.z=0;this.x=(this.id?0x100:-0x100)/300;this.y=0;this.rootY=0;this.facing=this.id?-1:1;
    this.yawBase=this.yaw=this.facing*0x400;this.turn=0;this.opponentAngle=0;
    this.rootClip=null;this.root=[0,0,0];this.rootWorld=[0,0];this.beast=false;this.state='idle';this.frame=0;
    this.permanentDamage=0;this.healthRecovery=0;this.ko=false;
    this.recoveryLock=0;this.thrownMove=0;this.queuedDamage=0;this.lastDamage=0;this.damageRemainder=0;this.gaugeQueue=0;this.redHealth=0;this.recoveryTimer=0;
    this.headYaw=0;this.headPitch=0;
    this.stun=0;this.blockstun=0;this.hitSound=-1;this.reactionPending=false;
    this.maxHp=this.data?this.data.param(5):200;this.hp=this.maxHp;this.gauge=0x1e00;
    this.prevRoot=[Math.trunc(this.x*300),0,0];this.velocityX=0;this.velocityZ=0;
    this.opponentBearing=this.facing*0x400;this.opponentDistance=0x200;this.heightDifference=0;this.hipY=0;
    this.formFlags=0;this.comboHits=0;this.comboCount=0;this.motion=new Motion();
    if(this.data){this.vm=new MoveVM(this.data,false,this.id);this.commands=new Commands(this.data);}
  }
  set(state){if(moveIds[state]!=null)this.request(moveIds[state]);}
  request(move,force=false){
    if(move<0||(!force&&this.vm.move===move))return;
    this.vm.form=this.beast;this.vm.start(move);
    if(move>=0x90)this.vm.attackIndex=move-0x90;
    this.state=label(move);this.frame=0;
  }
  get attack(){return (this.vm?.flags[1]|0)<0||this.vm?.move>=0x90;}
  get active(){return !!this.vm?.live;}
  readInput(input,other){
    const facing=this.x<=other.x?1:-1;
    if(facing!==this.facing){
      this.yawBase=wrap12(this.yawBase+0x800);this.yaw=wrap12(this.yaw+0x800);
      this.facing=facing;
    }
    this.opponentAngle=wrap12((this.opponentBearing??this.facing*0x400)-this.yaw);
    this.commands.tick(logicalPad(input,this.facing,false),this,other);
  }
  decide(input,other,ring){
    this.healthTick();
    autoTurn(this,other);
    const vm=this.vm,cmd=this.commands;
    this.recoveryLock=Math.max(0,(this.recoveryLock||0)-16);
    const thrown=throwDecision(this,other);
    if(thrown!==null){this.request(thrown,true);return;}
    const dir=cmd.pad.held&0xf000,btn=cmd.pad.recent&0x4c8,s=vm.flags[1]|0;
    vm.flags[2]&=~3;
    const guard=()=>{vm.flags[2]|=1;if(cmd.pad.held&0x400)vm.flags[2]|=2;};
    const wallMove=wallReaction(this,ring);
    if(wallMove!=null){this.request(wallMove,true);return;}
    if(this.hp<=0){this.request(0x5b);return;}
    if(vm.flags[6]&0x80000){
      vm.flags[6]&=~0x80000;this.request(vm.landingMove||1,true);return;
    }
    // The reaction scripts own the move until the engine clears their flags.
    if(this.reactionPending||this.blockstun>0||vm.timersRaw?.[2]>0){
      if(this.reactionPending)vm.flags[2]&=~0x4000000;
      this.reactionPending=false;this.frame++;return;
    }
    let move=-1;
    const locked=!!(s&0x404c0)||!!(s&0x1000000);
    if(s<0){
      const cancel=cmd.cancel;
      if(!(s&0x400000)&&cancel){
        const fl=cancel.flags;
        if((fl&0x20000)&&!(s&0x2800)){move=0x90+cancel.move;cmd.cancel=null;}
        else if(!(fl&0x60000)&&s&0x800){move=0x90+cancel.move;cmd.cancel=null;}
      }
      if(move<0&&!locked){
        const follow=cmd.follow(vm.recovery);
        if(follow!=null){move=follow;vm.flags[2]|=0x40;this.request(move,true);return;}
      }
      if(move<0&&(s&0x2800)===0x800&&cmd.pad.recent&0x20&&this.gauge>=0x1e00&&!this.beast)move=0xbe;
    }else if(s&0x1000){
      const c=cmd.cancel;
      if(c&&(c.flags&0x20000)&&!(s&0x2800)){move=0x90+c.move;cmd.cancel=null;}
    }else if(!locked&&!(s&0x200)){
      if(input.g){guard();move=0x39;}
      else if(s&0x400){
        if(dir!==0x2000&&s&8)move=({0x1000:0x1a,0x3000:0x1b,0x9000:0x1c})[dir]??6;
      }else{
        if(dir&0x1000)move=0x13;
        else{
          move=({0x6000:0xd,0x2000:2,0x4000:0xb,0x8000:3,0xc000:0xe})[dir]??1;
          if(dir&0x8000&&(other.vm.flags[1]|0)<0&&(other.vm.recovery||0)===0&&(other.vm.startup||0)<10){
            guard();move=other.vm.flags[4]&0x100?0x3a:0x39;
          }
          const g=cmd.generic;
          if(g&&((s&0x800)?g.flags&12:(s&0x10)?g.flags&2:g.flags&1)){
            move=0x90+g.move;cmd.generic=null;
          }else if(btn&0xc0||btn&0x20){
            const n=btn&0x80?0:btn&0x40?1:2;
            if(n===2&&!this.beast)move=this.gauge>=0x1e00?0xbe:0xbd;
            else{
              let base;
              if(dir&0x4000)base=vm.flags[2]&0x400000?0xc:dir&0x2000?4:dir&0x8000?5:3;
              else base=vm.flags[2]&0x400000?0xb:dir&0x2000?1:dir&0x8000?2:0;
              move=0x90+base+n*0x10;
            }
          }
        }
      }
    }
    if(move>=0){
      if(move>=0x90)vm.flags[2]&=0xefffbffc;
      this.request(move);
    }
    this.frame++;
  }
  step(input,other){this.readInput(input,other);this.decide(input,other);}
  advance(context={}){
    if(!this.vm)return [];
    this.prevRoot=[Math.trunc(this.x*300),Math.trunc(-this.y*300),Math.trunc(-(this.z||0)*300)];
    const vm=this.vm;
    if(vm.error)return [];
    vm.form=this.beast;vm.step({...context,fighter:this,commands:this.commands,
      blockstun:this.blockstun,blockDuration:this.blockDuration||1,hitStun:this.stun,knock:this.motion.knock,
      distance:context.opponent?Math.round(Math.abs(this.x-context.opponent.x)*300):0});
    composeYaw(this);
    headTurn(this,context.opponent);
    if(vm.error){console.warn(this.data.code,vm.error);return [];}
    this.state=label(vm.move);
    const clip=vm.clip,root=vm.root(),c=this.trig.cos(this.yawBase),s=this.trig.sin(this.yawBase);
    const wx=(root[0]*c-root[2]*s)/4096/4800,wz=-(root[0]*s+root[2]*c)/4096/4800;
    this.x+=wx-this.rootWorld[0];this.z+=wz-this.rootWorld[1];this.rootWorld=[wx,wz];
    this.rootY=-root[1]/4800;this.rootClip=clip;this.root=root;
    const landed=this.trig?this.motion.step(this,this.trig):false;
    if(landed)vm.flags[6]|=0x80000;
    for(const e of vm.events){
      if(e.form!=null)this.beast=e.form;
      if(e.resetGauge)this.gauge=0;
    }
    this.formFlags=vm.formFlags||0;

    if(this.stun>0)this.stun--;
    if(this.blockstun>0)this.blockstun--;
    return vm.events;
  }
  healthTick(){
    const vm=this.vm;if(this.ko||(vm.flags[3]&0x800000))return;
    if(this.gaugeQueue){
      this.gauge=Math.max(-1,Math.min(0x3bff,this.gauge+this.gaugeQueue));this.gaugeQueue=0;
    }
    if(!this.beast&&this.gauge>=0&&!(vm.flags[6]&0x8000))this.gauge=Math.min(0x3bff,this.gauge+1);
    if(this.beast&&!(vm.flags[1]&0x10008000)&&this.permanentDamage<this.maxHp-this.hp){
      const rate=Math.trunc(256/Math.max(1,this.data.param(4)))+1;
      this.healthRecovery+=rate;
      if(this.healthRecovery>=256){
        const taken=Math.max(this.permanentDamage,this.maxHp-this.hp-(this.healthRecovery>>8));
        this.hp=this.maxHp-taken;this.healthRecovery&=255;
      }
    }
    const dmg=this.queuedDamage;if(!dmg)return;
    let taken=this.maxHp-this.hp;
    if(dmg<0){
      taken=Math.min(this.maxHp,taken-dmg);
      this.permanentDamage=Math.min(this.maxHp,this.permanentDamage-Math.trunc(dmg*60/100));
      this.lastDamage=-dmg;
    }else{
      taken+=dmg;this.permanentDamage=Math.min(this.maxHp,this.permanentDamage+Math.trunc(dmg*60/100));
      this.lastDamage=dmg;
    }
    this.queuedDamage=0;
    if(taken>this.maxHp){this.ko=true;this.hp=0;vm.flags[2]|=0x200000;this.request(0x5b,true);}
    else this.hp=Math.max(1,this.maxHp-taken);
  }
  receive(damage,level,blocked,sound,knock={}){
    if(this.hp<=0)return;
    this.hitSound=sound;
    if(!blocked){
      this.queuedDamage+=damage;
      this.gaugeQueue+=(this.formFlags&0x10)?-damage*120:Math.trunc(damage/3)*60;
    }
    const stun=blocked?Math.max(0,Math.min(0x18,Math.max(0xa,Math.floor(level/2)+5))-2):Math.max(0x10,level+6);
    this.stun=stun;this.blockstun=blocked?stun:0;
    if(blocked)this.blockDuration=stun;
    this.motion.receiveKnock(knock.level??level,this.data.param(2+Number(this.beast)),knock.absoluteAngle??wrap12(this.yaw+0x800));
    const reaction=knock.reaction>=0?knock.reaction:0x40;
    this.request(this.hp===0?0x5b:blocked?0x39:reaction,true);
    this.reactionPending=true;
  }
}

function headTurn(f,other){
  if(!other)return;
  if(!(f.vm.flags[2]&0x10000)||f.hp<=0){f.headYaw=f.headPitch=0;return;}
  const t=f.trig,tw=(f.vm.pose?.[2]?.twist||0)>>1;
  let a=wrap12(f.opponentAngle+tw);a=Math.max(-0x31c,Math.min(0x31c,a));
  let d=a-wrap12(tw+f.headYaw);if(Math.abs(d)>=0x2e)d=d<0?-0x2d:0x2d;
  f.headYaw=(f.headYaw+d)<<16>>16;
  const h=f.headPosition,oh=other.headPosition;if(!h||!oh)return;
  const dx=(oh[0]-h[0])<<16>>16,dz=(oh[2]-h[2])<<16>>16;
  const r=t.sqrt0((Math.imul(dx,dx)+Math.imul(dz,dz))|0);
  const p=t.atan2(r,Math.max(-(1<<19),Math.min(1<<19,oh[1]-h[1])));
  const dir=f.vm.pose?.[2]?.dir||[0,0,0],q=t.atan2(dir[1],dir[2]);
  const target=Math.max(-0x271,Math.min(0x1c7,wrap12(p+q)));
  d=target-wrap12(q+f.headPitch);if(Math.abs(d)>=0x23)d=d<0?-0x22:0x22;
  f.headPitch=(f.headPitch+d)<<16>>16;
}
