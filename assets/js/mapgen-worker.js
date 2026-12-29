// 지도 생성 작업자: Pyodide(Python 지도 생성 코드) + 브라우저 OCR(PP-OCRv5 한국어)을 한 작업자 안에서 돌린다.
// Python 의 대리 paddleocr 가 JSPI(run_sync)로 아래 fp_ocr 를 기다린다. 화면은 멈추지 않는다.
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.mjs';
import { PaddleOcrService, V5_KOREAN_MOBILE_MODEL } from 'https://esm.sh/ppu-paddle-ocr@6.9.0/web';

const post = (m, t) => self.postMessage(m, t || []);
let py = null, ready = null;
const ocrSvc = {};
let ocrTiles = 0;

self.fp_ocr = async (bytes, limit, drop) => {
  if (!ocrSvc[limit]) {
    post({ type: 'status', text: '글자 인식 모델(PP-OCRv5 한국어) 불러오는 중' });
    ocrSvc[limit] = new PaddleOcrService({
      model: V5_KOREAN_MOBILE_MODEL,
      detection: { maxSideLength: limit },
      recognition: { minimumConfidence: drop, strategy: 'per-box' },
    });
    await ocrSvc[limit].initialize();
  }
  const u8 = bytes.toJs ? bytes.toJs() : bytes;
  const r = await ocrSvc[limit].recognize(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
  ocrTiles += 1;
  if (ocrTiles % 5 === 0) post({ type: 'ocr', tiles: ocrTiles });
  return (r.lines ? r.lines.flat() : []).map((it) => ({ text: it.text, confidence: it.confidence, box: it.box }));
};

self.fp_progress = (stage, text, png) => {
  const m = { type: 'stage', stage, text: text || '' };
  if (png) { const u8 = png.toJs(); m.image = u8; post(m, [u8.buffer]); } else post(m);
};

async function init(base) {
  const t0 = performance.now();
  post({ type: 'status', text: 'Python 실행 환경(Pyodide) 불러오는 중' });
  py = await loadPyodide();
  py.setStdout({ batched: (s) => post({ type: 'log', text: s }) });
  py.setStderr({ batched: (s) => post({ type: 'log', text: s }) });
  post({ type: 'status', text: 'OpenCV·NumPy·SciPy 불러오는 중' });
  await py.loadPackage(['numpy', 'scipy', 'opencv-python', 'pillow', 'pyyaml']);
  post({ type: 'status', text: '지도 생성 코드 불러오는 중' });
  const z = await (await fetch(new URL('py/mapgen.zip', base))).arrayBuffer();
  py.unpackArchive(z, 'zip', { extractDir: '/work' });
  py.runPython("import sys; sys.path.insert(0, '/work/py'); import site_runner");
  post({ type: 'ready', sec: (performance.now() - t0) / 1000 });
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.cmd === 'init') { ready = ready || init(m.base); await ready; return; }
    if (m.cmd === 'run') {
      await (ready || (ready = init(m.base)));
      ocrTiles = 0;
      const t0 = performance.now();
      py.FS.mkdirTree('/work/upload');
      py.FS.writeFile('/work/upload/input.jpg', new Uint8Array(m.image));
      py.globals.set('ARGS', py.toPy({ floor: m.floor, profile: m.profile, label: m.label || 'upload', ocr: m.ocr || 'paddle', cache: m.cache || null }));
      const res = await py.runPythonAsync(`
import json, base64
a = ARGS.to_py() if hasattr(ARGS, 'to_py') else ARGS
r = site_runner.run_floor('/work/upload/input.jpg', a['floor'], a['profile'], a['label'], ocr=a['ocr'], cache_dir=a['cache'])
nav = open(r['nav'], 'rb').read()
json.dumps(dict(nav=base64.b64encode(nav).decode(), rooms=site_runner.rooms_summary(r['rooms']),
                meta=site_runner.nav_meta(a['label'], a['floor']), log=r['log'], semantic_ok=r['semantic_ok']), default=str)`);
      const out = JSON.parse(res);
      post({ type: 'done', result: out, sec: (performance.now() - t0) / 1000, ocrTiles });
    }
  } catch (err) {
    post({ type: 'error', text: String((err && err.message) || err) });
  }
};
