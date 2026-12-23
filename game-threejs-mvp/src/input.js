const keys = [
  {left:['KeyA'],right:['KeyD'],jump:['KeyW'],p:['KeyJ'],k:['KeyK'],g:['KeyL'],beast:['KeyU']},
  {left:['ArrowLeft'],right:['ArrowRight'],jump:['ArrowUp'],p:['Numpad1','KeyU'],k:['Numpad2','KeyI'],g:['Numpad3','KeyO'],beast:['Numpad0','KeyP']}
];
export class Input {
  constructor(){
    this.down=new Set(); this.pressed=new Set();
    const known=new Set([...keys.flatMap(x=>Object.values(x).flat()),'ShiftLeft','ShiftRight']);
    window.addEventListener('keydown',e=>{
      if(!known.has(e.code) || e.target instanceof HTMLButtonElement && e.code==='Space') return;
      if(!e.code.startsWith('Shift'))e.preventDefault();
      if(!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup',e=>this.down.delete(e.code));
    window.addEventListener('blur',()=>this.clear());
  }
  clear(){this.down.clear();this.pressed.clear();}
  read(player,twoPlayer=false){
    const out={};
    for(const [name,codes] of Object.entries(keys[player])){
      out[name]=codes.some(k=>this.down.has(k)||this.pressed.has(k));
      if(twoPlayer && player===0 && name==='beast')
        out[name]=out[name] && (this.down.has('ShiftLeft') || this.down.has('ShiftRight'));
      if(twoPlayer && player===1 && name==='p' && (this.down.has('ShiftLeft') || this.down.has('ShiftRight')))
        out[name]=this.down.has('Numpad1')||this.pressed.has('Numpad1');
    }
    return out;
  }
  endTick(){this.pressed.clear();}
}
