import {register} from 'node:module';
import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
register('./resolve.mjs',import.meta.url);
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const THREE=await import('three');
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
const {FighterView}=await import('../src/scene.js');
const {FighterData,parseTables}=await import('../src/original-data.js');
const {Fighter}=await import('../src/fighter.js');
const {Trig}=await import('../src/motion.js');
const {resolveThrows}=await import('../src/throws.js');
const {measurePair}=await import('../src/measure.js');
const {resolveHit,applyHit,constrain,readRing,comboFlags,selectTrades}=await import('../src/combat.js');
function buf(p){const b=read(new URL('../../export-br2-eu/'+p,import.meta.url));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}
const data=[['YUG1P.ANI','YUG.ACT'],['ALI1P.ANI','ALI.ACT']].map(([a,b],i)=>new FighterData(buf('engine/'+a),buf('engine/'+b),buf('engine/CMN.ACT'),i?'ALI':'YUG'));
const tables=parseTables(buf('engine/tables.okt')),trig=new Trig(tables.get('math.sin'),tables.get('math.rsqrt'),tables.get('math.atan'),tables.get('math.sqrt')),ring=readRing(tables);
const random=tables.get('math.random_bytes').bytes;let seed=0;
const loader=new GLTFLoader();
const [yh,yb,ah,ab]=await Promise.all(['YUG_1P_human','YUG_1P_beast','ALI_1P_human','ALI_1P_beast'].map(n=>loader.parseAsync(buf('characters/'+n+'.glb'),'')));
const scene=new THREE.Scene(),views=[new FighterView(scene,yh,yb),new FighterView(scene,ah,ab)];
const fs=[new Fighter(0),new Fighter(1)];fs.forEach((f,i)=>f.attach(data[i],trig));
const unsupported=new Set();
function reset(){fs.forEach(f=>f.reset());seed=0;for(let t=0;t<8;t++)tick();}
function tick(input=[{},{}]){
  fs.forEach((f,i)=>f.readInput(input[i],fs[1-i]));resolveThrows(fs);
  fs.forEach((f,i)=>f.decide(input[i],fs[1-i],ring));
  fs.forEach((f,i)=>{
    const o=fs[1-i],p=f.commands.pad;
    f.advance({landed:f.y===0,opponentAir:o.y>0,ko:f.hp===0,full:f.gauge>=0x1e00,gauge:f.gauge,
      opponentCharacter:1-i,otherData:o.data,opponent:o,opponentVM:o.vm,opponentPad:o.commands.pad,ring,
      held:p.held,pressed:p.pressed,recent:p.recent,long:p.long,dbl:p.dbl,random:()=>random[seed++&255]});
    assert.equal(f.vm.error,'',f.data.code+' script error');
    for(const op of f.vm.unsupported)unsupported.add(op);
    views[i].update(f,1/60);
  });
  const hits=selectTrades([resolveHit(fs[0],fs[1],views[0],views[1]),resolveHit(fs[1],fs[0],views[1],views[0])]);
  hits.forEach(applyHit);comboFlags(fs);constrain(fs,ring,views);
  fs.forEach((f,i)=>views[i].update(f,0));measurePair(fs,views);
  return hits;
}
for(const [name,dir,sign] of [['neutral',{},0],['forward',{right:true},1],['back',{left:true},-1]]){
  reset();const x=fs[0].x;let peak=0,landed=false;
  for(let t=0;t<90;t++){
    tick([t<20?{...dir,jump:true}:{},{}]);peak=Math.max(peak,fs[0].y);
    if(peak>0&&fs[0].y===0&&fs[0].vm.move===0x1d)landed=true;
  }
  assert(peak>0&&landed&&fs[0].y===0,name+' landing');
  assert(sign?Math.sign(fs[0].x-x)===sign:Math.abs(fs[0].x-x)<1e-6,name+' direction');
  console.log('PASS jump '+name);
}
reset();let moves=[],prev=fs[0].vm.move;
for(let t=0;t<90;t++){
  tick([{p:[0,8,16].includes(t)},{}]);
  if(fs[0].vm.move!==prev){moves.push(fs[0].vm.move);prev=fs[0].vm.move;}
}
assert(moves.includes(0x90)&&moves.includes(0x127)&&moves.includes(0x120),'ANI chain '+moves.map(x=>x.toString(16)));
reset();let early=[];
for(let t=0;t<90;t++){tick([{p:[0,1,2].includes(t)},{}]);early.push(fs[0].vm.move);}
assert(!early.includes(0x127),'early presses must not cancel');
console.log('PASS ANI P -> P -> P and early input rejection');
function close(){fs[0].x=-.475;fs[1].x=.475;for(let i=0;i<2;i++)views[i].update(fs[i],0);}
reset();close();let hit=null;
for(let t=0;t<60&&!hit;t++)hit=tick([{p:t===0},{}])[0];
assert(hit&&!hit.blocked&&fs[1].queuedDamage>0&&fs[1].stun>0,'queued damage / hitstun');
tick();assert(fs[1].hp<fs[1].maxHp,'health applied on next fighter step');
assert(fs[1].motion.knock>0,'knockback');const x=fs[1].x;
for(let t=0;t<5;t++)tick();
assert(fs[1].x>x,'knockback direction');
console.log('PASS hit, stun, knockback');
reset();close();for(let t=0;t<12;t++)tick([{}, {g:true}]);
let guard=null;
for(let t=0;t<60&&!guard;t++)guard=tick([{p:t===0},{g:true}])[0];
assert(guard?.blocked&&fs[1].hp===fs[1].maxHp&&fs[1].blockstun>0,'guard / blockstun');
console.log('PASS guard, blockstun, no normal damage');
console.log('Observed unsupported instructions:',[...unsupported].sort().join(', ')||'none');
