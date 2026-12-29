"""브라우저(Pyodide)판 OpenCV 에 없는 contrib 기능 대체.

지도 생성 코드가 쓰는 contrib 기능은 cv2.ximgproc.thinning(Zhang-Suen) 하나뿐이다.
OpenCV ximgproc/thinning.cpp 의 THINNING_ZHANGSUEN 과 같은 규칙을 numpy 로 그대로 옮겼다:
  입력을 /255 로 0·1 로 만들고(반올림), 두 하위 반복을 번갈아 돌며 테두리 한 줄은 건드리지 않고,
  바뀌는 화소가 없을 때까지 되풀이한 뒤 255 를 곱해 돌려준다.
"""
import numpy as np


def _lut(it):
    """8-이웃 부호(p2..p9 를 비트 0..7) → 이번 하위 반복에서 지울지 여부. OpenCV 규칙과 같다."""
    t = np.zeros(256, bool)
    for c in range(256):
        p2, p3, p4, p5, p6, p7, p8, p9 = ((c >> k) & 1 for k in range(8))
        ring = (p2, p3, p4, p5, p6, p7, p8, p9, p2)
        A = sum(1 for k in range(8) if ring[k] == 0 and ring[k + 1] == 1)
        B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
        m1, m2 = (p2 * p4 * p6, p4 * p6 * p8) if it == 0 else (p2 * p4 * p8, p2 * p6 * p8)
        t[c] = A == 1 and 2 <= B <= 6 and m1 == 0 and m2 == 0
    return t


_LUT = (_lut(0), _lut(1))


def _iteration(img, it):
    p = img
    code = (p[:-2, 1:-1] | (p[:-2, 2:] << 1) | (p[1:-1, 2:] << 2) | (p[2:, 2:] << 3)
            | (p[2:, 1:-1] << 4) | (p[2:, :-2] << 5) | (p[1:-1, :-2] << 6) | (p[:-2, :-2] << 7))
    marker = _LUT[it][code] & (p[1:-1, 1:-1] == 1)      # 지워도 결과가 같은 0 화소는 표시만 다를 뿐
    if not marker.any():
        return img, False
    out = img.copy()
    out[1:-1, 1:-1][marker] = 0
    return out, True


def thinning(src, dst=None, thinningType=0):
    full = (np.asarray(src) > 127).astype(np.uint8)    # Mat /= 255 (반올림) 과 같다
    ys, xs = np.nonzero(full)
    if len(ys) == 0:
        return full
    # 켜진 화소 둘레로 자른다(테두리 한 줄 규칙은 원래 영상 기준이므로 원래 테두리에 닿는 쪽은 자르지 않는다)
    y0, y1 = max(0, ys.min() - 1), min(full.shape[0], ys.max() + 2)
    x0, x1 = max(0, xs.min() - 1), min(full.shape[1], xs.max() + 2)
    img = full[y0:y1, x0:x1].copy()
    while True:
        img, c0 = _iteration(img, 0)
        img, c1 = _iteration(img, 1)
        if not (c0 or c1):
            break
    full[y0:y1, x0:x1] = img
    return full * np.uint8(255)


def install(cv2):
    if not hasattr(cv2, 'ximgproc'):
        import types
        cv2.ximgproc = types.SimpleNamespace(thinning=thinning, THINNING_ZHANGSUEN=0, THINNING_GUOHALL=1)
