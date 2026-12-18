from PIL import Image, ImageDraw
from pathlib import Path

d = Path(r'C:\Users\pakag\Documents\deepseek-harness\default-workspace\mclauncher\web\assets\credits')
for name in ['mojang', 'mcmod', 'modrinth', 'forge', 'paper', 'electron']:
    p = d / f'{name}.ico'
    if not p.exists():
        print('missing', p)
        continue
    im = Image.open(p).convert('RGBA')
    im = im.resize((96, 96), Image.LANCZOS)
    im.save(d / f'{name}.png')
    print(name, 'ok')

files = ['applefish.jpg', 'mojang.png', 'mcmod.png', 'honghe.png', 'modrinth.png', 'fabric.png',
         'forge.png', 'authlib.png', 'terracotta.png', 'cfpa.png', 'paper.png', 'electron.png',
         'hmcl.png', 'mcimg.png', 'pixelmap.png']
cols = 5
cell = 110
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGBA', (cols * cell, rows * cell), (245, 247, 250, 255))
dr = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    p = d / f
    try:
        im = Image.open(p).convert('RGBA')
        im.thumbnail((88, 88), Image.LANCZOS)
        x = (i % cols) * cell + (cell - im.width) // 2
        y = (i // cols) * cell + (cell - im.height) // 2
        sheet.alpha_composite(im, (x, y))
    except Exception as e:
        print('ERR', f, e)
    dr.text(((i % cols) * cell + 4, (i // cols) * cell + 92), f.split('.')[0], fill=(20, 30, 45, 255))
out = d / 'contact-sheet.png'
sheet.convert('RGB').save(out)
print(out)
