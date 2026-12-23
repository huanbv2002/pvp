import {createScene} from './scene.js';
import {Fighter} from './fighter.js';
import {resolveThrows} from './throws.js';
import {measurePair} from './measure.js';
import {resolveHit,applyHit,constrain,readRing,comboFlags,selectTrades} from './combat.js';
import {Input} from './input.js';
import {SimpleAI} from './ai.js';
import {GameAudio} from './audio.js';
import {UI} from './ui.js';
import {loadOriginal} from './original-data.js';
import {OriginalHud} from './original-hud.js';
import {Trig} from './motion.js';
import {DebugOverlay} from './debug.js';

const STEP=1/60, fighters=[new Fighter(0),new Fighter(1)];
const input=new Input(),ai=new SimpleAI();
let aiMode=true,timer=99*60,ticks=0,finished='',combo=0,comboTTL=0;
let world,audio,hud,ring,debug,accumulator=0,last=0,metricTime=0,renderCount=0;
let randomIndex=0,randomBytes;
function reset(){
  fighters.forEach(f=>f.reset());ring?.wallState?.reset(0,1);ai.reset();input.clear();
  timer=99*60;ticks=0;finished='';combo=0;comboTTL=0;accumulator=0;randomIndex=0;
  if(world)advance();
}
const ui=new UI({
  mode:()=>{aiMode=!aiMode;input.clear();ai.reset();},
  reset,
  mute:()=>{if(audio){audio.enabled=!audio.enabled;ui.mute(audio.enabled);if(audio.enabled)audio.unlock();}}
});
window.addEventListener('keydown',()=>audio?.unlock(),{once:true});
window.addEventListener('pointerdown',()=>audio?.unlock(),{once:true});
function advance(){
  fighters.forEach((f,i)=>{
    const other=fighters[1-i];
    f.facing=f.x<=other.x?1:-1;
    const pad=f.commands.pad,op=other.commands.pad;
    const events=f.advance({landed:f.y===0,opponentAir:other.y>0,ko:f.hp===0,
      full:f.gauge>=0x1e00,gauge:f.gauge,opponentCharacter:1-i,hitSound:f.hitSound,
      otherData:other.data,opponent:other,opponentVM:other.vm,opponentMirror:other.vm.mirror,ring,
      held:pad.held,pressed:pad.pressed,recent:pad.recent,long:pad.long,dbl:pad.dbl,
      opponentPad:op,opponentState:{y:other.y,move:other.vm.move,stun:other.stun,vertical:other.vm.motion.vertical},
      random:()=>randomBytes[randomIndex++&255]});
    for(const e of events){
      if(e.id!=null)audio.play(e.id,i,e.delay);
      if(e.opponentHitSound!=null)other.hitSound=e.opponentHitSound;
    }
    world.views[i].update(f,STEP);
  });
}
function tick(){
  if(!world)return;
  if(finished){if(fighters.some(f=>f.hp===0))advance();return;}
  ticks++;
  const controls=[input.read(0,!aiMode),aiMode?ai.read(fighters[1],fighters[0],ticks):input.read(1,true)];
  fighters.forEach((f,i)=>f.readInput(controls[i],fighters[1-i]));
  resolveThrows(fighters);
  fighters.forEach((f,i)=>f.decide(controls[i],fighters[1-i],ring));
  advance();
  const hits=selectTrades([
    resolveHit(fighters[0],fighters[1],world.views[0],world.views[1]),
    resolveHit(fighters[1],fighters[0],world.views[1],world.views[0])
  ]);
  for(const h of hits){
    applyHit(h);
    if(!h.blocked)h.att.comboHits++;
  }
  comboFlags(fighters);
  constrain(fighters,ring,world.views);
  fighters.forEach((f,i)=>world.views[i].update(f,0));
  measurePair(fighters,world.views);
  fighters.forEach(f=>{f.comboHits=f.comboCount;});
  timer=Math.max(0,timer-1);
  if(fighters.some(f=>f.hp===0)||timer===0)
    finished=fighters[0].hp===fighters[1].hp?'HÒA':fighters[0].hp>fighters[1].hp?'YUGO THẮNG':'ALICE THẮNG';
  input.endTick();
}
function frame(ms){
  if(!last)last=ms;
  const dt=Math.min(.1,(ms-last)/1000);last=ms;accumulator+=dt;
  while(accumulator>=STEP){tick();accumulator-=STEP;}
  debug.draw(fighters,world.views);world.render(fighters);hud.draw(fighters,Math.ceil(timer/60));
  ui.update(aiMode,finished);
  renderCount++;
  if(ms-metricTime>=1000){ui.metrics(Math.round(renderCount*1000/(ms-metricTime)),ticks);metricTime=ms;renderCount=0;}
  requestAnimationFrame(frame);
}
try{
  const data=await loadOriginal();randomBytes=data.tables.get('math.random_bytes').bytes;
  const trig=new Trig(data.tables.get('math.sin'),data.tables.get('math.rsqrt'),data.tables.get('math.atan'),data.tables.get('math.sqrt'));
  fighters.forEach((f,i)=>f.attach(data.fighters[i],trig));
  ring=readRing(data.tables);audio=new GameAudio(data.index);
  hud=new OriginalHud(document.getElementById('originalHud'),data.tables);
  await Promise.all([audio.load(),hud.load()]);
  world=await createScene(document.getElementById('view'));debug=new DebugOverlay(world.scene);
  reset();ui.notice('');
  window.gameDiagnostics={get ticks(){return ticks;},get fighters(){return fighters;},get renderer(){return world.renderer;}};
  requestAnimationFrame(frame);
}catch(e){ui.notice('Không tải được game · '+e.message);console.error(e);}

