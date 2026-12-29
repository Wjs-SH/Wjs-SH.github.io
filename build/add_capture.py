"""1단계 그림(안내도를 휴대폰으로 찍는 장면)을 사이트에 넣는다.

    python3 build/add_capture.py 만든그림.png

가운데를 기준으로 설명 그림 칸 비율(1.91 : 1)에 맞게 자르고, 가로 1600 px WebP 로
assets/img/explain/00_capture.webp 에 저장한다. 이 파일이 생기면 홈 1단계에 자동으로 보이고,
없으면 원본 사진 위에 휴대폰 틀을 씌운 그림이 대신 보인다.
"""
import sys
from pathlib import Path

from PIL import Image

RATIO = 1600 / 840
OUT = Path(__file__).resolve().parent.parent / 'assets' / 'img' / 'explain' / '00_capture.webp'


def main(src):
    im = Image.open(src).convert('RGB')
    w, h = im.size
    if w / h > RATIO:                       # 너무 넓으면 좌우를 자른다
        nw = round(h * RATIO); x0 = (w - nw) // 2; im = im.crop((x0, 0, x0 + nw, h))
    else:                                   # 너무 높으면 위아래를 자른다
        nh = round(w / RATIO); y0 = (h - nh) // 2; im = im.crop((0, y0, w, y0 + nh))
    im = im.resize((1600, 840), Image.LANCZOS)
    im.save(OUT, 'WEBP', quality=88, method=6)
    print('saved', OUT, im.size)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
