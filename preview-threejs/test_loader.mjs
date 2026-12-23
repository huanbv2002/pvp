import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
register('./resolve-three.mjs', import.meta.url);
globalThis.self = globalThis;
// Node has no image decoder. Use a stand-in for the browser's ImageBitmap.
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
const THREE = await import('./vendor/three.module.js');
const { GLTFLoader } = await import('./vendor/addons/loaders/GLTFLoader.js');
const loader = new GLTFLoader();
let warnings = 0, errors = 0;
const warn = console.warn, error = console.error;
console.warn = (...args) => { warnings++; warn(...args); };
console.error = (...args) => { errors++; error(...args); };
for (const path of ['characters/YUG_1P_human.glb','stages/ST0.glb']) {
  const file = await readFile(new URL('../export-br2-eu/' + path, import.meta.url));
  const gltf = await loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength), '');
  const box = new THREE.Box3().setFromObject(gltf.scene);
  if (box.isEmpty() || !Number.isFinite(box.getSize(new THREE.Vector3()).length())) throw Error('Invalid bounds: ' + path);
  if (gltf.animations.length) {
    const mixer = new THREE.AnimationMixer(gltf.scene);
    mixer.clipAction(gltf.animations[0]).play(); mixer.update(.1);
    mixer.stopAllAction();
  }
  console.log(path, 'animations:', gltf.animations.length, 'bounds:', box.getSize(new THREE.Vector3()).toArray());
}
console.log('Loader warnings:', warnings, 'errors:', errors, '(image decoding mocked; no WebGL rendering)');
