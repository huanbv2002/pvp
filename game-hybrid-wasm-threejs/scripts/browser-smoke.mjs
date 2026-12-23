import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const dir=await mkdtemp(join(tmpdir(),'br2-browser-'));
const helper=fileURLToPath(new URL('./edge-job.py',import.meta.url));
const proc=spawn('python',[helper,edge,'--headless=new','--mute-audio','--no-first-run','--no-default-browser-check',
  '--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  '--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{windowsHide:true,stdio:['pipe','ignore','inherit']});
let ws,ended=false;
const closed=new Promise(resolve=>{
 proc.once('error',err=>{console.error(err);resolve(-1)});
 proc.once('close',code=>{ended=true;resolve(code)});
});
function stop(){proc.stdin.end()}
for(const signal of ['SIGINT','SIGTERM','SIGBREAK']){
 process.once(signal,()=>{stop();process.exit(signal==='SIGINT'?130:1)});
}
const deadline=setTimeout(()=>{
 console.error('Edge smoke test exceeded five minutes');
 stop();process.exit(1);
},300000).unref();
try{
  let port;
  for(let i=0;i<100;i++){
    try{port=Number((await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{}
    if(ended)throw Error('Edge job exited before startup');
    await delay(200);
  }
  if(!port)throw Error('Edge did not expose its local test page');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let id=0;const pending=new Map(),errors=[];
  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}
    if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
    if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args.map(x=>x.value||x.description||'').join(' '));
    if(m.method==='Log.entryAdded' && m.params.entry.level==='error')errors.push(m.params.entry.text);
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const n=++id;
    const timeout=setTimeout(()=>{pending.delete(n);reject(Error('Timeout '+method));},45000);
    pending.set(n,{resolve:r=>{clearTimeout(timeout);resolve(r);},reject:e=>{clearTimeout(timeout);reject(e);}});
    ws.send(JSON.stringify({id:n,method,params}));
  });
  const evaluate=async expression=>{
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable');await send('Log.enable');await send('Page.enable');
  if(process.env.LOBBY_TEST){
   const {lobbyCheck}=await import('./lobby-check.mjs');
   await lobbyCheck({send,evaluate,delay,errors,writeFile});
  }else{
  await send('Emulation.setDeviceMetricsOverride',{width:800,height:580,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'http://localhost:8087/?test'});
  let ready=false;
  for(let i=0;i<300;i++){await delay(200);if(await evaluate('!!window.gameDiagnostics?.ready')){ready=true;break;}}
  if(!ready)throw Error('Game did not initialize: '+await evaluate('document.body.innerText')+' '+errors.join(' | '));
  const coverage=await evaluate('('+cityCoverage.toString()+')()');
  console.log('ST0 pixels',coverage);
  if(coverage.error||coverage.after.some(x=>x!==0)||coverage.before.some(x=>x<100))throw Error('City pavement coverage');
  if(!process.env.CITY_ONLY){
  if(process.env.EDGE_CLEANUP_TEST==='fail')throw Error('Intentional cleanup test');
  const before=await evaluate('gameDiagnostics.state.frame');
  const key=async(code,key,ms)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code,key});
    await delay(ms);await send('Input.dispatchKeyEvent',{type:'keyUp',code,key});};
  async function mouse(id){
    const pos=await evaluate("(()=>{const el=document.getElementById('"+id+"');el.scrollIntoView({block:'nearest'});const b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return {x,y,top:document.elementFromPoint(x,y)?.id}})()");
    console.log('mouse',id,pos);
    if(pos.top!==id)throw Error('covered '+id);
    for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:pos.x,y:pos.y,button:'left',clickCount:1});
    await delay(70);
  }
  await mouse('f3');
  await mouse('setup');
  if(!await evaluate("!document.querySelector('#lab').hidden"))throw Error('F3');
  await mouse('play');
  await delay(180);await mouse('pause');
  const pausedFrame=await evaluate('gameDiagnostics.state.frame');await delay(230);
  if(pausedFrame!==await evaluate('gameDiagnostics.state.frame'))throw Error('pause');
  await mouse('pause');
  let score;
  for(let i=0;i<160;i++){
   await delay(100);score=await evaluate("document.querySelector('#score').textContent");
   if(/PASS|FAIL/.test(score))break;
  }
  console.log('F3',score);
  if(!score.includes('PASS')||!score.includes('2 hit'))throw Error(score);
  await evaluate("let sel=document.getElementById('seq');sel.selectedIndex=Array.from(sel.options).findIndex(o=>o.text.startsWith('Yugo 1 '));sel.dispatchEvent(new Event('change'))");
  await mouse('loop'); await mouse('play');
  for(let i=0;i<200;i++){await delay(100);if(await evaluate("!!document.getElementById('previous').textContent"))break}
  const summary=await evaluate("document.getElementById('previous').textContent");
  console.log('Loop',summary);
  if(!summary.includes('Action 148'))throw Error('Yugo loop '+summary);
  await mouse('stop');await mouse('loop');await mouse('closeLab');await key('F3','F3',70);
  await mouse('refill');
  if(!await evaluate("gameDiagnostics.state.fighters.every(f=>f.hp===f.maxHp&&f.gauge===15359)"))throw Error('refill');
  await mouse('setup');await mouse('mode');await mouse('f1');
  await evaluate("sel.selectedIndex=Array.from(sel.options).findIndex(o=>o.text.startsWith('Yugo 3 '));sel.dispatchEvent(new Event('change'))");
  const ground=await evaluate("(()=>{const m=gameDiagnostics.stage.getObjectByName('ST0_pavement');return [m?.geometry.attributes.position.count,m?.material.map.image.width,gameDiagnostics.state.frame]})()");
  console.log('City pavement',ground);
  if(ground[0]!==120||!ground[1])throw Error('ST0 pavement');
  await mouse('play');
  let beast=false,live;
  for(let i=0;i<450;i++){
   await delay(100);
   live=await evaluate("[gameDiagnostics.state.frame,gameDiagnostics.state.fighters[0].form,document.getElementById('score').textContent,gameDiagnostics.state.fighters[1].hp]");
   if(live[0]<ground[2])throw Error('Unexpected reset '+live);
   beast ||= live[1]===1;
   if(/PASS|FAIL/.test(live[2]))break;
  }
  console.log('Live Yugo 3',beast,live);
  if(!beast||!/[1-9] hit/.test(live[2])||live[3]>=200)throw Error('Live playback '+live);
  await mouse('f1');await mouse('mode');await mouse('refill');
  await key('F3','F3',70);
  if(!await evaluate("document.querySelector('#lab').hidden"))throw Error('F3 close');
  await mouse('f1');await mouse('f1');await mouse('f2');await mouse('f2');

  await key('F1','F1',100);
  if(!await evaluate('gameDiagnostics.debug'))throw Error('F1 failed');
  await evaluate("document.getElementById('mode').click()");
  await delay(1500);await key('KeyD','d',400);await key('KeyW','w',150);
  await key('KeyJ','j',200);await key('KeyK','k',200);await key('KeyL','l',200);
  const result=await evaluate("({frame:gameDiagnostics.state.frame,round:gameDiagnostics.state.roundState,forms:gameDiagnostics.state.fighters.map(f=>f.form),hp:gameDiagnostics.state.fighters.map(f=>f.hp),glError:gameDiagnostics.renderer.getContext().getError(),calls:gameDiagnostics.renderer.info.render.calls,debug:gameDiagnostics.debug})");
  console.log(await evaluate("gameDiagnostics.regression()"));
  const effects=await evaluate('gameDiagnostics.testEffects()');
  console.log(JSON.stringify({before,...result,effects,errors},null,2));
  if(!effects.count||effects.glError)process.exitCode=1;
  await evaluate("document.querySelector('#p1').value='RON';document.querySelector('#p1').dispatchEvent(new Event('change'))");
  for(let i=0;i<100;i++){await delay(100);if(await evaluate("gameDiagnostics.ready && document.getElementById('moves').textContent.includes('Shenlong')"))break;}
  const guide=await evaluate("document.getElementById('moves').innerText");
  console.log(guide);
  if(!guide.includes('Shenlong')||!guide.includes('Alice')||!guide.includes('J+K+U')||!guide.includes('Num1+Num2+Num0'))throw Error('guide');
  for(let i=0;i<350;i++){await delay(100);if(await evaluate("gameDiagnostics.state.roundState===4 && gameDiagnostics.state.frame>330"))break;}
  console.log('Before U',await evaluate('[gameDiagnostics.state.frame,gameDiagnostics.state.roundState,document.activeElement.id]'));
  await key('KeyU','u',65);
  for(let i=0;i<50;i++){await delay(100);if(await evaluate("gameDiagnostics.state.fighters[0].form===1"))break;}
  if(!await evaluate("gameDiagnostics.state.fighters[0].form===1"))throw Error('Shenlong morph');
  console.log('Shenlong U OK');
  const shot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(new URL('../browser-smoke.png',import.meta.url),Buffer.from(shot.data,'base64'));
  if(result.frame<=before||result.glError||!result.calls||errors.length)process.exitCode=1;
  }
  }
  try{await send('Browser.close');}catch{}
}finally{
  clearTimeout(deadline);
  stop();
  try{ws?.close()}catch{}
  const fallback=setTimeout(()=>proc.kill(),8000).unref();
  const code=await closed;
  clearTimeout(fallback);
  if(code!==0){console.error('Edge job exit',code);process.exitCode=1}
  try{await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:200})}
  catch(error){console.warn('Profile cleanup failed',error.message)}
}

async function cityCoverage(){
 const T=await import('/vendor/three.module.js'),r=gameDiagnostics.renderer;
 const scene=new T.Scene(),stage=gameDiagnostics.stage.clone(true);
 scene.add(stage);scene.background=new T.Color(0xff00ff);
 const floor=stage.getObjectByName('ST0_pavement');
 const target=new T.WebGLRenderTarget(128,128),old=r.getRenderTarget(),data=new Uint8Array(128*128*4);
 function measure(visible){
  floor.visible=visible;
  return [[6.5,0],[-6.5,0],[0,6.5],[0,-6.5]].map(([x,z])=>{
   const cam=new T.OrthographicCamera(-.9,.9,.9,-.9,.01,10);
   cam.up.set(0,0,-1);cam.position.set(x,3,z);cam.lookAt(x,-1,z);
   r.setRenderTarget(target);r.render(scene,cam);
   r.readRenderTargetPixels(target,0,0,128,128,data);
   let empty=0;
   for(let i=0;i<data.length;i+=4)if(data[i]===255&&data[i+1]===0&&data[i+2]===255)empty++;
   return empty;
  });
 }
 try{return {before:measure(false),after:measure(true),error:r.getContext().getError()}}
 finally{r.setRenderTarget(old);target.dispose()}
}
