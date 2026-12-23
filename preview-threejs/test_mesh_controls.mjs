import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
register('./resolve-three.mjs', import.meta.url);
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({width:1,height:1,close(){}});
class Element {
  constructor() { this.children=[]; this.value=''; this.checked=false; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children=items; }
  add(item) { this.children.push(item); if (!this.value) this.value=item.value; }
  setAttribute() {}
}
globalThis.Option = class { constructor(text,value) { this.text=text; this.value=value; } };
const elements = new Map();
globalThis.document = {
  getElementById(id) { if (!elements.has(id)) elements.set(id,new Element()); return elements.get(id); },
  createElement() { return new Element(); }
};
document.getElementById('alphaCutoff').value='0.95';
const { GLTFLoader } = await import('./vendor/addons/loaders/GLTFLoader.js');
const { attachMeshControls, bindMeshControls } = await import('./mesh-controls.js');
const b = await readFile(new URL('../export-br2-eu/characters/YUG_1P_beast.glb',import.meta.url));
const gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
attachMeshControls(gltf); bindMeshControls();
const meshes=[];
gltf.scene.traverse(o=>{if(o.isMesh) meshes.push(o);});
const proxy=meshes.find(o=>o.material.name==='shadow_proxy');
assert(proxy); assert.equal(proxy.visible,false);
document.getElementById('restoreMesh').onclick();
assert.equal(proxy.visible,true);
const row=document.getElementById('meshControls').children.at(-1);
const mode=row.children.at(-1);
mode.value='mask'; mode.onchange();
assert.equal(proxy.material.transparent,false);
assert.equal(proxy.material.alphaTest,.95);
document.getElementById('restoreMesh').onclick();
assert.equal(proxy.material.transparent,true);
assert.equal(proxy.material.opacity,.9);
assert.equal(proxy.material.alphaTest,0);
document.getElementById('hideProxy').onclick();
assert.equal(proxy.visible,false);
console.log('Mesh controls passed:',meshes.length,'meshes; DOM and image decoding mocked.');
