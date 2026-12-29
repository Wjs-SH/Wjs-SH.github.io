// 지도 만들기 화면: 예시 층 보기 / 사진 올려 브라우저에서 생성 / 단계별 결과 보기
import { put, download } from './store.js';

const STAGES = [
  ['input', '원본', '입력 안내도 사진.'],
  ['02_ocr', '글자 읽기', 'OCR 이 찾은 글자 상자. 읽은 방 번호·이름은 지우기 전에 저장합니다.'],
  ['03_text_removed', '획 지우기', '글자 상자 안의 획만 지우고 주변 색으로 메운 결과.'],
  ['04_semantic', '경로·아이콘 분리', '분리한 의미 요소: 빨강 = 피난경로, 자홍 = 글자, 노랑 = 아이콘.'],
  ['06_fused', '벽 후보 융합', '세 벽 후보에서 글자·아이콘·경로를 빼고 합친 결과 (검정 = 벽 후보).'],
  ['06b_first_map', '첫 지도', '직선 정제까지 마친 첫 벽 지도 (검정 = 벽).'],
  ['07_rebuild', '구조 재구성', '국소 대비 잉크와 방 색면으로 다시 지은 벽을 원본 위에 겹쳐 본 그림.'],
  ['08_nav', '2D 지도', '최종 2D 지도: 검정 0 = 벽, 흰색 255 = 다닐 수 있는 곳.'],
  ['09_semantic_map', '방 번호', '방 칸(청록)과 방 번호. 번호는 지우기 전에 읽어 둔 글자에서 붙였습니다.'],
];
const $ = (id) => document.getElementById(id);
const imgs = {};                      // 단계 → 그림 URL
let current = null, idx = null, sel = null, upFile = null, last = null, running = false;

// ---------- 단계 보기
function buildTabs() {
  $('vtabs').innerHTML = '';
  for (const [k, name] of STAGES) {
    const b = document.createElement('button');
    b.role = 'tab'; b.textContent = name; b.dataset.k = k; b.disabled = !imgs[k];
    b.setAttribute('aria-selected', String(k === current));
    b.onclick = () => show(k);
    $('vtabs').appendChild(b);
  }
}
function show(k) {
  if (!imgs[k]) return;
  current = k;
  $('vimg').src = imgs[k]; $('vimg').alt = STAGES.find((s) => s[0] === k)[1];
  $('vempty').hidden = true;
  $('vcap').textContent = STAGES.find((s) => s[0] === k)[2];
  document.querySelectorAll('#vtabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === k)));
}
function setImage(k, url, focus = true) {
  imgs[k] = url;
  const b = document.querySelector(`#vtabs button[data-k="${k}"]`); if (b) b.disabled = false;
  if (focus) show(k);
}
function clearImages() { for (const k of Object.keys(imgs)) delete imgs[k]; current = null; $('vimg').removeAttribute('src'); $('vempty').hidden = false; $('vcap').textContent = ''; buildTabs(); }

// ---------- 예시
async function loadIndex() {
  idx = await (await fetch('data/examples/index.json')).json();
  $('ex-b').innerHTML = idx.buildings.map((b) => `<option value="${b.key}">${b.name}</option>`).join('');
  $('ex-b').onchange = () => drawFloors();
  const q = new URLSearchParams(location.search).get('ex');
  if (q) { const [b, f] = q.split('/'); $('ex-b').value = b; drawFloors(f); } else drawFloors();
}
function drawFloors(pick) {
  const b = idx.buildings.find((x) => x.key === $('ex-b').value);
  $('ex-f').innerHTML = '';
  for (const f of b.floors) {
    const btn = document.createElement('button');
    btn.textContent = f.label; btn.setAttribute('aria-pressed', 'false');
    btn.onclick = () => pickExample(b, f, btn);
    $('ex-f').appendChild(btn);
    if (f.id === pick) pickExample(b, f, btn);
  }
}
function pickExample(b, f, btn) {
  if (running) return;
  document.querySelectorAll('#ex-f button').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
  sel = { b, f }; clearImages();
  const base = `data/examples/${b.key}/${f.id}/`;
  setImage('input', base + 'input.webp', false);
  for (const [k] of STAGES.slice(1, 7)) setImage(k, `${base}stages/${k}.webp`, false);
  setImage('08_nav', base + 'nav.png', false);
  setImage('09_semantic_map', base + 'semantic.webp', false);
  show('08_nav');
  $('run').disabled = false;
  $('run').textContent = '이 사진으로 브라우저에서 다시 만들기';
  $('prog').innerHTML = '';
  showResult({ kind: 'example', name: `${b.name} ${f.label}`, ex: `${b.key}/${f.id}`, rooms: f.rooms });
}

// ---------- 내 안내도
function onFile(file) {
  if (!file || !/^image\//.test(file.type)) { $('run-note').textContent = 'JPG·PNG·WEBP 그림 파일을 골라 주세요.'; return; }
  upFile = file; clearImages();
  setImage('input', URL.createObjectURL(file));
  $('run').disabled = false; $('run').textContent = '브라우저에서 지도 만들기';
  $('result').hidden = true;
}
$('file').addEventListener('change', (e) => onFile(e.target.files[0]));
const drop = $('drop');
['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => onFile(e.dataTransfer.files[0]));

// ---------- 탭
function tab(which) {
  const ex = which === 'ex';
  $('tab-ex').setAttribute('aria-selected', String(ex)); $('tab-up').setAttribute('aria-selected', String(!ex));
  $('pane-ex').hidden = !ex; $('pane-up').hidden = ex;
  if (running) return;
  clearImages(); $('result').hidden = true; $('prog').innerHTML = '';
  $('run').disabled = true;
  if (ex && sel) { const btn = [...document.querySelectorAll('#ex-f button')].find((x) => x.getAttribute('aria-pressed') === 'true'); pickExample(sel.b, sel.f, btn); }
  if (!ex && upFile) onFile(upFile);
}
$('tab-ex').onclick = () => tab('ex'); $('tab-up').onclick = () => tab('up');

// ---------- 진행 표시
const STEPS = [
  ['env', '실행 환경 준비 (Python·OpenCV·OCR 모델)'],
  ['ocr', '글자 읽기와 벽 후보 추출'],
  ['rebuild', '구조 다시 짓기'],
  ['semantic', '방 찾기'],
];
let stepT0 = {}, ticker = null;
function progInit() {
  $('prog').innerHTML = STEPS.map(([k, t]) => `<li data-k="${k}"><span>${t}<span class="soft small" data-sub></span></span><span class="t" data-t></span></li>`).join('');
}
function progSet(k, state) {
  const li = document.querySelector(`#prog li[data-k="${k}"]`); if (!li) return;
  const i = STEPS.findIndex((s) => s[0] === k);
  document.querySelectorAll('#prog li').forEach((x, j) => { if (j < i && !x.classList.contains('fail')) { x.classList.remove('doing'); x.classList.add('done'); } });
  li.classList.remove('doing', 'done', 'fail'); li.classList.add(state);
  if (state === 'doing') stepT0[k] = performance.now();
}
function progSub(k, text) { const s = document.querySelector(`#prog li[data-k="${k}"] [data-sub]`); if (s) s.textContent = text ? ` · ${text}` : ''; }
function tick() {
  document.querySelectorAll('#prog li.doing').forEach((li) => {
    const t = (performance.now() - stepT0[li.dataset.k]) / 1000;
    li.querySelector('[data-t]').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  });
}

// ---------- 실행
let worker = null;
function getWorker() {
  if (!worker) worker = new Worker(new URL('./mapgen-worker.js', import.meta.url), { type: 'module' });
  return worker;
}
async function run() {
  if (running) return;
  const ex = $('tab-ex').getAttribute('aria-selected') === 'true';
  let bytes, floor, profile, label, name;
  if (ex) {
    if (!sel) return;
    bytes = await (await fetch(`data/examples/${sel.b.key}/${sel.f.id}/input.jpg`)).arrayBuffer();
    floor = sel.f.id; profile = sel.b.key; label = `ex_${sel.b.key}`; name = `${sel.b.name} ${sel.f.label}`;
    for (const k of Object.keys(imgs)) if (k !== 'input') delete imgs[k];
    buildTabs(); show('input');
  } else {
    if (!upFile) return;
    bytes = await upFile.arrayBuffer();
    const n = Math.max(1, Math.min(99, parseInt($('floor-n').value, 10) || 1));
    floor = `U${n}F`; profile = document.querySelector('input[name="style"]:checked').value; label = 'upload'; name = `${upFile.name} (${n}층)`;
  }
  running = true; $('run').disabled = true; $('result').hidden = true;
  progInit(); progSet('env', 'doing'); ticker = setInterval(tick, 500);
  const w = getWorker();
  w.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'status') progSub('env', m.text);
    else if (m.type === 'ready') { progSub('env', `${m.sec.toFixed(0)} s`); }
    else if (m.type === 'ocr') progSub('ocr', `OCR 타일 ${m.tiles}개`);
    else if (m.type === 'stage') {
      if (['ocr', 'rebuild', 'semantic'].includes(m.stage)) { progSet(m.stage, 'doing'); return; }
      if (m.image) setImage(m.stage, URL.createObjectURL(new Blob([m.image], { type: 'image/jpeg' })));
    } else if (m.type === 'done') {
      running = false; clearInterval(ticker); tick();
      document.querySelectorAll('#prog li').forEach((li) => { li.classList.remove('doing'); li.classList.add('done'); });
      if (!m.result.semantic_ok) { const li = document.querySelector('#prog li[data-k="semantic"]'); li.classList.replace('done', 'fail'); progSub('semantic', '방 찾기 단계를 마치지 못해 벽 지도만 냈습니다'); }
      const nav = Uint8Array.from(atob(m.result.nav), (c) => c.charCodeAt(0));
      const blob = new Blob([nav], { type: 'image/png' });
      setImage('08_nav', URL.createObjectURL(blob), !imgs['09_semantic_map']);
      last = { nav: blob, rooms: m.result.rooms, meta: m.result.meta, name, floor, sec: m.sec, log: m.result.log };
      put('last', last).catch(() => {});
      $('run').disabled = false;
      const rooms = (m.result.rooms?.rooms || []).filter((r) => r.room_number).length;
      showResult({ kind: 'live', name, rooms, sec: m.sec });
    } else if (m.type === 'error') {
      running = false; clearInterval(ticker);
      const li = document.querySelector('#prog li.doing'); if (li) li.classList.replace('doing', 'fail');
      const lines = m.text.trim().split('\n'); const head = lines.filter((l) => l.trim()).pop() || m.text;
      $('run-note').innerHTML = '';
      $('run-note').append(`지도를 만들지 못했습니다: ${head.slice(0, 200)}. 그림 방식을 바꾸거나 더 선명한 사진으로 다시 시도해 보세요.`);
      const det = document.createElement('details'); det.innerHTML = '<summary>자세한 오류</summary>';
      const pre = document.createElement('pre'); pre.className = 'err'; pre.textContent = m.text.slice(-4000); det.appendChild(pre); $('run-note').appendChild(det);
      $('run').disabled = false;
    }
  };
  w.postMessage({ cmd: 'run', base: location.href, image: bytes, floor, profile, label }, [bytes]);
}
$('run').onclick = run;

function showResult(r) {
  $('result').hidden = false;
  if (r.kind === 'example') {
    $('result-sum').textContent = `${r.name}: 미리 만들어 둔 결과입니다${r.rooms != null ? ` (방 번호 ${r.rooms}개)` : ''}.`;
    $('to-edit').href = `edit.html?ex=${r.ex}`;
    $('dl-png').onclick = async () => download(await (await fetch(`data/examples/${r.ex}/nav.png`)).blob(), `${r.ex.replace('/', '_')}_nav.png`);
    $('dl-json').onclick = async () => download(await (await fetch(`data/examples/${r.ex}/rooms.json`)).blob(), `${r.ex.replace('/', '_')}_rooms.json`);
  } else {
    $('result-sum').textContent = `${r.name}: 이 브라우저에서 ${Math.floor(r.sec / 60)}분 ${Math.round(r.sec % 60)}초 만에 만들었습니다 (방 번호 ${r.rooms}개).`;
    $('to-edit').href = 'edit.html?from=last';
    $('dl-png').onclick = () => download(last.nav, `${last.floor}_nav.png`);
    $('dl-json').onclick = () => download(new Blob([JSON.stringify(last.rooms || {}, null, 1)], { type: 'application/json' }), `${last.floor}_rooms.json`);
  }
}

buildTabs();
loadIndex().catch(() => { $('ex-f').innerHTML = '<p class="soft small">예시 목록을 불러오지 못했습니다. 페이지를 새로 고쳐 주세요.</p>'; });

// ---------- 따라하기
import('./tour.js').then(({ setupTour }) => setupTour({
  id: 'make', button: $('tour-btn'),
  steps: [
    { art: 'assets/img/explain/00_capture.webp', title: '지도 만들기는 처음이신가요?', cta: '둘러보기',
      body: '안내도 사진 한 장이 로봇용 2D 지도가 되기까지, 이 화면을 쓰는 법을 1분 안에 짚어 드릴게요.' },
    { el: '.seg', before: () => $('tab-ex').click(), title: '먼저 무엇으로 해 볼지 고릅니다',
      body: '<b>예시 층</b>은 미리 만들어 둔 결과를 바로 보여 줍니다. 직접 찍은 사진이 있으면 <b>내 안내도</b>에서 올리면 됩니다.' },
    { el: '#ex-f', title: '건물과 층을 고르세요',
      before: async () => {
        if (document.querySelector('#ex-f button[aria-pressed="true"]')) return;
        if ($('ex-b').value !== 'kci') { $('ex-b').value = 'kci'; $('ex-b').onchange(); }
        [...document.querySelectorAll('#ex-f button')].find((b) => b.textContent === '4층')?.click();
      },
      body: '층 버튼을 누르면 그 층의 결과가 오른쪽에 바로 나옵니다. 지금은 <b>정보관 4층</b>을 골라 두었어요.' },
    { el: '#vtabs', before: () => show('input'), title: '단계 탭으로 과정을 하나씩 봅니다',
      body: '<b>원본 사진</b>부터 <b>방 번호</b>까지, 탭을 차례로 누르면 사진이 지도로 바뀌어 가는 모습을 단계별로 볼 수 있어요.' },
    { el: '.vframe', before: () => show('08_nav'), title: '가운데에 결과가 크게 나옵니다',
      body: '완성된 지도에서 <b>검정은 벽</b>, <b>흰색은 로봇이 다닐 수 있는 곳</b>입니다. 그림 아래에는 그 단계에서 한 일이 적혀 있어요.' },
    { el: '#run', title: '내 브라우저에서 직접 돌려 보기',
      body: '이 버튼을 누르면 같은 계산을 서버 없이 이 브라우저 안에서 처음부터 돌립니다. 사진은 밖으로 나가지 않고, 한 층에 10~15분쯤 걸립니다.' },
    { el: '#result', title: '다 되면 편집기로 넘깁니다', cta: '직접 해 보기',
      body: '<b>편집기에서 열기</b>를 누르면 벽을 고치고, 로봇이 쓰는 ROS 지도 파일(PGM·YAML)로 내려받을 수 있어요.' },
  ],
}));
