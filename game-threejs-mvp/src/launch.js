// fight/hit.rs::launch_kind and launch
const s16=v=>(v<<16)>>16;
export function launchKind(s) {
  if((s&0x800)||((s&0x804000)===0x804000))return 0;
  if((s&0x810000)===0x810000)return 1;
  if((s&0x802000)===0x802000)return 2;
  if((s&0x840000)===0x840000)return 3;
  return null;
}
export function launch(att,def,kind,trig) {
  const m=def.vm.motion, mass=def.data.param(2+Number(def.beast));
  const scale=v=>s16(Math.trunc(v*4800/(mass+0xfa0)));
  const div=(v,n)=>Math.trunc(v/n);
  const db=att.vm.knockback||0, count=att.comboCount||0;
  m.gravity=0xa0;def.motion.knock=0;def.motion.drag=0x78;
  if(kind===0){
    const a=div((div(db*96,8)+0x200)*(0x41-count),64);
    let vy=div(trig.cos(a)*13*256,4096);
    const vx=div(-trig.sin(a)*5*256,4096);
    if(att.beast&&(att.vm.flags[4]&0x480000))vy=div(vy*320,256);
    m.vertical=scale(vy);m.sideSpeed=scale(vx);
  }else if(kind===1){
    const a=div((db*8+0x400)*(0x41-count),64);
    m.sideSpeed=0;m.vertical=scale(div(trig.cos(a),2));
  }else if(kind===2){
    const a=div(db*16,4)+0x300;
    let vx=-trig.sin(a)*2;if(att.beast)vx-=0x2000;
    m.vertical=scale(s16(trig.cos(a)));m.sideSpeed=scale(vx);
  }else{
    const a=div(db*16,4);
    m.vertical=scale(trig.cos(a));m.sideSpeed=scale(-trig.sin(a));
  }

}
