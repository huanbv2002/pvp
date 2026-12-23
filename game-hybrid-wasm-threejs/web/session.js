import {checksum} from './checksum.js';
import {decorate} from './cosmetic.js';
export const game=window.parent===window?null:window.parent.fight;
export const managed=game&&game.mode!=='practice';
const inputs=[],history=[];
let lastPad=0,ended=false;
export function hold(){return ended||game?.hold||game?.network&&!game.network.playing}
export function install(render){
 if(!game)return;
 render.renderer.setPixelRatio(game.prefs.resolution);render.resize();
 render.groups.forEach((g,i)=>decorate(g,game.cards[i],game.prefs.shadow));
 game.network?.loaded();
}
export function trialGoal(s,pad){
 const goal=game.trial,a=s.fighters[0],key=pad&~lastPad&224;
 lastPad=pad;
 if(key)history.push([inputs.length,({128:'P',64:'K',32:'B'})[key]]);
 if(goal.type==='transform')return a.form;
 if(goal.type==='launch')return s.hits.some(x=>x.attacker===0&&x.launch===goal.kind);
 return a.combo>=goal.hits&&s.hits.some(x=>!x.attacker&&!x.guarded)&&history.filter(x=>inputs.length-x[0]<90).slice(-goal.buttons.length).map(x=>x[1]).join()===goal.buttons.join()
}
export function check(s,pads){
 if(!managed||ended)return;
 if(!game.network)inputs.push(pads[0]);
 const trial=game.trial&&trialGoal(s,pads[0]);
 if(!trial&&!s.lost.some(n=>n>=s.need))return;
 ended=true;
 game.finish({inputs,winner:trial||s.lost[1]>=s.need?0:1,checksum:checksum(s)});
}

