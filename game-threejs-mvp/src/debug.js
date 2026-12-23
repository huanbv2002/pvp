import {Group,Mesh,SphereGeometry,MeshBasicMaterial,Vector3} from 'three';

export class DebugOverlay {
  constructor(scene){
    this.group=new Group();scene.add(this.group);this.group.visible=false;
    this.enabled=false;this.items=[];this.position=new Vector3();
    this.geometry=new SphereGeometry(1,12,8);
    this.materials=[0xff4040,0x408cff,0xffdc40].map(color=>
      new MeshBasicMaterial({color,wireframe:true,depthTest:false,transparent:true,opacity:.7}));
    this.text=document.createElement('pre');
    this.text.id='debugText';this.text.hidden=true;document.body.append(this.text);
    window.addEventListener('keydown',e=>{
      if(e.code!=='F1'||e.repeat)return;
      e.preventDefault();this.enabled=!this.enabled;
      this.group.visible=this.enabled;this.text.hidden=!this.enabled;
    });
  }
  draw(fighters,views){
    if(!this.enabled)return;
    this.items.forEach(o=>o.visible=false);
    let n=0;
    const lines=[];
    fighters.forEach((f,i)=>{
      const vm=f.vm;
      const sets=[f.active?vm.spheres:[],f.data.spheres(f.beast,2),f.data.spheres(f.beast,0)];
      sets.forEach((spheres,k)=>spheres.forEach(s=>{
        const node=views[i].boneIndex(s.node);if(!node||s.radius<=1)return;
        if(!this.items[n]){
          this.items[n]=new Mesh(this.geometry,this.materials[k]);this.group.add(this.items[n]);
        }
        const o=this.items[n++];o.material=this.materials[k];o.visible=true;
        node.getWorldPosition(this.position);o.position.copy(this.position);o.scale.setScalar(s.radius/300);
      }));
      const pad=f.commands.pad,hex=v=>'0x'+(v>>>0).toString(16);
      lines.push('P'+(i+1)+' '+f.state+' | move '+hex(vm.move)+' | '+(vm.clip?.name||'—'),
        'frame '+Math.floor(vm.elapsed*60)+'/'+Math.round((vm.clip?.duration||0)*60)+
        ' | '+(f.y>0?'airborne':'grounded')+' | stun '+f.stun+' | block '+f.blockstun,
        'input '+hex(pad.recent)+' | F58 '+hex(vm.flags[1]),'');
    });
    this.text.textContent=lines.join('\n');
  }
}
