"""Decode the original INIT.DAT HUD pages using the container and PSX palette formats."""
import struct
import zlib
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
OUT=Path(__file__).resolve().parents[1]/'original-hud'
data=(ROOT/'export-br2-eu/engine/cmn/INIT.DAT').read_bytes()
u16=lambda b,p:struct.unpack_from('<H',b,p)[0]
u32=lambda b,p:struct.unpack_from('<I',b,p)[0]

def decompress(b,p,size):
    out=bytearray(); flags=bits=0
    def bit():
        nonlocal p,flags,bits
        if not bits: flags=b[p];p+=1;bits=8
        bits-=1
        return (flags>>bits)&1
    while len(out)<size:
        if bit():out.append(b[p]);p+=1;continue
        if not bit():
            n=(bit()*2+bit())+2; off=b[p]-256;p+=1
        else:
            x,y=b[p:p+2];p+=2
            off=((x<<5)|(y>>3))-8192;n=y&7
            if n:n+=2
            else:
                n=b[p];p+=1
                if not n:break
                n+=1
        if len(out)+off<0:raise ValueError('Invalid LZ reference')
        for _ in range(n):
            if len(out)>=size:break
            out.append(out[len(out)+off])
    if len(out)!=size:raise ValueError(f'LZ length {len(out)} != {size}')
    return bytes(out)

def entry(i):
    n=u32(data,0)
    if i>=n:raise ValueError('Missing entry')
    offset=u32(data,4+4*i)
    if offset==0xffffffff:raise ValueError('Empty entry')
    p=4+4*n+offset
    kind,packed,sz=struct.unpack_from('<III',data,p)
    return decompress(data,p+12,sz) if kind==2 else data[p+12:p+12+sz]

def color(c):
    if not c:return bytes((0,0,0,0))
    rgb=[(c>>s)&31 for s in (0,5,10)]
    return bytes([(v<<3)|(v>>2) for v in rgb]+[255])

def png(path,w,h,rgba):
    def chunk(t,b):return struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b)&0xffffffff)
    rows=b''.join(b'\0'+rgba[y*w*4:(y+1)*w*4] for y in range(h))
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b''))

OUT.mkdir(exist_ok=True)
for i in range(8):
    b=entry(i)
    print('INIT',i,'magic',hex(u32(b,0)),'block',tuple(u16(b,k) for k in (12,14,16,18)), 'bytes',len(b))
for page,pal,label in [(1,3,'hud'),(0,2,'font')]:
    b=entry(page);c=entry(pal)
    if u32(b,0)!=0x12 or u32(c,0)!=0x11:raise ValueError('Unexpected HUD page or palette')
    w,h=u16(b,16)*4,u16(b,18)
    cw,ch=u16(c,16),u16(c,18)
    if cw<16 or ch<16:raise ValueError('Unexpected palette dimensions')
    for row in range(16):
        colors=[color(u16(c,20+2*(row*cw+x))) for x in range(16)]
        pix=b[20:20+w*h//2]
        rgba=b''.join(colors[n] for v in pix for n in (v&15,v>>4))
        png(OUT/f'{label}-{row}.png',w,h,rgba)
print('HUD pages written to',OUT)
