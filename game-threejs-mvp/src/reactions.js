// Normal hit reaction selection from hit.rs::reaction and move_decision/reaction.rs.
export function reactionFlags(attack,def58,def5c,counter){
  const air=()=>{
    if(attack&0x80000)return def58&0x80?0x804400:0x800c00;
    if(attack&0x4000000)return 0x840400;
    if(attack&0x1000000)return 0x810400;
    if(attack&0x200000)return 0x802400;
    return 0x804400;
  };
  if(def58&0x800)return air();
  if(def58&0x8030000)return 0x2000400;
  if(def5c&0x40000)return air();
  if(def58&0x100){
    if(attack&0x80000)return 0x800c00;
    if(attack&0x400000)return 0x804400;
    if(attack&0x200000)return 0x802400;
    if(attack&0x1000000)return 0x810400;
    if(attack&0x4000000)return 0x840400;
    if(attack&0x100000)return 0x804400;
    return 0;
  }
  const soft=!!(attack&0x10000);
  if(attack&0x80000)return soft&&!counter?0:counter?0xc00:0x804400;
  if(attack&0x400000)return soft&&!counter?0:counter?(soft?0x4400:0x804400):0x4400;
  if(attack&0x200000)return soft&&!counter?0:counter&&!soft?0x802400:0x2400;
  if(attack&0x1000000)return soft&&!counter?0:counter&&!soft?0x810400:0x10400;
  if(attack&0x4000000)return soft&&!counter?0:counter&&!soft?0x840400:0x40400;
  if(attack&0x100000)return soft&&!counter?0:0x1400;
  if(attack&0x800000)return soft&&!counter?0:0x8400;
  if(attack&0x1000)return def58&0x30000&&!(def5c&0x80)?0x2000400:0;
  return 0;
}

export function hitMove(attack,def58,def5c,counter,back=false,long=0){
  const direction=back?2:1;
  let s=direction|(counter?0x8000000:0);
  s|=attack&0x40?0x100000:attack&0x100?0x400000:attack&0x80?0x200000:0;
  s|=reactionFlags(attack,def58,def5c,counter);
  let move=-1;
  if(direction===2&&!(long&0x400))return 0x45;
  if(attack&0x30){
    if(s&0x100000)move=0x44;else if(s&0x600000)move=0x43;
  }else if(s&0x100000)move=0x42;
  else if(s&0x200000)move=0x41;
  else if(s&0x400000)move=0x40;
  if(s&0x800){
    const k=s&12;
    if(k===4)move=def5c&0x100000?0x58:0x59;
    if(k===8)move=def5c&0x100000?0x59:0x58;
  }
  if(s&0x1000)move=direction===2?0x53:0x4f;
  if(s&0x2000){
    if(s&0x800000)move=direction===2?0x51:0x50;
    else if(direction===1)move=0x88;else move=0x89;
  }
  if(s&0x4000)move=s&0x800000?0x5b:direction===2?0x82:0x80;
  if(s&0x8000){
    if((s&12)===4)move=0x5f;
    if((s&12)===8)move=0x5e;
    if(def5c&0x100000)move=0x53;
  }
  if(s&0x10000){
    if(s&0x800000){
      if((s&12)===4)move=0x55;
      if((s&12)===8)move=0x56;
      if(direction===1)move=0x60;
    }else move=direction===2?0x8d:0x8c;
  }
  if(s&0x40000)move=s&0x800000?(direction===2?0x57:0x54):direction===2?0x83:0x81;
  return move;
}
