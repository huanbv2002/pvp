import {game,managed,install,hold,check} from './session.js';
import {mapKeys} from './input.js';
import {Replay,choices} from "./replay.js?v=lab4";
import {guide,observe,db,translate} from "./beast.js?v=lab4";
import {Input} from "./input.js";
import {HealthTrace} from "./health.js";
import {Core} from "./core.js";
import {Render} from "./render.js?v=lab4";
import {AudioOut} from "./audio.js";
import {parseTables} from "./tables.js";
import {OriginalHud} from "./original-hud.js";
const $=id=>document.getElementById(id);
const get=async u=>{const r=await fetch(u);if(!r.ok)throw Error(u+" "+r.status);return r.arrayBuffer();};
const notice=$("notice"),input=new Input(),trace=new HealthTrace();let core,render,audio=new AudioOut(),state,hud,config,manifest,ai=true,debug=false,ready=false;
if(game){
 ai=!game.network&&game.mode!=='offline'&&game.mode!=='trial';
 audio.enabled=game.prefs.sound;
 mapKeys(game.prefs.keys);
 if(managed){
  for(const id of ['p1','p2','stage','mode','reset','f3'])$(id).hidden=true;
  if(game.trial){
    const el=document.createElement('b');
    el.textContent='TRIAL · '+translate(game.trial.buttons,0,false);
    $('mode').parentElement.prepend(el);
  }
 }
}
let restart=false,last=0,acc=0,loading=false,traceOn=false;const loaded=new Set();
async function bundle(url){
 const b=await get(url),v=new DataView(b),u=new Uint8Array(b),dec=new TextDecoder();let p=4;
 for(let i=0,n=v.getUint32(0,true);i<n;i++){
  const nl=v.getUint32(p,true),dl=v.getUint32(p+4,true);p+=8;
  const name=dec.decode(u.subarray(p,p+nl));p+=nl;
  if(!loaded.has(name)){core.file(name,u.subarray(p,p+dl));loaded.add(name);}p+=dl;
 }
}
function options(id,items,selected){
 const el=$(id);for(const item of items){const o=document.createElement("option");o.value=item.code;o.textContent=item.name||item.code;el.append(o);}el.value=selected;
}
let auto=null,paused=false,moves=[];
function showLab(){
 if(managed)return;
 $("lab").hidden=!$("lab").hidden;
 $("f3").setAttribute("aria-expanded",String(!$("lab").hidden));
 if(!$("lab").hidden)requestAnimationFrame(()=>$("lab").scrollIntoView({block:"nearest"}));
}
$("f3").onclick=$("closeLab").onclick=showLab;
$("tempo").oninput=()=>{$("tuned").checked=false};
$("tuned").onchange=()=>{$("tempo").disabled=$("tuned").checked};
function selectMove(){
 const m=moves[$("seq").selectedIndex];
 if(!m)return;
 $("previous").textContent="";
 $("tuned").disabled=!m.timing;
 $("tuned").checked=!!m.timing;
 $("tempo").disabled=!!m.timing;
 $("pattern").textContent=m.timing?"Khoảng nghỉ từng đòn (tick) "+m.timing.join(" / "):"";
 $("tempo").value=m.ref===2?7:m.gap||12;
 $("steps").textContent=translate(m.buttons,0,state.fighters[0].facingLeft);
}
function endAuto(){
 auto=null;paused=false;$("pause").textContent="Tạm dừng";
 core?.cpu(ai);input.clear();
}
function train(play,repeat=false){
 if(managed)return;
 const score=$("score");
 if(!ready){score.textContent=notice.textContent||"Đang tải";return;}
 try{
  endAuto();
  const reset=!play||repeat||$("setup").checked;
  if(reset){
   if(typeof core.e.br_training_reset!=="function")throw Error("WASM cũ. Hãy tải lại bằng Ctrl + F5.");
   core.e.br_training_reset();state=core.json();core.city.reset(state);trace.reset();
  }
  last=0;acc=0;
  if(!play){core.cpu(ai);score.textContent="Đã đặt lại vị trí, HP và nộ";return;}
  const move=moves[$("seq").selectedIndex],p=state.fighters[0];
  if(!move)throw Error("Hãy chọn chuỗi đòn");
  if(!reset&&state.fighters.some(f=>f.ko||f.ring_out))throw Error("Trận đã kết thúc. Bấm Đặt lại vị trí trước.");
  if(!reset&&move.beast&&!p.form&&p.gauge<7680)throw Error("Thiếu nộ. Bấm Đặt lại vị trí để nạp đầy.");
  const plan={...move,timing:$("tuned").checked?move.timing:null};
  const run=new Replay(plan,Math.min(120,Math.max(1,Math.round(+$("tempo").value)||12)));
  if(p.form&&move.beast){run.frames=run.frames.filter(x=>x.i!==-1);run.morphed=true;}
  run.wait=0;
  core.cpu(false);auto=run;
  $("previous").textContent="";
  score.textContent="Đang chạy · "+move.title;
 }catch(e){endAuto();score.textContent="Không chạy được · "+e.message;console.error(e)}
}
$("seq").onchange=()=>{endAuto();selectMove()};
$("play").onclick=()=>train(true);
$("refill").onclick=()=>train(false);
$("stop").onclick=()=>{endAuto();$("score").textContent="Đã dừng"};
$("pause").onclick=()=>{if(auto){paused=!paused;$("pause").textContent=paused?"Tiếp tục":"Tạm dừng"}};
async function start(){
 if(loading){restart=true;return;}endAuto();loading=true;ready=false;$("play").disabled=$("refill").disabled=true;notice.hidden=false;notice.textContent="Dang nap tran...";
 try{
  const a=$("p1").value,b=$("p2").value,st=$("stage").value;
  await bundle("/bundle?kind=scene&chars="+a+","+b+"&stage="+st);
  state=core.init(a,b,st,ai,100,game?.mode,game?.mods);
  moves=choices(a,db[a]);
  $("seq").replaceChildren(...moves.map(m=>new Option(m.title)));
  selectMove();$("score").textContent="Chạy từ vị trí hiện tại. P2 tiến tới nhận đòn. Lặp lại sẽ đặt lại trận giữa các lượt.";
  render.setVram(core.vram());
  await render.load([a,b],st,{...config,stageFile:loaded.has("stages/"+st+"_ot_v2.glb")?"/data/stages/"+st+"_ot_v2.glb":null});
  await audio.load(state.banks,parseTablesDummyDefs);install(render);
  input.clear();trace.reset();acc=0;last=0;ready=true;$("play").disabled=$("refill").disabled=false;notice.hidden=true;
 }catch(e){console.error(e);notice.textContent=e.message;}finally{loading=false;if(restart){restart=false;start();}}
}
let parseTablesDummyDefs={};
$("f1").onclick=()=>{debug=!debug;$("f1").setAttribute("aria-pressed",String(debug))};
$("f2").onclick=()=>{traceOn=!traceOn;$("health-trace").hidden=!traceOn;$("health-trace").textContent=trace.lines.map(x=>JSON.stringify(x)).join("\n")||"Chờ đòn đánh";$("f2").setAttribute("aria-pressed",String(traceOn))};
window.addEventListener("keydown",e=>{
 if(game&&e.code==="Escape"){e.preventDefault();game.escape();return;}
 if(e.code==="F3"||e.key==="F3"){e.preventDefault();if(!e.repeat)showLab();return;}
 if(e.code==="F1"||e.code==="F2"){
  e.preventDefault();if(!e.repeat){
   $(e.code.toLowerCase()).click();
  }return;
 }
 if(e.repeat||e.target.matches?.("input[type=number]"))return;
 if(input.key(e.code,true,e.timeStamp))e.preventDefault();
 if(!e.repeat)audio.unlock();
});
window.addEventListener("keyup",e=>{if(input.key(e.code,false,e.timeStamp))e.preventDefault();});
window.addEventListener("blur",()=>input.clear());
window.addEventListener("pointerdown",()=>audio.unlock());
$("mode").onclick=()=>{endAuto();ai=!ai;core?.cpu(ai);$("mode").textContent=ai?"P2 AI":"2P";input.clear();};
$("reset").onclick=()=>{if(ready){endAuto();state=core.reset();acc=0;input.clear();trace.reset();}};
$("sound").onclick=()=>{audio.enabled=!audio.enabled;$("sound").textContent=audio.enabled?"Audio on":"Audio off";audio.unlock();};
for(const id of ["p1","p2","stage"])$(id).onchange=start;
function frame(ms){
 if(!last)last=ms;const dt=Math.min(.1,(ms-last)/1000);last=ms;
 if(ready){
  if(!paused&&!hold())acc=Math.min(.15,acc+dt);
  while(!hold()&&acc>=1/60){
   input.tick(ms-acc*1000+1000/60);
   const waiting=auto&&auto.tick===0&&state.roundState!==4;
   const pads=game?.network?game.network.pads(input.pad(0)):waiting?[0,0]:auto?auto.pads(state):[input.pad(0),ai?0:input.pad(1)],before=state;
   if(!pads)break;
   if(game?.trial)pads[1]=state.fighters[1].facingLeft?32768:8192;
   state=core.step(...pads);check(state,pads);
   if(waiting){
    $("score").textContent="Đang chờ hiệu lệnh bắt đầu trận…";
    if(++auto.wait>480){endAuto();$("score").textContent="Chưa vào trận. Hãy đặt lại vị trí.";}
   }else if(auto){
    auto.record(before,state);
    $("steps").textContent=translate(auto.move.buttons,0,state.fighters[0].facingLeft);
    $("score").textContent=[auto.result||"Đang chạy · "+auto.label,auto.tick+"/"+auto.frames.length+" tick","Action "+state.fighters[0].action,auto.hits+" hit","Chuỗi dài nhất "+auto.max,auto.damage+" sát thương",auto.drive+" Drive",auto.reason||""].filter(Boolean).join(" · ");
    $("progress").value=auto.tick/auto.frames.length;
    if(auto.result){
     if($("loop").checked){const summary=$("score").textContent;train(true,true);$("previous").textContent=summary;break;}
     endAuto();
    }
   }
   observe(before,state,pads);
   const rows=trace.record(state);
   if(traceOn&&rows.length){console.info("BR2 health",rows);$("health-trace").textContent=trace.lines.map(x=>JSON.stringify(x)).join("\n");}
   audio.play(state.sounds,state.banks);acc-=1/60;
  }
  render.draw(state,debug);guide(state);
  hud.draw(state.fighters.map(f=>({...f,name:manifest.characters.find(c=>c.code===f.code)?.name,beast:!!f.form,comboHits:f.combo})),Math.max(0,Math.ceil(state.timer/60)));
  if(debug){
   const ctx=hud.ctx;ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.font="14px monospace";ctx.fillStyle="#fff";
   state.fighters.forEach((f,i)=>ctx.fillText("P"+(i+1)+" action "+f.action+" anim "+f.anim+" key "+f.key+" "+f.frame+"/"+f.duration+" stun "+f.stun+" block "+f.guard+" "+(f.grounded?"ground":"air")+" input "+f.recent,12,160+i*20));ctx.restore();
  }
 }
 requestAnimationFrame(frame);
}
try{
 [manifest,config]=await Promise.all([fetch("/manifest.json").then(r=>r.json()),fetch("/config.json").then(r=>r.json())]);
 if(config.uiStylesheet){const l=document.createElement("link");l.rel="stylesheet";l.href=config.uiStylesheet;document.head.append(l);}
 options("p1",manifest.characters,game?.hero||"YUG");options("p2",manifest.characters,game?.enemy||"ALI");options("stage",manifest.stages,game?.stage||"ST0");
 core=await Core.create(await get("/core.wasm?v=lab4"));core.speed(config.attackSpeedPercent??100);await bundle("/bundle?kind=core");
 const tables=await get("/data/engine/tables.okt");const parsed=parseTables(tables);
 const index=JSON.parse(new TextDecoder().decode(await get("/data/engine/index.json")));parseTablesDummyDefs=index.sound_defs;
 render=new Render($("view"));hud=new OriginalHud($("hud"),parsed);await hud.load();
 $("mode").textContent=ai?"P2 AI":"2P";await start();window.gameDiagnostics={get state(){return state},get ready(){return ready},get debug(){return debug},get cityLog(){return core.city?.events},get healthLog(){return trace.lines},get renderer(){return render.renderer},get stage(){return render.stage},get playback(){return auto?.tick??null}};
 if(new URLSearchParams(location.search).has("test")){
  window.gameDiagnostics.regression=async()=> (await import("./regression.js")).run(core,render,hud);
  window.gameDiagnostics.testEffects=()=>{
   core.init($("p1").value,$("p2").value,$("stage").value,false);
   let count=0,glError=0;
   for(let i=0;i<700;i++){
    let a=0,b=0;
    if(i>180&&i<235){a=0x2000;b=0x8000;}
    if(i===250)a=0x1000;
    if(i>320&&i<550&&i%16===0)a=0x80;
    if(i>320&&i<550)b=0x2000;
    if(i>550&&i<650)a=0x20;
    state=core.step(a,b);
    if(state.effects.length&&!count){
     count=state.effects.length;render.draw(state,false);glError=render.renderer.getContext().getError();
    }
   }
   state=core.reset();return {count,glError};
  };
 }requestAnimationFrame(frame);
}catch(e){console.error(e);notice.textContent=e.message;}
