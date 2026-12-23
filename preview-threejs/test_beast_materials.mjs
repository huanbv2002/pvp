import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
register('./resolve-three.mjs', import.meta.url);
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({width:1,height:1,close(){}});
const { GLTFLoader } = await import('./vendor/addons/loaders/GLTFLoader.js');
const file = await readFile(new URL('../export-br2-eu/characters/YUG_1P_beast.glb', import.meta.url));
const gltf = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
gltf.scene.traverse(o => {
  if (!o.isMesh) return;
  const a = gltf.parser.associations.get(o), m = o.material;
  console.log(JSON.stringify({name:o.name, association:a, material:m.name, transparent:m.transparent,
    opacity:m.opacity, alphaTest:m.alphaTest, map:!!m.map, blending:m.blending,
    vertexColors:m.vertexColors}));
});
