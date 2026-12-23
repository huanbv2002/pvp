import {checksum} from '../web/checksum.js';
import {fixture} from './fixture.mjs';
const c=await fixture();
let s=c.init('YUG','ALI','ST0',false,400,'ranked',{hp_mult:5,atk_mult:4,enemy_force_beast:true});
if(s.modifiers.hp_mult!==1||s.modifiers.enemy_force_beast||s.fighters[0].maxHp!==200)throw Error('PvP modifiers');
const inputs=[];
for(let j=0;j<13000;j++){
 const [a,b]=s.fighters;
 const pads=[(a.facingLeft?32768:8192)|(j%13===0?128:0),b.facingLeft?32768:8192];
 inputs.push(pads);
 s=c.step(...(j<3?[0,0]:inputs[j-3]));
 if(s.lost[1]>=2)break;
}
if(s.lost[1]<2)throw Error('Duel incomplete');
console.log(JSON.stringify({inputs,checksum:checksum(s)}));
s=c.init('YUG','ALI','ST0',true,100,'boss',{hp_mult:1.5,enemy_hp:3,enemy_force_beast:true});
if(s.fighters[0].maxHp!==300||s.fighters[1].maxHp!==600||!s.fighters[1].form)throw Error('PvE modifiers');
