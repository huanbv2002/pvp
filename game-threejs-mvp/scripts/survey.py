"""Inspect exported GLB clips and the first reachable animation in ANI move scripts."""
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'export-br2-eu'
OUT = Path(__file__).resolve().parents[1]
SIZES = [2, 2, 2, 2, 4, 4, 2, 6, 4, 6, 6, 2, 4, 4, 4, 4, 4, 4, 2, 2, 4, 6, 2, 4, 6, 4, 4, 2, 2, 6, 4, 4, 4, 6, 4, 4, 2, 8, 4, 6, 4, 4, 2, 6, 2, 2, 2, 4]

def clips(path):
    b = path.read_bytes()
    assert b[:4] == b'glTF'
    n = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20+n])
    return [a.get('name','') for a in j.get('animations', [])]

def first_anims(b, move, beast=False):
    u16 = lambda p: struct.unpack_from('<H', b, p)[0]
    u32 = lambda p: struct.unpack_from('<I', b, p)[0]
    entries, groups = u32(4), u32(12)
    if entries + 2*move + 2 > groups: return []
    start = u16(entries+2*move)
    todo = [(start, -1, start)] if start else []
    seen, found = set(), set()
    while todo and len(seen) < 3000:
        p, ret, loop = todo.pop()
        if (p,ret,loop) in seen or p < 0 or p+2 > len(b): continue
        seen.add((p,ret,loop))
        op, sub = b[p:p+2]
        if op >= len(SIZES): continue
        size = (6 if sub & 15 == 4 else 4) if op == 0x23 else (4 if sub in (0,5,6,7,8,9) else 8 if 1 <= sub <= 4 else 2) if op == 0x2e else SIZES[op]
        q = p + size
        if q > len(b): continue
        if op == 5:
            gate = (sub >> 4) & 3
            if (gate == 1 and beast) or (gate == 2 and not beast):
                todo.append((q,ret,loop)); continue
            arg = struct.unpack_from('<h',b,p+2)[0]
            if sub & 15 == 0:
                if arg >= 0: found.add(arg)
                continue
            if sub & 15 == 1:
                if arg >= 0 and entries+2*arg+2 <= groups:
                    dest=u16(entries+2*arg)
                    if dest: todo.append((dest,-1,dest))
                continue
        if op == 0:
            if sub in (0,2) or sub > 8:
                if ret >= 0: todo.append((ret,-1,loop))
                continue
            if 3 <= sub <= 6 and ret >= 0: todo.append((ret,-1,loop))
        if op == 1:
            todo.append((loop,ret,loop) if sub == 0 else (q,ret,q if sub == 1 else loop)); continue
        if op == 4:
            gate, cond, dest = sub >> 6, sub & 63, u16(p+2)
            if (gate == 1 and beast) or (gate == 2 and not beast):
                todo.append((q,ret,loop)); continue
            if cond in (0,15) or cond >= 27: todo.append((dest,ret,loop)); continue
            if 5 <= cond <= 9:
                todo.append((dest,q,loop))
                if cond != 5: todo.append((q,ret,loop))
                continue
            if cond == 10 or cond == 11:
                take = (not beast) if cond == 10 else beast
                todo.append((dest if take else q,ret,loop)); continue
            todo.append((dest,ret,loop))
        if op == 0x29: todo.append((u16(p+2),ret,loop))
        if op != 0x2a: todo.append((q,ret,loop))
    return sorted(found)

# IDs below are move IDs selected by move_decision, not animation IDs.
MOVES = {'idle':1,'forward':2,'back':3,'jump':0x13,'punch':0x90,'kick':0xa0,
         'guard':0x39,'hit':0x40,'knockdown':0x6b,'ko':0x5b,'transform':0xbe}
report = {'notes': 'Move IDs from move_decision; first reachable opcode 05/0 is an ACT ID. Multiple candidates require visual review. Own ACT is tried before CMN.ACT.', 'fighters':{}}
for code in ('YUG','ALI'):
    ani=(ASSETS/'engine'/f'{code}1P.ANI').read_bytes()
    forms={}
    for form in ('human','beast'):
        names=clips(ASSETS/'characters'/f'{code}_1P_{form}.glb')
        available=set(names)
        moves={}
        for label, move in MOVES.items():
            ids=first_anims(ani,move,form=='beast')
            options=[]
            for i in ids:
                own=f'anim_{i:03}'
                common=f'cmn_{i:03}'
                options.append({'act_id':i,'clip':own if own in available else common if common in available else None})
            moves[label]={'move':move,'candidates':options}
        forms[form]={'clip_count':len(names),'moves':moves}
    report['fighters'][code]=forms
report['stage_exists']=(ASSETS/'stages/ST0.glb').exists()
report['audio_files']=[str(p.relative_to(ASSETS)).replace('\\','/') for p in (ASSETS/'audio').rglob('*') if p.is_file()]
(OUT/'animation-survey.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
for code, forms in report['fighters'].items():
    print(code, {k:[x['clip'] for x in v['candidates']] for k,v in forms['human']['moves'].items()})
