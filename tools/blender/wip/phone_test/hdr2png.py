import bpy, sys, numpy as np
from PIL import Image
for f in sys.argv[sys.argv.index('--') + 1:]:
    im = bpy.data.images.load(f); w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]   # Blender: nedifrån och upp
    mx = px.max(-1); e = np.ceil(np.log2(np.maximum(mx, 1e-12))); e = np.clip(e, -128, 127)
    e[mx < 1e-12] = -128
    mant = np.clip(px / (2.0 ** e)[..., None] * 256.0, 0, 255).astype(np.uint8)
    stem = f.rsplit('.', 1)[0]
    Image.fromarray(mant, 'RGB').save(stem + '_rgb.png', optimize=True)
    Image.fromarray((e + 128).astype(np.uint8), 'L').save(stem + '_exp.png', optimize=True)
    print(stem, w, h)
