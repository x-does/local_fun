"""Label the Cycles sheet and project source edges without lighting (Pillow)."""
import json
from pathlib import Path
import sys
from PIL import Image, ImageDraw

source = Path(sys.argv[1])
target = Path(__file__).resolve().parents[2]/'docs/blender/reviews/circuits'
parts = json.loads((source/'edges.json').read_text())
for name in ['parts', 'wire']:
    page = Image.new('RGB', (2048,2048), '#bfc1c3' if name=='parts' else '#eceef0')
    pen = ImageDraw.Draw(page)
    if name=='parts':
        img = Image.open(source/'parts.png')
        page.paste(img, mask=img.getchannel('A'))
    for i, (label, edges) in enumerate(parts.items()):
        if name=='wire':
            for a,b in edges:
                pen.line([tuple(a),tuple(b)], fill='#354050', width=2)
        pos = (1024+(i%6-2.5)*3*2048/19, 1024+(i//6-3)*3.75*2**-.5*2048/19+129)
        pen.text(pos,label,fill='#232428',anchor='mm',font_size=21)
    page.save(target/(name+'.webp'),quality=90)
