import {readFileSync as read} from 'node:fs';
import {FighterData,MoveVM,moveIds} from '../src/original-data.js';
const buf=p=>{const b=read(new URL('../../export-br2-eu/engine/'+p,import.meta.url));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
for(const [ani,act] of [['YUG1P.ANI','YUG.ACT'],['ALI1P.ANI','ALI.ACT']]){
 const d=new FighterData(buf(ani),buf(act),buf('CMN.ACT'),ani);
 for(const [name,id] of Object.entries(moveIds)){
  const vm=new MoveVM(d);vm.start(id);let clip='',live=-1,damage=0,spheres=0,t=0;
  for(;t<180&&!vm.done;t++){vm.step({landed:true,full:true,otherData:d,random:()=>0});if(vm.clip&&!clip)clip=vm.clip.name;if(vm.live&&live<0){live=t;damage=vm.damage;spheres=vm.spheres.length;}}
  console.log(ani,name,JSON.stringify({clip,live,damage,spheres,t,done:vm.done,error:vm.error}));
 }
}
