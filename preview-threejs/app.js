import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { attachMeshControls, bindMeshControls } from './mesh-controls.js';

const $ = id => document.getElementById(id);
const log = (level, text) => window.previewLog(level, text);
const asset = path => '/assets/' + path.split('/').map(encodeURIComponent).join('/');
const viewport = $('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x182538);
const camera = new THREE.PerspectiveCamera(42, 1, .01, 250);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  viewport.append(renderer.domElement);
} catch (e) {
  log('error', 'WebGL: ' + e.message);
  $('status').textContent = 'Không khởi tạo được WebGL.';
  throw e;
}
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8090aa, 2.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(3, 6, 4); scene.add(sun);
const fill = new THREE.DirectionalLight(0xa8caff, 1);
fill.position.set(-4, 3, -4); scene.add(fill);
const loader = new GLTFLoader();
let character = null, stage = null, helper = null, mixer = null, action = null;
let clips = [], playing = true, charRequest = 0, stageRequest = 0, seeking = false;

function dispose(root) {
  if (!root) return;
  scene.remove(root);
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(o => {
    if (o.geometry) geometries.add(o.geometry);
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m) {
      materials.add(m);
      for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
    }
  });
  geometries.forEach(x => x.dispose());
  materials.forEach(x => x.dispose());
  textures.forEach(x => x.dispose());
}
function fit(object, fallback = 2) {
  if (!object) return;
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length() || fallback;
  if (!Number.isFinite(size)) { log('warn','Bounding box không hữu hạn.'); return; }
  controls.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(1, .5, 1.7).normalize().multiplyScalar(size * 1.35));
  controls.update();
}
function inspectGLB(buffer, path) {
  const view = new DataView(buffer);
  if (view.byteLength < 20 || view.getUint32(0,true) !== 0x46546c67) throw Error('Không phải GLB');
  if (view.getUint32(4,true) !== 2 || view.getUint32(8,true) !== buffer.byteLength) throw Error('Header GLB không hợp lệ');
  const length = view.getUint32(12,true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length)));
  const issues = [];
  for (const skin of json.skins || []) {
    for (const joint of skin.joints || []) if (!json.nodes?.[joint]) issues.push('joint ngoài nodes: ' + joint);
  }
  for (const clip of json.animations || []) {
    for (const ch of clip.channels || []) {
      if (!json.nodes?.[ch.target?.node]) issues.push('animation target không tồn tại');
      if (!clip.samplers?.[ch.sampler]) issues.push('animation sampler không tồn tại');
    }
  }
  for (const image of json.images || []) {
    if (image.bufferView != null && !json.bufferViews?.[image.bufferView]) issues.push('image bufferView không tồn tại');
  }
  log(issues.length ? 'warn' : 'ok', path + ': ' + (json.skins?.length || 0) +
    ' skin, ' + (json.animations?.length || 0) + ' animation, ' + (json.images?.length || 0) +
    ' image' + (issues.length ? ' · ' + [...new Set(issues)].join('; ') : ' · header và tham chiếu cơ bản hợp lệ'));
}
async function loadGLB(path) {
  const response = await fetch(asset(path));
  if (!response.ok) throw Error(path + ': HTTP ' + response.status);
  const buffer = await response.arrayBuffer();
  inspectGLB(buffer, path);
  return loader.parseAsync(buffer, '/assets/' + path.slice(0,path.lastIndexOf('/')+1));
}
function selectClip() {
  if (!mixer) return;
  mixer.stopAllAction();
  action = clips[Number($('animation').value)] ? mixer.clipAction(clips[Number($('animation').value)]) : null;
  if (action) { action.reset().play(); action.paused = !playing; }
  $('seek').max = action ? Math.max(.001, action.getClip().duration) : 1;
  $('seek').value = 0;
}
async function loadCharacter(path) {
  const ticket = ++charRequest;
  $('status').textContent = 'Đang tải ' + path;
  try {
    const gltf = await loadGLB(path);
    if (ticket !== charRequest) { dispose(gltf.scene); return; }
    if (mixer) mixer.stopAllAction();
    if (helper) { scene.remove(helper); helper.dispose(); helper = null; }
    dispose(character);
    character = gltf.scene; scene.add(character);
    attachMeshControls(gltf);
    clips = gltf.animations || [];
    mixer = new THREE.AnimationMixer(character);
    $('animation').replaceChildren();
    clips.forEach((clip,i) => $('animation').add(new Option(clip.name + ' · ' + clip.duration.toFixed(2) + 's', i)));
    helper = new THREE.SkeletonHelper(character);
    helper.visible = $('bones').checked; scene.add(helper);
    selectClip(); fit(character);
    $('status').textContent = path + ' · ' + clips.length + ' animation';
  } catch (e) { log('error', path + ': ' + e.message); $('status').textContent = e.message; }
}
async function loadStage(path) {
  const ticket = ++stageRequest;
  try {
    const gltf = await loadGLB(path);
    if (ticket !== stageRequest) { dispose(gltf.scene); return; }
    dispose(stage);
    stage = gltf.scene; stage.visible = $('showStage').checked; scene.add(stage);
  } catch (e) { log('error', path + ': ' + e.message); }
}
async function checkTables() {
  try {
    const r = await fetch(asset('engine/tables.okt'));
    if (!r.ok) throw Error('HTTP ' + r.status);
    const b = await r.arrayBuffer(), d = new DataView(b), bytes = new Uint8Array(b);
    const dec = new TextDecoder();
    if (dec.decode(bytes.slice(0,8)) !== 'BR2TABLE') throw Error('Sai magic BR2TABLE');
    const count = d.getUint32(12,true), tables = new Map();
    let pos = 16;
    for (let i=0;i<count;i++) {
      const n = d.getUint8(pos++), name = dec.decode(bytes.slice(pos,pos+n)); pos += n;
      const elem = d.getUint8(pos), rec = d.getUint16(pos+1,true);
      const size = d.getUint32(pos+3,true), origin = d.getUint32(pos+7,true), len = d.getUint32(pos+11,true);
      pos += 15;
      if (pos+len > b.byteLength) throw Error('Bảng vượt kích thước: ' + name);
      tables.set(name,{pos,len,elem,rec,size,origin});
      pos = (pos+len+3)&~3;
    }
    const sin = tables.get('math.sin');
    if (!sin || sin.len < 2050) log('warn','Thiếu hoặc sai kích thước math.sin.');
    else {
      let max = 0;
      for (let i=0;i<1025;i++) max = Math.max(max,Math.abs(d.getInt16(sin.pos+2*i,true)-Math.round(4096*Math.sin(i*Math.PI/2048))));
      log(max > 1 ? 'warn' : 'ok','math.sin: sai lệch tối đa ' + max + ' so với bảng sin chuẩn.');
    }
    const txt = tables.get('text.strings');
    if (!txt) log('warn','Thiếu text.strings.');
    else {
      const strings = dec.decode(bytes.slice(txt.pos,txt.pos+txt.len)).split('\0');
      const idx = strings.indexOf('names.0');
      log(idx >= 0 && strings[idx+1] === 'YUGO' ? 'ok' : 'warn',
        'text.strings names.0: ' + (idx >= 0 ? strings[idx+1] : 'không tìm thấy'));
    }
    log('info',count + ' bảng OKT đọc được. Delta +0x4 / +0x258 vẫn là giả thuyết cho các bảng chưa đối chiếu.');
  } catch(e) { log('warn','tables.okt: ' + e.message); }
}
async function init() {
  const res = await fetch(asset('manifest.json'));
  if (!res.ok) throw Error('Manifest HTTP ' + res.status);
  const manifest = await res.json();
  for (const c of manifest.characters || []) for (const costume of c.costumes || [])
    for (const [form,model] of Object.entries(costume.models || {}))
      if (model.file) $('character').add(new Option(c.name + ' · ' + costume.costume + 'P · ' + form,model.file));
  const stageFiles = new Set();
  for (const s of manifest.stages || []) if (s.file) {
    $('stage').add(new Option(s.name || s.code,s.file)); stageFiles.add(s.file);
  }
  for (const f of manifest.files || []) if (f.path?.startsWith('stages/') && f.path.endsWith('.glb') && !stageFiles.has(f.path)) {
    $('stage').add(new Option(f.path,f.path)); stageFiles.add(f.path);
  }
  $('character').value = 'characters/YUG_1P_human.glb';
  $('stage').value = 'stages/ST0.glb';
  $('character').onchange = () => loadCharacter($('character').value);
  $('yugoBeast').onclick = () => {
    $('character').value = 'characters/YUG_1P_beast.glb';
    loadCharacter($('character').value);
  };
  bindMeshControls();
  $('stage').onchange = () => loadStage($('stage').value);
  $('animation').onchange = selectClip;
  $('play').onclick = () => { playing = !playing; if (action) action.paused = !playing; $('play').textContent = playing ? 'Tạm dừng' : 'Phát'; };
  $('reset').onclick = () => { if (action) {action.time=0; mixer.update(0); $('seek').value=0;} };
  $('seek').oninput = () => { if (action) {action.time=Number($('seek').value); mixer.update(0);} };
  $('bones').onchange = () => { if (helper) helper.visible = $('bones').checked; };
  $('showStage').onchange = () => { if (stage) stage.visible = $('showStage').checked; };
  $('fitModel').onclick = () => fit(character);
  $('fitStage').onclick = () => fit(stage);
  camera.position.set(3,2.1,5); controls.target.set(0,.8,0); controls.update();
  await Promise.all([loadCharacter($('character').value),loadStage($('stage').value),checkTables()]);
}
const clock = new THREE.Clock();
let lastWidth = 0, lastHeight = 0;
function frame() {
  requestAnimationFrame(frame);
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (w && h && (lastWidth !== w || lastHeight !== h)) {
    renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix();
    lastWidth = w; lastHeight = h;
  }
  const dt = Math.min(clock.getDelta(), .05);
  if (mixer && playing) mixer.update(dt * Number($('speed').value));
  if (action) $('seek').value = action.time;
  controls.update(); renderer.render(scene,camera);
}
frame();
init().catch(e => { log('error', e.message); $('status').textContent = e.message; });
