import {register} from 'node:module';
import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
register('./resolve.mjs',import.meta.url);
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const THREE=await import('three');
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
const {FighterView}=await import('../src/scene.js');
const {Fighter}=await import('../src/fighter.js');
const {FighterData,MoveVM,moveIds,parseTables}=await import('../src/original-data.js');
const {resolveHit,applyHit,constrain,readRing}=await import('../src/combat.js');
const {decodeVab,decodeSpu}=await import('../src/audio.js');
const {Trig}=await import('../src/motion.js');
const buf=p=>{const b=read(new URL('../../export-br2-eu/'+p,import.meta.url));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const data=[['YUG1P.ANI','YUG.ACT'],['ALI1P.ANI','ALI.ACT']].map(([ani,act],i)=>
  new FighterData(buf('engine/'+ani),buf('engine/'+act),buf('engine/CMN.ACT'),i?'ALI':'YUG'));
const tables=parseTables(buf('engine/tables.okt')),ring=readRing(tables);
const randomBytes=tables.get('math.random_bytes').bytes;let randomIndex=0;
const random=()=>randomBytes[randomIndex++&255];
const bank=decodeVab(buf('engine/snd/COMMON_2.SND'));
const sample=bank.samples.find(s=>s.length>=32&&decodeSpu(s).some(v=>Math.abs(v)>0.01));
assert(sample,'No decoded SFX samples');
assert(tables.has('hud.data')&&tables.has('font.metrics'));
for(const d of data)for(const [name,id] of Object.entries(moveIds)){
  const vm=new MoveVM(d);vm.start(id);
  let live=false;
  for(let t=0;t<60&&!vm.done;t++){vm.step({landed:true,full:true,otherData:d,random:()=>0});live||=vm.live;}
  assert(!vm.error,name+': '+vm.error);
  if(name==='punch'||name==='kick')assert(live,name+' has no active spheres');
}
const loader=new GLTFLoader();
const load=n=>loader.parseAsync(buf(n),'');
const [yh,yb,ah,ab,stage]=await Promise.all(['characters/YUG_1P_human.glb','characters/YUG_1P_beast.glb',
  'characters/ALI_1P_human.glb','characters/ALI_1P_beast.glb','stages/ST0.glb'].map(load));
assert(stage.scene.children.length);
const scene=new THREE.Scene(),views=[new FighterView(scene,yh,yb),new FighterView(scene,ah,ab)];
const trig=new Trig(tables.get('math.sin'),tables.get('math.rsqrt'),tables.get('math.atan'),tables.get('math.sqrt'));
const fs=[new Fighter(0),new Fighter(1)];fs.forEach((f,i)=>f.attach(data[i],trig));
function tick(){
  fs.forEach((f,i)=>{f.advance({landed:f.y===0,full:true,gauge:f.gauge,otherData:data[1-i],opponentVM:fs[1-i].vm,random});views[i].update(f,1/60);});
}
tick();
for(const move of ['punch','kick']){
  fs.forEach(f=>f.reset());fs[0].x=-.475;fs[1].x=.475;fs[0].set(move);
  let hit=false;
  for(let t=0;t<60;t++){
    tick();const h=resolveHit(fs[0],fs[1],views[0],views[1]);
    if(h){applyHit(h);fs[1].healthTick();hit=true;break;}
  }
  assert(hit&&fs[1].hp<fs[1].maxHp,move+' did not hit');
}
fs.forEach(f=>f.reset());const x=fs[0].x;fs[0].set('forward');
for(let t=0;t<20;t++)tick();
assert(fs[0].x>x,'forward root motion');
fs.forEach(f=>f.reset());tick();fs[0].set('jump');let peak=0;
for(let t=0;t<100;t++){tick();peak=Math.max(peak,fs[0].y);}
assert(peak>0&&fs[0].y===0,'jump and landing');
fs.forEach(f=>f.reset());tick();fs[0].set('transform');
for(let t=0;t<80;t++)tick();
assert(fs[0].beast,'transform');
constrain(fs,ring,views);
console.log('Passed: original ANI/ACT, GLB, punch, kick, root movement, jump, transform.');

