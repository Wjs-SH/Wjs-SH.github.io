// 따라하기(튜토리얼): 화면의 한 곳만 밝게 비추고 옆에 말풍선으로 설명한다.
// steps: [{ el: 선택자 | 함수 | null(가운데 카드), title, body, before?: 함수(그 단계 전에 화면을 준비) }]
// 처음 온 사람에게는 '둘러볼까요?' 카드를 먼저 보여 주고, 끝내거나 건너뛰면 다시 묻지 않는다.

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setupTour({ id, steps, button, autoWhen = () => true }) {
  const key = `tour:${id}:v1`;
  if (button) button.addEventListener('click', () => run(steps, key, 0));
  const q = new URLSearchParams(location.search);
  if (q.get('tour') === '1') { setTimeout(() => run(steps, key, 1), 400); return; }
  let seen = false;
  try { seen = localStorage.getItem(key) === 'done'; } catch {}
  if (!seen && autoWhen()) setTimeout(() => run(steps, key, 0), 700);
}

function run(steps, key, startAt) {
  if (document.querySelector('.tour-card')) return;
  const back = document.activeElement;
  const block = el('div', 'tour-block');
  const ring = el('div', 'tour-ring');
  const card = el('div', 'tour-card');
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-labelledby', 'tour-t');
  card.tabIndex = -1;
  document.body.append(block, ring, card);
  requestAnimationFrame(() => document.body.classList.add('touring'));
  let i = startAt, target = null;

  function close() {
    try { localStorage.setItem(key, 'done'); } catch {}
    document.body.classList.remove('touring');
    removeEventListener('keydown', onKey, true); removeEventListener('resize', place); removeEventListener('scroll', place, true);
    block.remove(); ring.remove(); card.remove();
    back?.focus?.();
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); }
    else if (e.key === 'Tab') {                     // 포커스는 카드 안에서만 돈다
      const f = [...card.querySelectorAll('button')]; if (!f.length) return;
      const a = f.indexOf(document.activeElement);
      if (e.shiftKey && a <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && a === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  }
  addEventListener('keydown', onKey, true); addEventListener('resize', place); addEventListener('scroll', place, true);
  block.addEventListener('click', () => card.querySelector('.tour-next')?.focus());

  async function go(n) {
    if (n < 0) return;
    if (n >= steps.length) { close(); return; }
    i = n;
    const s = steps[i];
    try { await s.before?.(); } catch {}
    target = typeof s.el === 'function' ? s.el() : s.el ? document.querySelector(s.el) : null;
    if (target && (target.hidden || !target.getClientRects().length)) target = null;
    const intro = i === 0 && !s.el;
    const last = i === steps.length - 1;
    const real = steps.filter((x) => x.el).length;
    const pos = steps.slice(0, i + 1).filter((x) => x.el).length;
    card.className = 'tour-card' + (target ? '' : ' center') + (intro ? ' intro' : '');
    card.innerHTML = `
      ${intro && s.art ? `<div class="tour-art" aria-hidden="true" style="background-image:url('${s.art}')"></div>` : ''}
      ${!intro && target ? `<p class="tour-step">${pos} / ${real}</p>` : ''}
      <h2 id="tour-t">${s.title}</h2>
      <p>${s.body}</p>
      ${!intro && target ? `<div class="tour-dots" aria-hidden="true">${steps.filter((x) => x.el).map((_, k) => `<i class="${k < pos ? 'on' : ''}"></i>`).join('')}</div>` : ''}
      <div class="tour-acts">
        <button type="button" class="tour-skip">${intro ? '괜찮아요' : last ? '' : '그만 보기'}</button>
        <span></span>
        ${!intro && i > 0 && steps[i - 1].el ? '<button type="button" class="tour-prev">이전</button>' : ''}
        <button type="button" class="tour-next">${intro ? (s.cta || '둘러보기') : last ? (s.cta || '시작하기') : '다음'}</button>
      </div>`;
    const skip = card.querySelector('.tour-skip');
    if (!skip.textContent) skip.remove(); else skip.onclick = close;
    card.querySelector('.tour-prev')?.addEventListener('click', () => go(i - 1));
    card.querySelector('.tour-next').onclick = () => go(i + 1);
    if (target) target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    place();
    setTimeout(place, reduce ? 0 : 380);
    card.querySelector('.tour-next').focus({ preventScroll: true });
  }

  function place() {
    const vw = innerWidth, vh = innerHeight, m = 12;
    if (!target) {
      ring.style.cssText = `left:${vw / 2}px;top:${vh / 2}px;width:0;height:0;`;
      card.style.left = ''; card.style.top = '';
      return;
    }
    const r = target.getBoundingClientRect(), p = 8;
    ring.style.cssText = `left:${r.left - p}px;top:${r.top - p}px;width:${r.width + p * 2}px;height:${r.height + p * 2}px;`;
    if (vw <= 640) { card.style.left = ''; card.style.top = ''; return; }   // 좁은 화면: 아래에 붙는 카드(CSS)
    const cw = card.offsetWidth, ch = card.offsetHeight, g = 18;
    const opts = [
      [r.right + p + g, r.top + r.height / 2 - ch / 2],           // 오른쪽
      [r.left - p - g - cw, r.top + r.height / 2 - ch / 2],       // 왼쪽
      [r.left + r.width / 2 - cw / 2, r.bottom + p + g],          // 아래
      [r.left + r.width / 2 - cw / 2, r.top - p - g - ch],        // 위
    ];
    const fits = ([x, y]) => x >= m && y >= m && x + cw <= vw - m && y + ch <= vh - m;
    let [x, y] = opts.find(fits) || [vw - cw - m, vh - ch - m];
    x = Math.min(Math.max(m, x), vw - cw - m); y = Math.min(Math.max(m, y), vh - ch - m);
    card.style.left = x + 'px'; card.style.top = y + 'px';
  }

  go(i);
}

function el(tag, cls) { const e = document.createElement(tag); e.className = cls; return e; }
