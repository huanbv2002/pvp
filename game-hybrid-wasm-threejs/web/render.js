import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
const loader=new GLTFLoader();
// ST0 obj5 is a perimeter strip. Its inner edge stops at 7.68, outside the 5.12 platform.
// Extend the same pavement atlas tile underneath the open area, below the baked shadows.
function cityGround(root){
 const outer=root.getObjectByName("ST0_ot_obj5");
 let source;
 outer?.traverse(o=>{if(o.isMesh&&o.material.map&&o.geometry.attributes.uv)source=o});
 if(!source)return;
 const {uv,position}=source.geometry.attributes;
 const xyz=[],tex=[],y=position.getY(0)-.006;
 const corners=[2,0,1,2,1,3];
 for(let x=-3;x<3;x++)for(let z=-3;z<3;z++){
  if(x>=-2&&x<2&&z>=-2&&z<2)continue;
  for(const i of corners){
   xyz.push((x+(i&1))*2.56,y,(z+(i>>1))*2.56);
   const j=[2,3,0,1][i];tex.push(uv.getX(j),uv.getY(j));
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 g.setAttribute("uv",new T.Float32BufferAttribute(tex,2));
 const mat=new T.MeshBasicMaterial({map:source.material.map,side:T.DoubleSide});
 const fill=new T.Mesh(g,mat);fill.name="ST0_pavement";fill.frustumCulled=false;outer.add(fill);
}
export class Render {
 constructor(el){
  this.el=el;this.scene=new T.Scene();this.scene.background=new T.Color(0x34445c);
  this.camera=new T.PerspectiveCamera(40,1,.05,500);this.camera.matrixAutoUpdate=false;this.camera.matrixWorldAutoUpdate=false;
  this.renderer=new T.WebGLRenderer({antialias:true});this.renderer.outputColorSpace=T.SRGBColorSpace;
  this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));el.append(this.renderer.domElement);
  this.scene.add(new T.HemisphereLight(0xe5eaff,0x887a85,2.1));
  const light=new T.DirectionalLight(0xffe2bf,2.4);light.position.set(3,8,5);this.scene.add(light);
  this.groups=[new T.Group(),new T.Group()];this.groups.forEach(g=>this.scene.add(g));
  this.debug=new T.Group();this.scene.add(this.debug);this.debug.visible=false;
  this.debugMeshes=[];this.stage=null;this.models=[[],[]];
  this.fxScene=new T.Scene();this.fxCamera=new T.OrthographicCamera(-1,1,1,-1,0,2);
  this.fxCamera.position.z=1;this.fxTextures=new Map();this.fxMeshes=[];
  new ResizeObserver(()=>this.resize()).observe(el);this.resize();
 }
 setVram(words){
  this.vram=words;for(const t of this.fxTextures.values())t.dispose();this.fxTextures.clear();
 }
 fxTexture(page,clut){
  const key=page+":"+clut;if(this.fxTextures.has(key))return this.fxTextures.get(key);
  const a=this.vram;if(!a)return null;
  const rgba=new Uint8Array(256*256*4),px=(x,y)=>a[(y&511)*1024+(x&1023)];
  const x0=(page&15)*64,y0=((page>>4)&1)*256,mode=(page>>7)&3;
  const cx=(clut&63)*16,cy=clut>>6;
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
   let c;
   if(mode===0)c=px(cx+((px(x0+(x>>2),y0+y)>>((x&3)*4))&15),cy);
   else if(mode===1)c=px(cx+((px(x0+(x>>1),y0+y)>>((x&1)*8))&255),cy);
   else c=px(x0+x,y0+y);
   const i=(y*256+x)*4;
   rgba[i]=(c&31)*255/31;rgba[i+1]=((c>>5)&31)*255/31;
   rgba[i+2]=((c>>10)&31)*255/31;rgba[i+3]=c===0?0:255;
  }
  const tex=new T.DataTexture(rgba,256,256,T.RGBAFormat);tex.magFilter=T.NearestFilter;
  tex.minFilter=T.NearestFilter;tex.needsUpdate=true;this.fxTextures.set(key,tex);return tex;
 }
 drawEffects(effects){
  this.fxMeshes.forEach(m=>m.visible=false);
  const aspect=this.camera.aspect;
  for(let n=0;n<effects.length;n++){
   const q=effects[n];let m=this.fxMeshes[n];
   if(!m){
    const g=new T.BufferGeometry();
    for(const [name,size] of [['position',3],['uv',2],['color',3]])g.setAttribute(name,new T.BufferAttribute(new Float32Array(4*size),size));
    g.setIndex([0,1,2,2,1,3]);
    m=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,transparent:true,depthTest:false,depthWrite:false,alphaTest:0.01}));
    m.frustumCulled=false;this.fxScene.add(m);this.fxMeshes.push(m);
   }
   const g=m.geometry;
   for(let j=0;j<4;j++){
    g.attributes.position.setXYZ(j,q.pos[j][0]*(4/3)/aspect,q.pos[j][1],0);
    g.attributes.uv.setXY(j,q.uv[j][0]/256,q.uv[j][1]/256);
    g.attributes.color.setXYZ(j,...q.rgb[j].map(c=>c/128));
   }
   for(const a of Object.values(g.attributes))a.needsUpdate=true;
   const map=q.textured?this.fxTexture(q.page,q.clut):null;
   if(m.material.map!==map){m.material.map=map;m.material.needsUpdate=true;}
   m.material.blending=q.semi&&((q.page>>5)&3)===1?T.AdditiveBlending:T.NormalBlending;
   m.material.opacity=q.semi?0.65:1;m.renderOrder=n;m.visible=true;
  }
  if(effects.length){
   const auto=this.renderer.autoClear;this.renderer.autoClear=false;
   this.renderer.render(this.fxScene,this.fxCamera);this.renderer.autoClear=auto;
  }
 }
 resize(){const w=this.el.clientWidth,h=this.el.clientHeight;if(!w||!h)return;
  this.renderer.setSize(w,h);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
 async model(url){
  const g=await loader.loadAsync(url);const nodes=new Map();
  const masks={mainR:{value:0},mainL:{value:0},altR:{value:0},altL:{value:0}};
  g.scene.traverse(o=>{const a=g.parser.associations.get(o);if(a?.nodes!=null)nodes.set(a.nodes,o);
   // A multi-primitive GLB node becomes a Group with suffixed child names.
   const nodeName=g.parser.json.nodes?.[a?.nodes]?.name||o.name;
   const meshName=g.parser.json.meshes?.[a?.meshes]?.name||"";
   if(nodeName.endsWith("_shadow_proxy")||meshName.endsWith("_shadow_proxy"))o.visible=false;
   if(o.isMesh)o.frustumCulled=false;
   if(o.isSkinnedMesh&&o.geometry.attributes.skinIndex){
    o.frustumCulled=false;
    let alt=meshName.endsWith("_alt_hands");
    for(let n=o;n;n=n.parent)alt ||= n.name.endsWith("_alt_hands");
    o.userData.handLayer=alt?"alt":"main";
    const r=alt?masks.altR:masks.mainR,l=alt?masks.altL:masks.mainL;
    o.userData.handMask=[r,l];
    const patch=mat=>{
     const m=mat.clone();m.side=T.DoubleSide;m.onBeforeCompile=shader=>{
      shader.uniforms.brHideR=r;shader.uniforms.brHideL=l;
      shader.vertexShader="uniform float brHideR; uniform float brHideL;\\n".replace("\\n","\n")+shader.vertexShader.replace(
       "#include <project_vertex>","#include <project_vertex>\n if ((brHideR > 0.5 && abs(skinIndex.x-13.0)<0.5) || (brHideL > 0.5 && abs(skinIndex.x-16.0)<0.5)) gl_Position=vec4(0.0,0.0,2.0,1.0);");
     };m.customProgramCacheKey=()=>"br-hand-mask";return m;
    };
    o.material=Array.isArray(o.material)?o.material.map(patch):patch(o.material);
   }
  });
  return {scene:g.scene,nodes,masks,ids:new Map([...nodes].map(([id,o])=>[o,id]))};
 }
 clearScene(){
  if(this.stage)this.scene.remove(this.stage);
  this.groups.forEach(g=>g.clear());
 }
 async load(chars,stage,config){
  this.clearScene();
  const st=await loader.loadAsync(config.stages?.[stage]||config.stageFile||"/data/stages/"+stage+".glb");
  this.stage=st.scene;
  if(stage==="ST0"&&!config.stages?.[stage])cityGround(this.stage);
  this.stage.traverse(o=>{if(o.isMesh)o.frustumCulled=false;});
  this.scene.add(this.stage);
  this.models=await Promise.all(chars.map(c=>Promise.all(["human","beast"].map(form=>
   this.model(config.models?.[c]?.[form]||"/data/characters/"+c+"_1P_"+form+".glb")))));
  this.models.forEach((forms,i)=>forms.forEach(m=>this.groups[i].add(m.scene)));
 }
 draw(s,debug){
  if(!s)return;
  s.fighters.forEach((f,i)=>{
   const group=this.groups[i];group.matrixAutoUpdate=false;group.matrix.fromArray(f.root);
   this.models[i].forEach((m,k)=>m.scene.visible=k===f.form);
   const model=this.models[i][f.form];if(!model)return;
   [model.masks.mainR,model.masks.mainL,model.masks.altR,model.masks.altL].forEach((u,k)=>u.value=f.hide[k]?1:0);
   group.updateMatrixWorld(true);
   const target=new Map(f.joints.map(([j,m])=>[j,new T.Matrix4().fromArray(m)]));
   model.scene.traverse(o=>{
    // Rust gives model-space joint matrices. Convert each to its parent's space.
    const id=model.ids.get(o);
    const mat=target.get(id);
    if(mat&&o.parent){
     const local=new T.Matrix4().copy(o.parent.matrixWorld).invert().multiply(group.matrixWorld).multiply(mat);
     o.matrixAutoUpdate=false;o.matrix.copy(local);
    }
    if(o.parent)o.matrixWorld.multiplyMatrices(o.parent.matrixWorld,o.matrix);
   });
  });
  const v=new T.Matrix4().fromArray(s.camera.view),d=new T.Matrix4().makeScale(1,-1,-1);
  v.premultiply(d).multiply(d);v.elements[12]/=300;v.elements[13]/=300;v.elements[14]/=300;
  this.camera.matrixWorld.copy(v).invert();this.camera.matrixWorldInverse.copy(v);
  this.camera.fov=2*Math.atan(120/s.camera.h)*180/Math.PI;this.camera.updateProjectionMatrix();
  this.debug.visible=debug;
  if(debug){
   this.debug.clear();
   for(const f of s.fighters)for(const [list,color] of [[f.hits,0xff3030],[f.hurt,0x3388ff],[f.push,0xffdd22]])
    for(const b of list){
     if(b.r<=1)continue;
     const mesh=new T.Mesh(this.sphere ||= new T.SphereGeometry(1,12,8),
       this.mats?.[color]||((this.mats||={})[color]=new T.MeshBasicMaterial({color,wireframe:true,transparent:true,opacity:.65})));
     mesh.position.set(b.p[0]/300,-b.p[1]/300,-b.p[2]/300);mesh.scale.setScalar(b.r/300);this.debug.add(mesh);
    }
  }
  if(this.stage){
   this.stage.traverse(o=>{
    const city=o.name.match(/^ST0_(?:wall|ot_obj)([0-3])$/i);
    if(city){o.visible=s.walls.model.includes(Number(city[1]));return;}
    const match=o.name.match(/_wall([0-3])(?:$|_)/i);
    if(match)o.visible=s.walls.model[Number(match[1])]>=0;
   });
  }
  this.renderer.render(this.scene,this.camera);
  this.drawEffects(s.effects||[]);
 }
}
