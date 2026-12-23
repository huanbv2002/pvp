import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {FightCamera} from './camera.js';
import {readSkeleton,localPose} from './skeleton.js';

const loader=new GLTFLoader();
export class FighterView {
  constructor(scene,human,beast){
    this.root=new THREE.Group();scene.add(this.root);
    this.forms=[human,beast];this.form=-1;this.state='';this.action=null;
    for(const gltf of this.forms){
      gltf.scene.traverse(o=>{
        if(o.isMesh && (o.name.endsWith('_shadow_proxy') || o.name.endsWith('_alt_hands')))o.visible=false;
      });
      this.root.add(gltf.scene);
    }
    this.skeletons=[];
    this.mixers=this.forms.map(g=>new THREE.AnimationMixer(g.scene));
    this.bones=this.forms.map(g=>{
      const map=new Map();
      g.scene.traverse(o=>{
        if(o.isBone){map.set(o.name,o);if(o.userData.name)map.set(o.userData.name,o);}
      });
      return map;
    });
    this.nodes=this.forms.map(g=>{
      const map=new Map();
      g.scene.traverse(o=>{const a=g.parser.associations.get(o);if(a?.nodes!=null)map.set(a.nodes,o);});
      return map;
    });
    this.clips=this.forms.map(g=>new Map(g.animations.map(c=>[c.name,c])));
  }
  bone(name){return this.bones[this.form]?.get(name);}
  boneIndex(index){return this.nodes[this.form]?.get(index);}
  update(f,dt){
    const form=Number(f.beast);
    if(form!==this.form){
      if(this.form>=0)this.mixers[this.form].stopAllAction();
      this.form=form;this.state='';this.action=null;this.clipRef=null;
      this.forms.forEach((g,i)=>g.scene.visible=i===form);
    }
    if(f.vm?.poseSet&&f.trig){
      if(!this.skeletons[form])this.skeletons[form]=readSkeleton(f.data,form);
      for(const {n,m,o} of localPose(f.vm,this.skeletons[form],f.trig,f.headYaw,f.headPitch)){
        const node=this.boneIndex(n);if(!node)continue;
        // Rust to_gltf: D * M * D, D = diag(1,-1,-1).
        const d=[1,-1,-1],q=(i,j)=>m[i][j]*d[i]*d[j]/4096;
        const mat=new THREE.Matrix4().set(q(0,0),q(0,1),q(0,2),0,
          q(1,0),q(1,1),q(1,2),0,q(2,0),q(2,1),q(2,2),0,0,0,0,1);
        node.quaternion.setFromRotationMatrix(mat).normalize();
        node.position.set(o[0]/300,-o[1]/300,-o[2]/300);
        const scale=f.vm.nodeScale?.get(n);if(scale)node.scale.set(...scale);else node.scale.set(1,1,1);
      }
    }else{
    const ref=f.vm?.clip;
    if(ref && ref!==this.clipRef){
      const clip=this.clips[form].get(ref.name);
      const mixer=this.mixers[form];
      const previous=this.action;
      this.action=clip?mixer.clipAction(clip):null;
      if(this.action){
        this.action.reset();
        this.action.setLoop(THREE.LoopOnce,1);
        this.action.clampWhenFinished=true;
        this.action.setEffectiveTimeScale(1);
        this.action.play();
        if(previous && previous!==this.action)previous.stop();
      }
      this.clipRef=ref;
    }
    if(this.action&&f.vm?.clip){
      this.action.paused=false;
      this.action.time=Math.min(this.action.getClip().duration,f.vm.elapsed);
      this.mixers[form].update(0);
    }else this.mixers[form].update(dt);
    }
    this.root.position.set(f.x,f.y+f.rootY,f.z||0);
    // The exported models face +Z in their rest pose.
    this.root.rotation.y=f.yaw*Math.PI/2048;
    this.root.updateMatrixWorld(true);
  }
}
export async function createScene(container){
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x33465d);
  const fightCamera=new FightCamera();
  const camera=fightCamera.camera;
  const renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  container.append(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xe3eeff,0x8a7890,2.0));
  const sun=new THREE.DirectionalLight(0xffe2bf,2.5);
  sun.position.set(3,8,5);scene.add(sun);
  const fill=new THREE.DirectionalLight(0xa4c9ff,1.2);
  fill.position.set(-4,3,-4);scene.add(fill);
  const files=['stages/ST0.glb','characters/YUG_1P_human.glb','characters/YUG_1P_beast.glb',
    'characters/ALI_1P_human.glb','characters/ALI_1P_beast.glb'];
  const [stage,yh,yb,ah,ab]=await Promise.all(files.map(f=>loader.loadAsync('/assets/'+f)));
  stage.scene.traverse(o=>{
    if(!o.isMesh)return;
    const box=new THREE.Box3().setFromObject(o);
    const center=box.getCenter(new THREE.Vector3());
    if(o.name.includes('debris') || (o.name.includes('wall') && center.z>4))o.visible=false;
  });
  scene.add(stage.scene);
  const views=[new FighterView(scene,yh,yb),new FighterView(scene,ah,ab)];
  const resize=()=>{
    const w=container.clientWidth,h=container.clientHeight;
    if(!w||!h)return;
    renderer.setSize(w,h);fightCamera.resize(w,h);
  };
  new ResizeObserver(resize).observe(container);resize();
  function render(fighters){
    fightCamera.update(fighters);renderer.render(scene,camera);
  }
  return {scene,views,render,renderer};
}
