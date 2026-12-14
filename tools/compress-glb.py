#!/usr/bin/env python3
"""Recompresse les textures PNG d'un GLB en JPEG (quand l'alpha est inutile).
Usage : python3 tools/compress-glb.py entree.glb sortie.glb [qualite=82] [taille_max=2048]"""
import io, json, struct, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
q = int(sys.argv[3]) if len(sys.argv) > 3 else 82
mx = int(sys.argv[4]) if len(sys.argv) > 4 else 2048
b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]
js = json.loads(b[20:20 + jl])
o = 20 + jl
bl = struct.unpack('<I', b[o:o + 4])[0]
binc = b[o + 8:o + 8 + bl]
views = js['bufferViews']
segs = [binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in views]
saved = 0
for img in js.get('images', []):
    i = img['bufferView']
    im = Image.open(io.BytesIO(segs[i]))
    im.load()
    alpha = im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250
    if max(im.size) > mx:
        im.thumbnail((mx, mx), Image.LANCZOS)
    out = io.BytesIO()
    if alpha:
        im.save(out, 'PNG', optimize=True)
        img['mimeType'] = 'image/png'
    else:
        im.convert('RGB').save(out, 'JPEG', quality=q, optimize=True, progressive=False)
        img['mimeType'] = 'image/jpeg'
    saved += len(segs[i]) - len(out.getvalue())
    segs[i] = out.getvalue()
# nouvelle disposition du buffer (alignement 4 octets)
buf, off = bytearray(), 0
for v, s in zip(views, segs):
    pad = (-len(buf)) % 4
    buf += b'\0' * pad
    v['byteOffset'] = len(buf)
    v['byteLength'] = len(s)
    buf += s
buf += b'\0' * ((-len(buf)) % 4)
js['buffers'][0]['byteLength'] = len(buf)
jb = json.dumps(js, separators=(',', ':')).encode()
jb += b' ' * ((-len(jb)) % 4)
total = 12 + 8 + len(jb) + 8 + len(buf)
with open(dst, 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, total))
    f.write(struct.pack('<I4s', len(jb), b'JSON')); f.write(jb)
    f.write(struct.pack('<I4s', len(buf), b'BIN\0')); f.write(buf)
print(f'{src} → {dst} : {total / 1e6:.1f} Mo (−{saved / 1e6:.1f} Mo de textures)')
