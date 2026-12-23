import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const dir=await mkdtemp(join(tmpdir(),'br2-browser-'));
const proc=spawn(edge,['--headless=new','--no-first-run','--no-default-browser-check',
  '--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  '--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;
try{
  let port;
  for(let i=0;i<100;i++){
    try{port=Number((await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{}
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
    if(m.method==='Log.entryAdded' && m.params.entry.level==='error')errors.push(m.params.entry.text);
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const n=++id;
    const timeout=setTimeout(()=>{pending.delete(n);reject(Error('Timeout '+method));},12000);
    pending.set(n,{resolve:r=>{clearTimeout(timeout);resolve(r);},reject:e=>{clearTimeout(timeout);reject(e);}});
    ws.send(JSON.stringify({id:n,method,params}));
  });
  const evaluate=async expression=>{
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable');await send('Log.enable');await send('Page.enable');
  await send('Page.navigate',{url:'http://localhost:8086/'});
  let ready=false;
  for(let i=0;i<150;i++){await delay(200);if(await evaluate('!!window.gameDiagnostics')){ready=true;break;}}
  if(!ready)throw Error('Game did not initialize. '+await evaluate('document.body.innerText')+' '+errors.join(' | '));
  const before=await evaluate('gameDiagnostics.ticks');
  await send('Input.dispatchKeyEvent',{type:'keyDown',code:'F1',key:'F1'});
  await send('Input.dispatchKeyEvent',{type:'keyUp',code:'F1',key:'F1'});
  await delay(150);
  if(!await evaluate("!document.getElementById('debugText').hidden && document.getElementById('debugText').textContent.includes('P1')"))
    throw Error('F1 overlay did not open');
  await send('Input.dispatchKeyEvent',{type:'keyDown',code:'F1',key:'F1'});
  await send('Input.dispatchKeyEvent',{type:'keyUp',code:'F1',key:'F1'});
  if(!await evaluate("document.getElementById('debugText').hidden"))throw Error('F1 overlay did not close');
  await evaluate("document.getElementById('mode').click()");
  await evaluate("document.getElementById('reset').click(); gameDiagnostics.fighters[0].x=-.475; gameDiagnostics.fighters[1].x=.475");
  await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyJ',key:'j'});
  await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyJ',key:'j'});
  await delay(650);
  const result=await evaluate("({ticks:gameDiagnostics.ticks,glError:gameDiagnostics.renderer.getContext().getError(),drawCalls:gameDiagnostics.renderer.info.render.calls,notice:document.getElementById('notice').textContent,metrics:document.getElementById('metrics').textContent,states:gameDiagnostics.fighters.map(f=>f.state),hp:gameDiagnostics.fighters.map(f=>f.hp),maxHp:gameDiagnostics.fighters.map(f=>f.maxHp)})");
  console.log(JSON.stringify({before,...result,errors},null,2));
  if(process.argv.includes('--screenshot')){
    const shot=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(new URL('../browser-smoke.png',import.meta.url),Buffer.from(shot.data,'base64'));
  }
  if(result.ticks<=before || result.glError || !result.drawCalls || result.hp[1]>=result.maxHp[1] || errors.length)process.exitCode=1;
  try{await send('Browser.close');}catch{}
}finally{
  ws?.close();proc.kill();
  await delay(800);
  try{await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:300});}catch{}
}
