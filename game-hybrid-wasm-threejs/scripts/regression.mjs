import {fixture,root} from './fixture.mjs';
import {run} from '../web/regression.js';
import {Input} from '../web/input.js';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const c=await fixture();
for(const side of [0,1]){
 let s=c.init(...(side?['ALI','YUG']:['YUG','ALI']),'ST0',false),mx=0;
 for(const f of s.fighters){
  const bytes=readFileSync(root+'/engine/'+f.code+'1P.ANI');
  assert.deepEqual(f.aniParams,[5,8,9,10,11].map(i=>bytes.readInt16LE(36+2*i)));
  assert.equal(f.maxHp,f.aniParams[0]);
 }
 const input=new Input(),p=side?'Numpad1':'KeyJ',k=side?'Numpad2':'KeyK';
 for(let i=0;i<500;i++){
  input.key(side?'ArrowLeft':'KeyD',i>=300&&i<348);
  input.key(side?'KeyD':'ArrowLeft',i>=300&&i<470);
  input.key(p,i===348||i>410&&i%16===0);
  input.tick();s=c.step(input.pad(0),input.pad(1));
  mx=Math.max(mx,s.fighters[side].combo);
  if(i===340)assert.equal(s.fighters[side].held&0xa000,0x2000);
 }
 assert.ok(mx>=2);console.log('P'+(side+1),'combo',mx);
 input.clear();
 for(const code of [p,k]){input.key(code,true);input.key(code,true);input.key(code,false);}
 input.tick();assert.equal(input.pad(side),192);assert.equal(input.pad(1-side),0);
 s=c.step(input.pad(0),input.pad(1));assert.equal(s.fighters[side].pressed&192,192);
 input.tick();s=c.step(input.pad(0),input.pad(1));assert.equal(s.fighters[side].released&192,192);
}
console.log(run(c));
