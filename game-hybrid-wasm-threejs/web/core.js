import {cityTables,CityTrace} from "./city.js";
export class Core {
  static async create(bytes) {
    const {instance}=await WebAssembly.instantiate(bytes,{});
    return new Core(instance.exports);
  }
  constructor(exports){this.e=exports;this.enc=new TextEncoder();this.dec=new TextDecoder();}
  put(bytes){
    const a=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
    const p=this.e.br_alloc(a.length);
    new Uint8Array(this.e.memory.buffer,p,a.length).set(a);
    return [p,a.length];
  }
  free([p,n]){this.e.br_free(p,n);}
  file(name,bytes){
    if(name.toLowerCase()==="engine/tables.okt"){
      const t=cityTables(bytes,!this.testRawCity);
      this.city=new CityTrace(t.info);bytes=t.bytes;
    }
    const a=this.put(this.enc.encode(name)), b=this.put(bytes);
    try{this.e.br_file(...a,...b);}finally{this.free(a);this.free(b);}
  }
  json(){
    const p=this.e.br_out_ptr(),n=this.e.br_out_len();
    return JSON.parse(this.dec.decode(new Uint8Array(this.e.memory.buffer,p,n)));
  }
  vram(){const p=this.e.br_vram_ptr();return p?new Uint16Array(this.e.memory.buffer,p,1024*512).slice():null;}
  speed(pct){this.e.br_speed(pct|0);}
  init(a,b,stage,cpu=true,damage=100,mode="practice",policy={}){
    const settings=this.put(this.enc.encode(JSON.stringify(policy)));
    try{this.e.br_policy(["campaign","boss","tower"].includes(mode)?1:mode==="offline"?2:0,...settings)}
    finally{this.free(settings)}
    const v=[a,b,stage].map(s=>this.put(this.enc.encode(s)));
    let rc;try{rc=this.e.br_init(...v.flat(),Number(cpu),damage|0);}
    finally{v.forEach(x=>this.free(x));}
    const state=this.json();if(rc!==0)throw Error(state.error);this.city?.start(stage,state);return state;
  }
  step(a,b){this.e.br_step(a,b);const s=this.json();this.city?.tick(s);return s;}
  reset(){this.e.br_reset();const s=this.json();this.city?.reset(s);return s;}
  cpu(on){this.e.br_cpu(Number(on));}
}
