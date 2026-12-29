"""층 쌓기 3D 용 텍스처: 층마다 벽(진한 남색)과 방 칸(청록, 반투명)만 남긴 투명 배경 WebP.

    python3 build/make_stack.py

data/examples/{건물}/{층}/stack.webp 를 쓰고, 벽 범위(자른 영역)의 가로세로 비를
data/examples/stack.json 에 적는다. 바탕이 투명해야 층을 겹쳐 쌓았을 때 아래층이 비쳐 보인다.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / 'data' / 'examples'
OUT_W = 1024
WALL = (43, 55, 71)
ROOM = (110, 150, 148)


def one(fdir):
    nav = np.array(Image.open(fdir / 'nav.png').convert('L'))
    wall = nav < 128
    ys, xs = np.nonzero(wall)
    pad = 8
    x0, x1 = max(0, xs.min() - pad), min(nav.shape[1], xs.max() + pad + 1)
    y0, y1 = max(0, ys.min() - pad), min(nav.shape[0], ys.max() + pad + 1)
    w, h = x1 - x0, y1 - y0
    s = OUT_W / w
    oh = max(8, round(h * s))
    # 방 칸
    rooms = Image.new('L', (nav.shape[1], nav.shape[0]), 0)
    try:
        rj = json.loads((fdir / 'rooms.json').read_text())
        d = ImageDraw.Draw(rooms)
        for r in rj.get('rooms', []):
            poly = [tuple(map(float, p)) for p in (r.get('polygon_px') or [])]
            if len(poly) >= 3:
                d.polygon(poly, fill=255)
    except FileNotFoundError:
        pass
    rooms = rooms.crop((x0, y0, x1, y1)).resize((OUT_W, oh), Image.BILINEAR)
    # 벽: 줄여도 끊기지 않게 먼저 조금 두껍게(줄이는 비율에 맞춰) 한 뒤 줄인다
    wm = Image.fromarray((wall[y0:y1, x0:x1] * 255).astype(np.uint8))
    k = max(3, int(round(1.6 / s)) | 1)
    wm = wm.filter(ImageFilter.MaxFilter(min(k, 9))).resize((OUT_W, oh), Image.BOX)
    wa = np.clip(np.array(wm, dtype=np.float32) * 1.6, 0, 255)
    ra = np.array(rooms, dtype=np.float32) * (95 / 255)
    a = np.maximum(wa, ra)
    t = (wa / 255.0)[..., None]
    rgb = np.array(WALL, np.float32) * t + np.array(ROOM, np.float32) * (1 - t)
    out = np.dstack([rgb, a]).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(fdir / 'stack.webp', 'WEBP', quality=86, method=6)
    return round(w / h, 4)


def main():
    idx = json.loads((ROOT / 'index.json').read_text())
    res = {}
    for b in idx['buildings']:
        for f in b['floors']:
            res[f"{b['key']}/{f['id']}"] = one(ROOT / b['key'] / f['id'])
    (ROOT / 'stack.json').write_text(json.dumps(res, indent=1))
    tot = sum((ROOT / k / 'stack.webp').stat().st_size for k in res)
    print(len(res), 'floors', round(tot / 1024), 'KB')


if __name__ == '__main__':
    main()
