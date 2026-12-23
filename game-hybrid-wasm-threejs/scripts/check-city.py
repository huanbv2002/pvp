from pathlib import Path
import json,struct
root=Path(__file__).resolve().parents[2]
disc=root/'tools/br2-disc'
info=json.loads((disc/'inventory.json').read_text('utf-8-sig'))
assert info['volume']=='SLES_01722'
def find(obj):
 if isinstance(obj,dict):
  if 'lba' in obj.get('/SLES_017.22',{}):return obj['/SLES_017.22']
  for child in obj.values():
   if result:=find(child):return result
rec=find(info)
with (disc/'br2.bin').open('rb') as f:
 def sector(i):
  f.seek((rec['lba']+i)*2352+24)
  return f.read(2048)
 exe=b''.join(sector(i) for i in range((rec['size']+2047)//2048))
assert exe[:8]==b'PS-X EXE'
base=struct.unpack_from('<I',exe,24)[0]
tables=(root/'export-br2-eu/engine/tables.okt').read_bytes()
pos=tables.index(b'stage.walls')+len(b'stage.walls')
fmt,size,count,addr,length=struct.unpack_from('<BHIII',tables,pos)
assert size==16 and count==13
offset=2048+addr-base
assert tables[pos+15:pos+15+length]==exe[offset:offset+length]
for a in (offset,offset-4):
 print(hex(base+a-2048),struct.unpack_from('<8h',exe,a))
assert struct.unpack_from('<8h',exe,offset-4)==(0,1,3,2,180,180,180,180)
