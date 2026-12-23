export function healthView(f){
 const max=Math.max(1,f.maxHp),hp=Math.max(0,Math.min(max,f.hp));
 const permanent=Math.max(hp,Math.min(max,f.permanentHp??hp));
 return {hp,max,permanent,ratio:hp/max,permanentRatio:permanent/max};
}
export class HealthTrace {
 constructor(){this.prev=null;this.lines=[];}
 reset(){this.prev=null;this.lines=[];}
 record(s){
  const views=s.fighters.map(healthView),rows=[];
  for(const e of s.hits||[])rows.push({frame:s.frame,type:e.guarded?'guard':'hit',
   attacker:e.attacker+1,defender:e.defender+1,damage:e.damage,queued:e.queued,chip:e.chip});
  if(this.prev)views.forEach((v,i)=>{
   const delta=v.hp-this.prev[i].hp;
   if(delta)rows.push({frame:s.frame,type:delta>0?'heal':'hp',player:i+1,delta,
    hp:v.hp,maxHp:v.max,hudPercent:Math.round(v.ratio*10000)/100,
    permanentHp:v.permanent,wasmRaw:s.fighters[i].hpRaw});
  });
  if(this.prev)views.forEach((v,i)=>{
   if(this.forms[i]!==s.fighters[i].form)rows.push({frame:s.frame,type:"form",player:i+1,beast:!!s.fighters[i].form,delta:v.hp-this.prev[i].hp});
  });
  const hp=views.map(v=>v.hp+"/"+v.max+" ("+Math.round(v.ratio*192)+"/192 px)");
  for(const row of rows){row.P1=hp[0];row.P2=hp[1];}
  this.forms=s.fighters.map(f=>f.form);
  this.prev=views;
  if(rows.length){this.lines.push(...rows);this.lines=this.lines.slice(-24);}
  return rows;
 }
}
