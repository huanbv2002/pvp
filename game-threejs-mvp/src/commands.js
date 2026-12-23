// Port of fight/input.rs. Pad bits and sequence windows come from the ANI.
export function logicalPad(input, facing, autoGuard=true) {
  const dx=Number(!!input.right)-Number(!!input.left);
  const dir=dx===0?0:dx===facing?0x2000:0x8400;
  return dir|(input.jump?0x1000:0)|(input.p?0x80:0)|(input.k?0x40:0)|
    (input.beast?0x20:0)|(autoGuard?0x800:0)|(input.g?0xc00:0);
}
export class PadHistory {
  constructor(){this.reset();}
  reset(){
    this.held=this.pressed=this.recent=this.long=this.dbl=0;
    this.since=100;this.age=new Int32Array(16).fill(100);this.hold=new Int32Array(16);
  }
  tick(pad){
    this.pressed=pad&~this.held;this.held=pad;
    let dbl=0,recent=0,long=0;
    for(let b=0;b<16;b++){
      const bit=1<<b;
      if(this.pressed&bit){
        if(this.since>=this.age[b]&&this.age[b]<12)dbl|=bit;
        this.age[b]=0;this.hold[b]=0;
      }else{
        if(pad&bit){this.hold[b]++;if(this.hold[b]<17&&(this.dbl&bit))dbl|=bit;}
        else this.hold[b]=0;
        this.age[b]++;
      }
      if(this.age[b]<5)recent|=bit;
      if(this.hold[b]>=3)long|=bit;
    }
    this.since=this.pressed?0:this.since+1;
    this.recent=recent;this.long=long;this.dbl=dbl;
  }
  sources(){
    const p=this.pressed&0xe8;
    return [0,this.held,this.pressed,this.recent,this.long,this.dbl,
      (this.held&0xf000)|(this.pressed&0xe8),p===0xc0||p===0x88?this.recent:null];
  }
}
export class Commands {
  constructor(data){this.data=data;this.pad=new PadHistory();this.reset();}
  reset(){
    this.pad.reset();this.slots=Array.from({length:32},()=>[0,0,0,0]);
    this.chainSlots=Array.from({length:36},()=>[0,0,0,0,0]);
    this.chainMoves=[];this.chainWait=[];this.chainPos=0;this.chainSel=-1;
    this.generic=null;this.attack=null;this.cancel=null;this.noChains=false;
  }
  tick(pad,f,other){
    this.pad.tick(pad);
    for(const key of ['generic','attack','cancel']){
      const c=this[key];if(c&&c.life!==0&&!(key==='attack'&&(c.flags&0x8000))&&--c.life===0)this[key]=null;
    }
    const flags=f.vm.flags[1],attack=(flags|0)<0;
    if(!attack&&this.chainPos!==this.chainMoves.length){this.chainPos=0;this.chainMoves=[];this.chainWait=[];this.chainSel=-1;}
    if((this.pad.pressed&0x88)===8){
      for(const s of this.chainSlots)s[0]=0;
      this.noChains=true;
    }else if(!attack)this.noChains=false;
    if(!this.noChains)this.chains(f);
    if(flags&0x8000)return;
    const b=this.data.ani,base=b.getUint32(12,true),sources=this.pad.sources();
    for(let i=0;i<32;i++){
      const p=base+i*16,fl=b.getUint32(p,true);if(!fl)break;
      const r={flags:fl,move:b.getInt16(p+4,true),life:b.getInt16(p+6,true),
        window:b.getInt16(p+8,true),param:b.getInt16(p+10,true),seq:b.getUint32(p+12,true),priority:i};
      const s=this.slots[i];
      for(let n=0;n<32;n++){
        const q=r.seq+Math.max(s[0]-1,0)*10;
        if(q+10>b.byteLength)break;
        const hold=b.getInt16(q,true),miss=b.getInt16(q+2,true),src=b.getInt16(q+4,true);
        const mask=b.getUint16(q+6,true),value=b.getUint16(q+8,true);
        if(src===0){s[0]=0;this.register(r,f,other);break;}
        let v=sources[src];if(v!=null&&!f.beast&&f.gauge<0x1e00)v&=0xffdf;
        if(v!=null&&(v&mask)===value){
          if(!s[0]){s[0]=1;s[1]=s[2]=s[3]=0;}
          if(++s[1]>=hold){s[0]++;s[1]=s[2]=0;continue;}
        }else{
          if(!s[0])break;
          if(++s[2]>=miss)s[0]=0;
        }
        if(++s[3]>=r.window)s[0]=0;
        break;
      }
    }
  }
  register(r,f,other){
    const fl=r.flags,s=f.vm.flags[1];
    if(fl&0x80000){if(!f.beast)return;}
    else if((fl&0x40)&&!f.beast&&((fl&0x80)||f.gauge<0x1e00))return;
    if(fl&0x80){
      const air=other.y>0;
      if((fl&0x3000)!==0x3000&&(((fl&0x1000)&&air)||((fl&0x2000)&&!air)))return;
      if((s&0x800)||this.attack&&this.attack.priority>=r.priority)return;
      this.attack=r;
    }else if(fl&0x100){
      if(!(s&0x800)||this.attack&&this.attack.priority>=r.priority)return;
      this.attack=r;
    }else if(fl&0x10000){
      if(!(s&0x1000))return;
      const ok=fl&0x20000?!(s&0x2800):fl&0x40000?(s&0x80002010)===0x2000:!!(s&0x800);
      if(ok&&(!this.cancel||this.cancel.move<r.move))this.cancel=r;
    }else if(!this.generic||this.generic.move<r.move)this.generic=r;
  }
  chains(f){
    const b=this.data.ani,list=b.getUint32(16,true),flags=f.vm.flags[1];
    if(!(f.vm.flags[2]&0x40)&&this.chainSel<0){this.chainPos=0;this.chainMoves=[];this.chainWait=[];}
    const cur=this.chainSel>=0?this.chainMoves[this.chainSel]:f.vm.attackIndex;
    const idle=this.chainPos===this.chainMoves.length&&!(f.vm.flags[2]&0x40);
    let found=-1,wait=0,resetAll=false,slot=0;
    for(let t=0;t<36&&slot<36;t++){
      const prog=b.getUint32(list+4*slot,true);if(!prog)break;
      const s=this.chainSlots[slot],pc=s[0],at=k=>b.getUint16(prog+2*(pc+k),true);
      let advance=true;
      switch(at(0)){
        case 0:s[0]=0;resetAll=true;break;
        case 1:{
          if((flags|0)>=0){s[0]=0;break;}
          const a=at(1),first=(a&0x4000)?1:0,count=(a&0x4000)?(a&0xfff)+1:1;
          let hit=-1;
          for(let k=first;k<count;k++){const e=at(k+1);if((e&0x1000)&&!idle)continue;if((e&0xfff)===cur){hit=e;break;}}
          if(hit<0)s[0]=0;else{s[2]=hit;s[3]=-1;s[4]=0;s[0]=pc+1+count;s[1]=0;}
          break;
        }
        case 2:{
          if((flags|0)>=0||(s[2]&0xfff)!==cur||((s[2]&0x1000)&&!idle)){s[0]=0;break;}
          if(s[3]>=0&&this.chainSel<0&&s[3]<f.vm.recovery)break;
          const v=this.pad.sources()[at(2)]??0;
          if((v&at(3))!==at(4))break;
          if(++s[1]>=at(1)){s[0]=pc+5;s[1]=0;}
          break;
        }
        case 3:{
          resetAll=false;const a=at(1),mv=a&0xfff;
          if((a&0x2000)&&this.chainMoves.includes(mv)){s[0]=0;break;}
          wait=s[4];s[2]=mv;s[3]=-1;s[4]=0;s[0]=pc+2;s[1]=0;found=mv;
          if(at(2)===0)advance=false;
          break;
        }
        case 4:s[3]=at(1)*16;s[4]=at(2)*16;s[0]=pc+3;s[1]=0;break;
      }
      if(advance)slot++;
    }
    if(resetAll)for(const s of this.chainSlots)s[0]=0;
    if(found>=0){this.chainMoves.push(found);this.chainWait.push(wait);this.chainSel=this.chainMoves.length-1;}
  }
  follow(recovery){
    if(this.chainPos>=this.chainMoves.length||recovery<=0)return null;
    const k=this.chainPos;if(recovery<this.chainWait[k])return null;
    const move=this.chainMoves[k];if(this.chainSel===k)this.chainSel=-1;this.chainPos++;
    return 0x90+move;
  }
}
