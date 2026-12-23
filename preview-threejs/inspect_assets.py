import json
import struct
import zlib
from pathlib import Path

here = Path(__file__).resolve().parent
root = here.parent
assets = root / "export-br2-eu"
b = (assets / "characters/YUG_1P_beast.glb").read_bytes()
length = struct.unpack_from("<I", b, 12)[0]
g = json.loads(b[20:20 + length])
rows = []
for ni, node in enumerate(g.get("nodes", [])):
    if "mesh" not in node:
        continue
    mi = node["mesh"]
    mesh = g["meshes"][mi]
    for pi, primitive in enumerate(mesh["primitives"]):
        material_id = primitive.get("material")
        mat = g["materials"][material_id] if material_id is not None else {}
        pbr = mat.get("pbrMetallicRoughness", {})
        factor = pbr.get("baseColorFactor", [1, 1, 1, 1])
        pos = g["accessors"][primitive["attributes"]["POSITION"]]
        alpha = mat.get("alphaMode", "OPAQUE")
        rows.append({
            "node": node.get("name"), "mesh": mesh.get("name"), "meshIndex": mi,
            "primitive": pi, "materialIndex": material_id, "material": mat.get("name"),
            "alphaMode": alpha, "transparent": alpha == "BLEND",
            "opacity": factor[3], "alphaTest": mat.get("alphaCutoff", 0.5) if alpha == "MASK" else 0,
            "map": pbr.get("baseColorTexture", {}).get("index"),
            "blending": "NormalBlending (glTF default)",
            "vertexColors": "COLOR_0" in primitive["attributes"],
            "doubleSided": mat.get("doubleSided", False), "baseColorFactor": factor,
            "positionCount": pos.get("count"), "bounds": [pos.get("min"), pos.get("max")],
            "attributes": list(primitive["attributes"])
        })
(here / "yug-beast-materials.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")

manifest = json.loads((assets / "manifest.json").read_text(encoding="utf-8"))
roster = (root / "game-web-rust/src/assets/roster.rs").read_text(encoding="utf-8")
source = (root / "game-web-rust/src/assets/manifest.rs").read_text(encoding="utf-8")
import re
def const_strings(name, data):
    line = next(l for l in data.splitlines() if re.search(r"const " + name + r":", l))
    return re.findall(r'"([^"]+)"', line)
chars = const_strings("CHARACTERS", roster)
stages = const_strings("STAGES", source)
movies = const_strings("MOVIES", source)
required = ["manifest.json", "engine/INIT.DAT", "engine/tables.okt", "engine/index.json",
            "engine/CMN.ACT", "engine/eft/EFT.DAT"]
required += [f"engine/cmn/{n}.DAT" for n in ("INIT", "USATITLE", "SE00", "P00")]
for c in chars:
    required += [f"engine/{c}.ACT", f"engine/eft/{c}EFT.DAT"]
    for k in range(1, 5):
        required += [f"engine/{c}{k}P.ANI", f"characters/{c}_{k}P_human.glb", f"characters/{c}_{k}P_beast.glb"]
for s in stages:
    required += [f"stages/{s}.glb", f"engine/stage/{s}.DAT"]
required += [f"video/{m}.bsf" for m in movies]
missing = [p for p in required if not (assets / p).is_file()]
bad = []
for f in manifest.get("files", []):
    p = assets / f["path"]
    if not p.is_file() or p.stat().st_size != f["size"]:
        bad.append(f["path"])
report = {"format": manifest.get("format"), "content_id": manifest.get("content_id"),
          "required_count": len(required), "missing_required": missing,
          "manifest_size_mismatches": bad,
          "quick_check_format_ok": manifest.get("format") == 3 and bool(manifest.get("content_id"))}
(here / "rust-pack-check.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print("Mesh primitives:", len(rows))
print("Pack check:", json.dumps(report, indent=2))
