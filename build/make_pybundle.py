#!/usr/bin/python3
"""브라우저 작업자가 불러올 Python 묶음(py/mapgen.zip)을 만든다.
   map_gen/{pipeline,config,profiles}: 연구 패키지 그대로 복사(수정 없음)
   py/: 브라우저용 실행기·대체 모듈(site_runner, cv2_contrib_shim, ocr_split, render_rooms, bridge/paddleocr)"""
import os, zipfile
from pathlib import Path
SITE = Path(__file__).resolve().parents[1]
# 지도 생성 패키지 위치: MAPGEN_PKG 환경 변수, 없으면 이 사이트 폴더 옆의 onboard_robot_20261001/map_gen
PKG = Path(os.environ.get('MAPGEN_PKG', SITE.parent / 'onboard_robot_20261001' / 'map_gen'))
SKIP = {'pipeline/cleanup/build_map_bundle.py'}          # 브라우저에서 쓰지 않는 묶음 스크립트
HOME = str(Path.home()) + '/'
out = SITE / 'py' / 'mapgen.zip'
n = 0
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for sub in ('pipeline', 'config', 'profiles'):
        for p in sorted((PKG / sub).rglob('*')):
            rel = p.relative_to(PKG).as_posix()
            if p.is_file() and '__pycache__' not in p.parts and p.suffix in ('.py', '.yaml', '.yml', '.json', '.txt') and rel not in SKIP:
                # 노트북 절대경로 기본값은 브라우저에 어차피 없는 경로라, 공개본에서는 중립 경로로 바꿔 적는다
                z.writestr(f'map_gen/{rel}', p.read_text(encoding='utf-8').replace(HOME, '/data/')); n += 1
    for f in ('site_runner.py', 'cv2_contrib_shim.py', 'ocr_split.py', 'render_rooms.py', 'bridge/paddleocr.py'):
        z.write(SITE / 'py' / f, f'py/{f}'); n += 1
print(out, n, 'files', round(out.stat().st_size / 1024), 'KB')
