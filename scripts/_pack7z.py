import os
import sys
import py7zr

src = os.path.abspath(sys.argv[1])
out = os.path.abspath(sys.argv[2])
base = os.path.basename(src)
parent = os.path.dirname(src)
if os.path.exists(out):
    os.remove(out)
os.chdir(parent)
with py7zr.SevenZipFile(out, 'w', filters=[{'id': py7zr.FILTER_LZMA2, 'preset': 7}]) as z:
    z.writeall(base)
print(f'{os.path.getsize(out) / 1048576:.1f} MB -> {out}')
