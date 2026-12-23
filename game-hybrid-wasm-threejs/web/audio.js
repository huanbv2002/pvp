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

export class AudioOut {
  constructor(){this.ctx=null;this.enabled=true;this.banks=new Map();this.buffers=new Map();this.defs={};}
  async load(names,defs){
    this.defs=defs||{};
    await Promise.all(names.filter(Boolean).map(async n=>{
      if(this.banks.has(n))return;
      const r=await fetch("/data/engine/snd/"+n);if(!r.ok)return;
      this.banks.set(n,decodeVab(await r.arrayBuffer()));
    }));
  }
  unlock(){if(!this.enabled)return;this.ctx ||= new AudioContext();if(this.ctx.state==="suspended")this.ctx.resume();}
  play(ids,names){
    if(!this.enabled||this.ctx?.state!=="running")return;
    for(const id of ids){
      const name=names[id>>6],i=id&63,bank=this.banks.get(name),tone=bank?.tone(i);
      if(!tone?.vag)continue;
      const key=name+":"+tone.vag;let buf=this.buffers.get(key);
      if(!buf){const pcm=decodeSpu(bank.samples[tone.vag-1]||new Uint8Array());if(!pcm.length)continue;
        buf=this.ctx.createBuffer(1,pcm.length,44100);buf.copyToChannel(pcm,0);this.buffers.set(key,buf);}
      const c=this.ctx,s=c.createBufferSource(),g=c.createGain(),p=c.createStereoPanner();
      s.buffer=buf;s.playbackRate.value=2**((tone.key-tone.center+tone.fine/128)/12);
      g.gain.value=Math.min(1,(this.defs[name]?.[i]?.[3]??0x1800)/0x3fff)*tone.volume/127;
      p.pan.value=Math.max(-1,Math.min(1,(tone.pan-64)/64));s.connect(g);g.connect(p);p.connect(c.destination);s.start();
    }
  }
}
