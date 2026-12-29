"""브라우저(Pyodide) 안에서 지도 생성 코드(map_gen)를 한 층 단위로 돌린다.

make_maps.py 의 stage_a(04 → 정리 → 구조보정)와 stage_b(의미지도)를 같은 순서·같은 인자로 부른다.
원본 스크립트는 고치지 않는다. 브라우저에 없는 것만 바꿔 끼운다:
  - subprocess: 같은 인터프리터 안에서 runpy 로 실행 (Python 스크립트가 아닌 명령은 '실패'로 돌려준다)
  - cv2.ximgproc.thinning: cv2_contrib_shim (OpenCV 와 픽셀 단위로 같음을 확인)
  - paddleocr: bridge/paddleocr.py (브라우저 PP-OCRv5 한국어, JSPI 로 기다림)
단계가 끝날 때마다 js.fp_progress(단계, 설명, 그림 PNG 바이트) 로 화면에 알린다.
"""
import contextlib, io, json, os, runpy, shutil, subprocess, sys, time, traceback
import js

WORK = '/work'
PKG = WORK + '/map_gen'
P = PKG + '/pipeline'
sys.path.insert(0, WORK + '/py')
sys.path.insert(0, WORK + '/py/bridge')

import cv2  # noqa: E402
import numpy as np  # noqa: E402
import yaml  # noqa: E402
import cv2_contrib_shim  # noqa: E402
cv2_contrib_shim.install(cv2)

# 브라우저판 numpy 는 32비트(intp = int32)라 int64 배열을 np.bincount 에 넣으면 거부한다.
# 값이 int32 범위 안이면 그대로 바꿔 넘긴다(범위를 넘으면 원래 오류를 그대로 낸다).
if np.dtype(np.intp).itemsize == 4:
    _np_bincount = np.bincount

    def _bincount_wasm32(x, weights=None, minlength=0):
        a = np.asarray(x)
        if a.dtype == np.int64 and a.size and a.min() >= 0 and a.max() < 2 ** 31 - 1:
            a = a.astype(np.intp)
        return _np_bincount(a, weights, minlength)
    np.bincount = _bincount_wasm32


class _CP:
    def __init__(self, args, rc, out):
        self.args, self.returncode, self.stdout, self.stderr = args, rc, out, ''

    def check_returncode(self):
        if self.returncode:
            raise subprocess.CalledProcessError(self.returncode, self.args, self.stdout, '')


def _run_inproc(cmd, check=False, env=None, cwd=None, stdout=None, **kw):
    cmd = [str(c) for c in cmd] if not isinstance(cmd, str) else cmd.split()
    if not (len(cmd) > 1 and cmd[0] == sys.executable and cmd[1].endswith('.py')):
        return _CP(cmd, 1, '')                       # 예: numpy 의 lscpu 조회 — 브라우저에는 없다
    old_argv, old_env, old_cwd, old_path = sys.argv, dict(os.environ), os.getcwd(), sys.path[:]
    sys.argv = cmd[1:]
    if env:
        os.environ.clear(); os.environ.update(env)
    if cwd:
        os.chdir(cwd)
    sys.path.insert(0, os.path.dirname(cmd[1]))
    buf, rc = io.StringIO(), 0
    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            runpy.run_path(cmd[1], run_name='__main__')
    except SystemExit as e:
        rc = e.code if isinstance(e.code, int) else (0 if e.code is None else 1)
    except BaseException:
        buf.write(traceback.format_exc()); rc = 1
    finally:
        sys.argv, sys.path = old_argv, old_path
        os.environ.clear(); os.environ.update(old_env); os.chdir(old_cwd)
    out = buf.getvalue()
    if stdout is not None and hasattr(stdout, 'write'):
        stdout.write(out)
    r = _CP(cmd, rc, out)
    if check:
        r.check_returncode()
    return r


subprocess.run = _run_inproc
os.chdir(PKG)

# 화면에 보내는 단계 그림 (사이트의 설명 단계와 같은 이름)
STAGE_IMAGES = [
    ('02_ocr', '00_text_landmarks_on_original.png', False),
    ('03_text_removed', '00_text_removed_before_structure_preprocess.png', False),
    ('04_semantic', '09_semantic_layers_overlay.png', False),
    ('06_fused', '12_combined_wall_candidate.png', True),
    ('06b_first_map', '18_wall_mask_04.png', True),
]


def _preview(path, invert=False, width=1400):
    im = cv2.imread(path, cv2.IMREAD_COLOR)
    if im is None:
        return None
    if invert:
        im = 255 - im
    s = min(1.0, width / im.shape[1])
    if s < 1:
        im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    ok, b = cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return b.tobytes() if ok else None


def _progress(stage, text, png=None):
    js.fp_progress(stage, text, png)


def _run(name, cmd, log, env=None):
    t = time.time()
    r = _run_inproc([sys.executable] + [str(c) for c in cmd], env=env)
    log.append(dict(step=name, rc=r.returncode, sec=round(time.time() - t, 1)))
    if r.returncode:
        raise RuntimeError(f'{name} 단계 실패 (rc={r.returncode})\n' + r.stdout[-3000:])
    return r


def run_floor(image_path, floor, profile_key, building_label='upload', identity_reference=None, ocr='paddle', cache_dir=None, skip_a=False):
    """안내도 사진 한 장 → 네비맵·의미지도. 반환: 결과 파일 경로와 단계별 시간."""
    cfg = yaml.safe_load(open(PKG + '/config/buildings.yaml'))['buildings'][profile_key]
    prof_path = PKG + '/' + cfg['profile']
    prof = yaml.safe_load(open(prof_path))
    out = f'{WORK}/out/{building_label}'
    recon, sem, meta = out + '/recon', out + '/semantic', out + '/meta'
    inputs = f'{WORK}/inputs/{building_label}'
    for p in (recon, sem, meta, inputs):
        os.makedirs(p, exist_ok=True)
    shutil.copy2(image_path, f'{inputs}/{floor}.jpg')
    d = f'{recon}/reconstructed_{floor}'
    if not skip_a:
        shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    engine = ocr
    if ocr == 'cached' and cache_dir and os.path.exists(cache_dir + '/wall_segments.json'):
        shutil.copy2(cache_dir + '/wall_segments.json', d + '/wall_segments.json')
    else:
        engine = 'paddle'
    if cache_dir:
        for n in ('21_vlm_room_numbers.json', '21_vlm_icons.json'):
            if os.path.exists(f'{cache_dir}/{n}'):
                shutil.copy2(f'{cache_dir}/{n}', f'{d}/{n}')
    extra = list((prof.get('defaults') or {}).get('extra_args') or [])
    extra += list(((prof.get('floors') or {}).get(floor) or {}).get('extra_args') or [])
    log = []
    env2 = dict(os.environ, FP_V2_SCRIPTS=P + '/stage_b')

    if not skip_a:
        _progress('ocr', '글자 읽기와 벽 후보 추출 (04 단계)')
        _run('04', [P + '/stage_a/04_semantic_wall_pipeline.py', '--input', f'{inputs}/{floor}.jpg', '--output', d,
                    '--ocr-engine', engine, *extra], log)
        late = []
        for name, f, inv in STAGE_IMAGES:
            im = _preview(f'{d}/{f}', inv)
            if im is None:
                late.append((name, f, inv))                     # 정리 단계가 만드는 그림(18_wall_mask_04 등)
            else:
                _progress(name, '', im)

        _progress('rebuild', '국소 대비로 구조 다시 짓기 (정리 단계)')
        _run('cleanup', [P + '/cleanup/room_fill_cleanup.py', '--floors', floor, '--output-root', recon, '--input-root', inputs], log)
        env2 = dict(os.environ, FP_V2_SCRIPTS=P + '/stage_b')
        _run('structural', [P + '/cleanup/build_structural_fixes.py', '--output-root', recon, '--floors', floor, '--overwrite'], log, env2)
        for name, f, inv in late:
            _progress(name, '', _preview(f'{d}/{f}', inv))
        _progress('07_rebuild', '', _preview(f'{d}/31_room_fill_debug.png'))
        _progress('08_nav', '', _preview(f'{d}/20_navigation_occupancy_map.png'))

    _progress('semantic', '방·문 찾기 (의미지도 단계)')
    os.makedirs(f'{meta}/{floor}_map', exist_ok=True)
    B, C = P + '/stage_b', P + '/cleanup'
    try:
        _run('structural_b', [C + '/build_structural_fixes.py', '--output-root', recon, '--floors', floor], log, env2)
        ident = ['--identity-reference-root', PKG + '/' + identity_reference] if identity_reference else []
        _run('07', [B + '/07_build_rooms_doors.py', '--floors', floor, '--output-root', recon, '--semantic-root', meta, *ident,
                    '--input-root', inputs, '--profile', prof_path, '--dest', sem], log, env2)
        _run('long_doors', [C + '/filter_long_doors.py', '--floors', floor, '--semantic-root', sem, '--output-root', recon], log)
        _run('clip', [C + '/clip_open_space_to_building.py', '--floors', floor, '--semantic-root', sem, '--output-root', recon], log)
        _run('10', [B + '/10_package_semantic_maps.py', '--semantic-root', sem, '--navigation-root', recon, '--meta-root', meta, '--floors', floor], log)
        _run('scale', [C + '/estimate_corridor_scale.py', '--semantic-root', sem, '--meta-root', meta, '--floors', floor,
                       '--corridor-width-m', str(cfg['corridor_width_m'])], log)
        _run('10b', [B + '/10_package_semantic_maps.py', '--semantic-root', sem, '--navigation-root', recon, '--meta-root', meta, '--floors', floor], log)
        _run('09', [B + '/09_render_rooms_doors.py', '--floors', floor, '--semantic-root', sem, '--output-root', recon, '--input-root', inputs], log)
        sem_ok = True
    except RuntimeError as e:
        sem_ok = False
        log.append(dict(step='semantic', error=str(e)[:1500]))
    # 사이트에 보이는 방 그림은 방 칸과 번호만 그린다(원래 09 그림의 문 후보 동그라미·디버그 글자 제외).
    rooms = f'{sem}/{floor}_map/{floor}_rooms_doors.json'
    render = f'{sem}/{floor}_map/{floor}_rooms_site.png'
    if sem_ok and os.path.exists(rooms):
        try:
            from render_rooms import render_file
            render_file(f'{d}/20_navigation_occupancy_map.png', rooms, render)
        except Exception as e:                                  # 그림만 못 그린 것이면 지도 결과는 그대로 낸다
            log.append(dict(step='render_rooms', error=str(e)[:500]))
    if sem_ok and os.path.exists(render):
        _progress('09_semantic_map', '', _preview(render))
    return dict(nav=f'{d}/20_navigation_occupancy_map.png', rooms=rooms if os.path.exists(rooms) else None,
                render=render if os.path.exists(render) else None, log=log, semantic_ok=sem_ok)


def rooms_summary(path):
    if not path:
        return None
    d = json.load(open(path))
    keep = ('id', 'type', 'room_number', 'name', 'polygon_px', 'center_px', 'confidence')
    return dict(scale_px=d.get('scale_px'), rooms=[{k: r.get(k) for k in keep} for r in d.get('rooms', [])],
                open_spaces=[{k: r.get(k) for k in ('id', 'type', 'name', 'polygon_px', 'center_px')} for r in d.get('open_spaces', [])])


def nav_meta(building_label, floor):
    """estimate_corridor_scale 가 의미지도에 적은 미터 축척(복도 폭 3.3 m 가정, 실측 아님)."""
    p = f'{WORK}/out/{building_label}/semantic/{floor}_map/{floor}_semantic_map.json'
    if os.path.exists(p):
        try:
            m = json.load(open(p)).get('map_meta') or {}
            return dict(resolution_m_per_px=m.get('resolution_m_per_px'), scale_handshake=m.get('scale_handshake'))
        except Exception:
            pass
    return None
