const identity = () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function mul(a,b) {
  const c = Array(16).fill(0);
  for (let j=0;j<4;j++) for (let i=0;i<4;i++)
    for (let k=0;k<4;k++) c[j*4+i] += a[k*4+i]*b[j*4+k];
  return c;
}
function translate(x,y,z) { const m=identity(); m[12]=x;m[13]=y;m[14]=z;return m; }
function scale(x,y,z) { const m=identity();m[0]=x;m[5]=y;m[10]=z;return m; }
function rz(t) { const c=Math.cos(t),s=Math.sin(t);return [c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]; }
function ry(t) { const c=Math.cos(t),s=Math.sin(t);return [c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]; }
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=a=>{const d=Math.hypot(...a);return a.map(v=>v/d);};
function view(eye,at) {
  const z=norm(sub(eye,at)), x=norm(cross([0,1,0],z)), y=cross(z,x);
  return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
}
function perspective(aspect) {
  const f=1/Math.tan(Math.PI/8), n=.1, far=80;
  return [f/aspect,0,0,0,0,f,0,0,0,0,(far+n)/(n-far),-1,0,0,2*far*n/(n-far),0];
}
const vertex = `
attribute vec3 position;
attribute vec3 normal;
uniform mat4 model;
uniform mat4 vp;
varying float light;
void main() {
  vec3 n = normalize(mat3(model) * normal);
  light = 0.42 + 0.58 * max(dot(n, normalize(vec3(0.4,0.9,0.6))),0.0);
  gl_Position = vp * model * vec4(position,1.0);
}`;
const fragment = `
precision mediump float;
uniform vec3 color;
varying float light;
void main() { gl_FragColor = vec4(color * light,1.0); }`;
function cube() {
  const faces = [
    [[1,0,0],[[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]]],
    [[-1,0,0],[[-1,-1,1],[-1,1,1],[-1,1,-1],[-1,-1,-1]]],
    [[0,1,0],[[-1,1,-1],[-1,1,1],[1,1,1],[1,1,-1]]],
    [[0,-1,0],[[-1,-1,1],[-1,-1,-1],[1,-1,-1],[1,-1,1]]],
    [[0,0,1],[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]],
    [[0,0,-1],[[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]]]
  ];
  const v=[];
  for (const [n,pts] of faces) for (const i of [0,1,2,0,2,3])
    v.push(...pts[i].map(x=>x*.5),...n);
  return new Float32Array(v);
}
export class Renderer {
  constructor(canvas) {
    this.canvas=canvas;
    const gl=this.gl=canvas.getContext('webgl',{antialias:true});
    if (!gl) throw Error('Trình duyệt không hỗ trợ WebGL.');
    const shader=(type,src)=>{
      const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
      if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p=this.program=gl.createProgram();
    gl.attachShader(p,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,cube(),gl.STATIC_DRAW);
    for (const [name,offset] of [['position',0],['normal',12]]) {
      const loc=gl.getAttribLocation(p,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,24,offset);
    }
    this.model=gl.getUniformLocation(p,'model');this.vp=gl.getUniformLocation(p,'vp');this.color=gl.getUniformLocation(p,'color');
    gl.enable(gl.DEPTH_TEST);
  }
  box(parent,x,y,z,sx,sy,sz,col,rot=0) {
    const m=mul(mul(mul(parent,translate(x,y,z)),rz(rot)),scale(sx,sy,sz));
    this.gl.uniformMatrix4fv(this.model,false,m);this.gl.uniform3fv(this.color,col);
    this.gl.drawArrays(this.gl.TRIANGLES,0,36);
  }
  fighter(p,col,accent) {
    const root=mul(translate(p.x,p.y,0),ry(p.facing===1 ? 0 : Math.PI));
    const box=(x,y,z,a,b,c,color,r=0)=>this.box(root,x,y,z,a,b,c,color,r);
    const dark=[.13,.17,.25], skin=[.82,.58,.39];
    const stride=p.moving ? Math.sin(p.walk)*.52 : .12;
    for (const side of [-1,1]) {
      const leg=mul(mul(root,translate(0,.86,side*.18)),rz(side*stride));
      this.box(leg,0,-.23,0,.24,.49,.25,dark);
      this.box(leg,0,-.62,0,.2,.34,.22,col);
      this.box(leg,.075,-.79,0,.37,.16,.23,dark);
    }
    box(0,.93,0,.36,.23,.62,dark);
    box(0,1.29,0,.38,.57,.72,col);
    box(.2,1.35,0,.035,.31,.38,accent);
    box(0,1.76,0,.37,.39,.4,skin);
    box(-.025,1.95,0,.42,.15,.44,dark);
    box(.19,1.79,0,.035,.09,.34,accent);
    const duration=p.attackType===2 ? .48 : .32;
    const swing=p.attack ? Math.sin(Math.PI*(1-p.attack/duration)) : 0;
    for (const side of [-1,1]) {
      const angle=side===1 ? swing*(p.attackType===2 ? .5 : 1.55) : -.22;
      const arm=mul(mul(root,translate(0,1.48,side*.45)),rz(angle));
      this.box(arm,0,-.18,0,.22,.38,.22,col);
      this.box(arm,0,-.43,0,.19,.22,.2,skin);
      this.box(arm,.025,-.57,0,.24,.23,.24,accent);
    }
    if (p.attackType===2 && swing>0) {
      const leg=mul(mul(root,translate(0,.86,.2)),rz(swing*1.45));
      this.box(leg,0,-.33,0,.21,.66,.22,col);
      this.box(leg,.07,-.66,0,.35,.16,.23,dark);
    }
  }
  draw(players) {
    const gl=this.gl, c=this.canvas;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const w=Math.round(c.clientWidth*dpr), h=Math.round(c.clientWidth*9/16*dpr);
    if (c.width!==w || c.height!==h) {c.width=w;c.height=h;}
    gl.viewport(0,0,c.width,c.height);gl.clearColor(.075,.11,.18,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const vp=mul(perspective(c.width/c.height),view([4,3.3,13],[0,1.1,0]));
    gl.uniformMatrix4fv(this.vp,false,vp);
    const root=identity();
    this.box(root,0,-.3,0,24,.4,9,[.14,.22,.32]);
    for (let x=-11;x<=11;x++) for (let z=-4;z<=4;z++) {
      const color=(x+z)%2===0 ? [.22,.32,.43] : [.19,.28,.39];
      this.box(root,x,-.075,z,.985,.15,.985,color);
    }
    for (let x=-11;x<=11;x+=2) {
      this.box(root,x,1,-5,.45,2.8,.5,[.18,.27,.38]);
      this.box(root,x,2.45,-5,.53,.12,.55,[.28,.73,.72]);
    }
    this.box(root,0,.55,-5,23,.22,.25,[.23,.39,.48]);
    for (const p of players) this.box(root,p.x,.008,0,.85,.012,.65,[.10,.15,.22]);
    this.fighter(players[0],[.12,.65,.65],[.36,.94,.82]);
    this.fighter(players[1],[.84,.29,.23],[1,.65,.32]);
  }
}
