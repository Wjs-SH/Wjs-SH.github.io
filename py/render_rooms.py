"""방 그림: 2D 지도 위에 방 칸(청록 면)과 방 번호만 그린다.

원래 파이프라인의 09_render 그림에는 문 후보 표시(빨간 동그라미)와 디버그 글자가 함께 들어 있다.
문 표시는 지금 지도 생성 결과로 쓰지 않으므로, 사이트에 보이는 그림은 이 함수로 따로 그린다.
노트북(예시 내보내기)과 브라우저(Pyodide) 양쪽에서 같은 코드를 쓴다.
"""
import json

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOM_FILL = (158, 178, 177)      # --room
ROOM_EDGE = (95, 127, 125)       # --room-deep
INK = (28, 36, 48)
FONTS = ['/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']


def _font(size):
    for f in FONTS:
        try:
            return ImageFont.truetype(f, size)
        except Exception:
            pass
    try:
        return ImageFont.load_default(size)              # Pillow 10.1+
    except Exception:
        return ImageFont.load_default()


def render_rooms(nav, rooms, alpha=0.5):
    """nav: 0/255 회색 지도(numpy), rooms: rooms_doors.json 의 rooms 목록. RGB numpy 를 돌려준다."""
    h, w = nav.shape[:2]
    base = Image.fromarray(np.where(nav >= 128, 255, 0).astype(np.uint8)).convert('RGB')
    over = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    edge = max(2, round(w / 900))
    for r in rooms:
        poly = [tuple(map(float, p)) for p in (r.get('polygon_px') or [])]
        if len(poly) >= 3:
            d.polygon(poly, fill=ROOM_FILL + (int(255 * alpha),), outline=ROOM_EDGE + (255,), width=edge)
    out = Image.alpha_composite(base.convert('RGBA'), over)
    # 방 번호: 큰 방부터 놓고, 이미 놓인 번호와 겹치면 뺀다.
    d = ImageDraw.Draw(out)
    fs = max(14, round(w / 140))
    font = _font(fs)
    pad = max(3, fs // 4)

    def area(r):
        p = r.get('polygon_px') or []
        return abs(sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))) / 2 if len(p) >= 3 else 0

    placed = []
    for r in sorted(rooms, key=area, reverse=True):
        num, c = r.get('room_number'), r.get('center_px')
        if not num or not c:
            continue
        x0, y0, x1, y1 = d.textbbox((0, 0), str(num), font=font)
        tw, th = x1 - x0, y1 - y0
        bx = (c[0] - tw / 2 - pad, c[1] - th / 2 - pad, c[0] + tw / 2 + pad, c[1] + th / 2 + pad)
        if any(not (bx[2] < q[0] or bx[0] > q[2] or bx[3] < q[1] or bx[1] > q[3]) for q in placed):
            continue
        placed.append(bx)
        d.rounded_rectangle(bx, radius=pad, fill=(255, 255, 255, 240), outline=ROOM_EDGE + (255,), width=1)
        d.text((c[0] - tw / 2 - x0, c[1] - th / 2 - y0), str(num), font=font, fill=INK)
    return np.asarray(out.convert('RGB'))


def render_file(nav_path, rooms_json_path, out_path):
    """파일로 읽고 써서 브라우저 실행기에서 쓰기 쉽게."""
    nav = np.asarray(Image.open(nav_path).convert('L'))
    rooms = json.load(open(rooms_json_path, encoding='utf-8')).get('rooms', [])
    Image.fromarray(render_rooms(nav, rooms)).save(out_path)
    return out_path
