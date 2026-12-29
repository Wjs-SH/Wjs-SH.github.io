"""브라우저 OCR(PP-OCRv5) 결과 후처리: 한 상자에 방 번호가 여러 개 붙어 읽힌 경우 번호마다 상자를 나눈다.

PP-OCRv5 검출기는 벽선 하나를 사이에 둔 이웃 방 번호("404|405", "402 403404405406")를 한 줄로 묶는다.
나누는 규칙(일반 규칙, 건물 전용 아님):
  1) 숫자 덩어리가 둘 이상이면 덩어리마다 나눈다.
  2) 한 덩어리가 길이 3k(k>=2)이고 3자리씩 자른 조각의 첫 숫자가 모두 같으면(같은 층 번호) 3자리씩 나눈다.
새 상자는 원래 상자를 글자 위치 비율로 가로로 자른 것이다. 번호가 하나뿐인 글자는 그대로 둔다.
"""
import re

ROOM = re.compile(r'\d{3}(?:-\d{1,2})?')


def _chunks(text):
    out = []
    for m in re.finditer(r'\d+(?:-\d{1,2})?', text):
        s = m.group(0)
        digits = s.split('-')[0]
        if '-' not in s and len(digits) >= 6 and len(digits) % 3 == 0 and len({digits[i] for i in range(0, len(digits), 3)}) == 1:
            for i in range(0, len(digits), 3):
                out.append((m.start() + i, m.start() + i + 3, digits[i:i + 3]))
        else:
            out.append((m.start(), m.end(), s))
    return out


def split_item(text, box):
    """text, box(x, y, w, h) → [(text, box), ...]"""
    t = text.strip()
    ch = [c for c in _chunks(t) if ROOM.fullmatch(c[2])]
    if len(ch) < 2:
        return [(t, box)]
    x, y, w, h = box
    n = max(1, len(t))
    return [(s, (x + w * a / n, y, w * (b - a) / n, h)) for a, b, s in ch]
