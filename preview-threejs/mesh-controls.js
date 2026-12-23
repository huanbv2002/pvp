const $ = id => document.getElementById(id);
let entries = [];

function setMode(entry) {
  for (const {material:m, original:o} of entry.materials) {
    Object.assign(m, o);
    if (entry.mode.value === 'mask') {
      m.transparent = false;
      m.depthWrite = true;
      m.alphaTest = Number($('alphaCutoff').value);
    }
    m.needsUpdate = true;
  }
}
export function attachMeshControls(gltf) {
  const host = $('meshControls');
  host.replaceChildren();
  entries = [];
  gltf.scene.traverse(object => {
    if (!object.isMesh) return;
    const association = gltf.parser.associations.get(object) || {};
    const sourceName = gltf.parser.json.meshes?.[association.meshes]?.name || object.name;
    const materials = (Array.isArray(object.material) ? object.material : [object.material]).map(old => {
      const material = old.clone();
      const original = {
        transparent: material.transparent, opacity: material.opacity,
        alphaTest: material.alphaTest, depthWrite: material.depthWrite,
        blending: material.blending, vertexColors: material.vertexColors
      };
      return {material, original};
    });
    object.material = Array.isArray(object.material) ? materials.map(x => x.material) : materials[0].material;
    const row = document.createElement('div'); row.className = 'mesh-row';
    const label = document.createElement('label'); label.className = 'inline';
    const visible = document.createElement('input'); visible.type = 'checkbox';
    const proxy = /shadow_proxy/i.test(sourceName) || materials.some(x => /shadow_proxy/i.test(x.material.name));
    // The proxy is a full-body shadow silhouette in Yugo's beast GLB.
    if (proxy) object.visible = false;
    visible.checked = object.visible;
    const title = document.createElement('span');
    title.textContent = sourceName + ' · ' + (association.primitives ?? 0);
    label.append(visible,title); row.append(label);
    const info = document.createElement('small');
    info.textContent = materials.map(({material:m}) =>
      (m.name || '(unnamed)') + ' · transparent=' + m.transparent + ' · opacity=' + m.opacity +
      ' · alphaTest=' + m.alphaTest + ' · map=' + !!m.map +
      ' · blending=' + m.blending + ' · vertexColors=' + m.vertexColors).join(' | ');
    row.append(info);
    const mode = document.createElement('select');
    mode.setAttribute('aria-label','Chế độ vật liệu ' + sourceName);
    mode.add(new Option('Vật liệu gốc','original'));
    mode.add(new Option('Thử alphaTest','mask'));
    row.append(mode); host.append(row);
    const entry = {object, visible, mode, materials, proxy};
    visible.onchange = () => { object.visible = visible.checked; };
    mode.onchange = () => setMode(entry);
    entries.push(entry);
  });
}
export function bindMeshControls() {
  $('alphaCutoff').oninput = () => entries.filter(e => e.mode.value === 'mask').forEach(setMode);
  $('hideProxy').onclick = () => entries.filter(e => e.proxy).forEach(e => {
    e.object.visible = false; e.visible.checked = false;
  });
  $('restoreMesh').onclick = () => entries.forEach(e => {
    e.object.visible = true; e.visible.checked = true; e.mode.value = 'original'; setMode(e);
  });
}
