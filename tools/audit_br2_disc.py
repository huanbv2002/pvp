"""Read-only ISO9660 inventory and BR2 converter path comparison."""
import json
import re
import struct
from pathlib import Path

root = Path(__file__).resolve().parents[1]
image = root / "tools/br2-disc/br2.bin"
converter = root / "bloody-roar-2-web/converter-v0.1.1/ok_br2_converter-0.1.1"

with image.open("rb") as f:
    def sector(lba):
        f.seek(lba * 2352 + 24)
        return f.read(2048)

    def span(lba, size):
        return b"".join(sector(lba + i) for i in range((size + 2047) // 2048))[:size]

    pvd = sector(16)
    if pvd[1:6] != b"CD001":
        raise ValueError("No ISO9660 descriptor at sector 16")
    files = {}
    visited = set()

    def walk(lba, size, prefix):
        if lba in visited:
            return
        visited.add(lba)
        data = span(lba, size)
        pos = 0
        while pos < len(data):
            length = data[pos]
            if not length:
                pos = (pos // 2048 + 1) * 2048
                continue
            rec = data[pos:pos + length]
            if len(rec) < 34:
                raise ValueError("Short directory record")
            loc, size = struct.unpack_from("<I", rec, 2)[0], struct.unpack_from("<I", rec, 10)[0]
            name = rec[33:33 + rec[32]]
            if name not in (b"\0", b"\1"):
                path = prefix + "/" + name.decode("ascii", "replace").split(";")[0].rstrip(".")
                if rec[25] & 2:
                    walk(loc, size, path)
                else:
                    files[path] = {"lba": loc, "size": size}
            pos += length

    rec = pvd[156:190]
    walk(struct.unpack_from("<I", rec, 2)[0], struct.unpack_from("<I", rec, 10)[0], "")
    def read_file(path):
        entry = files[path]
        return span(entry["lba"], entry["size"])

    codes = "YUG ALI LON ULI MAR BUS BAK JEN STU GAD RON".split()
    character = [f"/{c}/{c}{n}P.{ext}" for c in codes for n in range(1, 5) for ext in ("DAT", "ANI")]
    character += [f"/{c}/{c}.ACT" for c in codes]
    stages = [f"/ST{n:X}/ST{n:X}.DAT" for n in range(13)]
    movies = [f"/MOV/{n}.STR" for n in ("USAOP", "BR", "ED1", "ED2")]
    common = ["/CMN/CMN.ACT", "/CMN/INIT.DAT", "/CMN/RAIZING.DAT"]
    boot = read_file("/SYSTEM.CNF").decode("ascii", "replace") if "/SYSTEM.CNF" in files else ""
    exes = [p for p in files if re.fullmatch(r"/S[A-Z]{3}_\d{3}\.\d{2}", p)]
    exe_info = {}
    for path in exes:
        data = read_file(path)
        exe_info[path] = {"size": len(data), "magic": data[:8].decode("ascii", "replace"),
                          "load_address": hex(struct.unpack_from("<I", data, 0x18)[0]) if len(data) >= 0x1c else None}
    report = {"volume": pvd[40:72].decode("ascii", "replace").strip(), "boot": boot,
              "executables": exe_info, "file_count": len(files),
              "groups": {name: {"present": sum(p in files for p in paths), "total": len(paths),
                                "missing": [p for p in paths if p not in files]}
                         for name, paths in [("characters", character), ("stages", stages),
                                             ("movies", movies), ("common", common)]},
              "files": files}
    source = (converter / "src/gamedata.rs").read_text(encoding="utf-8")
    lists = source.split("pub const TEXT_LISTS:", 1)[1].split("pub const TEXT:", 1)[0]
    text = source.split("pub const TEXT:", 1)[1].split("fn c_string", 1)[0]
    exe = read_file(exes[0])
    load = 0x8011E000
    failures = []
    def check_string(addr, label):
        offset = addr - load
        if not 0 <= offset < len(exe):
            failures.append(f"{label}: text at {addr:08X}: outside the EXE")
            return
        data = exe[offset:offset + 256]
        end = data.find(b"\0")
        if end < 0:
            failures.append(f"{label}: text at {addr:08X}: no end")
        elif any(not (0x20 <= b < 0x7f or b == 10) for b in data[:end]):
            failures.append(f"{label}: text at {addr:08X}: not text")

    for name, addr, count in re.findall(r'\("([^"]+)",\s*(0x[0-9A-Fa-f_]+),\s*(\d+),\s*(?:true|false)\)', lists):
        for i in range(int(count)):
            ptr_addr = int(addr.replace("_", ""), 16) + 4 * i
            off = ptr_addr - load
            if not 0 <= off <= len(exe) - 4:
                failures.append(f"{name}.{i}: pointer outside EXE")
                continue
            check_string(struct.unpack_from("<I", exe, off)[0], f"{name}.{i} pointer {ptr_addr:08X}")
    for name, addr in re.findall(r'\("([^"]+)",\s*(0x[0-9A-Fa-f_]+)\)', text):
        check_string(int(addr.replace("_", ""), 16), name)
    report["fixed_address_check"] = {"string_failures": len(failures), "first_failures": failures[:12],
                                     "expected_load": hex(load + 0x800)}
    report["all_string_failures"] = failures
    offsets = {}
    for path in sorted((converter / "src").glob("*.rs")):
        rows = []
        for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if line.lstrip().startswith("//"):
                continue
            addresses = re.findall(r"0x80[0-9A-Fa-f_]{6,}", line)
            paths = re.findall(r'"(/[A-Z0-9_./-]+)"', line)
            if addresses or paths:
                rows.append({"line": line_no, "addresses": addresses, "paths": paths, "source": line.strip()})
        if rows:
            offsets[path.name] = rows
    (root / "tools/br2-disc/converter-references.json").write_text(
        json.dumps(offsets, indent=2, ensure_ascii=False), encoding="utf-8")
    out = root / "tools/br2-disc/inventory.json"
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "files"}, indent=2, ensure_ascii=False))
