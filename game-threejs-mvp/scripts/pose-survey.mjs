import {register} from 'node:module';
import {readFile} from 'node:fs/promises';
register('./resolve.mjs',import.meta.url);
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const THREE=await import('three');
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
const {FighterView}=await import('../src/scene.js');
const {Fighter}=await import('../src/fighter.js');
const load=async name=>{
  const b=await readFile(new URL('../../export-br2-eu/characters/'+name+'.glb',import.meta.url));
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
};
const scene=new THREE.Scene(),view=new FighterView(scene,await load('YUG_1P_human'),await load('YUG_1P_beast'));
const f=new Fighter(0);f.x=0;
for(const [state,total,bones] of [['punch',25,['hand.R','hand.L']],['kick',38,['foot.R','foot.L']]]){
  view.update(f,0);f.set(state);
  const samples=[];
  for(let i=0;i<total;i++){
    f.frame=i;view.update(f,1/60);
    const v=new THREE.Vector3();
    const points=bones.map(n=>{view.bone(n).getWorldPosition(v);return [v.x,v.y,v.z].map(x=>+x.toFixed(2));});
    samples.push([i,points]);
  }
  console.log(state,JSON.stringify(samples));
  f.reset();
}
