// Sony VAB / SPU-ADPCM, as described in formats/vab.rs.
const K=[[0,0],[60,0],[115,-52],[98,-55],[122,-60]];
export function decodeVab(buffer){
  const b=new DataView(buffer),a=new Uint8Array(buffer);
  const u16=p=>b.getUint16(p,true);
  if(String.fromCharCode(...a.slice(0,4))!=='pBAV')throw Error('Not a VAB bank');
  const programs=u16(0x12),count=u16(0x16),toneStart=0x820,tab=toneStart+programs*16*32;
  if(tab+512>buffer.byteLength)throw Error('Truncated VAB');
  const samples=[];let pos=tab+512;
  for(let i=1;i<=count;i++){
    const size=u16(tab+2*i)*8;samples.push(a.slice(pos,pos+size));pos+=size;
  }
  return {samples,tone(index){
    if(index>=programs*16)return null;
    const p=toneStart+index*32;
    return {volume:a[p+2],pan:a[p+3],center:a[p+4],fine:a[p+5],key:a[p+6],vag:u16(p+22)};
  }};
}
export function decodeSpu(bytes){
  const out=[];let s1=0,s2=0;
  for(let p=0;p+16<=bytes.length;p+=16){
    const shift=bytes[p]&15,[k0,k1]=K[Math.min((bytes[p]>>4)&7,4)];
    for(let j=2;j<16;j++)for(let n of [bytes[p+j]&15,bytes[p+j]>>4]){
      if(n>=8)n-=16;
      let v=shift<=12?(n<<12)>>shift:0;
      v=Math.max(-32768,Math.min(32767,v+((s1*k0+s2*k1+32)>>6)));
      out.push(v);s2=s1;s1=v;
    }
    if((bytes[p+1]&1)&&p>0)break;
  }
  return Float32Array.from(out,v=>v/32768);
}
export class GameAudio {
  constructor(index){this.index=index;this.enabled=true;this.ctx=null;this.banks=new Map();this.buffers=new Map();}
  async load(){
    const names=['COMMON_2.SND','COMMON_1.SND','STAGE_0.SND','CHARA_00.SND','CHARA_01.SND'];
    await Promise.all(names.map(async name=>{
      const r=await fetch('/assets/engine/snd/'+name);
      if(!r.ok)throw Error(name+': '+r.status);
      this.banks.set(name,decodeVab(await r.arrayBuffer()));
    }));
  }
  unlock(){
    if(!this.enabled)return;
    const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
    this.ctx ||= new Audio();
    if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
  }
  play(id,player=0,delay=0){
    if(!this.enabled||!this.ctx||this.ctx.state!=='running'||id<0)return;
    if(player===1&&id>=0xc0&&id<0x100)id+=0x40;
    const names=['COMMON_2.SND','COMMON_1.SND','STAGE_0.SND','CHARA_00.SND','CHARA_01.SND','GOVER_00.SND','GOVER_01.SND'];
    const name=names[id>>6],index=id&63,bank=this.banks.get(name),tone=bank?.tone(index);
    if(!tone||!tone.vag)return;
    const key=name+':'+tone.vag;let buf=this.buffers.get(key);
    if(!buf){
      const pcm=decodeSpu(bank.samples[tone.vag-1]||new Uint8Array());
      if(!pcm.length)return;
      buf=this.ctx.createBuffer(1,pcm.length,44100);buf.copyToChannel(pcm,0);this.buffers.set(key,buf);
    }
    const c=this.ctx,src=c.createBufferSource(),gain=c.createGain(),pan=c.createStereoPanner();
    const volume=this.index.sound_defs[name]?.[index]?.[3]??0x1800;
    src.buffer=buf;src.playbackRate.value=2**((tone.key-tone.center+tone.fine/128)/12);
    gain.gain.value=Math.min(1,volume/0x3fff)*tone.volume/127;
    pan.pan.value=Math.max(-1,Math.min(1,(tone.pan-64)/64));
    src.connect(gain);gain.connect(pan);pan.connect(c.destination);
    src.start(c.currentTime+Math.max(0,delay)/60);
  }
}
