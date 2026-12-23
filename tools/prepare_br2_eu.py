"""Prepare an experimental copy. The regional address shifts are hypotheses."""
import re
import shutil
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src = root / "bloody-roar-2-web/converter-v0.1.1/ok_br2_converter-0.1.1"
dst = root / "tools/ok_br2_converter_eu"
if dst.exists():
    raise FileExistsError(f"Refusing to overwrite {dst}")
shutil.copytree(src, dst, ignore=shutil.ignore_patterns("target", ".git"))

def shifted(match):
    token = match.group()
    n = int(token.replace("_", ""), 16)
    # Keep address-space boundaries used for bounds checks unchanged.
    if n in (0x8011E000, 0x8011E800, 0x801BF000):
        return token
    delta = 0x258 if 0x801B0000 <= n < 0x801BF000 else 4 if 0x80110000 <= n < 0x80130000 else 0
    return f"0x{n + delta:08X}" if delta else token

for name in ("gamedata.rs", "text.rs"):
    p = dst / "src" / name
    data = p.read_text(encoding="utf-8")
    data = re.sub(r"0x80[0-9A-Fa-f_]{6,}", shifted, data)
    p.write_text(data, encoding="utf-8")

for name in ("disc.rs", "convert.rs"):
    p = dst / "src" / name
    data = p.read_text(encoding="utf-8")
    data = data.replace("SCUS_94424", "SLES_01722").replace("SCUS_944.24", "SLES_017.22")
    data = data.replace("SCUS-94424", "SLES-01722").replace("Bloody Roar II (USA", "Bloody Roar II (EU")
    p.write_text(data, encoding="utf-8")
print(f"Experimental converter copy: {dst}")
