import {portrait,hide} from './portrait.js';
import {connect,disconnect} from './online.js';
const $=id=>document.getElementById(id),frame=document.querySelector('iframe'),dialog=document.querySelector('dialog');
const labels=['Sảnh','Đánh ải','Tháp & Boss','Đấu online','Tướng','Cửa hàng'];
const move=await fetch('/move-lists.json').then(r=>r.json());
const stages=await fetch('/manifest.json').then(r=>r.json()).then(x=>x.stages);
const heroes=Object.keys(move),name=h=>move[h].name;
const type=['Cuồng nộ','Phá rào','Sinh tồn'],quality=['','Thường','Hiếm','Sử thi'];
const gifts=['Tích nộ +25%','Hút 8% HP dạng thú','Phá rào +40%'];
const shop={skin:['Đỏ thẫm','Băng lam'],aura:['Vòng vàng','Vòng đỏ'],border:['Viền vàng','Viền đỏ'],title:['Đấu sĩ','Thú vương']};
const prefs={sound:true,shadow:true,resolution:1,bo:3,seconds:99,ringOut:true,keys:[{},{}],...JSON.parse(localStorage.settings||'{}')};
let p,tab=0,focus,level=1,toastTimer,busy=false,token=localStorage.guestToken;
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const btn=(id,title,cls='',disabled=false)=>'<button data-do="'+id+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+title+'</button>';
const tag=t=>'<span class="tag">'+t+'</span>',stat=(l,r)=>'<div class="stat"><span>'+l+'</span><b>'+r+'</b></div>';
const panel=(s,c='')=>'<section class="panel '+c+'">'+s+'</section>';
const row=s=>'<div class="row">'+s+'</div>',duo=s=>'<div class="duo">'+s+'</div>';
const title=(a,b)=>tag(a)+'<h1>'+b+'</h1><hr>';
const pick=(id,list,val)=>'<select id="'+id+'">'+list.map(([v,t])=>'<option value="'+v+'" '+(String(v)===String(val)?'selected':'')+'>'+t+'</option>').join('')+'</select>';
const heroPick=(id,v,all=false)=>pick(id,heroes.filter(h=>all||p.heroes[h].open).map(h=>[h,name(h)]),v);
const power=h=>Math.round(1000*['hp_mult','atk_mult','def_mult','beast_gain_mult','wall_dmg_mult','hp_regen_red_mult'].reduce((n,k)=>n*p.stats[h][k],1)**.5);
function toast(s){const el=$('toast');el.hidden=false;el.textContent=s;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3500)}
function popup(html){dialog.innerHTML=html;if(!dialog.open)dialog.showModal()}
function close(){dialog.close()}
async function api(url,body){
 const r=await fetch('/api/'+url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const j=await r.json();if(!r.ok)throw Error(j.detail||'Không kết nối được');return j
}
async function refresh(){p=await api('profile')}
async function act(op,props={}){const r=await api('action',{op,...props});p=r.profile;return r.result}
function card(c){
 return panel(tag(esc(c.title))+'<h2>'+esc(c.name)+'</h2>'+name(c.hero)+stat(c.rank,c.elo)+stat('Chuỗi thắng',c.streak),'vscard '+c.border+'frame')
}
function home(){
 const h=p.hero,v=p.heroes[h];
 return '<div class="home">'+panel(tag('Hồ sơ / '+esc(p.title))+'<h2>'+esc(p.name)+'</h2>'+stat('Hạng '+p.card.rank,v.elo+' RP')+stat('Chuỗi thắng',v.streak)+stat('Khiên',v.shield+' / 3')+btn('tab:3','Đấu xếp hạng'),p.border+'frame')+
 '<div id="model"><small>KÉO ĐỂ XOAY</small></div><div>'+tag('Đấu sĩ / '+String(heroes.indexOf(h)+1).padStart(2,'0'))+'<h1>'+name(h)+'</h1>'+tag('★'.repeat(v.stars)+' · LV '+v.level)+stat('Lực chiến PvE',power(h).toLocaleString())+
 btn('fight','Đấu','primary launch')+row(btn('tab:4','Đổi tướng')+btn('training','Luyện tập'))+'</div></div>'+
 '<div class="grid">'+panel(tag('Chiến dịch')+'<h3>'+Object.keys(p.stars).length+' / 14 ải</h3>'+btn('tab:1','Vượt ải'))+
 panel(tag('Nhiệm vụ ngày')+'<h3>Thắng 1 trận · 5 KC</h3>'+btn('daily',p.dailyReady?'Nhận thưởng':'Chưa có thưởng','',!p.dailyReady))+
 panel(tag('Thành tựu')+'<h3>Thắng 3 trận · 15 KC</h3>'+btn('achievement',p.claimed.includes('wins')?'Đã nhận':Math.min(3,p.wins)+' / 3','',p.wins<3||p.claimed.includes('wins')))+
 panel(tag('Kỹ thuật')+'<h3>Combo Trials</h3>'+btn('trials','Thử thách '+name(h)))+'</div>'
}
function campaign(){
 const l=p.levels[level-1];
 return title('PvE  /  '+name(p.hero)+' · '+power(p.hero)+' LC · Thể lực '+p.energy+'/20','Chiến dịch')+
 [1,2].map(n=>tag('Chương 0'+n)+'<div class="route">'+p.levels.filter(v=>v.chapter===n).map(v=>btn('levelpick:'+v.id,'<strong>'+n+'–'+v.number+'</strong>'+name(v.enemy)+'<br><b>'+'★'.repeat(p.stars[v.id]||0)+'☆'.repeat(3-(p.stars[v.id]||0))+'</b>',level===v.id?'active':'',v.id>1&&!p.stars[v.id-1])).join('')+'</div>').join('')+
 duo(panel(tag(l.stage+' · '+stages[(level-1)%13].name)+'<h2>'+name(l.enemy)+'</h2>Thắng trận · HP trên 50% · '+({hp:'Combo ít nhất 2 hit',drive:'Kết liễu bằng Beast Drive',beast:'Hóa thú'})[l.goal])+
 panel(tag('Thưởng · '+(50+level*5)+' vàng / 40 EXP / 1 lõi')+'<p>Lần đầu thêm 8 KC và 3 mảnh'+(level<=8?' · Mở '+name(heroes[level+2]):'')+'</p>'+row(btn('begin:campaign:'+level,'Đánh','primary')+btn('sweep:'+level,'Càn quét · 1 thể lực','',p.stars[level]!==3))))
}
function tower(){
 const t=p.tower;
 return title('PvE / Sinh tồn','Tháp & Boss')+duo(panel(tag('Beast Tower')+'<h2>Tầng '+(t?.floor||1)+'</h2><p>Giữ lại HP qua từng tầng. Thua sẽ về tầng 1.</p>'+
 (t?stat(name(t.hero),Math.round(t.carry*100)+'% HP')+t.buffs.map((n,i)=>stat(gifts[i],n)).join(''):'')+
 row((t?.choose?btn('buffs','Chọn bùa','primary'):btn('begin:tower:1','Leo tháp','primary'))+(t?btn('abandon','Bỏ lượt leo'):'')))+
 panel(tag('Boss Raid / STA')+'<h2>Shenlong</h2><p>Thú vĩnh viễn · HP ×3 · AI cao</p>'+stat('Chiến lợi phẩm','220 vàng · 15 KC')+stat('Lõi hiếm trở lên','5 mảnh')+btn('begin:boss:1','Săn Boss','primary')))
}
function online(){
 return title('PvP / Chỉ số chuẩn · Trễ 3 frame','Đấu online')+row(heroPick('chosen',p.hero)+btn('selectOnline','Chọn tướng'))+'<hr>'+duo(panel(tag('Ghép trận')+'<h2>'+name(p.hero)+' / '+p.card.rank+'</h2>'+stat('Điểm',p.card.elo)+stat('Khiên',p.heroes[p.hero].shield+' / 3')+row(btn('net:ranked','Xếp hạng','primary')+btn('net:quick','Tìm nhanh')))+panel(tag('Phòng riêng')+'<h2>Đấu cùng bạn</h2>'+row('<input id="invite" placeholder="Mã 6 ký tự" maxlength="6" size="10">'+btn('join','Vào phòng')+btn('net:room','Tạo phòng'))))
}
function roster(){
 const h=focus,v=p.heroes[h],m=p.stats[h],bonus=['Tích nộ','Hồi máu đỏ','Phá rào','Tấn công','Phòng thủ'][heroes.indexOf(h)%5];
 return title('PvE / Nâng cấp','Tướng')+row(heroes.map(k=>btn('focus:'+k,name(k)+(p.heroes[k].open?'':' · Khóa'),h===k?'active':'')).join(''))+'<hr>'+
 duo(panel(tag(name(h)+' / '+power(h)+' LC')+stat('Cấp '+v.level+' · EXP '+v.xp,'★'.repeat(v.stars))+
 (v.open?row(btn('select',p.hero===h?'Đang chọn':'Chọn tướng','primary',p.hero===h)+btn('level','Lv + · '+50*v.level+' vàng / '+20*v.level+' EXP','',v.level>=50)+btn('star','Sao + · '+3*v.stars+' mảnh ('+v.shards+')','',v.stars>=5)+btn('star:g','Sao + · '+20*v.stars+' KC','',v.stars>=5)):
 row(btn('unlock','Mở · 800 vàng')+btn('unlock:g','Mở · 40 KC')))+
 '<hr>'+tag('Nội tại · '+bonus+' +6% mỗi bậc sau 1 sao')+
 ['hp_mult','atk_mult','def_mult','beast_gain_mult','wall_dmg_mult','hp_regen_red_mult','chip'].map((k,i)=>stat(['HP','Tấn công','Phòng thủ','Tích nộ','Phá rào','Hồi máu đỏ','Sát thương xuyên đỡ'][i],'×'+m[k].toFixed(3))).join(''))+
 panel(tag('Lõi thú / 3 ô')+v.slots.map((id,i)=>stat(type[i],id==null?'Trống':quality[p.items[id].rarity-1]+' Lv '+p.items[id].level)).join('')+'<hr>'+tag('Kho lõi')+
 (p.items.map((c,i)=>'<div class="stat">'+type[c.kind]+' · '+quality[c.rarity-1]+' Lv '+c.level+row(btn('equip:'+i,v.slots.includes(i)?'Tháo':'Lắp','',!v.open)+btn('enhance:'+i,'+ '+60*c.level+' vàng','',c.level>=10||!v.open))+'</div>').join('')||'Thắng ải để nhận lõi.')))+storefront()
}
function storefront(){return '<hr>'+tag('Ngoại hình / Dùng chung PvE và PvP')+'<div class="grid">'+Object.entries(shop).map(([k,list],j)=>panel(tag(['Skin','Beast Aura','Khung tên','Danh hiệu'][j])+list.map((label,i)=>'<div class="stat">'+label+btn('wear:'+k+':'+i,p[k]===p.shop[k][i]?'Đang dùng':p.owned.includes(k+i)?'Trang bị':'250 vàng','',p[k]===p.shop[k][i])+'</div>').join('')+btn('wear:'+k+':-1','Mặc định'))).join('')+'</div>'}
function draw(){
 hide();$('wallet').innerHTML='<b>'+p.coins+' VÀNG</b> '+p.gems+' KC <small id="ping">– ms</small>'+btn('settings','Cài đặt')+btn('profile','Hồ sơ');
 document.querySelector('nav').innerHTML=labels.map((s,i)=>btn('tab:'+i,s,tab===i?'active':'')).join('');
 $('page').innerHTML=[home,campaign,tower,online,roster,()=>title('Ngoại hình','Cửa hàng')+storefront()][tab]();
 if(!tab)portrait($('model'),p.card,prefs).catch(e=>toast(e.message));
 const start=performance.now();api('ping').then(()=>{if($('ping'))$('ping').textContent=Math.round(performance.now()-start)+' ms'}).catch(()=>{})
}
function buffs(){popup(title('Tầng hoàn thành','Chọn một bùa')+row(gifts.map((s,i)=>btn('buff:'+i,s)).join('')))}
function settings(){
 const keys=[['KeyA','KeyD','KeyW','KeyS','KeyJ','KeyK','KeyU','KeyL','KeyQ'],['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Numpad1','Numpad2','Numpad0','Numpad3','Numpad5']];
 popup(title('Thiết lập máy','Cài đặt')+row(['sound','shadow','ringOut'].map((k,i)=>'<label><input type="checkbox" id="'+k+'" '+(prefs[k]?'checked':'')+'>'+['SFX','Bóng đổ','Ring Out offline'][i]+'</label>').join(''))+
 row(pick('resolution',[.75,1,1.25].map(n=>[n,n+'×']),prefs.resolution)+pick('bo',[[3,'BO3'],[5,'BO5']],prefs.bo)+pick('seconds',[30,60,99,120].map(n=>[n,n+' giây']),prefs.seconds))+
 '<hr>'+duo(keys.map((ks,i)=>panel(tag('P'+(i+1))+ks.map((k,j)=>'<div class="stat">'+['Trái','Phải','Lên','Xuống','P','K','B','G','Drive'][j]+'<button data-bind="'+i+':'+k+'">'+(prefs.keys[i][k]||k)+'</button></div>').join(''))).join(''))+row(btn('save','Lưu','primary')+btn('defaults','Phím mặc định')+btn('close','Đóng')))
 for(const b of dialog.querySelectorAll('[data-bind]'))b.onclick=()=>{b.textContent='Bấm phím';b.onkeydown=e=>{e.preventDefault();if(!['F1','F2','F3','Escape'].includes(e.code))b.textContent=e.code;b.onkeydown=null}}
}
function save(){
 const map=[{},{}],seen=new Set();
 for(const el of dialog.querySelectorAll('[data-bind]')){
  const [i,k]=el.dataset.bind.split(':'),v=el.textContent;
  if(seen.has(v)||v.includes(' '))throw Error('Phím bị trùng hoặc chưa gán');
  seen.add(v);map[i][k]=v;
 }
 prefs.keys=map;
 for(const k of ['resolution','bo','seconds'])prefs[k]=+$(k).value;
 for(const k of ['sound','shadow','ringOut'])prefs[k]=$(k).checked;
 localStorage.settings=JSON.stringify(prefs)
}

let current,room='',net=null,countdown;
const showResult=(heading,text,buttons)=>popup(tag('Kết quả')+'<h2>'+heading+'</h2><p>'+esc(text)+'</p>'+row(buttons+btn('leave','Về sảnh')));
async function leave(target=0){
 clearInterval(countdown);disconnect();net=null;close();current=null;frame.src='about:blank';window.fight=null;
 document.body.classList.remove('playing');$('arena').hidden=true;tab=target;await refresh();draw()
}
async function enter(spec,ticket=null,network=null){
 hide();close();net=network;
 const online=!!network,mode=spec.mode;
 const cards=network?.cards||[{...p.card,hero:spec.hero},{name:mode==='offline'?'Player 2':name(spec.enemy),hero:spec.enemy,title:mode==='boss'?'Boss':'Đối thủ',rank:'CPU',elo:'—',streak:0,border:'default'}];
 const match=current={...spec,prefs,cards,network,finish,escape,trial:mode==='trial'?move[spec.hero].tested[spec.index]:null};
 window.fight=match;
 document.body.classList.add('playing');$('arena').hidden=false;
 $('strip').innerHTML=btn('leave','Về sảnh')+'<b>'+esc(mode.toUpperCase())+' / '+spec.stage+(online?' · P'+(network.side+1):'')+'</b>'+btn('pauseGame',online?'Thoát':'Esc · Tạm dừng');
 popup(tag('Challenger / '+spec.stage)+duo(cards.map(card).join(''))+'<h2 style="text-align:center;margin-top:14px">VS</h2>');
 match.hold=true;frame.src='/index.html?arena='+Date.now();
 setTimeout(()=>{if(current===match){match.hold=false;close();frame.contentWindow.focus()}},2400);
 function escape(){
  if(current!==match)return;
  if(online){popup('<h2>Rời trận?</h2><p>Trận online vẫn tiếp tục.</p>'+row(btn('resume','Tiếp tục')+btn('leave','Rời trận')));return}
  match.hold=true;
  popup(title('Esc','Tạm dừng')+row(btn('resume','Tiếp tục','primary')+btn('leave','Về sảnh')))
 }
 async function finish(out){
  if(current!==match)return;
  if(online){network.end(out);popup('Đang đối chiếu kết quả…');return}
  let message='',buttons=btn('again','Đấu lại','primary');
  if(ticket){
   popup('Đang xác minh trận đấu…');
   try{
    const r=await api('finish',{id:ticket.id,inputs:out.inputs});p=r.profile;
    if(current!==match)return;
    const a=r.result;
    message=a.gems!=null?[(a.stars?'★'.repeat(a.stars):''),a.coins?'+'+a.coins+' vàng':'','+'+a.gems+' KC',a.core?type[a.core.kind]+' · '+quality[a.core.rarity-1]:''].join('  '):'Chưa nhận thưởng';
    if(mode==='campaign'&&out.winner===0&&spec.index<14)buttons+=btn('begin:campaign:'+(spec.index+1),'Ải tiếp theo');
    if(mode==='tower'&&p.tower?.choose)buttons=btn('towerGift','Chọn bùa','primary')
   }catch(e){message=e.message}
  }
  showResult(out.winner===0?'Chiến thắng':'Thất bại',message,buttons)
 }
}
function lobby(msg){
 room=msg.room;
 clearInterval(countdown);
 popup(tag(room?'Phòng '+room:'Ghép trận / '+msg.mode)+duo(msg.cards.map(card).join('')+(msg.cards.length<2?panel('Đang chờ đối thủ…'):''))+
 '<p id="clock"></p>'+row((room?btn('copy','Sao chép link'):'')+btn('ready',msg.ready.includes(msg.side)?'Đã sẵn sàng':'Sẵn sàng','primary',msg.cards.length<2||msg.ready.includes(msg.side))+btn('cancel','Hủy')));
 if(msg.deadline)countdown=setInterval(()=>{if($('clock'))$('clock').textContent='Xác nhận trong '+Math.max(0,Math.ceil(msg.deadline-Date.now()/1000))+' giây'},100)
}
function join(mode,code=''){
 popup('Đang kết nối… '+btn('cancel','Hủy'));
 net=connect(token,p.hero,mode,code,{lobby,enter,done:async(w,side)=>{
  await refresh();showResult(w===side?'Chiến thắng':'Thất bại','Đã xác minh · '+p.card.rank+' · '+p.card.elo+' RP',btn('requeue','Đấu lại BO3'))
 },error:msg=>{if(current)showResult('Trận đã dừng',msg,'');else{close();toast(msg)}}})
}
async function handle(id){
 const [k,v,i]=id.split(':');
 if(k==='tab'){tab=+v;focus=p.hero;close();draw();return}
 if(k==='focus'){focus=v;draw();return}
 if(k==='levelpick'){level=+v;draw();return}
 if(k==='profile')return popup(title('Guest','Hồ sơ')+row('<input maxlength="20" id="nick" value="'+esc(p.name)+'">'+btn('name','Đổi tên')+btn('close','Đóng')));
 if(k==='close')return close();
 if(k==='settings')return settings();
 if(k==='defaults'){prefs.keys=[{},{}];return settings()}
 if(k==='save'){save();close();draw();return}
 if(k==='fight')return popup(title('Chọn chế độ','Đấu')+row(btn('tab:1','Chiến dịch','primary')+btn('training','Luyện tập')+btn('offline','Đấu 2P')+btn('tab:3','Online')+btn('close','Đóng')));
 if(k==='training'||k==='offline')return popup(title('Chỉ số chuẩn',k==='training'?'Luyện tập':'Đấu 2P')+row(heroPick('ha',p.hero,true)+heroPick('hb','ALI',true)+pick('stage',stages.map(s=>[s.code,s.name]),'ST0'))+'<hr>'+row(btn('local:'+k,'Bắt đầu','primary')+btn('close','Đóng')));
 if(k==='local')return enter({hero:$('ha').value,enemy:$('hb').value,stage:$('stage').value,mode:v==='training'?'practice':'offline',mods:prefs});
 if(k==='trials')return popup(title(name(p.hero),'Combo Trials')+row(move[p.hero].tested.map((a,j)=>btn('begin:trial:'+j,a.buttons.join(' → ')+(p.claimed.includes(p.hero+':'+j)?' · Đã nhận':' · 5 KC'))).join('')+btn('close','Đóng')));
 if(k==='leave')return leave();
 if(k==='pauseGame')return current.escape();
 if(k==='resume'){close();current.hold=false;frame.contentWindow.focus();return}
 if(k==='buffs')return buffs();
 if(k==='towerGift'){await leave(2);return buffs()}
 if(k==='again'){
  if(['offline','practice'].includes(current.mode))return enter({...current});
  return handle('begin:'+current.mode+':'+current.index)
 }
 if(k==='begin'){
  const ticket=await act('begin',{mode:v,index:+i,hero:v==='tower'&&p.tower?p.tower.hero:p.hero});
  return enter(ticket.spec,ticket)
 }
 if(k==='net')return join(v);
 if(k==='join'){const code=$('invite').value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(code))throw Error('Cần mã phòng 6 ký tự');return join('room',code)}
 if(k==='ready')return net.ready();
 if(k==='copy'){await navigator.clipboard.writeText(location.origin+'/?room='+room);$('clock').textContent='Đã sao chép';return}
 if(k==='cancel'){disconnect();close();return}
 if(k==='requeue'){const m=net.mode;await leave(3);return join(m)}
 let result;
 if(k==='name')result=await act('name',{name:$('nick').value});
 else if(k==='selectOnline')await act('select',{hero:$('chosen').value});
 else if(k==='wear')await act(k,{kind:v,index:+i});
 else if(['sweep','buff','daily','achievement','abandon'].includes(k))result=await act(k,{index:Number(v)||0});
 else result=await act(k,{hero:focus,gems:v==='g',index:Number(v)||0});
 close();draw();
 if(result?.coins)toast('+'+result.coins+' vàng · '+type[result.core.kind]);
}
document.onclick=async e=>{
 const id=e.target.closest('[data-do]')?.dataset.do;if(!id||busy)return;
 busy=true;
 try{await handle(id)}catch(err){if(dialog.open){let el=dialog.querySelector('.error')||dialog.appendChild(document.createElement('p'));el.className='error';el.textContent=err.message}else toast(err.message)}
 finally{busy=false}
};
dialog.oncancel=e=>{e.preventDefault();if(current){if(dialog.querySelector('[data-do=resume]'))handle('resume')}else{disconnect();close()}};
window.onkeydown=e=>{if(e.key==='Escape'&&current&&!dialog.open)current.escape()};
try{
 if(!token)token=localStorage.guestToken=(await api('guest',{})).token;
 await refresh();focus=p.hero;draw();
 const code=new URLSearchParams(location.search).get('room');
 if(code&&/^[A-Z0-9]{6}$/.test(code)){tab=3;draw();$('invite').value=code;join('room',code)}
}catch(e){$('page').textContent=e.message}

