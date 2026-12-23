import * as T from "three";
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {decorate} from './cosmetic.js';
let renderer,cache=new Map(),stop=()=>{};
export function hide(){stop()}
export async function portrait(el,card,settings){
 stop();
 let disposed=false,frame,obs;
 stop=()=>{disposed=true;cancelAnimationFrame(frame);obs?.disconnect()};
 const code=card.hero;
 if(!cache.has(code))cache.set(code,new GLTFLoader().loadAsync('/data/characters/'+code+'_1P_human.glb'));
 const glb=await cache.get(code);
 if(disposed)return;
 renderer??=new T.WebGLRenderer({alpha:true,antialias:true});
 renderer.setPixelRatio(settings.resolution);el.append(renderer.domElement);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(30,1,.01,150);
 const group=new T.Group(),model=glb.scene;
 group.add(model);scene.add(group,new T.HemisphereLight(0xffffff,0xa5aada,2));
 model.traverse(o=>{
  if(/_shadow_proxy|_alt_hands/.test(o.name))o.visible=false;
  if(o.isMesh){
   o.frustumCulled=false;
   if(!o.userData.base){o.userData.base=o.material.color.clone();o.material.side=T.DoubleSide}
   o.material.color.copy(o.userData.base);
  }
 });
 const mixer=new T.AnimationMixer(model);
 if(glb.animations[0])mixer.clipAction(glb.animations[0]).play();
 mixer.setTime(.1);model.position.set(0,0,0);model.updateMatrixWorld(true);
 const box=new T.Box3();model.traverseVisible(o=>{if(o.isMesh)box.expandByObject(o,true)});
 const center=box.getCenter(new T.Vector3()),h=box.max.y-box.min.y;
 model.position.set(-center.x,-box.min.y,-center.z);
 decorate(group,card,settings.shadow);
 cam.position.set(0,h*.56,h*2.25);cam.lookAt(0,h*.48,0);
 group.rotation.y=-.35;
 el.onpointerdown=e=>el.setPointerCapture(e.pointerId);
 el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))group.rotation.y+=e.movementX*.014};
 obs=new ResizeObserver(()=>{if(el.clientWidth){renderer.setSize(el.clientWidth,el.clientHeight,false);cam.aspect=el.clientWidth/el.clientHeight;cam.updateProjectionMatrix()}});
 obs.observe(el);
 let last=performance.now();
 function draw(t){if(disposed)return;mixer.update(Math.min(.08,(t-last)/1000));last=t;renderer.render(scene,cam);frame=requestAnimationFrame(draw)}
 draw(last);
}

