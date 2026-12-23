import {fixture,root} from './fixture.mjs';
import {Input} from '../web/input.js';
import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
const lists=JSON.parse(read(new URL('../web/move-lists.json',import.meta.url))),core=await fixture();
for(const code of Object.keys(lists)){
 for(const form of ['human','beast']){const p='characters/'+code+'_1P_'+form+'.glb';core.file(p,read(root+p))}
}
for(const code of Object.keys(lists)){
 const foe=code==='ALI'?'YUG':'ALI';
 for(const side of ['YUG','ALI','RON'].includes(code)?[0,1]:[0]){
  const players=side?[foe,code]:[code,foe];
  core.init(...players,'ST0',false);
  const inp=new Input(),B=side?'Numpad0':'KeyU',P=side?'Numpad1':'KeyJ',K=side?'Numpad2':'KeyK';
  let morph=false,drive=false,press=false;
  for(let i=0;i<560;i++){
   inp.key(B,i===330||i===443);inp.key(P,i===443);inp.key(K,i===443);inp.tick();
   const s=core.step(inp.pad(0),inp.pad(1)),f=s.fighters[side];
   if(i===330)press=!!(f.pressed&32);
   if(i===400)morph=!!f.form;
   if(i>=443)drive ||= !!(f.flags[6]&32768);
  }
  console.log(code,side+1,{press,morph,drive});assert.ok(press&&morph&&drive);
  if(!['YUG','ALI','RON'].includes(code))continue;
  let s=core.reset(),gain=false;
  for(let i=0;i<520;i++){
   const a=i>=300&&i<348?8192:i>=348&&(i-348)%16===0?128:0,b=i>=300?32768:0;
   const prev=s;s=side?core.step(b?8192:0,a===8192?32768:a):core.step(a,b);
   if(prev.hits.some(e=>e.attacker===side&&!e.guarded)){
    const diff=s.fighters.map((f,k)=>f.gauge-prev.fighters[k].gauge);
    console.log('delta P1/P2',diff);gain=diff[side]>1; if(gain)break;
   }
  }
  assert.ok(gain,code+' gain');
  for(const forward of [true,false]){
   core.reset();for(let i=0;i<330;i++)core.step(0,0);
   const down=side?'ArrowDown':'KeyS',dir=side?(forward?'ArrowLeft':'ArrowRight'):(forward?'KeyD':'KeyA');
   inp.clear();
   for(const [i,[key,on]] of [[down,true],[dir,true],[down,false],[B,true],[dir,false],[B,false]].entries())inp.key(key,on,i*3);
   const words=[];
   for(let i=0;i<5;i++){inp.tick();const f=core.step(inp.pad(0),inp.pad(1)).fighters[side];words.push(f.held&0xf020)}
   console.log(forward?'236B':'214B',words);
   assert.deepEqual(words.slice(0,3),[16384,forward?24576:49152,(forward?8192:32768)|32]);
  }
 }
}
