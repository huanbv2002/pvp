// Integer matrix operations from fight/anim/pose.rs.
const s16=x=>(x<<16)>>16, s10=x=>(x<<22)>>22;
const mv=(m,v)=>m.map(r=>Math.max(-32768,Math.min(32767,(Math.imul(r[0],v[0])+Math.imul(r[1],v[1])+Math.imul(r[2],v[2]))>>12)));
const mm=(a,b)=>{const c=[0,1,2].map(j=>mv(a,[b[0][j],b[1][j],b[2][j]]));return [0,1,2].map(i=>c.map(v=>s16(v[i])));};
export function normal(v,trig){
  const l=(Math.imul(v[0],v[0])+Math.imul(v[1],v[1])+Math.imul(v[2],v[2]))|0;
  if(!l)return [0,0,0];
  const lz=Math.clz32(l>=0?l:~l),e=lz&~1;
  const t=e>=24?l<<(e-24):l>>(24-e),f=trig.rsqrt(t-64);
  return v.map(c=>s16(Math.imul(c,f)>>((31-e)>>1)));
}
export function build(bm,dir,tw,t){
  const [nx,ny,nz]=normal(dir,t),[hx,,hz]=normal([nx,0,nz],t);
  const k=4096-ny,a=(k*((hz*hz)>>12))>>12,b=(k*((hx*hx)>>12))>>12,e=(k*((-hz*hx)>>12))>>12;
  const sw=[[a+ny,nx,e],[-nx,ny,-nz],[e,nz,b+ny]];
  const c=t.cos(tw),s=t.sin(tw),c0=mv(sw,[c,c<0?-1:0,s]),c2=mv(sw,[-s,0,c]);
  return mm(bm,[[c0[0],sw[0][1],c2[0]],[c0[1],sw[1][1],c2[1]],[c0[2],sw[2][1],c2[2]]]);
}
function rotY(a,t){const c=t.cos(a),s=t.sin(a);return [[c,0,s],[0,4096,0],[-s,0,c]];}
function baseRot(w){
  const [x,y,z]=[s10(w),s10(w>>>10),s10(w>>>20)].map(v=>v*Math.PI/512);
  const [cx,cy,cz]=[x,y,z].map(Math.cos),[sx,sy,sz]=[x,y,z].map(Math.sin);
  const m=[[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]];
  return m.map(r=>r.map(v=>Math.round(v*4096)));
}
export function readSkeleton(data,form){
  const b=data.ani,table=b.getUint32(24,true)+28*Number(form);
  const d=[0,1,2,3,4,5,6].map(k=>b.getUint32(table+4*k,true));
  const offsets=[[0,0,0]],bases=[[[4096,0,0],[0,4096,0],[0,0,4096]]];
  for(let n=1;n<=18;n++){
    const w=b.getUint32(d[2]+4*(n-1),true);
    offsets.push([s10(w),s10(w>>>10),s10(w>>>20)]);
    bases.push(baseRot(b.getUint32(d[4]+4*(n-1),true)));
  }
  return {offsets,bases};
}
function rotMatrix(x,y,z,t){
  const [cx,cy,cz,cp,cm]=[x,y,z,x+z,x-z].map(a=>t.cos(a));
  const [sx,sy,sz,sp,sm]=[x,y,z,x+z,x-z].map(a=>t.sin(a)),a=sy-4096,b=sy+4096;
  return [[cz*cy>>12,(sp*a+sm*b)>>13,(cp*a+cm*b)>>13],
    [sz*cy>>12,(cm*b-cp*a)>>13,(sp*a-sm*b)>>13],
    [-sy,sx*cy>>12,cx*cy>>12]].map(r=>r.map(s16));
}
export function localPose(vm,skel,trig,headYaw=0,headPitch=0){
  if(!vm.poseSet)return [];
  return vm.pose.slice(1,19).map((p,i)=>{
    const n=i+1;let m=n<=16?build(skel.bases[n],p.dir,p.twist>>1,trig):rotY((-p.twist)>>1,trig);
    if(n===2&&(headYaw||headPitch))m=mm(rotMatrix(headPitch,-headYaw,0,trig),m);
    const o=skel.offsets[n].map((v,k)=>v+(p.stretch[k]>>4));
    return {n,m,o};
  });
}
