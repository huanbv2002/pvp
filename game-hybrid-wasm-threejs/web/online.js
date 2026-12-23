let socket;
export function disconnect(){const old=socket;socket=null;old?.close()}
export function connect(token,hero,mode,room,ui){
 disconnect();
 const ws=socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws');
 const send=obj=>ws.send(JSON.stringify(obj));
 let settled=false,frame=0;
 const inputs=[new Map(),new Map()];
 const net={mode,side:0,cards:[],playing:false,
  ready:()=>send({type:'ready'}),loaded:()=>send({type:'loaded'}),
  pads(pad){
   if(!net.playing)return null;
   const other=inputs[1-net.side];
   if(frame>=3&&!other.has(frame))return null;
   inputs[net.side].set(frame+3,pad);
   send({type:'input',frame:frame+3,pad});
   const pair=inputs.map(map=>{const v=map.get(frame)||0;map.delete(frame);return v});
   frame++;return pair
  },
  end({winner,checksum}){net.playing=false;send({type:'end',winner,checksum,frame})}
 };
 ws.onopen=()=>send({token,hero,mode,room});
 ws.onmessage=e=>{
  if(socket!==ws)return;
  const m=JSON.parse(e.data);
  if(m.type==='lobby'){net.side=m.side;net.cards=m.cards;ui.lobby(m)}
  if(m.type==='load')ui.enter({mode,hero:m.heroes[0],enemy:m.heroes[1],stage:m.stage,mods:{}},null,net);
  if(m.type==='go')net.playing=true;
  if(m.type==='input')inputs[1-net.side].set(m.frame,m.pad);
  if(m.type==='result'){settled=true;ui.done(m.winner,net.side)}
  if(m.type==='closed'){if(!settled)ui.error(m.reason);settled=true;ws.close()}
 };
 ws.onclose=()=>{if(socket===ws&&!settled)ui.error('Mất kết nối phòng đấu')};
 return net
}

