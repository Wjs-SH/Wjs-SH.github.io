# 안내도 2D 지도

**사이트: https://wjs-sh.github.io/**

건물 로비 안내도 사진 한 장을 로봇이 다닐 수 있는 2D 지도(점유 격자)와 방 정보(의미지도)로 바꾸는 알고리즘을
설명하고, 브라우저에서 직접 만들고 편집해 볼 수 있는 정적 사이트입니다. 서버가 없고, 사진은 브라우저 밖으로 나가지 않습니다.

| 화면 | 하는 일 |
|---|---|
| `index.html` 소개 | 스크롤하면 사진 → 2D 지도 → 벽 세우기 → 방 번호로 바뀌는 3D 장면, 정보관 4층의 실제 중간 결과로 보는 열 단계 설명, 세 건물 24개 층을 쌓아 보는 3D |
| `make.html` 지도 만들기 | 예시 층(미리 만든 결과) 보기, 안내도 사진을 올려 브라우저에서 생성, 단계별 결과 보기, 처음 온 사람을 위한 따라하기 |
| `edit.html` 지도 편집 | 벽 그리기·지우기·직선·사각형, 되돌리기, 방 번호·이름 고치기, PNG·PGM+YAML(ROS)·JSON 내려받기 |

## 브라우저에서 도는 방식

- **지도 생성**: 연구용 Python 코드(`map_gen`: OpenCV·NumPy·SciPy)를 [Pyodide](https://pyodide.org) 로 그대로 실행합니다.
  원본 스크립트는 고치지 않고, 브라우저에 없는 것만 바꿔 끼웁니다(`py/`).
  - 하위 프로세스 → 같은 인터프리터 안에서 `runpy` 실행 (`site_runner.py`)
  - `cv2.ximgproc.thinning`(OpenCV contrib) → numpy 로 옮긴 Zhang-Suen (`cv2_contrib_shim.py`, OpenCV 와 화소 단위로 같음)
  - PaddleOCR → 브라우저 OCR 로 대체 (`bridge/paddleocr.py`)
- **OCR**: [ppu-paddle-ocr](https://github.com/PT-Perkasa-Pilar-Utama/ppu-paddle-ocr) (MIT) 로 PP-OCRv5 한국어 ONNX 모델을
  onnxruntime-web 에서 돌립니다. Python 은 JSPI(`pyodide.ffi.run_sync`)로 OCR 결과를 기다립니다.
  벽선을 사이에 둔 방 번호가 붙어 읽히면("404|405") 번호마다 상자를 나눕니다(`ocr_split.py`).
- **작업자**: Pyodide 와 OCR 은 한 Web Worker 안에서 돌아 화면이 멈추지 않습니다(`assets/js/mapgen-worker.js`).

### 노트북 실행과의 비교 (정보관 4층, 3793×1825)

| | 노트북 (Python 3.10) | 브라우저 (Chrome 150, Pyodide 0.27.7) |
|---|---|---|
| 04 벽 파이프라인 | 28.5 s | 172.7 s |
| 정리 단계 | 27.9 s | 133.6 s |
| 2D 지도 차이 | 기준 | 192 화소 (0.003 %) — 사진 디코더·라이브러리 판 차이로 생기는 작은 벽 조각 |

브라우저 OCR(PP-OCRv5)은 같은 층에서 방 번호 18개를 모두 읽었습니다(층 번호와 맞지 않는 오독 1개는 방 번호 규칙에서 걸러짐).

필요: JSPI 를 지원하는 브라우저(Chrome·Edge 137 이상). 다른 브라우저에서는 예시 보기와 편집만 됩니다.

## 파일

```
index.html make.html edit.html
assets/css  assets/js        화면
assets/img/explain           설명용 단계 그림 (정보관 4층)
data/examples/<건물>/<층>/    미리 만든 예시: input.jpg(원본) nav.png(0/255) stages/ semantic.webp rooms.json
py/mapgen.zip                브라우저 작업자가 불러오는 지도 생성 코드 묶음 (build/make_pybundle.py 로 만듦)
py/                          브라우저용 실행기·대체 모듈 (위 묶음에 함께 들어감)
build/                       노트북에서 예시·그림을 만드는 스크립트
```

## 다시 만들기 (노트북)

```bash
python3 make_maps.py --building kci --out build/native/kci --stages ab   # 지도 생성 패키지에서
python3 build/export_assets.py                                           # 예시·설명 그림 내보내기
python3 build/make_pybundle.py                                           # 브라우저용 코드 묶음
python3 -m http.server                                                   # 로컬에서 보기
```

## 공개 자료에 대해

- 예시 사진(`data/examples/*/input.*`)과 단계 그림은 안내도에 적힌 사람 이름을 흐린 판입니다. 방 정보(`rooms.json`)의 이름 칸에는 학과·시설 낱말만 남겼습니다.
- 1단계 촬영 장면 그림(`assets/img/explain/00_capture.webp`)은 이미지 생성 AI 로 만든 그림입니다.
- 외부 라이브러리: three.js(MIT), Pyodide(MPL-2.0), ppu-paddle-ocr(MIT), PaddleOCR PP-OCRv5 모델(Apache-2.0) — 모두 CDN 에서 불러옵니다.
