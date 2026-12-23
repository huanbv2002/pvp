export class SimpleAI {
  constructor(){this.cool=0;}
  reset(){this.cool=0;}
  read(me,other,tick){
    const distance=Math.abs(me.x-other.x);
    const out={left:false,right:false,jump:false,p:false,k:false,g:false,beast:false};
    if(this.cool>0)this.cool--;
    if(other.active && distance<1.65){out.g=true;return out;}
    if(distance>.95){out[me.x<other.x?'right':'left']=true;return out;}
    if(!this.cool){
      if(me.gauge>=0x1e00&&!me.beast){out.beast=true;this.cool=45;}
      else if(tick%3===0){out.k=true;this.cool=42;}
      else{out.p=true;this.cool=29;}
    }
    return out;
  }
}
