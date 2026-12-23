// Raw PS1 pad bits. Rust performs the facing swap and edge detection.
export const PAD={up:0x1000,right:0x2000,down:0x4000,left:0x8000,
 square:0x80,cross:0x40,circle:0x20,triangle:0x10,r1:8,l1:4,r2:2,l2:1};
const bindings=[
 {KeyA:PAD.left,KeyD:PAD.right,KeyW:PAD.up,KeyS:PAD.down,KeyJ:PAD.square,KeyK:PAD.cross,
  KeyU:PAD.circle,KeyI:PAD.triangle,KeyE:PAD.r1,KeyQ:PAD.l1,KeyC:PAD.r2,KeyZ:PAD.l2,KeyL:PAD.r1},
 {ArrowLeft:PAD.left,ArrowRight:PAD.right,ArrowUp:PAD.up,ArrowDown:PAD.down,
  Numpad1:PAD.square,KeyY:PAD.square,Numpad2:PAD.cross,KeyH:PAD.cross,
  Numpad0:PAD.circle,KeyP:PAD.circle,Numpad4:PAD.triangle,Numpad6:PAD.r1,
  Numpad5:PAD.l1,Numpad9:PAD.r2,Numpad7:PAD.l2,Numpad3:PAD.r1,KeyO:PAD.r1}
];
export function mapKeys(maps){
 const entries=maps.flatMap((map,side)=>Object.entries(map).map(([from,to])=>[side,from,to,bindings[side][from]]));
 for(const [side,from,to] of entries){delete bindings[side][from];if(!entries.some(([i,key])=>i===side&&key===to))for(const b of bindings)delete b[to]}
 for(const [side,,to,mask] of entries)if(mask)bindings[side][to]=mask;
}
export class Input {
 constructor(){this.physical=new Set();this.clear();}
 key(code,down,time=performance.now()){
  const side=bindings.findIndex(b=>code in b);
  if(side<0)return false;
  if(this.physical.has(code)===down)return true;
  down?this.physical.add(code):this.physical.delete(code);
  const q=this.pending[side],direction=!!(bindings[side][code]&0xf000);
  // Place a button on the earliest compatible tick after the latest direction.
  let index=0;
  q.forEach((frame,n)=>{
   if(frame.changes.has(code)||time-frame.time>=1000/60)index=n+1;
   else if(frame.direction){
    index=Math.max(index,n);
    if(direction&&time-frame.time>1&&(down||frame.down||frame.changes.size>1))index=n+1;
   }
  });
  const frame=q[index]??={time,changes:new Map(),direction:false};
  frame.changes.set(code,down);
  if(direction){frame.direction=true;frame.down=down;}
  return true;
 }
 tick(until=Infinity){
  for(const q of this.pending){
   if(!q.length||q[0].time>until)continue;
   for(const [code,down] of q.shift().changes)down?this.held.add(code):this.held.delete(code);
  }
 }
 clear(){this.physical.clear();this.held=new Set();this.pending=[[],[]];}
 pad(side){
  let bits=0;
  for(const code of this.held)bits|=bindings[side][code]||0;
  return bits;
 }
}

