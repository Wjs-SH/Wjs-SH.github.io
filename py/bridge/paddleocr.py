"""브라우저용 대리 'paddleocr' 모듈.

지도 생성 코드(04)는 `from paddleocr import PaddleOCR` 후 타일마다 `ocr.ocr(img, cls=False)` 를 부른다.
브라우저에는 PaddlePaddle 이 없으므로, 같은 이름·같은 반환 형식으로 브라우저 OCR(ppu-paddle-ocr,
PP-OCRv5 한국어 ONNX)을 부른다. 호출은 JSPI(run_sync)로 JS 의 비동기 OCR 을 기다린다.
반환 형식: [[ [box4점, (text, conf)], ... ]] — PaddleOCR 2.x 와 같다.
"""
import cv2
from pyodide.ffi import run_sync
import js
from ocr_split import split_item


class PaddleOCR:
    def __init__(self, lang='korean', det_limit_side_len=960, drop_score=0.5, **kw):
        self.limit = int(det_limit_side_len)
        self.drop = float(drop_score)

    def ocr(self, img, cls=False):
        ok, png = cv2.imencode('.png', img)
        res = run_sync(js.fp_ocr(png.tobytes(), self.limit, self.drop)).to_py()
        lines = []
        for it in res:
            b = it['box']
            for text, (x, y, w, h) in split_item(it['text'], (b['x'], b['y'], b['width'], b['height'])):
                lines.append([[[x, y], [x + w, y], [x + w, y + h], [x, y + h]], (text, float(it['confidence']))])
        return [lines]
