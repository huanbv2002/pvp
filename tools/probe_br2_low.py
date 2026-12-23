import json
import math
import struct
from pathlib import Path

root = Path(__file__).resolve().parents[1]
disc = root / "tools/br2-disc"
inventory = json.loads((disc / "inventory.json").read_text(encoding="utf-8"))
entry = inventory["files"]["/SLES_017.22"]
with (disc / "br2.bin").open("rb") as f:
    exe = bytearray()
    for i in range((entry["size"] + 2047) // 2048):
        f.seek((entry["lba"] + i) * 2352 + 24)
        exe.extend(f.read(2048))
exe = exe[:entry["size"]]
load, size = struct.unpack_from("<II", exe, 0x18)
assert exe[:8] == b"PS-X EXE" and 0x800 + size <= len(exe)
tables = {
    "math.sin": (0x801247A4, [round(4096 * math.sin(i * math.pi / 2048)) for i in range(1025)]),
    "math.atan": (0x80123840, [round(4096 * math.atan(i / 1024) / (2 * math.pi)) for i in range(1025)]),
}
result = {}
for name, (us, expected) in tables.items():
    def score(addr):
        off = addr - load + 0x800
        if off < 0x800 or off + 2 * len(expected) > 0x800 + size:
            return None
        actual = struct.unpack_from("<" + "h" * len(expected), exe, off)
        return {"mean_error": sum(abs(a - b) for a, b in zip(actual, expected)) / len(expected),
                "first": list(actual[:8]), "last": actual[-1]}
    # First screen a small sample to avoid unpacking a full table at every offset.
    indices = list(range(0, 1025, 64))
    candidates = []
    for addr in range(us - 0x10000, us + 0x10000, 2):
        off = addr - load + 0x800
        if off < 0x800 or off + 2050 > 0x800 + size:
            continue
        error = sum(abs(struct.unpack_from("<h", exe, off + 2 * i)[0] - expected[i]) for i in indices)
        candidates.append((error, addr))
    best = sorted(candidates)[:5]
    result[name] = {"us": hex(us), "delta_0x258": score(us + 0x258),
                    "candidates": [{"ram": hex(a), "delta": hex(a - us), **score(a)} for _, a in best]}
out = disc / "low-address-probe.json"
out.write_text(json.dumps(result, indent=2), encoding="utf-8")
print(json.dumps(result, indent=2))
