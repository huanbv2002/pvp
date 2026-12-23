import {fixture,root} from './fixture.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=p=>readFileSync(root+p),core=await fixture(),data=process.argv.includes('--extend')?JSON.parse(readFileSync(new URL('../web/move-lists.json',import.meta.url))):{};
const roster=JSON.parse(read('manifest.json')).characters;
const dir={0:'',1:'8',2:'6',3:'9',4:'2',6:'3',8:'4',9:'7',12:'1'};
function token(v,src){
 if(src===7)return [dir[v>>12],'(P+K|P+G)'].filter(Boolean).join('+');
 if(v&0xf17||!(v>>12 in dir))return null;
 return [dir[v>>12],v&128?'P':'',v&64?'K':'',v&32?'B':'',v&8?'G':''].filter(Boolean).join('+')||'neutral';
}
const masks={'2':16384,'3':24576,'6':8192,'4':32768,'1':49152,P:128,K:64,B:32,G:8};
function pads(seq){return seq.map(x=>x.split('+').reduce((a,k)=>a|masks[k],0))}
for(const {code,name} of roster){
 const b=read('engine/'+code+'1P.ANI'),act=read('engine/'+code+'.ACT'),u=p=>b.readUInt16LE(p),d=p=>b.readUInt32LE(p);
 for(const f of ['human','beast']){const p='characters/'+code+'_1P_'+f+'.glb';core.file(p,read(p))}
 const commands=[],chains=[],tested=[];
 for(let i=0;i<32;i++){
  const p=d(12)+16*i,flags=d(p);if(!flags)break;
  const steps=[];
  for(let q=d(p+12);u(q+4);q+=10){
   steps.push({hold:u(q),miss:u(q+2),source:u(q+4),mask:u(q+6),value:u(q+8)});
  }
  const id=u(p+4),buttons=steps.map(s=>token(s.value,s.source));
  commands.push({id,name:null,type:flags&128?'throw':flags&32?'special':'context',flags,offset:p,window:u(p+8),life:u(p+6),param:u(p+10),steps,buttons,source:'ANI'});
 }
 for(let i=0;i<36;i++){
  const offset=d(d(16)+i*4);if(!offset)break;
  let q=offset;const ops=[];
  while(u(q)){
   const op=u(q),n=op===1?(u(q+2)&16384?2+(u(q+2)&4095):2):[0,0,5,2,3][op];
   if(!n)throw Error(code+' op '+op);
   const words=Array.from({length:n},(_,k)=>u(q+2*k));
   ops.push({words,...(op===2?{button:token(words[4],words[2])}:{})});q+=n*2;
  }
  chains.push({offset,ops,source:'ANI',type:'cancel'});
 }
 const foe=code==='ALI'?'YUG':'ALI';
 core.init(code,foe,'ST0',false);
 function trial(seq,beast=false,gap=1){
  core.reset();let combo=0,launch=null,drive=false,morph=false,gain=0,air=false,action=0;
  const inputs=pads(seq);
  for(let i=0;i<563;i++){
   const k=i-443;
   let a=i===330&&beast?32:i>=410&&i<437?8192:k>=0&&k%gap===0?inputs[k/gap]||0:0;
   const s=core.step(a,i>=410?32768:0),[f,g]=s.fighters;
   if(i===400)morph=!!f.form;
   if(k<0)continue;
   if(k===inputs.length-1||k===inputs.length)action=f.action;
   drive ||= !!(f.flags[6]&32768);
   for(const e of s.hits)if(!e.guarded&&e.attacker===0){combo=Math.max(combo,f.combo);if(e.launch!=null)launch=e.launch;}
   if(launch!=null&&!g.grounded)air=true;
  }
  return {combo,launch,air,drive,morph,action};
 }
 if(process.argv.includes('--extend')){
  const entry=data[code];
  for(const cmd of entry.commands.filter(c=>c.id===143&&c.type!=='drive')){
   const seq=cmd.buttons.slice(0,-1);seq[seq.length-1]+='+B';
   for(const gap of [1,2,3])if(trial(seq,true,gap).drive){cmd.type='drive';cmd.verified='WASM F6C 0x8000';cmd.example=seq;break}
  }
  for(const chain of entry.chains){
   const first=chain.ops[0].words;
   const start={0:'P',16:'K',1:'6+P',17:'6+K',2:'4+P',18:'4+K',3:'2+P',19:'2+K'}[first[1]&4095];
   if(first[0]!==1||first[1]&16384||!start)continue;
   const seq=[start,...chain.ops.filter(o=>o.words[0]===2).map(o=>o.button)];
   if(seq.length>1&&seq.slice(1).every(b=>b&&/^[1-9PK+]+$/.test(b)))chain.inferred=seq;
  }
  for(const seq of [['P','P'],['P','K'],['K','K'],['K','P'],['P','P','P'],['P','P','K']]){
   if(entry.tested.filter(x=>x.type==='combo').length>=2)break;
   if(entry.tested.some(x=>String(x.buttons)===String(seq)))continue;
   for(const gap of [9,12]){
    const t=trial(seq,false,gap);
    if(t.combo>=seq.length){entry.tested.push({type:'combo',name:null,buttons:seq,source:'WASM',gap,hits:t.combo});break}
   }
  }
  if(!entry.tested.some(x=>x.type==='launch')){
   for(const beast of [false,true]){
    for(const seq of [['P','P','P'],['K','K'],['P','K'],['2+K'],['1+K'],['1+P'],['3+K'],['3+P'],['6+K'],['6+P'],['4+K'],['4+P'],['B'],['6+B'],['3+B'],['4+B'],['2','3','6','P'],['2','1','4','K'],['2','3','6','K'],['2','1','4','P']]){
     const gap=seq[0]==='P'||seq[0]==='K'?12:1;
     const t=trial(seq,beast,gap);
     if(t.air){entry.tested.push({type:'launch',name:null,buttons:seq,source:'WASM',kind:t.launch,beast,gap});break}
    }
    if(entry.tested.some(x=>x.type==='launch'))break;
   }
  }
  console.log(code,entry.tested.map(x=>x.buttons.join(' ')),entry.commands.filter(x=>x.type==='drive').length);
  writeFileSync(new URL('../web/move-lists.json',import.meta.url),JSON.stringify(data));continue;
 }
 const drives=commands.filter(x=>x.flags&0x80000&&[143,222,223].includes(x.id));
 for(const cmd of drives){
  const result=trial(cmd.buttons,true);assert.ok(result.morph,code);
  if(result.drive){cmd.type='drive';cmd.verified='WASM F6C 0x8000'}
 }
 tested.push({type:'transform',buttons:['B'],source:'WASM',name:null});
 for(const seq of [['P','P','P'],['P','K'],['K','K'],['P','P'],['P','P','K']]){
  const t=trial(seq,false,16);
  if(t.combo>=seq.length)tested.push({type:'combo',name:null,buttons:seq,source:'WASM',gap:16,hits:t.combo});
  if(tested.length>=3)break;
 }
 for(const seq of [['3+K'],['3+P'],['6+K'],['6+P'],['2','3','6','P'],['2','1','4','K'],['2','3','6','K'],['2','1','4','P'],['2','3','6','B'],['2','1','4','B'],['4+K'],['4+P'],['6','6+K'],['6','6+P']]){
  const t=trial(seq);
  if(t.air){tested.push({type:'launch',name:null,buttons:seq,source:'WASM',kind:t.launch});break}
 }
 data[code]={name,actCount:act.readUInt32LE(4),commands,chains,tested};
 console.log(code,commands.length,chains.length,drives.map(x=>x.type),tested.map(x=>x.type+' '+x.buttons));
 writeFileSync(new URL('../web/move-lists.json',import.meta.url),JSON.stringify(data));
}
