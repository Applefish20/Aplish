import gzip, struct
from pathlib import Path

def s(v):
    b = v.encode('utf-8')
    return struct.pack('>H', len(b)) + b

def tag(t, name, payload):
    return bytes([t]) + s(name) + payload

def compound(items):
    return b''.join(items) + b'\x00'

w = h = l = 4
palette = compound([
    tag(3, 'minecraft:air', struct.pack('>i', 0)),
    tag(3, 'minecraft:stone', struct.pack('>i', 1)),
    tag(3, 'minecraft:oak_planks', struct.pack('>i', 2)),
    tag(3, 'minecraft:grass_block', struct.pack('>i', 3)),
])
data = bytearray()
for y in range(h):
    for z in range(l):
        for x in range(w):
            if x == 0 or x == w - 1 or z == 0 or z == l - 1:
                idx = 1
            elif y == 0:
                idx = 3
            elif y == 1 and (x + z) % 2 == 0:
                idx = 2
            else:
                idx = 0
            data.append(idx)

root = tag(10, '', compound([
    tag(2, 'Width', struct.pack('>h', w)),
    tag(2, 'Height', struct.pack('>h', h)),
    tag(2, 'Length', struct.pack('>h', l)),
    tag(10, 'Palette', palette),
    tag(7, 'BlockData', struct.pack('>i', len(data)) + bytes(data)),
]))
out = Path(__file__).resolve().parent.parent / 'tests' / 'fixtures' / 'sample.schematic'
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(gzip.compress(root))
print(out, out.stat().st_size)
