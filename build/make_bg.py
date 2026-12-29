"""배경 워터마크: 실제 2D 지도의 벽선만 투명 바탕에 남긴 WebP (CSS 로 옅게 깐다).

    python3 build/make_bg.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = {'bg_plan_a': 'sw/S3F', 'bg_plan_b': 'gong/G4F', 'bg_plan_c': 'kci/6F'}
W = 1800

for name, ex in SRC.items():
    nav = np.array(Image.open(ROOT / 'data/examples' / ex / 'nav.png').convert('L'))
    wall = nav < 128
    ys, xs = np.nonzero(wall)
    m = Image.fromarray((wall[ys.min():ys.max() + 1, xs.min():xs.max() + 1] * 255).astype(np.uint8))
    s = W / m.width
    m = m.filter(ImageFilter.MaxFilter(3)).resize((W, round(m.height * s)), Image.BOX)
    a = np.clip(np.array(m, np.float32) * 1.8, 0, 255).astype(np.uint8)
    rgba = np.dstack([np.full_like(a, 43), np.full_like(a, 55), np.full_like(a, 71), a])
    out = ROOT / 'assets/img' / f'{name}.webp'
    Image.fromarray(rgba, 'RGBA').save(out, 'WEBP', quality=80, method=6)
    print(name, Image.open(out).size, out.stat().st_size // 1024, 'KB')
