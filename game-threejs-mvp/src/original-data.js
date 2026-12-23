import {throwDamage,forcedThrow} from './throws.js';
import {samplePose} from './pose.js';
// Readers for the formats documented in formats/act_ani.rs and converter/okt.rs.
const u16=(b,p)=>b.getUint16(p,true), i16=(b,p)=>b.getInt16(p,true), u32=(b,p)=>b.getUint32(p,true);
const SIZES=[2, 2, 2, 2, 4, 4, 2, 6, 4, 6, 6, 2, 4, 4, 4, 4, 4, 4, 2, 2, 4, 6, 2, 4, 6, 4, 4, 2, 2, 6, 4, 4, 4, 6, 4, 4, 2, 8, 4, 6, 4, 4, 2, 6, 2, 2, 2, 4];
export const moveIds={idle:1,forward:2,back:3,jump:0x13,punch:0x90,kick:0xa0,guard:0x39,hit:0x40,knockdown:0x6b,ko:0x5b,transform:0xbe};
export function parseTables(buffer){
  const b=new DataView(buffer), bytes=new Uint8Array(buffer), text=new TextDecoder();
  if(text.decode(bytes.slice(0,8))!=='BR2TABLE'||u32(b,8)!==1)throw Error('Invalid tables.okt');
  const tables=new Map();let p=16;
  for(let i=0;i<u32(b,12);i++){
    const n=bytes[p++],name=text.decode(bytes.slice(p,p+n));p+=n;
    const code=bytes[p],rec=u16(b,p+1),count=u32(b,p+3),origin=u32(b,p+7),len=u32(b,p+11);p+=15;
    const size=[1,1,2,2,4,rec][code];
    if(!size||len!==count*size||p+len>bytes.length)throw Error('Invalid table '+name);
    tables.set(name,{bytes:bytes.slice(p,p+len),count,size,origin});p=(p+len+3)&~3;
  }
  return tables;
}
export class FighterData {
  constructor(ani,own,common,code){
    this.ani=new DataView(ani);this.bytes=new Uint8Array(ani);
    this.own=new DataView(own);this.common=new DataView(common);this.code=code;
    this.entries=u32(this.ani,4);this.endEntries=u32(this.ani,12);
  }
  param(i){return i16(this.ani,0x24+2*i);}
  group(chr,index){
    const b=this.ani,g=u32(b,8),first=u32(b,g),n=Math.floor((first-g)/4);
    if(chr<0||chr>=n||index<0||index>=16)return 0;
    return i16(b,u32(b,g+4*chr)+2*index);
  }
  spheres(form,kind=2){
    const b=this.ani,p=u32(b,32),k=kind+Number(form),n=u16(b,p+2*k),off=u32(b,p+8+4*k);
    return Array.from({length:n},(_,i)=>({group:b.getUint8(off+4*i),node:b.getUint8(off+4*i+1),radius:i16(b,off+4*i+2)}));
  }
  map(form,mirror=false){
    const b=this.ani,p=u32(b,28),o=u32(b,p+4*(Number(form)*2+Number(mirror)));
    return new Uint8Array(b.buffer,o,20);
  }
  clip(id){
    for(const [prefix,b] of [['anim',this.own],['cmn',this.common]]){
      if(id<0||id>=u32(b,4))continue;
      const p=u32(b,8+4*id);
      if(p&&p+8<=b.byteLength){
        const keys=[],roots=[],durations=[],yaws=[],offsets=[];let t=0;
        for(let q=p+4;q+4<=b.byteLength&&keys.length<256;q+=4){
          const d=u16(b,q+2),pose=p+u16(b,q);
          offsets.push(pose);keys.push(t);durations.push(d);yaws.push(pose+8<=b.byteLength?i16(b,pose):0);
          roots.push(pose+8<=b.byteLength?[i16(b,pose+2),i16(b,pose+4),i16(b,pose+6)]:[0,0,0]);
          t+=d;if(!d)break;
        }
        return {source:b,offsets,name:prefix+'_'+String(id).padStart(3,'0'),keys,roots,durations,yaws,duration:t/60};
      }
    }
    return null;
  }
  entry(move){
    const p=this.entries+2*move;
    return p+2<=this.endEntries?u16(this.ani,p):0;
  }
}
export async function loadOriginal(){
  const read=async path=>{const r=await fetch('/assets/engine/'+path);if(!r.ok)throw Error(path+': '+r.status);return r.arrayBuffer();};
  const [y,a,yact,aact,cmn,okt,index]=await Promise.all(['YUG1P.ANI','ALI1P.ANI','YUG.ACT','ALI.ACT','CMN.ACT','tables.okt','index.json'].map(read));
  return {fighters:[new FighterData(y,yact,cmn,'YUG'),new FighterData(a,aact,cmn,'ALI')],
    tables:parseTables(okt),index:JSON.parse(new TextDecoder().decode(index))};
}

// A bounded interpreter for the move-script subset used by the current actions.
// Unsupported instructions stop the script and are reported to the caller.
export class MoveVM {
  constructor(data,form=false,character=0){
    this.data=data;this.form=form;this.character=character;this.flags=new Uint32Array(7);
    this.clip=null;this.elapsed=0;this.formFlags=0;this.motion={angle:0,speed:0,decay:0,vertical:0,gravity:0,sideAngle:0,sideSpeed:0};
    this.unsupported=new Set();this.res=0;
    this.start(1);
  }
  start(move){
    this.pc=this.data.entry(move);this.move=move;this.ret=-1;this.loop=this.pc;
    this.wait=0;this.flags[2]&=0xfffc7fd7;this.flags[3]&=0xa9dfffee;this.flags[6]&=~0x2000;
    this.spheres=[];this.attackState=-1;this.done=false;this.error='';this.events=[];
    this.motion.speed=0;this.motion.decay=0;
    this.mirror??=false;this.nextMove??=1;this.landingMove??=1;this.registers??={};this.hittable=0;
    this.startup??=0;this.active??=0;this.damage??=0;this.level??=0;
    this.knockback??=0;this.recovery??=0;this.hitSound??=-1;
    this.attackIndex??=0;
  }
  get key(){return this.clock?.key??-1;}
  get ended(){return !!this.clock&&this.clock.next===0&&this.clock.left<=0;}
  get live(){return this.attackState===0&&this.level>0&&this.spheres.length>0;}
  root(){return this.poseRoot||[0,0,0];}
  bakeRoot(f){
    if(f){f.yawBase=(((f.yawBase+(this.poseYaw||0)+0x800)&0xfff)-0x800);
      f.y+=f.rootY||0;f.rootY=0;f.rootWorld=[0,0];}
    this.poseRoot=[0,0,0];this.poseYaw=0;this.animYaw=0;
  }
  startClip(clip,f){
    this.bakeRoot(f);this.clip=clip;this.elapsed=0;
    if(!clip){this.clock=null;return;}
    const d=clip.durations;
    this.clock={key:1,left:(d[0]||0)*16,duration:(d[0]||0)*16,next:(d[1]||0)*16,total:(d[0]||0)*16};
  }
  advanceClip(){
    const c=this.clock;if(!c||!this.clip)return;
    if(c.left<=0&&c.next!==0){
      c.key++;c.duration=c.next;c.left+=c.next;
      c.next=(this.clip.durations[c.key]||0)*16;
    }
    samplePose(this);
    const k=Math.min(c.key,this.clip.keys.length-1);
    const a=this.clip.keys[Math.max(0,k-1)]||0,b=this.clip.keys[k]||a;
    const t=c.duration?Math.max(0,Math.min(1,1-c.left/c.duration)):1;
    this.elapsed=(a+(b-a)*t)/60;
    if(c.left>0)c.left=Math.max(0,c.left-16);
  }
  step(context={}){
    this.events=[];
    if(this.done)return;
    const b=this.data.ani,bytes=this.data.bytes;
    if(this.wait>0){this.wait--;this.timers(context);this.advanceClip();return;}
    for(let limit=0;limit<256;limit++){
      const p=this.pc;
      if(!p||p+2>b.byteLength){this.fail('Invalid PC '+p);break;}
      const op=bytes[p],sub=bytes[p+1];
      if(op>=SIZES.length){this.fail('Unknown opcode '+op.toString(16));break;}
      const size=op===0x23?(sub&15)===4?6:4:op===0x2e?([0,5,6,7,8,9].includes(sub)?4:sub>=1&&sub<=4?8:2):SIZES[op];
      if(p+size>b.byteLength){this.fail('Truncated instruction');break;}
      const next=p+size, signed=(sub<<24)>>24;
      let arg=size>=4?i16(b,p+2):0;
      this.pc=next;
      if(op===0){
        if(sub===7)break;
        if(sub===0){this.pc=p;break;}
        if(sub===2||sub>8){if(this.ret>=0){this.pc=this.ret;continue;}this.done=true;break;}
        if(sub>=3&&sub<=6){
          const take=[this.res===0,this.res!==0,this.res>=0,this.res<0][sub-3];
          if(take&&this.ret>=0){this.pc=this.ret;this.ret=-1;}
        }
      }else if(op===1){
        if(sub===0)this.pc=this.loop;else if(sub===1)this.loop=next;
      }else if(op===2){
        const touched=!!(this.flags[2]&0x28);
        const ready=signed>=0?this.key>=signed:signed===-1?this.ended:signed===-2?!!context.landed:signed===-3?!context.opponentAir:signed===-4?touched||this.ended:signed===-5?(context.fighter?.y??Infinity)<0xe7/300:signed===-6?!(this.timersRaw?.[2]||0)||this.ended:signed===-7?touched||this.recovery>0:false;
        if(!ready){this.pc=p;break;}
      }else if(op===3){this.wait=(sub===255?Math.max(0,context.blockstun||0):sub);break;
      }else if(op===4){
        const gate=sub>>6,c=sub&63;
        if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        const target=gate===3?context.opponentVM:this;
        let take=c===0||c===15||c>=27;
        if(c>=1&&c<=4)take=[this.res===0,this.res!==0,this.res>=0,this.res<0][c-1];
        if(c>=5&&c<=9)take=[true,this.res===0,this.res!==0,this.res>=0,this.res<0][c-5];
        if(c===10||c===11)take=c===10?!target?.form:!!target?.form;
        if(c===12)take=this.ended;
        if(c===13)take=gate===3?context.opponent?.hp<=0:!!context.ko;
        if(c===14)take=!!target?.form||(gate===3?context.opponent?.gauge>=0x1e00:!!context.full);
        if(c>=16&&c<=26)take=(gate===3?context.opponentCharacter:this.character)===c-16;
        if(take){if(c>=5&&c<=9)this.ret=next;this.pc=u16(b,p+2);}
      }else if(op===5){
        const gate=(sub>>4)&3;if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        if((sub&15)===0){
          if(arg===-1){this.animCycle??=0;arg=this.animCycle++%u32(this.data.own,4);}
          if(arg<0){this.fail('Invalid animation '+arg);break;}
          this.startClip(this.data.clip(arg),context.fighter);
          if(!this.clip){this.fail('Missing ACT '+arg);break;}
        }else if((sub&15)===1){
          const nextMove=arg===-1?this.nextMove:arg;
          const entry=this.data.entry(nextMove);
          if(!entry){this.fail('Invalid move '+nextMove);break;}
          const events=this.events;
          this.start(nextMove);this.events=events;
        }else if((sub&15)===2)this.nextMove=arg;
        else if((sub&15)===3)this.landingMove=arg;
        else if([4,6,7].includes(sub&15)){
          this.registers['s'+(sub&15)]=arg;
          if((sub&15)===6)this.attackIndex=arg;
          if((sub&15)===7&&context.commands?.chainMoves.length)
            context.commands.chainMoves[context.commands.chainMoves.length-1]=arg;
        }
        else if((sub&15)===5){
          this.startClip(context.otherData?.clip(arg),context.fighter);
          if(!this.clip){this.fail('Missing opponent ACT '+arg);break;}
        }
      }else if(op===6){
        if(sub===0xff)this.mirror=!this.mirror;
        else if(sub===0xfe)this.mirror=false;
        else if(sub===0xfd)this.mirror=!!context.opponentMirror;
        else if(sub===0||sub===1)this.flipNext=!!sub;
        else if(sub===0xfc&&this.flipNext){this.mirror=!this.mirror;this.flipNext=false;}
      }else if(op===7){
        const gate=(sub>>4)&3;if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        const f=context.fighter,o=context.opponent,k=sub&15,v=i16(b,p+4),trig=f?.trig;
        if(!f){this.note(op,sub,p);continue;}
        const hip=f.hipPosition||[f.x*300,-f.y*300,-(f.z||0)*300];
        const s16=v=>(v<<16)>>16,put=(x,z)=>{f.x=x/300;f.z=-z/300;};
        const x=f.x*300,z=-(f.z||0)*300;
        if(k===0)put(s16(arg),s16(v));
        else if(k===1)put(s16(x+((arg*trig.cos(f.yawBase)-v*trig.sin(f.yawBase))>>16)),
          s16(z+((arg*trig.sin(f.yawBase)+v*trig.cos(f.yawBase))>>16)));
        else if(k===2&&o){put(o.x*300+arg,-(o.z||0)*300+v);f.y=o.y;}
        else if(k===3){f.pelvisLock=[...hip];put(hip[0],hip[2]);f.y=-(hip[1]-v)/300;}
        else if(k===4){if(arg < -f.y*300)f.y=-arg/300;}
        else if(k===5)f.y=-arg/300;
        else if(k===6){
          const e=this.flags[6],hx=context.ring?.hx||0,hz=context.ring?.hz||0;
          if(e&1)f.x=(hx-arg)/300;else if(e&2)f.x=(arg-hx)/300;
          else if(e&4)f.z=-(hz-arg)/300;else if(e&8)f.z=-(arg-hz)/300;
        }else if(k===7)put(hip[0],hip[2]);
        else if(k===8){
          const a=arg+f.yaw;put(x+Math.trunc(v*trig.cos(a)/4096),z+Math.trunc(v*trig.sin(a)/4096));
        }else this.note(op,sub,p);
      }else if(op===8||op===9){
        const gate=(sub>>4)&3;if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        const k=sub&15,m=this.motion;
        if(op===8){
          const f=context.fighter,o=context.opponent,wrap=a=>((Math.trunc(a)+0x800)&0xfff)-0x800;
          if(!f){this.note(op,sub,p);continue;}
          if(k===0)f.yawBase=wrap(arg);
          else if(k===1)f.yawBase=wrap(f.yawBase+arg);
          else if(k===2&&o)f.yawBase=wrap(o.yaw+arg);
          else if(k===3)f.turn=wrap(f.opponentAngle+arg);
          else if(k===4)f.turn=wrap((f.motion.knockAngle||0)-(f.yaw-0x800)+arg);
          else if(k===5)f.turn=wrap((f.centreAngle||0)+arg);
          else if(k===6){
            let a=0;const v=this.flags[6];
            for(const [bit,angle] of [[16,-0x400],[32,0x400],[64,0],[128,-0x800],[1,-0x400],[2,0x400],[4,0],[8,-0x800]])if(v&bit)a=angle;
            f.turn=wrap(a-(f.yaw-f.turn)+arg);
          }else if(k===7){if(!(this.flags[2]&0x100000))f.turn=wrap(f.turn+Math.max(-arg,Math.min(arg,f.opponentAngle)));}
          else if(k===9){
            if(f.hipPosition){f.x=f.hipPosition[0]/300;f.z=-f.hipPosition[2]/300;}
            f.turn=wrap((f.motion.knockAngle||0)-(f.yaw-0x800)+arg);
          }else if(k===10)f.turn=wrap(f.turn+arg);
          else this.note(op,sub,p);
        }
        else{
          const v=i16(b,p+4);
          if(k===0){m.angle=arg;m.speed=v;}
          else if(k===1){m.sideAngle=arg;m.sideSpeed=v;}
          else if(k===2){m.vertical=arg;m.gravity=v;}
          else if(k===3)m.decay=arg;
          else if(k===4){m.sideAngle=0;m.sideSpeed=v?Math.trunc((Math.min(arg,context.distance||0)<<7)/v):0;}
          else if(k===5){m.sideAngle=((context.fighter?.centreAngle||0)+arg);m.sideSpeed=v;}
          else if(k===6)m.sideAngle=arg;
          else if(k===7)m.gravity=arg;
          else if(k===8)m.sideSpeed+=arg;
          else if(k===9)m.sideSpeed=Math.max(-0x500,Math.min(0x1000,m.sideSpeed+arg));
          else if(k===10)m.sideSpeed=(m.sideSpeed*arg)>>7;
          else this.note(op,sub,p);
        }
      }else if(op===10){
        const gate=sub&0xc0;if((gate===0x40&&this.form)||(gate===0x80&&!this.form))continue;
        const s=sub&63,w=s<25?[1,3,2,4,5][s%5]:s<30?6:0,k=s<25?Math.floor(s/5):s<30?s-25:s-30;
        const target=gate===0xc0?context.opponentVM:this;
        if(!target){this.fail('0x0A opponent flags unavailable');break;}
        const v=u32(b,p+2),old=target.flags[w];
        if(k===0)target.flags[w]=v;else if(k===1)target.flags[w]=old&v;
        else if(k===2)target.flags[w]=old|v;else if(k===3)target.flags[w]=old^v;else this.res=(old&v)|0;
      }else if(op===0x10){
        const gate=(sub>>4)&3;if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        this.spheres=[];const st=bytes[p+2]<<24>>24,act=bytes[p+3]<<24>>24;
        this.startup=st;this.active=act;this.bc=(sub&15)?-1:0;this.recovery=this.bc;this.attackState=st===0?0:-1;
      }else if(op===0x0d){
        const gate=(sub>>4)&3;if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        const map=this.data.map(this.form,this.mirror),node=map[bytes[p+2]]??bytes[p+2];
        if(this.spheres.length<8)this.spheres.push({node:node+1,radius:bytes[p+3]});
      }else if(op===0x0e){
        const gate=(sub>>4)&3;if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        const lo=bytes[p+2],hi=bytes[p+3];
        if((sub&15)===0){this.damage=lo;this.level=hi;}
        else if((sub&15)===1||(sub&15)===2){this.damage=(this.damage+lo)&255;this.level=(this.level+hi)&255;}
        else if((sub&15)===3){
          const g=context.gauge||0,v=(this.flags[6]&0x100)?g*2+0x12bfb:g*3+0x1a3f9;
          this.damage=Math.floor(v*lo/0x25800)&255;this.level=hi;
        }
      }else if(op===0x0f){
        this.knockback=bytes[p+2];this.knockbackAngle=(i16(b,p+2)>>4)*(this.mirror?-1:1);
      }else if(op===0x12){
        this.formFlags=sub;this.form=!!(sub&1);this.events.push({form:this.form});
      }else if(op===0x13)this.hittable=signed;
      else if(op===0x14){
        if(sub<=4&&(sub!==0||!(this.timersRaw?.[0]<0))){
          this.timersRaw??=new Int32Array(5);this.timersRaw[sub]=arg*16;
        }
      }
      else if(op===0x0c){
        const c=this.clock;
        if(!c){this.note(op,sub,p);continue;}
        const blend=n=>{const v=n<2?16:n*16;c.duration=v;c.left=v;};
        if(sub===0){c.total+=(arg<2?16:arg*16)-c.left;blend(arg);}
        else if(sub===1&&arg>=0&&arg+1<this.clip.durations.length){
          c.key=arg+1;c.duration=c.next;
          if(c.next){c.left+=c.next;c.next=this.clip.durations[c.key]*16;}else c.left=0;
        }else if(sub===2)blend(context.blockDuration||1);
        else if(sub===3){c.next+=arg*16;c.total+=arg*16;}
        else if(sub===4)blend(Math.min(15,Math.trunc((context.knock||0)/512)+arg));
        else if(sub===5)c.next+=(context.hitStun||0)*16;
        else if(sub===6)c.next+=(context.blockDuration||1)*16;
        else if(sub===7){c.left+=arg*16;c.duration+=arg*16;c.total+=arg*16;}
      }
      else if(op===0x1b){this.events.push({shake:sub===0?Math.trunc((context.fighter?.data.param(2)||0)/16):sub===1?context.fighter?.data.param(2):0});}
      else if(op===0x1c){
        const f=context.fighter;
        if(f){this.bakeRoot(f);f.root=[0,0,0];}
      }
      else if(op>=0x16&&op<=0x18){this.note(op,sub,p);}
      else if(op===0x19){throwDamage(context.fighter,context.opponent,sub,arg);}
      else if(op===0x20){if(context.commands)forcedThrow(context.commands,arg);}
      else if(op===0x1f){
        const f=context.fighter,k=sub&15,t=sub&0x40?context.opponent:f,sg=v=>(v<<16)>>16;
        if(!f||((sub>>4&3)===1&&t?.beast)||((sub>>4&3)===2&&!t?.beast))continue;
        const m=f.motion;
        if(k===0)m.knock=sg((m.knock*arg)>>7);
        else if(k===1)m.knockAngle=sg(f.yaw+arg);
        else if(k===2)m.knockAngle=sg(f.yaw+(f.centreAngle||0)+arg);
        else if(k===3){m.drag=arg;m.knock=sg(m.knock+Math.abs(this.motion.sideSpeed));this.motion.sideSpeed=0;}
        else if(k===4)m.drag=arg;
        else if(k===5)m.knock=sg(((f.centreDistance||0)*arg)>>7);
        else if(k===6&&arg!==0)m.knock=sg(Math.trunc(((f.centreDistance||0)*128)/arg));
      }
      else if(op===0x24){
        const target=sub&0x40?context.opponent:context.fighter,gate=(sub>>4)&3;
        if((gate===1&&target?.beast)||(gate===2&&!target?.beast))continue;
        this.res=0;
        if(target&&target.hipY>=-0x280&&(target.vm.flags[2]&0x1000000)){
          if((sub&15)===1)this.res=1;
          else if((sub&15)===0)this.res=Number(!!context.ring?.wallState?.hp.some((v,i)=>v!==0&&(target.vm.flags[6]&(1<<i))));
        }
      }
      else if(op===0x29){
        const random=context.random;
        if(!random){this.fail('Missing math.random_bytes');break;}
        if(random()<sub)continue;
        this.pc=u16(b,p+2);
      }
      else if(op===0x2a){this.done=true;break;}
      else if(op===0x2d){
        this.formFlags=0;this.form=false;this.flags[6]&=~0x8000;
        if(context.commands){context.commands.generic=null;context.commands.attack=null;
          context.commands.chainMoves=[];context.commands.chainWait=[];context.commands.chainPos=0;context.commands.chainSel=-1;
          for(const slot of [...context.commands.slots,...context.commands.chainSlots])slot.fill(0);}
        this.events.push({form:false,resetGauge:true});
      }
      else if(op===0x2f){
        const k=sub&15;
        if(k===0)this.counter=arg&255;
        else if(k===1)this.counter=((this.counter||0)+arg)&255;
        else if(k===2)this.res=(this.counter||0)-arg;
      }
      else if(op===0x26||op===0x27){
        const gate=(sub>>4)&3;if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        if((sub&15)===0)this.events.push({id:arg,delay:op===0x27?i16(b,p+4):0});
        else if(op===0x26&&(sub&15)===1&&context.hitSound>=0)this.events.push({id:context.hitSound,delay:0});
        else if(op===0x26&&(sub&15)===2)this.events.push({opponentHitSound:arg});
        else if(op===0x26&&(sub&15)===3)this.voice2=arg;
        else if(op===0x26&&(sub&15)===4&&this.voice2!=null)
          this.events.push({id:this.voice2,delay:arg});
        else if(op===0x26&&[5,8].includes(sub&15)){
          if(!context.random){this.fail('Missing math.random_bytes');break;}
          const base=this.form?0x57:this.character===0?0xc8:0xc8;
          const id=base+context.random()%3;
          this.events.push({id,delay:0});
          if((sub&15)===8)this.events.push({id,delay:4});
        }
        else if(op===0x26&&(sub&15)===7)this.events.push({id:arg===0?0x80:0x81,delay:0});
        else if(op===0x26&&(sub&15)===9)this.events.push({id:arg===0?0x48:0x49,delay:0});
        else if(op===0x27&&(sub&15)===1){
          let id=arg;
          if(this.form&&[0,253,254,255].includes(id))id=0xc4;
          else if(this.form&&id>=1&&id<=10)id=0xc3;
          else if(id>=253&&id<=255)id=(this.character===0?0xd3:0xcf)+(255-id);
          this.events.push({id,delay:i16(b,p+4)});
        }
      }else if(op===0x21){
        const gate=(sub>>4)&3;
        if((gate===1&&this.form)||(gate===2&&!this.form)||(sub&0x80))continue;
        const mask=u16(b,p+2),mode=sub&15,c=sub&0x40?context.opponentPad:context;
        const commands=sub&0x40?context.opponent?.commands:context.commands;
        if(mode>=1&&mode<=5)this.res=(c?.[['held','pressed','recent','long','dbl'][mode-1]]||0)&mask;
        else if(mode===6&&commands){
          commands.chainMoves=[];commands.chainWait=[];commands.chainPos=0;commands.chainSel=-1;
          for(const slot of commands.chainSlots)slot.fill(0);
        }else if(mode===7&&commands){
          commands.generic=null;for(const slot of commands.slots)slot.fill(0);
        }else if(mode===8&&commands)commands.attack=null;
      }else if(op===0x22){
        const gate=(sub>>4)&3;if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        const c=sub&0x40?context.opponentState:context.fighter;
        const target=(sub&0x40)?context.opponent:context.fighter;
        const value=[-(target?.y||0)*300,target?.vm.motion.vertical||0,target?.vm.move??this.move,
          target?.vm.clip?.name?Number(target.vm.clip.name.split('_')[1]):0,context.round||0,context.stage||0,
          target?.vm.motion.sideSpeed||0,Number(target?.vm.mirror??this.mirror),(target?.vm.timersRaw?.[2])||0][sub&15];
        if(value!=null)this.res=(sub&15)===7?value:Math.trunc(value)-arg;
      }else if(op===0x2c){
        const t=sub&0x40?context.opponentVM:this;if(!t)continue;
        const atk=(t.flags[1]|0)<0;
        const v=[atk&&t.startup!==0,atk&&t.startup===0&&t.active!==0,
          atk&&t.bc>0,!(t.flags[1]&0x800)&&!!(t.flags[1]&0x08030000)][sub&15];
        if(v!=null)this.res=Number(v);
      }else if([0x0b,0x15,0x1a].includes(op)){
        // Rust dispatch treats these as no-ops.
      }else if(op===0x11||op===0x28){
        const f=context.fighter;
        const angle=((Math.trunc((f?.opponentAngle||0)+(this.poseYaw||0)+0x800)&0xfff)-0x800),limit=sub===0?(this.flags[2]&0x40?arg:0x400):arg;
        const arm=sub!==0||(op===0x11?Math.abs(angle)<limit:Math.abs(angle)>limit);
        if(arm){
          this.registers.turnFrames=sub? signed : Math.trunc((((limit*(0xb40b40b5|0))/4294967296)+limit)/128)-(limit>>31);
          this.registers.turnLimit=limit;
          if(op===0x28)this.flags[2]|=0x8000000;else this.flags[2]&=~0x8000000;
          if(this.registers.turnFrames)this.flags[2]|=0x20000;else this.flags[2]&=~0x20000;
        }
      }else if(op===0x23){
        this.trail??=[-1,-1,-1,-1];const k=sub&15;
        if(k<4)this.trail[k]=bytes[p+2]<<24>>24;
        else if(k===4)this.trail=Array.from(bytes.slice(p+2,p+6),v=>v<<24>>24);
      }else if(op===0x1d){
        const gate=(sub>>4)&3;
        if((gate===1&&this.form)||(gate===2&&!this.form))continue;
        this.nodeScale??=new Map();
        const n=arg&65535,v=i16(b,p+4)/128,k=sub&15;
        this.nodeScale.set(n,k===0?[v,v,v]:k===1?[v,1,v]:k===2?[v,1,1]:k===3?[1,v,1]:k===4?[1,1,v]:[1,1,1]);
      }else if(op===0x1e){
        const h=this.handHide??=[0,0,1,1],v=u16(b,p+2);
        let k=({11:0,14:1,15:2,16:3})[sub];
        if(this.mirror&&k!=null)k=[1,0,3,2][k];
        if(sub===0x80)h.fill(v);else if(k!=null)h[k]=v;
      }else if(op===0x25){
        if((sub&15)===2){
          const idx=bytes[p+2]-19;
          this.swing??=new Map();
          if(idx>=0){
            const sw=this.swing.get(idx)||{ang:0};
            sw.rise=bytes[p+3]<<24>>24;sw.hold=bytes[p+4];sw.fall=bytes[p+5]<<24>>24;
            sw.target=(Math.trunc(i16(b,p+6)*4096/360)<<16)>>16;
            this.swing.set(idx,sw);
          }
        }
      }else if([0x2b,0x2e].includes(op)){
        this.note(op,sub,p);
      }else{this.note(op,sub,p);this.fail('Unsupported opcode 0x'+op.toString(16).padStart(2,'0')+'.'+sub.toString(16).padStart(2,'0')+' @'+p.toString(16));break;}
    }
    this.timers(context);this.advanceClip();
  }
  timers(context={}){
    if(this.swing)for(const sw of this.swing.values()){
      if(sw.rise>0){sw.ang=(sw.ang+Math.trunc((sw.target-sw.ang)/sw.rise))<<16>>16;sw.rise--;}
      else if(sw.hold>0)sw.hold--;
      else if(sw.fall>0){sw.ang=(sw.ang-Math.trunc(sw.ang/sw.fall))<<16>>16;sw.fall--;}
    }
    this.flags[6]&=~0x800;
    if(this.startup>0&&--this.startup===0){this.attackState=0;this.flags[6]|=0x800;}
    if(this.active>0&&--this.active===0)this.attackState=-1;
    if(this.active===0&&this.startup===0&&this.recovery>=0)this.recovery+=16;
    if(this.timersRaw?.[2]>0){
      this.timersRaw[2]=Math.max(0,this.timersRaw[2]-16-((context.pressed&0xf0e8)?32:0));
      if(context.commands){
        context.commands.generic=null;context.commands.attack=null;
        for(const slot of context.commands.slots)slot.fill(0);
      }
    }
  }
  fail(message){this.error=message;this.done=true;this.attackState=-1;}
  note(op,sub,pc){
    this.unsupported.add('0x'+op.toString(16).padStart(2,'0')+'.'+sub.toString(16).padStart(2,'0')+' @'+pc.toString(16));
  }
}
