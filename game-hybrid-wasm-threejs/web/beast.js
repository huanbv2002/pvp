import {yugo} from './replay.js?v=lab3';
export const db=await fetch('/move-lists.json').then(r=>r.json());
const keys=[{P:'J',K:'K',B:'U',G:'L',2:'S',8:'W',4:'A',6:'D'},{P:'Num1',K:'Num2',B:'Num0',G:'Num3',2:'↓',8:'↑',4:'←',6:'→'}];
const config=window.parent===window?null:window.parent.fight;
if(config){
 const codes=[['KeyJ','KeyK','KeyU','KeyL','KeyS','KeyW','KeyA','KeyD','KeyQ'],['Numpad1','Numpad2','Numpad0','Numpad3','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Numpad5']];
 const symbols=['P','K','B','G',2,8,4,6,'Q'];
 keys.forEach((k,i)=>{
  const local=config.network?.side===i?0:i;
  codes[local].forEach((code,j)=>{
   const binding=config.prefs.keys[local][code]||code;
   k[symbols[j]]=({ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓'})[binding]||binding.replace('Key','').replace('Numpad','Num')
  })
 });
 const lines=document.querySelectorAll('body>p');
 lines[0].textContent=keys.map((k,i)=>'P'+(i+1)+' · '+[4,6,8,2].map(d=>k[d]).join('/')+' · '+symbols.slice(0,4).map(a=>k[a]+'='+a).join(' · ')+' · '+k.Q+'=Drive').join('   |   ');
 lines[2].textContent='Dấu + là nhấn cùng lúc. Hướng tiến và lùi đổi theo hướng nhìn.';
}
export function translate(seq,i,left){
 const k={...keys[i],5:"thả",Q:keys[i].Q||(i?"Num5":"Q")};if(left)[k[4],k[6]]=[k[6],k[4]];
 k[3]=k[2]+'+'+k[6];k[1]=k[2]+'+'+k[4];
 return seq.map(t=>t.split('+').map(v=>k[v]??v).join('+')).join(' → ');
}
const panels=[...document.querySelectorAll('#moves article')];
function status(f){
 return {beast_gauge:f.gauge,beast_mode:f.form?'beast':'human',gaugeReady:!f.form&&f.gauge>=7680,
 drive:!!(f.flags[6]&32768),B:!!(f.held&32),pressedB:!!(f.pressed&32),action:f.action};
}
export function observe(prev,s,pads){
 const rows=s.fighters.map((f,i)=>{
  const old=prev.fighters[i],v=status(f);
  return {player:i+1,code:f.code,...v,rawB:!!(pads[i]&32),delta:f.gauge-old.gauge,
   Bprocessed:!!(f.pressed&32),transformRequested:f.action===0xbe&&!f.form,
   transformStatus:f.form?'beast':f.gauge<7680?'low gauge':s.roundState!==4?'round locked':f.ko?'KO':f.action===0xbe?'transforming':f.action===1?'ready at idle':'depends on move window',
   formChanged:old.form!==f.form};
 });
 if(s.hits.length||prev.hits.length||rows.some((x,i)=>x.pressedB||x.formChanged||x.drive!==status(prev.fighters[i]).drive||x.rawB&&!(prev.fighters[i].held&32)))
  console.info('Beast',s.frame,rows,s.hits.length?s.hits:prev.hits);
}
export function guide(s){
 s.fighters.forEach((f,i)=>{
  const panel=panels[i],list=db[f.code],key=f.code+f.facingLeft;
  if(!list)return;
  if(panel.dataset.key!==key){
   panel.dataset.key=key;panel.replaceChildren();
   const h=document.createElement('header'),label=document.createElement('small');
   h.append('P'+(i+1)+' · '+list.name,label);panel.append(h);
   function row(title,seq){
    const div=document.createElement('div'),code=document.createElement('code');
    code.textContent=seq?translate(seq,i,f.facingLeft):'Chưa xác minh';
    div.append(title,code);panel.append(div);
   }
   if(f.code==='YUG'){
    for(const m of list.tested.filter(x=>x.type==='combo'))row('Người và thú · '+m.gap+' tick',m.buttons);
    for(const m of yugo)row(m.title+' · thử trên ST0, chưa nối liền',m.buttons);
   }
   const combos=list.tested.filter(x=>x.type==='combo');
   if(f.code!=='YUG')for(const x of combos)row('Combo '+x.hits+' đòn',x.buttons);
   if(combos.length<2)for(const c of list.chains.filter(c=>c.inferred&&!combos.some(x=>String(x.buttons)===String(c.inferred))).slice(0,2-combos.length))row('Nối đòn · suy từ ANI',c.inferred);
   const launch=list.tested.find(x=>x.type==='launch');
   row(launch?.beast?'Hất tung · dạng thú':'Hất tung',launch?.buttons);
   for(const cmd of list.commands.filter(x=>x.type==='drive'))row('Beast Drive · dạng thú',cmd.example||cmd.buttons);
  }
  const v=status(f),text=(v.drive?'Drive':f.form?'Dạng thú':s.roundState!==4?'Chờ trận':f.ko?'KO':v.gaugeReady?'Đủ nộ · '+keys[i].B:'Đang tích')+' · '+Math.max(0,f.gauge)+'/15359';
  const el=panel.querySelector('small');if(el.textContent!==text)el.textContent=text;
 });
}
