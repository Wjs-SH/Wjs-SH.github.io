#!/usr/bin/python3
"""노트북에서 미리 만든 지도(build/native/<건물>)를 사이트용 그림·데이터로 내보낸다.

  assets/img/explain/*.webp          — 첫 화면·스크롤 설명(정보관 4층) 단계별 그림
  data/examples/index.json           — 세 건물 24개 층 목록
  data/examples/<건물>/<층>/          — input.webp · nav.png(원본 크기 0/255) · nav_thumb.webp · semantic.webp
                                       · rooms.json · stages/*.webp(지도 만들기 화면의 단계 그림)
"""
import json, re, shutil, sys
import os
from pathlib import Path
import cv2, numpy as np, yaml
from PIL import Image, ImageDraw, ImageFont

SITE = Path(__file__).resolve().parents[1]
NAT = SITE / 'build' / 'native'
PKG = Path(os.environ.get('MAPGEN_PKG', SITE.parent / 'onboard_robot_20261001' / 'map_gen'))
CFG = yaml.safe_load(open(PKG / 'config/buildings.yaml'))['buildings']
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc'
W = 1600

# 사이트 단계 이름 → 04·정리 단계 산출 파일 (분리·후보는 흑백 반전해 '검정 = 벽' 으로 맞춘다)
STAGES = [
    ('02_ocr', '00_text_landmarks_on_original.png', False),
    ('03_text_removed', '00_text_removed_before_structure_preprocess.png', False),
    ('04_semantic', '09_semantic_layers_overlay.png', False),
    ('06_fused', '12_combined_wall_candidate.png', True),
    ('06b_first_map', '18_wall_mask_04.png', True),
    ('07_rebuild', '31_room_fill_debug.png', False),
]


# ---------------------------------------------------------------- 사람 이름 흐리기 (공개 사이트용)
# 안내도 방 칸에는 교수 이름이 찍혀 있다. 방 칸 안은 방 번호 글자 상자만 남기고 흐리고(OCR 이 못 읽은 이름까지 덮는다),
# 방 칸 밖은 사람 이름처럼 읽힌 글자 상자만 흐린다. 상자로 덮지 않고 가장자리를 부드럽게 섞는다.
SURNAMES = set('김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예경봉사부')
ROOMNO = re.compile(r'^[A-Za-z]?\d{3,4}(?:-[A-Za-z0-9]{1,2})?$')
KEEP_WORDS = re.compile(r'(과|실|센터|학부|대학|연구|강의|사무|화장실|엘리베이터|계단|라운지|홀|로비|매점|도서|휴게|창고|준비|회의|랩|LAB|Lab|lab|ICT|PRIME)')


def name_like(text):
    for tok in re.findall(r'[가-힣]+', text or ''):
        if 2 <= len(tok) <= 4 and tok[0] in SURNAMES and not KEEP_WORDS.search(tok):
            return True
    return False


def privacy_mask(b, fl, shape):
    h, w = shape[:2]
    m = np.zeros((h, w), np.uint8)
    rd = NAT / b / 'semantic' / f'{fl}_map' / f'{fl}_rooms_doors.json'
    rooms = json.load(open(rd)).get('rooms', []) if rd.exists() else []
    for r in rooms:
        poly = np.array(r.get('polygon_px') or [], np.int32)
        if len(poly) >= 3:
            cv2.fillPoly(m, [poly], 255)
    m = cv2.erode(m, np.ones((7, 7), np.uint8))                     # 벽선은 흐리지 않는다
    ws = NAT / b / 'recon' / f'reconstructed_{fl}' / 'wall_segments.json'
    dets = json.load(open(ws)).get('raw_ocr_detections', []) if ws.exists() else []
    keep = np.zeros_like(m)
    for d in dets:
        x, y, bw, bh = [int(v) for v in d['bbox']]
        t = re.sub(r'\s', '', d.get('text', ''))
        if ROOMNO.match(t):
            cv2.rectangle(keep, (x - 4, y - 4), (x + bw + 4, y + bh + 4), 255, -1)
        elif name_like(d.get('text', '')):
            cv2.rectangle(m, (x - 6, y - 6), (x + bw + 6, y + bh + 6), 255, -1)
    # 의미지도가 놓친 방까지: 2D 지도에서 벽으로 닫힌 작은 칸 안에 방 번호가 있으면 그 칸을 통째로 흐린다
    navp = NAT / b / 'recon' / f'reconstructed_{fl}' / '20_navigation_occupancy_map.png'
    nav = cv2.imread(str(navp), 0) if navp.exists() else None
    if nav is not None and nav.shape == (h, w):
        free = (nav >= 128).astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats(free, connectivity=4)
        total = free.sum()
        for d in dets:
            if not ROOMNO.match(re.sub(r'\s', '', d.get('text', ''))):
                continue
            x, y, bw, bh = [int(v) for v in d['bbox']]
            cx, cy = min(w - 1, x + bw // 2), min(h - 1, y + bh // 2)
            i = lab[cy, cx]
            if i == 0:
                continue
            sx, sy, sw_, sh_, area = st[i]
            if area < 0.03 * total and sx > 0 and sy > 0 and sx + sw_ < w and sy + sh_ < h:
                cell = (lab[sy:sy + sh_, sx:sx + sw_] == i).astype(np.uint8) * 255
                cell = cv2.erode(cell, np.ones((5, 5), np.uint8))
                m[sy:sy + sh_, sx:sx + sw_] |= cell
    m[keep > 0] = 0
    # 자동으로 못 잡은 곳: 눈으로 확인해 적어 둔 영역(build/privacy_extra.json, 원본 화소 좌표 x0 y0 x1 y1)
    ex = SITE / 'build' / 'privacy_extra.json'
    for x0, y0, x1, y1 in (json.load(open(ex)).get(f'{b}/{fl}', []) if ex.exists() else []):
        cv2.rectangle(m, (x0, y0), (x1, y1), 255, -1)
    return m


def apply_blur(im, mask):
    if mask is None or not mask.any():
        return im
    if mask.shape != im.shape[:2]:
        mask = cv2.resize(mask, (im.shape[1], im.shape[0]), interpolation=cv2.INTER_NEAREST)
    k = max(9, int(im.shape[1] / 180) | 1)
    soft = cv2.GaussianBlur(mask, (0, 0), k / 4).astype(np.float32)[..., None] / 255.0
    blur = cv2.GaussianBlur(cv2.GaussianBlur(im, (0, 0), k / 2.5), (0, 0), k / 2.5)
    return (im * (1 - soft) + blur * soft).astype(np.uint8)


# 예시 층에 공개할 방 이름 사전. 원본 OCR 오독("공화과", "감의실")은 이 사전에 정확히 맞지 않으면 버린다.
# 틀린 이름을 보여 주느니 비워 두는 쪽을 택한다(번호는 따로 남는다).
NAME_VOCAB = set("""
기계공학과 토목공학과 건축공학과 건축학과 화학공학과 신소재공학과 환경공학과 도시공학과 조선해양공학과
산업경영빅데이터공학과 빅데이터공학과 고분자공학과 고분자나노공학과 전기공학과 전자공학과 컴퓨터공학과
자동차공학과 로봇자동화공학과 게임공학과 영화학과 콘텐츠학과 디지털콘텐츠학과 인공지능학과
공과대학 대학원 산업문화대학원 연구지원센터 융합부품연구소 교수학습개발센터 교육성과관리센터 콜라보교육센터
창업보육센터 안전센터 교육센터 연구소
강의실 멀티미디어강의실 원형강의실 전용강의실 실험강의실 능동학습강의실 실습실 전산실습실 소프트웨어실습실
개발실습실 언어실습실 어학실습실 설계실습실 콘텐츠개발실습실 연구실 설계연구실 세미나실 멀티미디어세미나실
실험실 공동실험실 학회실 회의실 창고 기계실 서버실 사무실 휴게실 로비 학습실 운영실 관리실 준비실 실습준비실
실험준비실 강의자원실 강의지원실 행정지원실 행정실 설계실 크리틱실 소장실 단장실 학장실 원장실 교수실 강사실
자료실 도서실 출력실 제작실 보일러실 전기실 학생회실 동아리실 분석실 기기분석실 특성분석실 CAD실 CAD자료출력실
전산실 프린터실 콜라보랩 오픈랩 학습상담실 수업행동분석실 개발실 개발연구실 창업지원실 산학협력실 화학공정설계실
콘텐츠제작실 콘텐츠제작실습실 디지털편집실 정독실 시료전처리실 연구원실 창의공학설계실 수리실험실 지반공학실험실
열유체실험실 자동화실험실 신소재공학실험실 화학공학실험실 건축구조연구실 건축구조실험실 환경실험실 공조연구실
디자인연구실 필름연구실 진동연구실 수처리연구실 품질경영연구실 도시설계실 도시제도실 도시정책실 세라믹스실험실
전자회로실험실 전력전자실험실 콘텐츠개발실 KOLAS시험실 화장실 남자화장실 여자화장실 엘리베이터 계단 라운지 매점
""".split())
_NUM_SUFFIX = re.compile(r'^(.*?)(\d{1,2})$')


def _vocab_word(t):
    if t in NAME_VOCAB or re.fullmatch(r'\d학년설계실', t):
        return True
    m = _NUM_SUFFIX.match(t)                                         # 설계실18, 크리틱실2
    return bool(m and m.group(1) in NAME_VOCAB)


def _split_vocab(tok):
    """붙어 읽힌 낱말("도시공학과도시설계실")을 사전 낱말 열로 나눈다. 못 나누면 None."""
    n = len(tok)
    best = [None] * (n + 1)
    best[0] = []
    for i in range(n):
        if best[i] is None:
            continue
        for j in range(n, i, -1):
            if _vocab_word(tok[i:j]) and best[j] is None:
                best[j] = best[i] + [tok[i:j]]
    return best[n]


def clean_name(name):
    """방 이름에서 사전에 있는 학과·시설 낱말만 남긴다(사람 이름·깨진 OCR 조각은 뺀다)."""
    out = []
    for t in re.split(r'[\s/|]+', name or ''):
        parts = _split_vocab(t) if t else None
        for w in parts or []:
            if w not in out:
                out.append(w)
    out = [w for w in out if not any(w != o and w in o for o in out)]  # '설계실' 은 '2학년설계실' 에 포함
    return ' '.join(out)


def crop_box(nav, margin=0.03):
    ys, xs = np.nonzero(nav < 128)
    h, w = nav.shape
    m = int(margin * w)
    return max(0, xs.min() - m), max(0, ys.min() - m), min(w, xs.max() + m), min(h, ys.max() + m)


def load(p, invert=False, box=None, mask=None):
    im = cv2.imread(str(p), cv2.IMREAD_COLOR)
    if im is None:
        return None
    if mask is not None and not invert:
        im = apply_blur(im, mask)
    if invert:
        im = 255 - im
    if box:
        x0, y0, x1, y1 = box
        im = im[y0:y1, x0:x1]
    return im


def save_webp(im, path, width=W, q=84):
    path.parent.mkdir(parents=True, exist_ok=True)
    s = min(1.0, width / im.shape[1])
    if s < 1:
        im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    Image.fromarray(cv2.cvtColor(im, cv2.COLOR_BGR2RGB)).save(path, 'WEBP', quality=q, method=6)


def label(im, text):
    pil = Image.fromarray(cv2.cvtColor(im, cv2.COLOR_BGR2RGB)); d = ImageDraw.Draw(pil)
    f = ImageFont.truetype(FONT, max(18, im.shape[1] // 40))
    x, y = 14, 10
    bb = d.textbbox((x, y), text, font=f); d.rectangle((bb[0] - 8, bb[1] - 5, bb[2] + 8, bb[3] + 5), fill=(255, 255, 255))
    d.text((x, y), text, font=f, fill=(28, 36, 48))
    return cv2.cvtColor(np.asarray(pil), cv2.COLOR_RGB2BGR)


sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'py'))


def room_render(b, fl, nav):
    """방 칸과 번호만 그린 그림(BGR). 원래 09 그림의 문 후보 동그라미·디버그 글자는 넣지 않는다."""
    p = NAT / b / 'semantic' / f'{fl}_map' / f'{fl}_rooms_doors.json'
    if not p.exists():
        return None
    from render_rooms import render_rooms
    rooms = json.load(open(p)).get('rooms', [])
    return cv2.cvtColor(render_rooms(nav, rooms), cv2.COLOR_RGB2BGR)


def floor_label(fl):
    return re.sub(r'\D', '', fl) + '층'


def export_explain():
    b, fl = 'kci', '4F'
    R = NAT / b / 'recon' / f'reconstructed_{fl}'
    nav = cv2.imread(str(R / '20_navigation_occupancy_map.png'), 0)
    box = crop_box(nav)
    pm = privacy_mask(b, fl, nav.shape)
    out = SITE / 'assets' / 'img' / 'explain'
    save_webp(load(R / '00_original_input.png', box=box, mask=pm), out / '01_input.webp')
    for name, f, inv in STAGES:
        im = load(R / f, inv, box, mask=pm)
        if im is not None:
            save_webp(im, out / f'{name}.webp')
    # 벽 후보 세 가지 + 합친 결과를 2×2 로 (설명 그림 칸 비율과 같게)
    cells = [label(load(R / f, True, box), t) for f, t in (
        ('02_blue_raw_mask.png', '① 벽 색'), ('03_dark_raw_mask.png', '② 어두운 선'),
        ('04_adaptive_binary_line_mask.png', '③ 국소 적응 이진화'), ('12_combined_wall_candidate.png', '④ 합친 결과'))]
    g = 12
    vs = np.full((cells[0].shape[0], g, 3), 220, np.uint8)
    top, bot = np.hstack([cells[0], vs, cells[1]]), np.hstack([cells[2], vs, cells[3]])
    save_webp(np.vstack([top, np.full((g, top.shape[1], 3), 220, np.uint8), bot]), out / '05_candidates.webp')
    save_webp(cv2.cvtColor(nav[box[1]:box[3], box[0]:box[2]], cv2.COLOR_GRAY2BGR), out / '08_nav.webp')
    rr = room_render(b, fl, nav)
    if rr is not None:
        save_webp(rr[box[1]:box[3], box[0]:box[2]], out / '09_semantic_map.webp')   # 지도 위에 그린 그림: 이름 없음
    print('explain ->', out)


def rooms_json(b, fl):
    p = NAT / b / 'semantic' / f'{fl}_map' / f'{fl}_rooms_doors.json'
    if not p.exists():
        return None
    d = json.load(open(p))
    keep = ('id', 'type', 'room_number', 'name', 'polygon_px', 'center_px', 'confidence')
    rooms = [{k: r.get(k) for k in keep} for r in d.get('rooms', [])]
    for r in rooms:
        r['name'] = clean_name(r.get('name'))
    return dict(floor=fl, scale_px=d.get('scale_px'), rooms=rooms,
                open_spaces=[{k: r.get(k) for k in ('id', 'type', 'name', 'polygon_px', 'center_px')} for r in d.get('open_spaces', [])])


def export_examples():
    idx = dict(buildings=[])
    for b, c in CFG.items():
        entry = dict(key=b, name=c['name'], floors=[])
        for fl in c['floors']:
            R = NAT / b / 'recon' / f'reconstructed_{fl}'
            navp = R / '20_navigation_occupancy_map.png'
            if not navp.exists():
                continue
            o = SITE / 'data' / 'examples' / b / fl
            o.mkdir(parents=True, exist_ok=True)
            nav = cv2.imread(str(navp), 0)
            nav = np.where(nav >= 128, 255, 0).astype(np.uint8)        # 0/255 이진 유지
            cv2.imwrite(str(o / 'nav.png'), nav, [cv2.IMWRITE_PNG_BILEVEL, 1])
            src = cv2.imread(str(PKG / 'inputs' / b / f'{fl}.jpg'))
            pm = privacy_mask(b, fl, src.shape)
            src = apply_blur(src, pm)
            save_webp(src, o / 'input.webp')
            cv2.imwrite(str(o / 'input.jpg'), src, [cv2.IMWRITE_JPEG_QUALITY, 95])  # 브라우저에서 다시 돌릴 원본(이름 흐림)
            box = crop_box(nav)
            th = cv2.cvtColor(nav[box[1]:box[3], box[0]:box[2]], cv2.COLOR_GRAY2BGR)
            canvas = np.full((320, 640, 3), 255, np.uint8); s = min(640 / th.shape[1], 320 / th.shape[0])
            th = cv2.resize(th, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
            y0, x0 = (320 - th.shape[0]) // 2, (640 - th.shape[1]) // 2
            canvas[y0:y0 + th.shape[0], x0:x0 + th.shape[1]] = th
            save_webp(canvas, o / 'nav_thumb.webp', 640)
            for name, f, inv in STAGES:
                im = load(R / f, inv, mask=pm)
                if im is not None:
                    save_webp(im, o / 'stages' / f'{name}.webp')
            rr = room_render(b, fl, nav)
            if rr is not None:
                save_webp(rr, o / 'semantic.webp')
            rj = rooms_json(b, fl)
            if rj:
                json.dump(rj, open(o / 'rooms.json', 'w'), ensure_ascii=False)
            n_rooms = len([r for r in (rj or {}).get('rooms', []) if r.get('room_number')])
            res = None
            sj = NAT / b / 'semantic' / f'{fl}_map' / f'{fl}_semantic_map.json'
            if sj.exists():
                res = (json.load(open(sj)).get('map_meta') or {}).get('resolution_m_per_px')
            entry['floors'].append(dict(id=fl, label=floor_label(fl), w=int(nav.shape[1]), h=int(nav.shape[0]), rooms=n_rooms if rj else None, res=res))
        idx['buildings'].append(entry)
    json.dump(idx, open(SITE / 'data' / 'examples' / 'index.json', 'w'), ensure_ascii=False, indent=1)
    print('examples ->', sum(len(b['floors']) for b in idx['buildings']), 'floors')


if __name__ == '__main__':
    what = sys.argv[1:] or ['explain', 'examples']
    if 'explain' in what:
        export_explain()
    if 'examples' in what:
        export_examples()
