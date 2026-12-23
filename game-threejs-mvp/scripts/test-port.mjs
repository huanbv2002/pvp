import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FighterData,MoveVM,parseTables} from '../src/original-data.js';
import {Fighter} from '../src/fighter.js';
import {Trig} from '../src/motion.js';
import {throwTest,resolveThrows,throwDecision,throwDamage} from '../src/throws.js';
import {launch,launchKind} from '../src/launch.js';
import {StageWalls,ringWalls,wallReaction} from '../src/stage.js';
import {lerp16,samplePose} from '../src/pose.js';
const buf=p=>{const b=readFileSync(new URL('../../export-br2-eu/engine/'+p,import.meta.url));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const data=['YUG','ALI'].map(c=>new FighterData(buf(c+'1P.ANI'),buf(c+'.ACT'),buf('CMN.ACT'),c));
const tables=parseTables(buf('tables.okt')),trig=new Trig(tables.get('math.sin'),tables.get('math.rsqrt'),tables.get('math.atan'),tables.get('math.sqrt'));
const fs=[new Fighter(0),new Fighter(1)];
const reset=()=>{fs.forEach((f,i)=>f.attach(data[i],trig));};
function setup(){
  reset();const [a,b]=fs;
  a.vm.flags.fill(0);b.vm.flags.fill(0);
  a.vm.flags[2]=0x4000;b.vm.flags[1]=1;
  a.opponentAngle=0;a.opponentDistance=100;
  a.commands.attack={flags:0x1200,move:0xd0,param:150,life:5,priority:1};
  return [a,b];
}
{
  const [a,b]=setup();assert.equal(throwTest(a,b),1);resolveThrows(fs);
  assert(a.vm.flags[6]&0x400000);assert(b.vm.flags[6]&0x800000);
  assert.equal(throwDecision(a,b),0x160);
  assert.equal(throwDecision(b,a),0x90+data[1].group(0,0));
  const [c,d]=setup();c.opponentDistance=151;assert.equal(throwTest(c,d),-1);
  c.commands.attack.flags|=0x4000;resolveThrows(fs);assert(c.vm.flags[6]&0x600000);
}
{
  const [a,b]=setup();a.commands.attack={flags:0x8000,move:0xd3,life:0};
  resolveThrows(fs);assert(b.vm.flags[3]&0x10000000);assert.equal(b.thrownMove,0xd3);
  const [c,d]=setup();c.vm.flags[1]=0x40000000;d.vm.flags[1]=0x100000;
  d.vm.timersRaw=new Int32Array(5);d.vm.timersRaw[4]=16;
  d.commands.pad.recent=0xc0;d.commands.pad.pressed=0x80;
  resolveThrows(fs);assert(c.vm.flags[6]&0x4000000);assert(d.vm.flags[6]&0x4000000);
  assert.equal(throwDecision(d,c),0x7e);assert.equal(d.recoveryLock,608);
}
console.log('PASS throw connect, miss, forced throw, escape');
function program(bytes,context){
  const original=data[0],raw=new Uint8Array(original.ani.byteLength+bytes.length);
  raw.set(original.bytes);raw.set(bytes,original.ani.byteLength);
  const d=new FighterData(raw.buffer,buf('YUG.ACT'),buf('CMN.ACT'),'YUG');
  const vm=new MoveVM(d);vm.pc=original.ani.byteLength;vm.step(context);
  assert.equal(vm.error,'');return vm;
}
{
  reset();const [a,b]=fs;b.vm.damage=40;
  program([0x19,2,128,0,0x20,0,3,0,0x2a,0],{fighter:a,opponent:b,commands:a.commands});
  const d1=Math.trunc(40*128*b.data.param(8)/128);
  const d2=Math.trunc(d1*a.data.param(10)/128);
  assert.equal(a.queuedDamage,d2>>7);assert.equal(a.damageRemainder,d2&127);
  assert.equal(a.commands.attack.move,0xd3);assert.equal(a.commands.attack.flags,0x8000);
  const old=a.queuedDamage;throwDamage(a,b,3,7);assert.equal(a.queuedDamage,old+7);
  a.queuedDamage=20;a.lastDamage=0;throwDamage(a,b,0,0);assert.equal(a.queuedDamage,26);
  a.queuedDamage=20;throwDamage(a,b,1,0);assert.equal(a.queuedDamage,22);
}
console.log('PASS opcode 0x19 sub 0–3 and 0x20');
{
  assert.equal(launchKind(0x800),0);assert.equal(launchKind(0x810000),1);
  assert.equal(launchKind(0x802000),2);assert.equal(launchKind(0x840000),3);assert.equal(launchKind(0),null);
  for(let k=0;k<4;k++){
    reset();const [a,b]=fs;a.vm.knockback=32;a.comboCount=1;
    launch(a,b,k,trig);assert.equal(b.vm.motion.gravity,0xa0);
    assert.equal(b.motion.knock,0);assert(Number.isInteger(b.vm.motion.vertical));
    if(k===1)assert.equal(b.vm.motion.sideSpeed,0);
    if(k===3){const m=b.data.param(2);assert.equal(b.vm.motion.vertical,((Math.trunc(trig.cos(128)*4800/(m+4000))<<16)>>16));}
  }
}
console.log('PASS launch kinds 0–3');
{
  const w=new StageWalls([0,1,2,3],[180,180,-1,0]);
  w.pow[0]=80;w.update();assert.equal(w.hp[0],140);assert.equal(w.st[0],257);
  w.slam(0,10000);w.update();assert.equal(w.hp[0],1);assert.deepEqual(w.broke,[]);
  w.lock=0;w.slam(0,10000);w.update();assert.deepEqual(w.broke,[0]);assert.equal(w.model[0],-1);
  w.slam(2,10000);w.update();assert.equal(w.hp[2],-1);
  reset();const f=fs[0];f.vm.flags.fill(0);
  const wall=new StageWalls([0,1,2,3],[180,180,180,180]);
  const p=ringWalls(f,1,[{node:0,radius:1},{node:1,radius:10}],()=>[1530,0,0],{hx:1536,hz:1536},wall);
  assert.equal(p.t0,1);assert.equal(p.px,-4);
  f.vm.flags[1]=0x4000000;f.vm.flags[2]=0x1000000;f.vm.flags[6]=1;f.hipY=-300;
  assert.equal(wallReaction(f,{wallState:wall}),0x62);
  f.hp=0;wallReaction(f,{wallState:wall});wall.update();assert.deepEqual(wall.broke,[0]);
}
console.log('PASS wall contact, shake, lock, break, reaction');
{
  reset();const vm=fs[0].vm;vm.startClip(data[0].clip(0));samplePose(vm);
  assert(vm.poseSet);assert.equal(vm.pose.length,19);
  assert.equal(lerp16(0,100,1024),25);assert.equal(lerp16(0,-100,1024),-25);
}
console.log('PASS ACT pose interpolation');
import {register} from 'node:module';
register('./resolve.mjs',import.meta.url);
const {comboScale,resolveHit,applyHit,selectTrades}=await import('../src/combat.js');
{
  reset();const [a,b]=fs;
  a.vm.flags.fill(0);b.vm.flags.fill(0);
  a.vm.level=20;a.vm.damage=100;a.vm.spheres=[{node:1,radius:100}];
  const bone={getWorldPosition(v){return v.set(0,0,0);}};
  const view={boneIndex(){return bone;}};
  for(let n=1;n<=16;n++){
    a.vm.attackState=0;b.vm.flags[1]=0;b.vm.flags[2]=n===1?0:0x20000000;b.vm.flags[3]=0;b.vm.hittable=0;
    const hit=resolveHit(a,b,view,view);
    assert(hit,'expected hit '+n);assert.equal(hit.count,n);
    assert.equal(hit.level,Math.max(1,comboScale(n,20)));
    applyHit(hit);
  }
  assert.equal(comboScale(10,100),10);assert.equal(comboScale(16,100),10);
  assert.equal(selectTrades([{probeDamage:20},{probeDamage:10}]).length,1);
  assert.equal(selectTrades([{probeDamage:20},{probeDamage:20}]).length,2);
}
console.log('PASS 16-hit combo scaling and trade selection');
