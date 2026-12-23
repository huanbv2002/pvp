"""Read-only address survey. No converter patches are generated from candidates."""
import json
import re
import struct
from pathlib import Path

root = Path(__file__).resolve().parents[1]
disc = root / "tools/br2-disc"
inventory = json.loads((disc / "inventory.json").read_text(encoding="utf-8"))
src = root / "bloody-roar-2-web/converter-v0.1.1/ok_br2_converter-0.1.1/src/gamedata.rs"
source = src.read_text(encoding="utf-8")
entry = inventory["files"]["/SLES_017.22"]
with (disc / "br2.bin").open("rb") as f:
    exe = bytearray()
    for i in range((entry["size"] + 2047) // 2048):
        f.seek((entry["lba"] + i) * 2352 + 24)
        exe.extend(f.read(2048))
    exe = exe[:entry["size"]]
if exe[:8] != b"PS-X EXE":
    raise ValueError("Invalid PS-X EXE header")
load, text_size = struct.unpack_from("<II", exe, 0x18)
if 0x800 + text_size > len(exe):
    raise ValueError("PS-X EXE text exceeds file size")

def ram_at(offset):
    return load + offset - 0x800

def occurrences(needle):
    pos = 0x800
    out = []
    while True:
        pos = exe.find(needle, pos, 0x800 + text_size)
        if pos < 0:
            return out
        out.append(pos)
        pos += 1

def pointers(addr):
    value = struct.pack("<I", addr)
    return [hex(ram_at(i)) for i in occurrences(value) if (i - 0x800) % 4 == 0]

anchors = {}
for label in ("YUGO", "ALICE", "LONG", "URIKO", "SHINA", "BUSUZIMA", "BAKURYU",
              "JENNY", "STUN", "GADO", "SHENLONG", "CITY", "AQUARIUM", "TATAMI",
              "BEACH", "ROOM", "DOME", "LAB", "ARCADE", "VS", "STORY"):
    hits = occurrences(label.encode("ascii") + b"\0")
    anchors[label] = [{"ram": hex(ram_at(i)), "file_offset": hex(i),
                       "pointer_locations": pointers(ram_at(i))} for i in hits]

def pointer_windows(labels, width):
    # Locate runs of pointers to the exact anchor strings. These remain candidates.
    targets = {int(hit["ram"], 16): name for name in labels for hit in anchors[name]}
    words = {i: struct.unpack_from("<I", exe, i)[0]
             for i in range(0x800, 0x800 + text_size - 3, 4)}
    starts = {i - 4 * j for i, word in words.items() if word in targets for j in range(width)}
    scored = []
    for start in starts:
        if start < 0x800 or start + width * 4 > 0x800 + text_size:
            continue
        found = [targets.get(words.get(start + 4 * j)) for j in range(width)]
        score = len(set(found) - {None})
        if score >= 4:
            scored.append((score, start, found))
    scored.sort(key=lambda x: (-x[0], x[1]))
    return [{"ram": hex(ram_at(start)), "distinct_anchors": score, "entries": found}
            for score, start, found in scored[:8]]

windows = {
    "names": pointer_windows("YUGO ALICE LONG URIKO SHINA BUSUZIMA BAKURYU JENNY STUN GADO SHENLONG".split(), 22),
    "stages": pointer_windows("CITY AQUARIUM TATAMI BEACH ROOM DOME LAB".split(), 10),
}

def pointed_text(addr):
    off = addr - load + 0x800
    if not 0x800 <= off < 0x800 + text_size:
        return None
    data = exe[off:min(off + 128, 0x800 + text_size)]
    end = data.find(b"\0")
    if end <= 0 or any(not (32 <= b < 127 or b == 10) for b in data[:end]):
        return None
    return data[:end].decode("ascii")

def pointer_run(ram):
    off = int(ram, 16) - load + 0x800
    def value(i):
        if not 0x800 <= i <= 0x800 + text_size - 4:
            return None
        ptr = struct.unpack_from("<I", exe, i)[0]
        return pointed_text(ptr)
    anchor = next((i for i in range(off, off + 22 * 4, 4) if value(i) is not None), None)
    if anchor is None:
        return None
    start = anchor
    while anchor - start < 128 and value(start - 4) is not None:
        start -= 4
    values = []
    i = start
    while len(values) < 64 and (s := value(i)) is not None:
        values.append(s)
        i += 4
    return {"start_ram": hex(ram_at(start)), "strings": values}

pointer_runs = {key: pointer_run(items[0]["ram"]) if items else None for key, items in windows.items()}

def address(s):
    return int(s.replace("_", ""), 16)

table_block = source.split("pub const TABLES:", 1)[1].split("pub const TEXT_LISTS:", 1)[0]
tables = []
for name, elem, count, addr in re.findall(
        r'\("([^"]+)",\s*(Elem::(?:U8|I16|U16|U32|Blob|Rec\(0x[0-9A-Fa-f]+\)|Rec\(\d+\))),\s*(0x[0-9A-Fa-f_]+|\d+),\s*(0x[0-9A-Fa-f_]+)\)', table_block):
    tables.append({"name": name, "type": elem, "count": int(count, 0),
                   "us_ram": hex(address(addr)), "eu_ram": None, "status": "unverified"})
lists_block = source.split("pub const TEXT_LISTS:", 1)[1].split("pub const TEXT:", 1)[0]
for name, addr, count in re.findall(r'\("([^"]+)",\s*(0x[0-9A-Fa-f_]+),\s*(\d+),\s*(?:true|false)\)', lists_block):
    tables.append({"name": "text_list." + name, "count": int(count),
                   "us_ram": hex(address(addr)), "eu_ram": None, "status": "unverified"})
text_block = source.split("pub const TEXT:", 1)[1].split("fn c_string", 1)[0]
for name, addr in re.findall(r'\("([^"]+)",\s*(0x[0-9A-Fa-f_]+)\)', text_block):
    tables.append({"name": "text." + name, "us_ram": hex(address(addr)),
                   "eu_ram": None, "status": "unverified"})
vm_block = source.split("const VM_TABLES:", 1)[1].split("];", 1)[0]
for op, addr in re.findall(r'\((0x[0-9A-Fa-f_]+),\s*(0x[0-9A-Fa-f_]+)\)', vm_block):
    tables.append({"name": "vm." + op, "us_ram": hex(address(addr)),
                   "eu_ram": None, "status": "unverified"})

expected_runs = {
    "names": ["YUGO", "WOLF", "ALICE", "RABBIT", "LONG", "TIGER", "URIKO", "HALF BEAST",
              "SHINA", "LEOPARD", "BUSUZIMA", "CHAMELEON", "BAKURYU", "MOLE", "JENNY",
              "BAT", "STUN", "INSECT", "GADO", "LION", "SHENLONG", "TIGER"],
    "stages": ["CITY", "AQUARIUM", "TATAMI", "BEACH", "ROOM", "DOME", "LAB",
               "BUILDING1", "BUILDING2", "RANDOM"],
}
for table in tables:
    name = table["name"].removeprefix("text_list.")
    if table["name"].startswith("text_list.") and name in expected_runs:
        run = pointer_runs.get(name)
        if run and run["strings"][:len(expected_runs[name])] == expected_runs[name]:
            table["eu_ram"] = run["start_ram"]
            table["delta"] = hex(int(run["start_ram"], 16) - int(table["us_ram"], 16))
            table["status"] = "ordered_string_sequence_matched"

delta_tests = []
for table in tables:
    if not table["name"].startswith("text_list."):
        continue
    addr = int(table["us_ram"], 16) + 0x258
    strings = []
    for i in range(table["count"]):
        off = addr + 4 * i - load + 0x800
        if not 0x800 <= off <= 0x800 + text_size - 4:
            strings.append(None)
        else:
            strings.append(pointed_text(struct.unpack_from("<I", exe, off)[0]))
    delta_tests.append({"name": table["name"], "hypothesis_ram": hex(addr),
                        "valid_strings": sum(s is not None for s in strings),
                        "count": len(strings), "sample": strings[:8]})

report = {"load_address": hex(load), "text_file_offset": "0x800", "text_size": text_size,
          "ram_formula": "load_address + file_offset - 0x800",
          "string_anchors": anchors, "pointer_window_candidates": windows, "pointer_runs": pointer_runs,
          "delta_0x258_tests": delta_tests, "tables": tables,
          "note": "String hits and pointer locations are candidates only. Static table identities and runtime references require independent validation. No global delta established."}
out = disc / "eu-address-survey.json"
out.write_text(json.dumps(report, indent=2), encoding="utf-8")
print(f"PS-X EXE load={load:#x}, text offset=0x800, text size={text_size:#x}")
print(f"Survey saved: {out}")
print(f"Matched ordered string tables: {sum(t['eu_ram'] is not None for t in tables)}")
print(f"Unverified entries: {sum(t['eu_ram'] is None for t in tables)}")
print("Unresolved: static table identities and pointer references lack verified EU mappings; converter not run.")
