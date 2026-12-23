import {healthView} from "./health.js";
// INIT.DAT pages and hud.frame / hud.data / font.metrics from tables.okt.
export class OriginalHud {
  constructor(canvas,tables){
    this.canvas=canvas;this.ctx=canvas.getContext('2d');this.tables=tables;
    this.images=new Map();this.bars=[];
  }
  async load(){
    await Promise.all(['hud-0','hud-4','hud-5','font-0','font-1','font-3'].map(async n=>{
      const img=new Image();img.src='/original-hud/'+n+'.png';await img.decode();this.images.set(n,img);
    }));
  }
  draw(fs,seconds){
    const c=this.canvas,ctx=this.ctx,w=c.clientWidth,h=c.clientHeight,dpr=devicePixelRatio;
    if(!w||!h)return;
    if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);
    const s=Math.min(w/512,h/240),x=(w-512*s)/2;
    ctx.setTransform(dpr*s,0,0,dpr*s/2,dpr*x,0);ctx.imageSmoothingEnabled=false;
    const frame=this.tables.get('hud.frame').bytes,rect=this.tables.get('hud.data').bytes;
    const metrics=this.tables.get('font.metrics').bytes;
    const sprite=(sheet,r,x,y,w=r[2],h=r[3])=>{
      if(r[2]&&r[3]&&w>0&&h>0)ctx.drawImage(this.images.get(sheet),...r,x,y,w,h);
    };
    const at=(b,p)=>Array.from(b.slice(p,p+4));
    const box=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
    const gradient=(x,y,w,h,beast=true)=>{
      const g=ctx.createLinearGradient(0,y,0,y+h);
      g.addColorStop(0,beast?'rgb(255,240,32)':'rgb(32,240,255)');
      g.addColorStop(1,beast?'rgb(160,96,0)':'rgb(0,64,192)');
      box(x,y,w,h,g);
    };
    const drawFrame=(left,right,inside,width,y,sheet)=>{
      const positions=[[left,y,8],[right,y,8],[left,y+16,8],[right,y+16,8],
        [inside,y,width],[inside,y+16,width],[right,y+8,8],[left,y+8,8]];
      positions.forEach(([a,b,ww],i)=>sprite(sheet,at(frame,4*i),a,b,ww,8));
    };
    const name=(str,x,y)=>{
      for(const ch of str){
        const k=ch.charCodeAt(0)-32;if(k<0||k>=96)continue;
        const width=metrics[k]||8;
        if(ch!==' ')sprite('font-0',[8*(k&15),8*(k>>4),8,8],x,y,8,15);
        x+=width;
      }
    };
    for(let i=0;i<2;i++){
      const f=fs[i],left=i===0,{ratio,permanentRatio}=healthView(f);
      box(left?35:281,54,196,18,'#020209');
      drawFrame(left?32:278,left?226:472,left?40:286,186,51,'hud-0');
      const missing=Math.round(192*(1-ratio));
      if(missing)box(left?229-missing:283,56,missing,13,'#401015');
      const recoverable=Math.max(0,Math.round(192*permanentRatio)-(192-missing));
      if(recoverable)box(left?37+192-missing:475-(192-missing)-recoverable,56,recoverable,13,'#f00');
      const filled=192-missing;
      this.bars[i]={filled,recoverable};
      if(filled)gradient(left?37:475-filled,56,filled,13);
      sprite('hud-0',at(rect,0x1f4),left?205:296,78,16,16);
      name((f.name||f.code).toUpperCase(),left?34:435,80);
      box(left?35:383,423,94,18,'#020209');
      drawFrame(left?32:380,left?124:472,left?40:388,84,420,f.beast?'hud-5':'hud-4');
      const ready=!f.beast&&f.gauge>=0x1e00;
      const gw=Math.trunc(90*Math.max(0,f.gauge)/(f.beast||ready?0x3c00:0x1e00));
      this.bars[i].gauge=gw;
      if(gw){
       if(ready)box(left?37:475-gw,425,gw,13,'#49e7a0');
       else gradient(left?37:475-gw,425,gw,13,f.beast);
      }
      if(ready)name('OK',left?161:334,424);
      sprite(f.beast?'hud-4':'hud-0',at(rect,f.beast?0x33c:0x37c),left?140:358,423,16,16);
      if(f.comboHits>=2){
        const digits=String(Math.min(99,f.comboHits)),x=left?34:430;
        [...digits].forEach((n,j)=>{
          const k=0x26+Number(n);
          sprite('font-1',[0x80|((k&7)<<4),(k>>3)*24,16,24],x+j*16,94);
        });
        sprite('hud-0',at(rect,0x288),x+digits.length*16,114,32,24);
      }
    }
    sprite('hud-0',at(rect,0x120),236,50,40,32);
    const digits=String(Math.max(0,Math.min(99,seconds))).padStart(2,'0');
    [...digits].forEach((n,i)=>sprite('font-3',at(rect,0x13c+Number(n)*4),239+i*18,54,16,24));
  }
}
