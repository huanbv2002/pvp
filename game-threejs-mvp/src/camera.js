import * as THREE from 'three';
export class FightCamera {
  constructor(aspect=1){
    this.camera=new THREE.PerspectiveCamera(39,aspect,.05,100);
    this.look=new THREE.Vector3(0,.95,0);
    this.position=new THREE.Vector3();
    this.camera.position.set(0,2,5.5);
  }
  resize(w,h){this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
  update(fighters){
    const mid=(fighters[0].x+fighters[1].x)/2;
    const distance=Math.abs(fighters[1].x-fighters[0].x);
    const z=Math.min(8,3.8+distance*.67);
    this.camera.position.lerp(this.position.set(mid*.75,1.65+distance*.11,z),.1);
    this.look.lerp(this.position.set(mid,.94+Math.max(...fighters.map(f=>f.y))*.20,0),.12);
    this.camera.lookAt(this.look);
  }
}
