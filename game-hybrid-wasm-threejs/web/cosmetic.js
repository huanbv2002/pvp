import * as T from "three";
export function decorate(group,card={},shadow=true){
 if(card.skin==='ice'||card.skin==='crimson')group.traverse(o=>{
  if(!o.isMesh)return;
  for(const m of [].concat(o.material))m.color?.multiply(new T.Color(card.skin==='ice'?0x81dffa:0xff7866));
 });
 const disk=(r,y,color,opacity,hole=0)=>{
  const o=new T.Mesh(new T.RingGeometry(hole,r,64),new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,side:T.DoubleSide}));
  o.rotation.x=-Math.PI/2;o.position.y=y;group.add(o);
 };
 if(shadow)disk(.58,.006,0,0.38);
 if(['red','gold'].includes(card.aura)){
  const c=card.aura==='gold'?0xffc457:0xff3927;
  disk(.71,.009,c,.88,.68);disk(.65,.01,c,.22,.50);
 }
}

