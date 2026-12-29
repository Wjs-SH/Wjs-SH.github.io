// 지도 편집기: 0(벽)/255(빈 곳) 이진 지도를 화소 단위로 고치고, 방 이름표를 고쳐 내려받는다.
import { get, download } from './store.js';

const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, grid = null;            // 지도 화소 (0 = 벽, 255 = 빈 곳)
let mapCv = null, mapCtx = null, mapImg = null;
let rooms = null, mapName = '지도';
const view = { s: 1, ox: 0, oy: 0 };
let tool = 'wall', size = 6, showRooms = true;
const undoSt = [], redoSt = [];

// ---------- 불러오기
async function boot() {
  const q = new URLSearchParams(location.search);
  try {
    if (q.get('ex')) {
      const ex = q.get('ex');
      const idx = await (await fetch('data/examples/index.json')).json();
      const [b, f] = ex.split('/');
      const bi = idx.buildings.find((x) => x.key === b), fi = bi && bi.floors.find((x) => x.id === f);
      await loadImage(await (await fetch(`data/examples/${ex}/nav.png`)).blob());
      rooms = await (await fetch(`data/examples/${ex}/rooms.json`)).json().catch(() => null);
      mapName = bi ? `${bi.name} ${fi ? fi.label : f}` : ex;
      if (fi && fi.res) $('res').value = fi.res.toFixed(4);
      $('res-note').textContent = fi && fi.res ? '복도 폭을 3.3 m 로 가정해 추정한 값입니다(실측 아님). 실제 값으로 고쳐 쓰세요.' : 'ROS 지도 YAML 에 들어갑니다.';
    } else if (q.get('from') === 'last') {
      const last = await get('last');
      if (!last) { setStatus('지도 만들기에서 넘어온 결과가 없습니다. 파일을 열어 주세요.'); return; }
      await loadImage(last.nav); rooms = last.rooms; mapName = last.name || '만든 지도';
      const res = last.meta && (last.meta.resolution || last.meta.resolution_m_per_px);
      if (res) { $('res').value = Number(res).toFixed(4); $('res-note').textContent = '복도 폭을 3.3 m 로 가정해 추정한 값입니다(실측 아님).'; }
    } else return;
    ready();
  } catch (e) { setStatus(`지도를 불러오지 못했습니다: ${e.message}`); }
}
async function loadImage(blob) {
  const bmp = await createImageBitmap(blob);
  W = bmp.width; H = bmp.height;
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  g.drawImage(bmp, 0, 0);
  const d = g.getImageData(0, 0, W, H).data;
  grid = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < grid.length; i++, j += 4) grid[i] = (d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114) >= 128 ? 255 : 0;
}
function loadPGM(buf) {
  const u8 = new Uint8Array(buf); let p = 0; const tok = [];
  while (tok.length < 4) {
    while (/\s/.test(String.fromCharCode(u8[p]))) p++;
    if (u8[p] === 35) { while (u8[p] !== 10) p++; continue; }
    let s = ''; while (!/\s/.test(String.fromCharCode(u8[p]))) s += String.fromCharCode(u8[p++]);
    tok.push(s);
  }
  p++;
  const [magic, w, h, max] = [tok[0], +tok[1], +tok[2], +tok[3]];
  if (magic !== 'P5' && magic !== 'P2') throw new Error('PGM(P5·P2)만 읽습니다');
  W = w; H = h; grid = new Uint8Array(W * H);
  if (magic === 'P5') { for (let i = 0; i < W * H; i++) grid[i] = u8[p + i] / max >= 0.5 ? 255 : 0; }
  else { const v = new TextDecoder().decode(u8.slice(p)).trim().split(/\s+/).map(Number); for (let i = 0; i < W * H; i++) grid[i] = v[i] / max >= 0.5 ? 255 : 0; }
}
$('open-file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    if (/\.pgm$/i.test(f.name)) loadPGM(await f.arrayBuffer()); else await loadImage(f);
    rooms = null; mapName = f.name.replace(/\.[^.]+$/, ''); undoSt.length = redoSt.length = 0; ready();
  } catch (err) { setStatus(`파일을 읽지 못했습니다: ${err.message}`); }
});

function ready() {
  $('empty').hidden = true;
  mapCv = new OffscreenCanvas(W, H); mapCtx = mapCv.getContext('2d');
  mapImg = mapCtx.createImageData(W, H);
  paint(0, 0, W, H);
  $('map-name').textContent = mapName;
  $('map-size').textContent = `${W.toLocaleString()} × ${H.toLocaleString()} 화소`;
  drawRoomList(); resize(); fit(); setTool('wall'); undoButtons();
}

// ---------- 그리기
function paint(x, y, w, h) {
  const d = mapImg.data;
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const v = grid[yy * W + xx], j = (yy * W + xx) * 4;
    d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255;
  }
  mapCtx.putImageData(mapImg, 0, 0, x, y, w, h);
}
let preview = null, cursor = null;
function draw() {
  const dpr = devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  if (!grid) return;
  ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.ox, dpr * view.oy);
  ctx.imageSmoothingEnabled = view.s < 1;
  ctx.drawImage(mapCv, 0, 0);
  if (showRooms && rooms) drawRooms();
  ctx.lineWidth = 1.5 / view.s;
  if (preview) {
    ctx.strokeStyle = preview.erase ? '#d7262e' : '#2b6cb0'; ctx.fillStyle = preview.erase ? 'rgba(215,38,46,.18)' : 'rgba(43,108,176,.22)';
    if (preview.kind === 'line') { ctx.lineWidth = size; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(preview.a[0], preview.a[1]); ctx.lineTo(preview.b[0], preview.b[1]); ctx.stroke(); }
    if (preview.kind === 'rect') { const [x, y, w, h] = rectOf(preview.a, preview.b); ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); }
  }
  if (cursor && (tool === 'wall' || tool === 'erase' || tool === 'line')) {
    ctx.strokeStyle = tool === 'erase' ? '#d7262e' : '#2b6cb0'; ctx.lineWidth = 1.5 / view.s;
    ctx.beginPath(); ctx.arc(cursor[0], cursor[1], Math.max(0.5, size / 2), 0, Math.PI * 2); ctx.stroke();
  }
}
function drawRooms() {
  const fs = 14 / view.s;
  for (const r of rooms.rooms || []) {
    if (!r.polygon_px || r.polygon_px.length < 3) continue;
    ctx.beginPath(); r.polygon_px.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.fillStyle = 'rgba(158,178,177,0.32)'; ctx.fill();
    ctx.strokeStyle = 'rgba(95,127,125,0.9)'; ctx.lineWidth = 1.5 / view.s; ctx.stroke();
  }
  // 글자는 화면에서 14 px 가 기본. 방이 화면에서 그보다 좁으면 방 폭에 맞춰 줄이고, 9 px 아래로 내려가면 생략한다.
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const r of rooms.rooms || []) {
    const label = r.room_number || '';
    if (!label || !r.center_px) continue;
    let w = Infinity;
    if (r.polygon_px && r.polygon_px.length >= 3) {
      const xs = r.polygon_px.map((p) => p[0]); w = Math.max(...xs) - Math.min(...xs);
    }
    ctx.font = `600 ${fs}px "IBM Plex Sans KR", sans-serif`;
    let f = fs, tw = ctx.measureText(label).width;
    const room = w * 0.92;
    if (tw + 8 / view.s > room) {
      f = fs * room / (tw + 8 / view.s);
      if (f * view.s < 9) continue;
      ctx.font = `600 ${f}px "IBM Plex Sans KR", sans-serif`; tw = ctx.measureText(label).width;
    }
    const [x, y] = r.center_px;
    ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fillRect(x - tw / 2 - 4 / view.s, y - f * 0.65, tw + 8 / view.s, f * 1.3);
    ctx.fillStyle = '#1c2430'; ctx.fillText(label, x, y);
  }
}
function resize() {
  const r = $('stagewrap').getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); draw();
}
function fit() {
  const r = $('stagewrap').getBoundingClientRect();
  view.s = Math.min(r.width / W, r.height / H) * 0.96;
  view.ox = (r.width - W * view.s) / 2; view.oy = (r.height - H * view.s) / 2; draw(); status();
}
function zoomAt(f, sx, sy) {
  const ns = Math.max(0.02, Math.min(40, view.s * f));
  view.ox = sx - (sx - view.ox) * (ns / view.s); view.oy = sy - (sy - view.oy) * (ns / view.s); view.s = ns; draw(); status();
}
new ResizeObserver(() => grid && resize()).observe($('stagewrap'));

// ---------- 편집 연산
function toMap(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - view.ox) / view.s, (e.clientY - r.top - view.oy) / view.s]; }
let bbox = null;
function grow(x0, y0, x1, y1) {
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W - 1, Math.ceil(x1)); y1 = Math.min(H - 1, Math.ceil(y1));
  if (x1 < x0 || y1 < y0) return null;
  bbox = bbox ? [Math.min(bbox[0], x0), Math.min(bbox[1], y0), Math.max(bbox[2], x1), Math.max(bbox[3], y1)] : [x0, y0, x1, y1];
  return [x0, y0, x1, y1];
}
function stroke(a, b, val) {
  const rad = size / 2, r2 = rad * rad;
  const box = grow(Math.min(a[0], b[0]) - rad, Math.min(a[1], b[1]) - rad, Math.max(a[0], b[0]) + rad, Math.max(a[1], b[1]) + rad);
  if (!box) return;
  const [x0, y0, x1, y1] = box, dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5; let t = ((px - a[0]) * dx + (py - a[1]) * dy) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = a[0] + t * dx - px, qy = a[1] + t * dy - py;
    if (qx * qx + qy * qy <= Math.max(r2, 0.25)) grid[y * W + x] = val;
  }
  paint(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}
function rectOf(a, b) { return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]; }
function fillRect(a, b, val) {
  const box = grow(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
  if (!box) return;
  const [x0, y0, x1, y1] = box;
  for (let y = y0; y <= y1; y++) grid.fill(val, y * W + x0, y * W + x1 + 1);
  paint(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}
function snap(a, b) {               // Shift: 가로·세로·45°
  const dx = b[0] - a[0], dy = b[1] - a[1], ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy);
  return [a[0] + Math.cos(ang) * len, a[1] + Math.sin(ang) * len];
}

// 되돌리기: 바뀐 상자 안의 전·후 화소만 둔다
let snapshot = null;
function begin() { snapshot = grid.slice(); bbox = null; }
function commit() {
  if (!bbox || !snapshot) { snapshot = null; return; }
  const [x0, y0, x1, y1] = bbox, w = x1 - x0 + 1, h = y1 - y0 + 1;
  const before = new Uint8Array(w * h), after = new Uint8Array(w * h); let changed = false;
  for (let y = 0; y < h; y++) {
    const o = (y0 + y) * W + x0;
    before.set(snapshot.subarray(o, o + w), y * w); after.set(grid.subarray(o, o + w), y * w);
  }
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) { changed = true; break; }
  snapshot = null;
  if (!changed) return;
  undoSt.push({ x0, y0, w, h, before, after }); if (undoSt.length > 80) undoSt.shift();
  redoSt.length = 0; undoButtons(); status();
}
function applyPatch(p, which) {
  const src = p[which];
  for (let y = 0; y < p.h; y++) grid.set(src.subarray(y * p.w, (y + 1) * p.w), (p.y0 + y) * W + p.x0);
  paint(p.x0, p.y0, p.w, p.h); draw();
}
function undo() { const p = undoSt.pop(); if (!p) return; applyPatch(p, 'before'); redoSt.push(p); undoButtons(); status(); }
function redo() { const p = redoSt.pop(); if (!p) return; applyPatch(p, 'after'); undoSt.push(p); undoButtons(); status(); }
function undoButtons() { $('undo').disabled = !undoSt.length; $('redo').disabled = !redoSt.length; }

// ---------- 입력
let down = null, last = null, panning = false, spaceDown = false;
cv.addEventListener('pointerdown', (e) => {
  if (!grid) return;
  cv.setPointerCapture(e.pointerId); cv.focus();
  const p = toMap(e);
  if (tool === 'hand' || spaceDown || e.button === 1) { panning = true; cv.classList.add('panning'); down = { x: e.clientX, y: e.clientY, ox: view.ox, oy: view.oy }; return; }
  if (e.button !== 0) return;
  down = { p, erase: tool === 'erase' || (tool === 'rect' && e.altKey) }; last = p; begin();
  if (tool === 'wall' || tool === 'erase') { stroke(p, p, tool === 'wall' ? 0 : 255); draw(); }
});
cv.addEventListener('pointermove', (e) => {
  if (!grid) return;
  const p = toMap(e); cursor = p;
  if (panning && down) { view.ox = down.ox + e.clientX - down.x; view.oy = down.oy + e.clientY - down.y; draw(); return; }
  if (down && !panning) {
    if (tool === 'wall' || tool === 'erase') { stroke(last, p, tool === 'wall' ? 0 : 255); last = p; }
    if (tool === 'line') preview = { kind: 'line', a: down.p, b: e.shiftKey ? snap(down.p, p) : p };
    if (tool === 'rect') preview = { kind: 'rect', a: down.p, b: p, erase: e.altKey };
  }
  draw(); status(p);
});
cv.addEventListener('pointerup', (e) => {
  if (panning) { panning = false; cv.classList.remove('panning'); down = null; return; }
  if (!down) return;
  const p = toMap(e);
  if (tool === 'line') stroke(down.p, e.shiftKey ? snap(down.p, p) : p, 0);
  if (tool === 'rect') fillRect(down.p, p, e.altKey ? 255 : 0);
  preview = null; down = null; commit(); draw();
});
cv.addEventListener('pointerleave', () => { cursor = null; draw(); });
cv.addEventListener('wheel', (e) => {
  if (!grid) return; e.preventDefault();
  const r = cv.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

function setTool(t) {
  tool = t; cv.dataset.tool = t;
  document.querySelectorAll('[data-tool]').forEach((b) => { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(b.dataset.tool === t)); });
  draw();
}
document.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
$('size').oninput = (e) => { size = +e.target.value; $('size-v').textContent = `${size} px`; draw(); };
$('undo').onclick = undo; $('redo').onclick = redo;
$('zoom-fit').onclick = () => grid && fit();
const center = () => { const r = cv.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };
$('zoom-in').onclick = () => grid && zoomAt(1.4, ...center());
$('zoom-out').onclick = () => grid && zoomAt(1 / 1.4, ...center());
$('show-rooms').onchange = (e) => { showRooms = e.target.checked; draw(); };
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  if (e.key === ' ') { spaceDown = true; cv.classList.add('panning'); e.preventDefault(); return; }
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.shiftKey ? redo() : undo(); e.preventDefault(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { redo(); e.preventDefault(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const map = { h: 'hand', b: 'wall', e: 'erase', l: 'line', r: 'rect' };
  if (map[k]) setTool(map[k]);
  if (k === '0') grid && fit();
  if (k === '+' || k === '=') grid && zoomAt(1.4, ...center());
  if (k === '-') grid && zoomAt(1 / 1.4, ...center());
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; cv.classList.remove('panning'); } });

// ---------- 방 목록
function drawRoomList() {
  const ul = $('rooms'); ul.innerHTML = '';
  const list = (rooms && rooms.rooms) || [];
  $('room-count').textContent = list.length ? `${list.length}개` : '';
  if (!list.length) { ul.innerHTML = '<li class="soft small" style="display:block">방 정보가 없습니다. 지도 만들기에서 만든 지도에만 있습니다.</li>'; return; }
  const key = (r) => (r.room_number || '\uffff');
  [...list].sort((a, b) => key(a).localeCompare(key(b), 'ko', { numeric: true })).forEach((r) => {
    const li = document.createElement('li');
    li.innerHTML = `<input aria-label="방 번호" value="${(r.room_number || '').replace(/"/g, '&quot;')}" placeholder="번호">
      <input aria-label="방 이름" value="${(r.name || '').replace(/"/g, '&quot;')}" placeholder="이름">
      <button type="button" title="이 방으로 이동" aria-label="이 방으로 이동"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/></svg></button>`;
    const [num, name, go] = li.children;
    num.oninput = () => { r.room_number = num.value.trim(); draw(); };
    name.oninput = () => { r.name = name.value; };
    go.onclick = () => { if (!r.center_px) return; const rr = $('stagewrap').getBoundingClientRect(); view.s = Math.max(view.s, 0.9); view.ox = rr.width / 2 - r.center_px[0] * view.s; view.oy = rr.height / 2 - r.center_px[1] * view.s; draw(); status(); };
    ul.appendChild(li);
  });
}

// ---------- 내려받기
const base = () => mapName.replace(/[^\w가-힣.-]+/g, '_') || 'map';
$('dl-png').onclick = async () => {
  if (!grid) return;
  const c = new OffscreenCanvas(W, H); c.getContext('2d').drawImage(mapCv, 0, 0);
  download(await c.convertToBlob({ type: 'image/png' }), `${base()}.png`);
};
$('dl-pgm').onclick = () => {
  if (!grid) return;
  const head = new TextEncoder().encode(`P5\n# 안내도 2D 지도 (0 = 벽, 255 = 빈 곳)\n${W} ${H}\n255\n`);
  const body = new Uint8Array(head.length + grid.length); body.set(head); body.set(grid, head.length);
  download(new Blob([body], { type: 'image/x-portable-graymap' }), `${base()}.pgm`);
  const res = Math.max(0.0001, parseFloat($('res').value) || 0.05);
  const yaml = `image: ${base()}.pgm\nmode: trinary\nresolution: ${res}\norigin: [0.0, 0.0, 0.0]\nnegate: 0\noccupied_thresh: 0.65\nfree_thresh: 0.196\n`;
  setTimeout(() => download(new Blob([yaml], { type: 'text/yaml' }), `${base()}.yaml`), 300);
};
$('dl-json').onclick = () => {
  if (!rooms) { setStatus('내려받을 방 정보가 없습니다.'); return; }
  download(new Blob([JSON.stringify(rooms, null, 1)], { type: 'application/json' }), `${base()}_rooms.json`);
};

// ---------- 상태 줄
function setStatus(t) { $('status').textContent = t; }
function status(p) {
  if (!grid) return;
  const z = `${Math.round(view.s * 100)}%`, pos = p && p[0] >= 0 && p[1] >= 0 && p[0] < W && p[1] < H ? ` · (${Math.floor(p[0])}, ${Math.floor(p[1])})` : '';
  setStatus(`확대 ${z}${pos}${undoSt.length ? ` · 고친 횟수 ${undoSt.length}` : ''}`);
}

boot().finally(() => import('./tour.js').then(({ setupTour }) => setupTour({
  id: 'edit', button: $('tour-btn'),
  steps: [
    { art: 'data/examples/kci/4F/semantic.webp', title: '지도 편집기 사용법을 알려 드릴까요?', cta: '둘러보기',
      body: '자동으로 만든 지도는 가끔 벽이 끊기거나 글자 자국이 남습니다. 여기서 손으로 고치고 로봇용 파일로 내려받는 법을 1분 안에 보여 드릴게요.' },
    { el: '.toolbar .grp[role="radiogroup"]', title: '먼저 도구를 고릅니다',
      before: () => { if (!$('empty').hidden) { location.href = 'edit.html?ex=kci/4F&tour=1'; return new Promise(() => {}); } },
      body: '<b>화면 이동</b>, <b>벽 그리기</b>, <b>지우기</b>, <b>직선 벽</b>, <b>사각형</b>. 단축키 <kbd>H</kbd> <kbd>B</kbd> <kbd>E</kbd> <kbd>L</kbd> <kbd>R</kbd> 로도 바꿀 수 있어요.' },
    { el: '.size', title: '펜 굵기를 맞춥니다',
      body: '굵기는 지도 화소 단위입니다. 문틈처럼 좁은 곳은 가늘게, 넓은 얼룩을 지울 때는 굵게 쓰세요.' },
    { el: '#stagewrap', title: '지도 위에서 그리고 지웁니다',
      body: '<b>검정은 벽</b>, <b>흰색은 다닐 수 있는 곳</b>입니다. 휠로 확대하고 <kbd>Space</kbd>를 누른 채 끌면 화면이 움직여요. 잘못 그렸으면 <kbd>Ctrl</kbd>+<kbd>Z</kbd>.' },
    { el: () => $('rooms').closest('section'), title: '방 번호를 확인하고 고칩니다',
      body: '글자 인식으로 읽은 방 번호가 모여 있어요. 틀린 번호는 바로 고치고, 목록에서 고르면 그 방으로 화면이 옮겨 갑니다.' },
    { el: () => $('dl-pgm').closest('section'), title: '로봇용 지도로 내려받습니다', cta: '편집 시작하기',
      body: '<b>ROS 지도 (PGM + YAML)</b>를 누르면 로봇 내비게이션이 바로 읽는 파일이 나옵니다. 해상도(m/화소)는 실제 값을 알면 고쳐 넣으세요.' },
  ],
})));
