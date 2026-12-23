import {Input} from './input.js';
import {HealthTrace} from './health.js';
function check(ok,msg){if(!ok)throw Error(msg);}
export function run(core,render,hud){
 const stats={samples:0,open:0,turned:0,hit:0,guard:0,chip:0,heal:0,beast:0};
 const log=[];
 for(const mode of ['hit','guard','throw','beast']){
  let s=core.init('YUG','ALI','ST0',false);
  const trace=new HealthTrace(),input=new Input();
  for(let i=0;i<720;i++){
   const tap=i>410&&i%16===0;
   input.key('KeyD',i>=300&&i<348);
   input.key('ArrowLeft',i>=300&&i<(mode==='guard'||mode==='beast'?348:470));
   input.key('KeyJ',tap||i===348&&mode!=='beast');
   input.key('KeyK',i===348&&mode==='throw');
   input.key('KeyU',i===348&&mode==='beast');
   input.key('Numpad3',mode==='guard'&&i>=348);
   input.key('Numpad0',mode==='throw'&&i===540);
   input.tick();
   let prev=s;s=core.step(input.pad(0),input.pad(1));
   const rows=trace.record(s);
   for(const row of rows)if(!log.some(r=>r.type===row.type&&r.chip===row.chip))log.push(row);
   for(const e of prev.hits){
    const d=e.defender,loss=prev.fighters[d].hp-s.fighters[d].hp;
    if(i<500&&mode!=='throw'){
     check(loss===Math.abs(e.queued),'HP mismatch '+[mode,i,loss,e.queued]);
     if(e.guarded){check(loss===e.chip,'chip');stats[e.chip?'chip':'guard']++;}
     else {check(loss===e.damage,'damage');stats.hit++;}
    }
   }
   if(rows.some(r=>r.type==='heal'&&s.fighters[r.player-1].form))stats.heal++;
   if(!render||!([356,380,420,441,561,600].includes(i)))continue;
   render.draw(s,false);hud.draw(s.fighters.map(f=>({...f,beast:!!f.form,comboHits:f.combo})),99);
   stats.samples++;
   s.fighters.forEach((f,k)=>{
    check(Math.abs(hud.bars[k].filled-192*f.hp/f.maxHp)<=0.501,'HUD width');
    const model=render.models[k][f.form],seen=new Set();
    model.scene.traverseVisible(o=>{
     if(!o.isSkinnedMesh)return;
     check(!o.frustumCulled&&o.material.side===2,'culling');
     const joints=o.geometry.attributes.skinIndex;
     for(let j=0;j<joints.count;j++){
      const id=joints.getX(j);
      if(id!==13&&id!==16)continue;
      const side=id===13?0:1,alt=o.userData.handLayer==='alt';
      const mask=o.userData.handMask[side].value;
      check(mask===Number(!!f.hide[side+(alt?2:0)]),'mask');
      if(!mask)seen.add(id);
     }
    });
    check(seen.size===2,'missing hands '+[mode,i,k,f.hide]);
    for(const id of [12,13,15,16]){
     const actual=model.nodes.get(id).matrixWorld;
     const ref=render.groups[k].matrixWorld.clone().multiply(actual.clone().fromArray(f.joints.find(j=>j[0]===id)[1]));
     check(actual.elements.every((v,l)=>Math.abs(v-ref.elements[l])<1e-4),'bone '+id);
    }
    if(f.hide[0]&&f.hide[1])stats.open++;
    if(k===0&&f.facingLeft&&f.root[12]>s.fighters[1].root[12])stats.turned++;
    if(f.form)stats.beast++;
   });
  }
 }
 for(const k of ['hit','guard','chip','heal',...(render?['open','turned','beast']:[])])check(stats[k]>0,'missing '+k);
 core.reset();return {stats,log};
}
