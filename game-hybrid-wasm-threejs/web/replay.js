import {timings} from './yugo-timing.js';
export const yugo=[
 ['3+P 3+P 3+P 3+P','Người · giữ chéo'],
 ['K K 2 3 6+P P 2 3 6+P P P','Người · lặp một lần'],
 ['2 5 2+B K K 2 3 6+K 2+B P P P 2 3 6+P P 2 3 6+B','Thú'],
 ['B P K K 2 3 6+P P 3+P 3+P 3+P 3+P 3+P','Thú · giữ chéo, giữ P cuối chuỗi'],
 ['K K 2 3 6+K 2 1 4+P P P B B Q 2+P','Thú + Drive'],
 ['B B Q 2 1 4+P 2 3 6+K B B B Q 2+P','Thú + 2 Drive']
].map(([seq,label],i)=>({title:'Yugo '+(i+1)+' · '+label,buttons:seq.split(' '),beast:i>=2,ref:i+1,gap:12,timing:timings[i]}));
export function choices(code,list){
 const out=list.tested.filter(x=>x.type==='combo').map(x=>({...x,title:'Combo '+x.buttons.join(' → ')}));
 for(const chain of list.chains.filter(x=>x.inferred)){
  if(out.length>=3)break;
  if(!out.some(x=>String(x.buttons)===String(chain.inferred)))out.push({buttons:chain.inferred,title:'ANI · '+chain.inferred.join(' → '),gap:12,beast:chain.inferred.some(x=>x.includes('B'))});
 }
 if(code==='YUG')out.push(...out.filter(m=>m.type==='combo').map(m=>({...m,title:'Thú · '+m.title,beast:true})),...yugo);
 for(const x of list.tested.filter(x=>x.type==='launch'))out.push({...x,title:'Hất tung',gap:x.gap||1});
 out.push({buttons:['Q'],title:'Beast Drive',beast:true,gap:1});
 return out;
}
function mask(token,left){
 const f=left?32768:8192,b=left?8192:32768;
 const bits={1:b|16384,2:16384,3:f|16384,4:b,5:0,6:f,7:b|4096,8:4096,9:f|4096,P:128,K:64,B:32,G:8,Q:4};
 return token.split('+').reduce((v,k)=>v|bits[k],0);
}
export class Replay{
 constructor(move,gap){
  this.move=move;this.hits=0;this.damage=0;this.max=0;this.drop=false;this.drive=0;this.launch=false;
  this.frames=[];this.tick=0;this.count=0;
  const add=(token,n,i)=>{for(let j=0;j<n;j++)this.frames.push({token,i})};
  if(move.beast){add('B',1,-1);add('5',79,-1)}
  add('6',27,-2);add('5',6,-2);
  move.buttons.forEach((t,i)=>{
   const strike=/[PKBQ]/.test(t);
   if(strike)this.count++;
   const interval=move.timing?.[this.count-1]??gap;
   const hold=move.ref===4&&t==='3+P'?Math.max(1,Math.min(5,interval-1)):1;
   add(t,hold,i);
   if(strike)add(t==='3+P'&&[1,4].includes(move.ref)?'3':'5',interval-hold,i);
  });
  add('5',move.buttons.includes('Q')?180:65,-3);
 }
 pads(s){
  const x=this.frames[this.tick],a=s.fighters[0],b=s.fighters[1];
  this.label=x.i<0?({'-1':'Hóa thú','-2':'Áp sát','-3':'Chờ kết quả'})[x.i]:(x.i+1)+'/'+this.move.buttons.length+' · '+x.token;
  return [mask(x.token,a.facingLeft),x.i===-1?0:mask('6',b.facingLeft)];
 }
 record(prev,s){
  const [a,b]=s.fighters;
  if(a.form)this.morphed=true;
  if(!this.drop&&(prev.fighters[1].flags[2]&0x20000000)&&!(b.flags[2]&0x20000000))this.expired=this.tick+1;
  if((a.flags[6]&32768)&&!(prev.fighters[0].flags[6]&32768))this.drive++;
  if(this.frames[this.tick].i!==-1){
   this.damage+=Math.max(0,prev.fighters[1].hp-b.hp);
   for(const e of s.hits)if(!e.attacker&&!e.guarded){
    if(this.hits&&a.combo<=1&&!this.drop){
      this.drop=this.tick+1;
      this.reason='Action '+this.lastAction+' → '+a.action+' · hit '+(this.hits+1)+' tại tick '+this.drop+(this.expired?' · hết chuỗi tick '+this.expired:'');
    }
    this.lastAction=a.action;
    this.hits++;this.max=Math.max(this.max,a.combo);this.launch ||= e.launch!=null;
   }
  }
  this.tick++;
  if(this.tick>=this.frames.length||b.ko||b.ring_out){
   const required=this.move.buttons.filter(t=>t==='Q').length;
   const ok=(!this.move.beast||this.morphed)&&this.drive>=required&&!this.drop&&this.max>=this.count&&this.hits>=this.count&&(!this.move.kind&&this.move.kind!==0||this.launch);
   this.result=ok?'PASS':'FAIL · '+(this.drop?'đứt chuỗi':this.drive<required?'thiếu Drive':'thiếu hit hoặc sai trạng thái');
  }
 }
}
