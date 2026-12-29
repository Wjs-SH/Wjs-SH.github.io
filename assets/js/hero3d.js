// 첫 화면 3D 장면: 스크롤에 따라 안내도 사진 → 2D 지도 → 벽 세우기 → 방 번호.
// 벽 상자는 실제 2D 지도(nav.png)에서 바로 뽑는다. 그림을 꾸며 넣지 않는다.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const EX = 'data/examples/kci/4F/';
const sec = document.getElementById('hero3d');
const canvas = document.getElementById('h3-canvas');
const labelsEl = document.getElementById('h3-labels');
const phoneEl = document.getElementById('h3-phone');
const flashEl = document.getElementById('h3-flash');
const panels = [...sec.querySelectorAll('.h3-panel')];
const rail = [...sec.querySelectorAll('.h3-rail li')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const STAGE_AT = [0, 0.2, 0.45, 0.72];                         // 네 단계가 시작하는 스크롤 비율
const stageOf = (p) => STAGE_AT.reduce((k, a, i) => (p >= a ? i : k), 0);

function setStage(k) {
  panels.forEach((el, i) => el.classList.toggle('on', i === k));
  rail.forEach((el, i) => { el.classList.toggle('on', i === k); el.classList.toggle('done', i < k); });
}
function progress() {
  const r = sec.getBoundingClientRect();
  return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
}
rail.forEach((li, i) => li.querySelector('button').addEventListener('click', () => {
  const top = sec.offsetTop + (STAGE_AT[i] + 0.06) * (sec.offsetHeight - innerHeight);
  scrollTo({ top: i ? top : sec.offsetTop, behavior: reduce ? 'auto' : 'smooth' });
}));

function loadImage(src) {
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
}

async function init() {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true }) || canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) throw new Error('webgl');
  const [photoIm, navIm, rooms] = await Promise.all([
    loadImage(EX + 'input.webp'), loadImage(EX + 'nav.png'), fetch(EX + 'rooms.json').then((r) => r.json()),
  ]);
  const W = navIm.naturalWidth, H = navIm.naturalHeight;
  const S = 40 / W;                                            // 지도 가로를 40 단위로
  const wx = (px) => (px - W / 2) * S, wz = (py) => (py - H / 2) * S;

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const night = new THREE.Color(getComputedStyle(sec).getPropertyValue('--night').trim() || '#1c2430');
  scene.background = null; renderer.setClearColor(0x000000, 0);   // 투명: 페이지 격자 바탕이 비친다
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 400);

  // 벽: 지도를 칸으로 줄여 벽 칸을 찾고, 같은 행의 연속 칸과 위아래로 같은 폭을 상자 하나로 합친다.
  const GX = 760, GY = Math.round(GX * H / W), cw = W / GX, ch = H / GY;
  const cv = document.createElement('canvas'); cv.width = GX; cv.height = GY;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
  cx.drawImage(navIm, 0, 0, GX, GY);
  const px = cx.getImageData(0, 0, GX, GY).data;
  const wall = (x, y) => px[(y * GX + x) * 4] < 175;
  // 바닥 두 장: 사진과 2D 지도를 벽이 있는 범위(+여백)로 잘라 겹쳐 두고, 투명도로 바꾼다.
  let bx0 = GX, by0 = GY, bx1 = 0, by1 = 0;
  for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) if (wall(x, y)) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  const mg = Math.round(0.035 * GX);
  bx0 = Math.max(0, bx0 - mg); by0 = Math.max(0, by0 - mg); bx1 = Math.min(GX - 1, bx1 + mg); by1 = Math.min(GY - 1, by1 + mg);
  const X0 = bx0 * cw, Y0 = by0 * ch, X1 = (bx1 + 1) * cw, Y1 = (by1 + 1) * ch;
  const PW = (X1 - X0) * S, PH = (Y1 - Y0) * S;
  const tex = (im) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const plane = new THREE.PlaneGeometry(PW, PH);
  const uv = plane.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (X0 + uv.getX(i) * (X1 - X0)) / W, 1 - (Y1 - uv.getY(i) * (Y1 - Y0)) / H);
  }
  plane.rotateX(-Math.PI / 2).translate(wx((X0 + X1) / 2), 0, wz((Y0 + Y1) / 2));
  const photoMat = new THREE.MeshBasicMaterial({ map: tex(photoIm), transparent: true });
  const mapMat = new THREE.MeshBasicMaterial({ map: tex(navIm), transparent: true, opacity: 0 });
  const photo = new THREE.Mesh(plane, photoMat); photo.renderOrder = 0;
  const mapM = new THREE.Mesh(plane, mapMat); mapM.position.y = 0.002; mapM.renderOrder = 1;
  scene.add(photo, mapM);
  // 그림자만 받는 투명 면(지도 색은 그대로 두고 벽 그림자만 얹는다)과 모형 받침판.
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0, transparent: true, depthWrite: false });
  const shadowM = new THREE.Mesh(plane, shadowMat); shadowM.position.y = 0.004; shadowM.receiveShadow = true; shadowM.renderOrder = 3;
  const SLAB = 0.55;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(PW, SLAB, PH), new THREE.MeshLambertMaterial({ color: 0x55657a }));
  slab.position.set(wx((X0 + X1) / 2), -SLAB / 2 - 0.02, wz((Y0 + Y1) / 2));
  slab.receiveShadow = true;
  scene.add(shadowM, slab);

  const boxes = []; let open = new Map();
  for (let y = 0; y < GY; y++) {
    const next = new Map();
    for (let x = 0; x < GX; x++) {
      if (!wall(x, y)) continue;
      let x1 = x; while (x1 + 1 < GX && wall(x1 + 1, y)) x1++;
      const key = x + ':' + x1, prev = open.get(key);
      if (prev) { prev.y1 = y; next.set(key, prev); } else { const b = { x0: x, x1, y0: y, y1: y }; boxes.push(b); next.set(key, b); }
      x = x1;
    }
    open = next;
  }
  const HEIGHT = 0.85;                                          // 벽 높이(지도 가로 40 단위 기준; 실제 약 3 m 를 1.4배 키워 보인다)
  const wallGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xeef1f4 });
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, boxes.length);
  walls.castShadow = true; walls.receiveShadow = true;
  const m4 = new THREE.Matrix4();
  boxes.forEach((b, i) => {
    const w = (b.x1 - b.x0 + 1) * cw * S, d = (b.y1 - b.y0 + 1) * ch * S;
    m4.makeScale(w, HEIGHT, d).setPosition(wx(b.x0 * cw) + w / 2, 0, wz(b.y0 * ch) + d / 2);
    walls.setMatrixAt(i, m4);
  });
  walls.instanceMatrix.needsUpdate = true;
  const wallGroup = new THREE.Group(); wallGroup.add(walls); wallGroup.scale.y = 0.001; wallGroup.visible = false;
  scene.add(wallGroup);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6a80, 1.5));
  // 해: 왼쪽 위에서 비스듬히. 그림자 범위는 지도 크기에 맞춘다.
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  const cxw = wx((X0 + X1) / 2), czw = wz((Y0 + Y1) / 2);
  sun.position.set(cxw - 16, 22, czw - 12); sun.target.position.set(cxw, 0, czw);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  const sc = sun.shadow.camera, half = Math.max(PW, PH) * 0.62;
  sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 80; sc.updateProjectionMatrix();
  scene.add(sun, sun.target);

  // 방: 다각형을 바닥 바로 위에 청록 면으로, 번호는 화면 위 글자로.
  const roomMat = new THREE.MeshBasicMaterial({ color: 0x9eb2b1, transparent: true, opacity: 0, depthWrite: false });
  const roomGroup = new THREE.Group(); scene.add(roomGroup);
  const labels = [];
  for (const r of rooms.rooms || []) {
    const poly = r.polygon_px || [];
    if (poly.length >= 3) {
      const sh = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(wx(x), -wz(y))));
      const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, roomMat); m.position.y = 0.01; m.renderOrder = 2; roomGroup.add(m);
    }
    if (r.room_number && r.center_px) {
      const el = document.createElement('span'); el.textContent = r.room_number; labelsEl.appendChild(el);
      labels.push({ el, area: poly.length >= 3 ? Math.abs(poly.reduce((a, [x, y], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; return a + x * y2 - x2 * y; }, 0)) : 0, v: new THREE.Vector3(wx(r.center_px[0]), HEIGHT + 0.15, wz(r.center_px[1])) });
    }
  }

  labels.sort((a, b) => b.area - a.area);

  // 화면 크기에 맞춰 지도가 들어갈 자리와 거리를 정한다.
  let vw = 0, vh = 0, wide = true;
  function resize() {
    phoneBox = null;
    const r = canvas.getBoundingClientRect(); vw = r.width; vh = r.height;
    renderer.setSize(vw, vh, false);
    wide = vw > 900;
    camera.aspect = vw / vh;
    // 넓은 화면: 지도를 가로 63.5 % 지점에 둔다(왼쪽 글, 오른쪽 단계 표시줄과 안 겹치게). 좁은 화면: 위쪽 44 % 지점.
    if (wide) camera.setViewOffset(vw * 1.27, vh, 0, 0, vw, vh);
    else camera.setViewOffset(vw, vh * 0.88, 0, 0, vw, vh);
    camera.updateProjectionMatrix();
    draw(true);
  }
  function fitDist() {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    if (wide) { const fullAsp = (vw * 1.27) / vh; return Math.max(PW / (2 * t * fullAsp * 0.43), PH / (2 * t * 0.68)); }
    const fullH = vh * 0.88, fullAsp = vw / fullH;
    return Math.max(PW / (2 * t * fullAsp * 0.94), PH / (2 * t * 0.9));
  }

  const target = new THREE.Vector3(wx((X0 + X1) / 2), 0, wz((Y0 + Y1) / 2));
  let ps = progress(), last = -1, phoneBox = null;
  const hov = { x: 0, y: 0, tx: 0, ty: 0 };
  function draw(force) {
    const p = progress();
    ps += (p - ps) * (reduce ? 1 : 0.2);
    if (Math.abs(p - ps) < 0.0005) ps = p;
    const moving = Math.abs(hov.tx - hov.x) > 0.002 || Math.abs(hov.ty - hov.y) > 0.002;
    if (!force && !moving && Math.abs(ps - last) < 0.00005) return false;
    last = ps;
    const fade = ss(0.2, 0.34, ps);                             // 사진 → 지도
    const rise = ss(0.45, 0.62, ps);                            // 벽 세우기
    const tilt = ss(0.42, 0.66, ps);
    const roomsOn = ss(0.72, 0.82, ps);
    photoMat.opacity = 1 - fade; photo.visible = fade < 1;
    mapMat.opacity = fade;
    wallGroup.visible = rise > 0.002; wallGroup.scale.y = Math.max(0.001, rise);
    mapMat.color.setScalar(1 - 0.12 * rise);
    shadowMat.opacity = 0.32 * rise;
    roomMat.opacity = 0.62 * roomsOn;
    // 처음부터 살짝 기울여 두고(사진도 판처럼 보이게), 벽이 설 때 깊이 눕힌다. 마우스로 조금 더 기울일 수 있다.
    hov.x += (hov.tx - hov.x) * 0.08; hov.y += (hov.ty - hov.y) * 0.08;
    const polar = 0.2 + 0.85 * tilt + hov.y * 0.05;
    const az = (reduce ? 0 : -0.55) * ss(0.45, 1, ps) + hov.x * 0.09;
    // 휴대폰이 떠 있는 동안은 한 걸음 물러서 폰 전체(셔터 막대 포함)가 들어오게 하고, 폰이 내려가며 지도 쪽으로 다가간다.
    const away = ss(0.065, 0.12, ps);
    const dist = fitDist() * (1.14 + 0.06 * tilt + (reduce ? 0 : 0.34) * (1 - away));
    camera.position.set(target.x + dist * Math.sin(polar) * Math.sin(az), dist * Math.cos(polar), target.z + dist * Math.sin(polar) * Math.cos(az));
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    renderer.render(scene, camera);
    const v = new THREE.Vector3();
    // 휴대폰: 처음엔 지도(사진) 둘레를 화면으로 감싸고, 스크롤을 시작하면 셔터 → 내려가며 사라진다.
    const shot = ss(0.035, 0.07, ps);
    const flash = Math.max(0, 1 - Math.abs(ps - 0.055) / 0.02);
    flashEl.style.opacity = (reduce ? 0 : 0.6 * flash).toFixed(3);
    if (away < 1) {
      // 폰 크기·자리는 촬영 직전(away=0) 값으로 고정: 셔터 뒤 지도가 다가와도 폰은 커지지 않고 그대로 내려간다.
      if (away <= 0 || !phoneBox) {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [cx_, cz_] of [[X0, Y0], [X1, Y0], [X0, Y1], [X1, Y1]]) {
          v.set(wx(cx_), 0, wz(cz_)).project(camera);
          const sx = ((v.x + 1) / 2) * vw, sy = ((1 - v.y) / 2) * vh;
          x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
        }
        // 뷰파인더(화면)가 안내도를 살짝 넉넉히 감싸고, 오른쪽에 셔터 막대, 바깥에 얇은 베젤
        const padX = (x1 - x0) * 0.05, padY = (y1 - y0) * 0.07;
        const vfW = x1 - x0 + padX * 2, vfH = y1 - y0 + padY * 2;
        const bar = Math.round(vfH * 0.22), bz = Math.max(6, Math.round(vfH * 0.03));
        phoneBox = { x: x0 - padX - bz, y: y0 - padY - bz, w: vfW + bar + bz * 2, h: vfH + bz * 2, bar, bz };
        phoneEl.style.setProperty('--bz', bz + 'px'); phoneEl.style.setProperty('--bar', bar + 'px');
        phoneEl.style.width = phoneBox.w + 'px'; phoneEl.style.height = phoneBox.h + 'px';
      }
      // 찍은 뒤: 폰은 제자리에서 살짝 커지며(눈앞에서 치우듯) 빠르게 사라지고, 뒤의 지도가 그대로 남는다.
      phoneEl.style.transform = `translate(${phoneBox.x}px, ${phoneBox.y}px) rotate(${-1.5 * (1 - away)}deg) scale(${(1 + 0.02 * shot) * (1 + 0.08 * away)})`;
      phoneEl.style.opacity = (1 - away).toFixed(3);
      phoneEl.style.visibility = 'visible';
    } else phoneEl.style.visibility = 'hidden';
    // 방 번호 글자
    labelsEl.style.opacity = roomsOn;
    const placed = [];
    for (const l of labels) {
      v.copy(l.v).project(camera);
      const x = ((v.x + 1) / 2) * vw, y = ((1 - v.y) / 2) * vh, hw = l.el.offsetWidth / 2 + 2, hh = l.el.offsetHeight / 2 + 1;
      const hit = placed.some((q) => Math.abs(q.x - x) < q.hw + hw && Math.abs(q.y - y) < q.hh + hh);
      l.el.style.visibility = hit ? 'hidden' : 'visible';
      if (!hit) placed.push({ x, y, hw, hh });
      l.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    }
    setStage(stageOf(p));
    return true;
  }
  let raf = 0;
  const loop = () => { raf = 0; if (draw(false) || Math.abs(progress() - ps) > 0.0005) raf = requestAnimationFrame(loop); };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  if (!reduce && matchMedia('(pointer: fine)').matches) {
    sec.addEventListener('pointermove', (e) => { hov.tx = (e.clientX / innerWidth - 0.5) * 2; hov.ty = (e.clientY / innerHeight - 0.5) * 2; kick(); });
    sec.addEventListener('pointerleave', () => { hov.tx = 0; hov.ty = 0; kick(); });
  }
  addEventListener('scroll', kick, { passive: true });
  new ResizeObserver(resize).observe(canvas);
  resize();
  sec.classList.add('ready');
}

// 3D 가 안 되면(WebGL 없음·CDN 실패) 그림 세 장을 단계에 따라 바꿔 보인다.
function fallback() {
  sec.classList.add('flat');
  const imgs = [...sec.querySelectorAll('.h3-flat img')];
  const upd = () => { const k = stageOf(progress()); setStage(k); imgs.forEach((im, i) => im.classList.toggle('on', i === Math.min(k, imgs.length - 1))); };
  addEventListener('scroll', upd, { passive: true }); upd();
}

if (sec) {
  setStage(0);
  init().catch((e) => { console.warn('3D 장면 대신 그림으로 보입니다:', e); fallback(); });
}
