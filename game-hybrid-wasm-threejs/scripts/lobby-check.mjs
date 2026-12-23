export async function lobbyCheck({send,evaluate,delay,errors,writeFile}){
 await send('Emulation.setDeviceMetricsOverride',{width:1366,height:800,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://localhost:8087/'});
 async function wait(expr){
  for(let n=0;n<400;n++){await delay(120);if(await evaluate(expr))return}
  throw Error(expr+' '+await evaluate('document.body.innerText.slice(0,900)')+' '+errors.join(' '))
 }
 async function click(id){
  await evaluate("document.querySelector('[data-do=\""+id+"\"]').click()");
  await delay(230);
 }
 await wait("document.querySelector('#model canvas')?.width>300");
 await delay(750);
 const screen=await send('Page.captureScreenshot',{format:'png'});
 await writeFile('scripts/lobby.png',Buffer.from(screen.data,'base64'));
 console.log('Lobby GL',await evaluate("document.querySelector('#model canvas').getContext('webgl2').getError()"));
 for(const tab of [1,2,3,4,5,0]){
  await click('tab:'+tab);
  console.log(tab,await evaluate("document.getElementById('page').innerText.slice(0,65)"))
 }
 await click('settings');await click('save');await click('tab:1');await click('begin:campaign:1');
 await wait("document.querySelector('iframe').contentWindow.gameDiagnostics?.state.frame>350");
 const data=await evaluate("(()=>{let d=document.querySelector('iframe').contentWindow.gameDiagnostics;return [d.state.frame,d.state.modifiers,d.state.fighters[1].maxHp,d.renderer.getContext().getError()]})()");
 console.log('Campaign',data,'errors',errors);
 if(data[3]||!data[1].pve||data[2]!==130||errors.length)throw Error('Battle failed');
 await click('pauseGame');await click('resume');await click('leave');
 await wait("!document.body.classList.contains('playing')");
 console.log('PASS')
}
