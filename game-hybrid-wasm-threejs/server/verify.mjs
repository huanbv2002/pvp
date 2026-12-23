import {checksum} from '../web/checksum.js';
import {fixture} from '../scripts/fixture.mjs';
import {readFileSync} from 'node:fs';
const {spec,inputs,generate}=JSON.parse(readFileSync(0,'utf8'));
const {hero,enemy,stage,mode,mods}=spec;
const core=await fixture(false,[hero,enemy],stage),e=core.e;
const online=mode==="online",trialMode=mode==="trial";
const initial=core.init(hero,enemy,stage,!online&&!trialMode,100,mode,mods);
let s=initial,combo=0,drive=false,ever=false,left=false;
const pads=[];
const goal=trialMode?JSON.parse(readFileSync(new URL('../web/move-lists.json',import.meta.url)))[hero].tested[spec.index]:null;
let trial=false,history=[],last=0;

for(let i=0;i<(generate?9000:inputs.length);i++){
 const pad=online?inputs[i][0]:generate?((left?32768:8192)|(i%generate===0?128:0)):inputs[i];
 pads.push(pad);
 const v=new Int32Array(e.memory.buffer,e.br_probe(pad,online?inputs[i][1]:trialMode?(s.fighters[1].facingLeft?32768:8192):0),16);
 if(goal){
   const key=pad&~last&224;last=pad;
   if(key)history.push([i,({128:'P',64:'K',32:'B'})[key]]);
   history=history.filter(a=>i-a[0]<90);
   if(goal.type==='combo'&&v[3]&&v[2]>=goal.hits&&history.slice(-goal.buttons.length).map(a=>a[1]).join()==goal.buttons.join())trial=true;
   if(goal.type==='transform'&&(v[6]&1))trial=true;
   if(goal.type==='launch'&&v[3]){e.br_snapshot();trial ||= core.json().hits.some(x=>x.attacker===0&&x.launch===goal.kind)}
 }
 left=!!v[10];
 if(v[3]){combo=Math.max(combo,v[2]);drive=!!(v[7]&32768)}
 ever ||= !!(v[6]&1);
 if(trialMode||i%15===0||i===inputs.length-1){
  e.br_snapshot();s=core.json();
  if(s.lost.some(n=>n>=s.need))break;
 }
}
const f=s.fighters[0];
console.log(JSON.stringify({checksum:checksum(s),trial,winner:s.lost[1]>=s.need?0:1,won:s.lost[1]>=s.need&&s.lost[0]<s.need,done:s.lost.some(n=>n>=s.need),hp:f.hp/f.maxHp,combo,drive,ever,frames:pads.length,pads:generate?pads:undefined}));
