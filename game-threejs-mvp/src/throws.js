// fight/throw.rs and move_script/throw_damage.rs
const signed16 = x => (x << 16) >> 16;
export function throwTest(a,b) {
  const c=a.commands.attack, af=a.vm.flags, bf=b.vm.flags;
  if (!c || c.move<0 || !c.flags || a.recoveryLock>0) return 0;
  const p=a.commands.pad;
  if (!(p.pressed&8) && (p.held&8)) return 0;
  if ((bf[1]&0x10008000) && !(bf[2]&0x40000) && !(bf[4]&0x8000)) return 0;
  if ((af[1]&0x1040000) || (af[2]&0x40)) return 0;
  if (c.flags&0x100) {
    if (!(a.hipY < -0x17f && b.hipY < -0x17f)) return 0;
    if (Math.abs(a.heightDifference)>c.param) return 0;
    if (!(af[2]&0x80) || !(af[1]&0x1000) || (af[1]&0x4000)) return 0;
  }
  if ((c.flags&0x80) && (af[1]&0x1800)) return 0;
  if (((af[1]&0xa0000000)>>>0)===0xa0000000 || !(af[2]&0x4000)) return 0;
  if (b.vm.timersRaw?.[1] || (bf[3]&0x40000000)) return -1;
  const air=!!(bf[2]&0x400000), jump=air&&((bf[1]&0x80080000)>>>0)===0x80080000;
  if ((!air||jump) && (bf[1]|0)<0 && !(bf[4]&0x8000) && (b.vm.bc||0)<=0) return -1;
  if (a.opponentDistance>c.param || (((a.opponentAngle&65535)+0xaa)&65535)>=0x155) return -1;
  if (!((c.flags&0x1000)&&!air || (c.flags&0x2000)&&air)) return -1;
  const down=!!(bf[2]&0x40000);
  if (c.flags&0x200) {if(down)return -1;if(bf[1]&1)return 1;}
  if (c.flags&0x400) {if(down)return -1;if(bf[1]&0x30)return 1;}
  if ((c.flags&0x800)&&down)return 1;
  return -1;
}
function flip(f) {
  if(f.vm.flipNext){f.vm.flipNext=false;f.vm.mirror=!f.vm.mirror;}
}
function grab(a,b) {
  a.commands.attack.flags=0;
  a.vm.flags[6]|=0x400000;b.vm.flags[6]|=0x800000;
  b.thrownMove=a.commands.attack.move;
}
function miss(f) {
  if(f.commands.attack?.flags&0x4000) f.vm.flags[6]|=0x600000;
}
export function resolveThrows(fs) {
  const [x,y]=fs;
  if(x.vm.flags[3]&0x10000)return;
  if((x.vm.flags[1]|y.vm.flags[1])&0x40100000) {
    for(let k=0;k<2;k++){
      const a=fs[k],b=fs[1-k],p=b.commands.pad;
      if((a.vm.flags[1]&0x40000000)&&(b.vm.flags[1]&0x100000)&&
        b.vm.timersRaw?.[4]>0&&(p.recent&0xc0)===0xc0&&(p.pressed&0xc0)){
        a.vm.flags[6]|=0x4000000;b.vm.flags[6]|=0x4000000;return;
      }
    }
    return;
  }
  for(let k=0;k<2;k++){
    const a=fs[k],b=fs[1-k];
    if(a.commands.attack?.flags&0x8000){
      grab(a,b);b.vm.flags[3]|=0x10000000;flip(x);flip(y);return;
    }
  }
  if((x.vm.flags[2]|y.vm.flags[2])&0x6000000)return;
  const r=[throwTest(x,y),throwTest(y,x)];
  if(!r[0]&&!r[1])return;
  if(r[0]===r[1]){
    miss(x);miss(y);
    if(x.commands.attack)x.commands.attack.flags=0;
    if(y.commands.attack)y.commands.attack.flags=0;
    return;
  }
  for(let k=0;k<2;k++){
    const a=fs[k],b=fs[1-k];
    if(r[k]===-1){
      miss(a);if(x.commands.attack)x.commands.attack.flags=0;
      if(k===1&&y.commands.attack)y.commands.attack.flags=0;
    }else if(r[k]===1){grab(a,b);flip(x);flip(y);}
  }
}
export function resetCommands(c,chain=false) {
  c.generic=null;for(const slot of c.slots)slot.fill(0);
  if(chain){c.chainMoves=[];c.chainWait=[];c.chainPos=0;c.chainSel=-1;
    for(const slot of c.chainSlots)slot.fill(0);}
}
export function throwDecision(f,other) {
  const vm=f.vm,flags=vm.flags[6],c=f.commands;
  if(flags&0x400000){
    vm.flags[6]&=~0x400000;
    const m=c.attack?.move??-1;
    c.attack=null;resetCommands(c,true);return m+0x90;
  }
  if(flags&0x800000){
    vm.flags[6]&=~0x800000;vm.timersRaw??=new Int32Array(5);vm.timersRaw[4]=0;
    if(flags&0x8000){f.beast=false;vm.form=false;vm.formFlags=0;}
    resetCommands(c,true);
    const n=Math.max(0,(f.thrownMove??0xd0)-0xd0);
    return 0x90+f.data.group(other.id,n);
  }
  if(flags&0x4000000){
    const s=vm.flags[1];
    if(s&0x40000000 || s&0x100000){
      vm.flags[6]&=~0x4000000;f.recoveryLock=38*16;
      resetCommands(c);c.attack=null;return s&0x40000000?0x7f:0x7e;
    }
  }
  return null;
}
export function throwDamage(f,o,sub,arg) {
  if(!f||!o)return;
  f.queuedDamage??=0;f.lastDamage??=0;f.damageRemainder??=0;
  f.redHealth??=0;f.recoveryTimer??=0;f.gaugeQueue??=0;
  const wrap=signed16;
  if(sub===0||sub===1){
    if(sub===0)f.recoveryTimer=wrap(f.recoveryTimer+0x20);
    const taken=f.maxHp-f.hp;
    if(taken+f.queuedDamage<=f.maxHp){
      if(f.queuedDamage!==0)f.lastDamage=f.queuedDamage;
      const d=Math.trunc(f.lastDamage*(sub===0?3:1)/10);
      if(f.redHealth>=0)f.redHealth=wrap(f.redHealth+d*16);
      f.queuedDamage=wrap(f.queuedDamage+d);
      if(f.maxHp<wrap(taken+f.queuedDamage))f.queuedDamage=wrap(f.maxHp-taken);
    }
  }else if(sub===2){
    let d=Math.trunc(o.vm.damage*arg*o.data.param(o.beast?9:8)/128);
    d=Math.trunc(d*f.data.param(f.beast?11:10)/128)+f.damageRemainder;
    f.damageRemainder=d&127;d>>=7;
    if(f.redHealth>=0)f.redHealth=wrap(d*16);
    f.recoveryTimer=0;f.queuedDamage=wrap(f.queuedDamage+d);
    if(!o.beast&&!(f.vm.flags[6]&0x8000))o.gaugeQueue=wrap((o.gaugeQueue||0)+Math.trunc(d/2)*60);
    f.gaugeQueue=wrap(f.gaugeQueue+(f.beast?-d*120:Math.trunc(d/3)*60));
  }else if(sub===3){
    if(f.redHealth>=0)f.redHealth=wrap(arg*16);
    f.recoveryTimer=0;f.queuedDamage=wrap(f.queuedDamage+arg);
  }
  if((f.formFlags&1)&&((f.decidesKO)||f.gauge<0)){
    f.gauge=0;f.gaugeQueue=0;f.beast=false;f.vm.form=false;f.vm.formFlags=0;
    f.redHealth=f.hp;resetCommands(f.commands,true);f.commands.attack=null;
    f.vm.events.push({form:false,resetGauge:true});
  }
}
export function forcedThrow(c,arg){
  c.attack={flags:0x8000,move:signed16(arg+0xd0),priority:0xfff,life:0};
}
