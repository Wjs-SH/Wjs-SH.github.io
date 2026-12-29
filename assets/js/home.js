// 첫 화면: 진행 막대, 스크롤 설명, 세 건물 격자(건물 고르기 칩). 3D 장면은 hero3d.js.

// --- 맨 위 진행 막대
const bar = document.getElementById('progress');
if (bar) {
  const top = document.querySelector('.top.float');
  const upd = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', h > 0 ? (scrollY / h).toFixed(4) : 0);
    top?.classList.toggle('scrolled', scrollY > 40);
  };
  addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd); upd();
}

// --- 스크롤 설명: 화면 가운데 들어온 단계의 그림으로 바꾼다
const frame = document.getElementById('frame');
const cap = document.getElementById('caption');
const steps = [...document.querySelectorAll('.step')];
// 1단계 촬영 그림(00_capture)이 아직 없으면 원본 사진 위에 휴대폰 틀을 씌워 대신 보인다.
const cap1 = frame && frame.querySelector('img.capture');
if (cap1) {
  const miss = () => frame.classList.add('no-capture');
  if (cap1.complete && !cap1.naturalWidth) miss(); else cap1.addEventListener('error', miss);
}
if (frame && steps.length) {
  const show = (k, text) => {
    frame.querySelectorAll('img').forEach((im) => im.classList.toggle('on', im.dataset.k === k));
    frame.dataset.k = k;
    steps.forEach((s) => s.classList.toggle('on', s.dataset.k === k));
    if (cap) cap.textContent = text;
  };
  const io = new IntersectionObserver((ents) => {
    ents.forEach((en) => { if (en.isIntersecting) show(en.target.dataset.k, en.target.dataset.cap); });
  }, { rootMargin: '-45% 0px -45% 0px' });
  steps.forEach((s) => io.observe(s));
}

// --- 세 건물 24개 층 격자 + 건물 고르기 칩
const grid = document.getElementById('bldg');
const chips = document.getElementById('chips');
if (grid) {
  fetch('data/examples/index.json').then((r) => r.json()).then((idx) => {
    const figs = [];
    for (const b of idx.buildings) {
      for (const f of b.floors) {
        const fig = document.createElement('figure');
        fig.dataset.b = b.key;
        fig.innerHTML = `<a href="make.html?ex=${b.key}/${f.id}" aria-label="${b.name} ${f.label} 지도 만들기 화면 열기">
          <img loading="lazy" src="data/examples/${b.key}/${f.id}/nav_thumb.webp" alt="${b.name} ${f.label} 2D 지도" width="640" height="320"><img class="ph" alt="" aria-hidden="true"></a>
          <figcaption><span>${b.name} ${f.label}</span><span class="soft">${f.rooms ?? ''}${f.rooms != null ? '개 방' : ''}</span></figcaption>`;
        // 마우스를 올렸을 때만 원본 사진을 받아 겹친다(처음 열 때 24장을 다 받지 않게)
        const ph = fig.querySelector('img.ph');
        fig.addEventListener('pointerenter', () => {
          if (ph.src) return;
          ph.onload = () => ph.classList.add('ok');
          ph.src = `data/examples/${b.key}/${f.id}/input.webp`;
        }, { once: true });
        grid.appendChild(fig); figs.push(fig);
      }
    }
    if (!chips) return;
    const all = [{ key: '', name: '전체', n: figs.length }, ...idx.buildings.map((b) => ({ key: b.key, name: b.name, n: b.floors.length }))];
    for (const c of all) {
      const bt = document.createElement('button');
      bt.type = 'button'; bt.className = 'chip'; bt.setAttribute('aria-pressed', String(!c.key));
      bt.innerHTML = `${c.name}<span class="n">${c.n}개 층</span>`;
      bt.onclick = () => {
        chips.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === bt)));
        figs.forEach((f) => { f.hidden = !!c.key && f.dataset.b !== c.key; });
      };
      chips.appendChild(bt);
    }
  }).catch(() => { grid.innerHTML = '<p class="soft">예시 목록을 불러오지 못했습니다. 페이지를 새로 고쳐 주세요.</p>'; });
}
