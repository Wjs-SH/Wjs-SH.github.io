// 층 쌓기 3D: 한 건물의 층 지도를 유리판처럼 위로 쌓는다.
// 스크롤하면 층 사이가 벌어지고, 끌면 돌아가고, 층을 가리키면 그 층이 떠오른다. 누르면 그 층으로 지도 만들기.
// 판 위 그림은 실제 2D 지도(벽)와 방 칸에서 만든 투명 텍스처(build/make_stack.py)다.
const box = document.getElementById('stack');
if (box) {
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) { io.disconnect(); start().catch(fail); }
  }, { rootMargin: '400px 0px' });
  io.observe(box);
}
function fail(e) { console.warn('stack3d', e); box.classList.add('no-3d'); }

async function start() {
  const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
  const [idx, aspects] = await Promise.all([
    fetch('data/examples/index.json').then((r) => r.json()),
    fetch('data/examples/stack.json').then((r) => r.json()),
  ]);
  const canvas = box.querySelector('canvas');
  const view = box.querySelector('.st-view');
  const tabs = box.querySelector('.st-tabs');
  const dir = box.querySelector('.st-dir');
  const dirName = box.querySelector('.st-dir-name');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!gl) throw new Error('webgl');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 500);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8fa0b3, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(-8, 20, 10); scene.add(sun);

  const loader = new THREE.TextureLoader();
  const W = 10;                                    // 판 가로(모든 층 같게)
  const plateMatBase = { color: 0xf2f5f8, transparent: true, opacity: 0.55, depthWrite: false };
  let floors = [], bKey = '', hover = -1;
  const group = new THREE.Group(); scene.add(group);

  function build(b) {
    bKey = b.key; hover = -1;
    for (const f of floors) { f.g.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); group.remove(f.g); }
    floors = b.floors.map((f, i) => {
      const asp = aspects[`${b.key}/${f.id}`] || 2;
      const D = W / asp;
      const g = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(W * 1.05, 0.08, D * 1.08), new THREE.MeshLambertMaterial(plateMatBase));
      plate.renderOrder = i * 2;
      const tex = loader.load(`data/examples/${b.key}/${f.id}/stack.webp`, () => (dirty = true));
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const map = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      map.rotation.x = -Math.PI / 2; map.position.y = 0.05; map.renderOrder = i * 2 + 1;
      // 판 테두리: 층이 겹쳐도 판 경계가 보이게
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(plate.geometry), new THREE.LineBasicMaterial({ color: 0x8796a8, transparent: true, opacity: 0.7 }));
      g.add(plate, map, edge);
      g.userData.i = i; plate.userData.i = i;
      group.add(g);
      return { g, plate, map, edge, D, lift: 0, f };
    });
    // 층 안내판 (위층이 위로)
    dir.innerHTML = '';
    dirName.textContent = b.name;
    [...floors].reverse().forEach((fl) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `make.html?ex=${b.key}/${fl.f.id}`;
      a.innerHTML = `<b>${fl.f.id.replace(/^[A-Z](?=\dF)/, '')}</b><span>${fl.f.rooms ?? 0}개 방</span>`;
      a.setAttribute('aria-label', `${b.name} ${fl.f.label}, 방 ${fl.f.rooms ?? 0}개. 이 층으로 지도 만들기`);
      a.onpointerenter = a.onfocus = () => setHover(fl.g.userData.i);
      a.onpointerleave = a.onblur = () => setHover(-1);
      li.appendChild(a); dir.appendChild(li); fl.li = a;
    });
    tabs.querySelectorAll('button').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.k === b.key)));
    dirty = true;
  }

  function setHover(i) {
    if (hover === i) return;
    hover = i;
    floors.forEach((fl, k) => fl.li?.classList.toggle('on', k === i));
    canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
    dirty = true;
  }

  for (const b of idx.buildings) {
    const t = document.createElement('button');
    t.type = 'button'; t.dataset.k = b.key; t.textContent = b.name;
    t.onclick = () => build(b);
    tabs.appendChild(t);
  }

  // 크기
  let vw = 1, vh = 1;
  function resize() {
    const r = view.getBoundingClientRect(); vw = r.width; vh = r.height;
    renderer.setSize(vw, vh, false); camera.aspect = vw / vh; camera.updateProjectionMatrix(); dirty = true;
  }
  new ResizeObserver(resize).observe(view);

  // 끌어서 돌리기 (세로 스크롤은 그대로 둔다)
  let az = -0.38, azT = az, drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, az: azT, moved: false }; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 3) drag.moved = true;
      azT = drag.az + dx * 0.008; dirty = true;
    } else pick(e);
  });
  canvas.addEventListener('pointerup', (e) => {
    const was = drag; drag = null; canvas.style.cursor = hover >= 0 ? 'pointer' : 'grab';
    if (was && !was.moved) { pick(e); if (hover >= 0) location.href = `make.html?ex=${bKey}/${floors[hover].f.id}`; }
  });
  canvas.addEventListener('pointerleave', () => { if (!drag) setHover(-1); });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(floors.map((f) => f.plate))[0];
    setHover(hit ? hit.object.userData.i : -1);
  }

  // 스크롤 → 층 사이 벌리기
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function scrollT() {
    const r = view.getBoundingClientRect(), H = innerHeight;
    return Math.min(1, Math.max(0, (H - r.top) / (H + r.height)));
  }
  let ex = reduce ? 0.7 : 0, dirty = true;
  addEventListener('scroll', () => (dirty = true), { passive: true });

  function frame() {
    requestAnimationFrame(frame);
    const exT = reduce ? 0.7 : ss(0.18, 0.55, scrollT());
    const spin = reduce ? 0 : (scrollT() - 0.5) * 0.5;
    const k = reduce ? 1 : 0.12;
    let moving = Math.abs(exT - ex) > 0.001 || Math.abs(azT - az) > 0.001;
    ex += (exT - ex) * k; az += (azT - az) * k;
    floors.forEach((fl, i) => {
      const lT = i === hover ? 1 : 0;
      if (Math.abs(lT - fl.lift) > 0.002) moving = true;
      fl.lift += (lT - fl.lift) * (reduce ? 1 : 0.18);
    });
    if (!dirty && !moving) return;
    dirty = false;
    const n = floors.length;
    const gap = 0.55 + 1.25 * ex;
    const maxD = Math.max(...floors.map((f) => f.D), 1);
    floors.forEach((fl, i) => {
      fl.g.position.y = i * gap + fl.lift * 0.9;
      const dim = hover >= 0 && i !== hover;
      fl.map.material.opacity = dim ? 0.3 : 1;
      fl.plate.material.opacity = i === hover ? 0.85 : dim ? 0.25 : 0.55;
      fl.plate.material.color.set(i === hover ? 0xdbe9e7 : 0xf2f5f8);
      fl.edge.material.opacity = dim ? 0.3 : 0.75;
    });
    const top = (n - 1) * gap;
    const tgt = new THREE.Vector3(0, top / 2, 0);
    const polar = 1.0;
    const a = az + spin;
    // 쌓은 건물이 화면 가로·세로에 다 들어오는 거리
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a));
    const halfV = (top * Math.sin(polar) + (maxD * ca + W * sa) * Math.cos(polar)) / 2 + 0.3;
    const halfH = (W * ca + maxD * sa) / 2;
    const dist = Math.max(halfV / t, halfH / (t * camera.aspect)) * 1.12;
    camera.position.set(tgt.x + dist * Math.sin(polar) * Math.sin(a), tgt.y + dist * Math.cos(polar), tgt.z + dist * Math.sin(polar) * Math.cos(a));
    camera.lookAt(tgt);
    renderer.render(scene, camera);
  }

  build(idx.buildings[0]);
  resize();
  box.classList.add('ready');
  frame();
}
