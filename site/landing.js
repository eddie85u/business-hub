// The page's motion. Without it, or when the visitor asks for less motion, the page reads the same and nothing moves by itself.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const modules = JSON.parse(document.getElementById('data').textContent);
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));

// The board is a pinwheel, 6 by 6: a core of 2 by 2 and four arms. The modules share the arms, however many there are.
const ARMS = [[0, 0, 4, 2], [4, 0, 2, 4], [2, 4, 4, 2], [0, 2, 2, 4]];
function slots(n) {
  const out = [];
  ARMS.forEach(([x, y, w, h], a) => {
    const k = Math.floor(n / 4) + (a < n % 4 ? 1 : 0);
    if (!k) return;
    if (h === 4 || k === 1) { for (let i = 0; i < k; i++) out.push({ a, x, y: y + (h / k) * i, w, h: h / k }); return; }
    [Math.ceil(k / 2), Math.floor(k / 2)].forEach((r, col) => { for (let i = 0; i < r; i++) out.push({ a, x: x + col * 2, y: y + (h / r) * i, w: w / 2, h: h / r }); });
  });
  return out;
}
const places = slots(modules.length);
const picked = new Set();

/* The 3D parts load once the page is there, so they never slow it down. Without WebGL2 the flat pictures stay. */
const mini = { show: null };
const later = (run) => (document.readyState === 'complete' ? setTimeout(run, 60) : addEventListener('load', () => setTimeout(run, 60), { once: true }));
later(async () => {
  const { hub, builder } = await import('./blocks.js');
  const stage = document.querySelector('.stage'); let deep = false;
  try { deep = hub(stage, modules, places, ARMS); } catch (e) { console.warn(e); }
  if (!deep) { stage.classList.add('plain'); return; }
  const canvas = document.getElementById('build3d');
  new IntersectionObserver(([e], me) => {
    if (!e.isIntersecting) return;
    me.disconnect(); mini.show = builder(canvas, modules, places);
    if (mini.show) { canvas.closest('aside').classList.add('deep'); mini.show(picked); }
  }, { rootMargin: '600px' }).observe(canvas);
});

/* Whatever has `data-lean` leans towards the pointer, like a block on a spring. */
if (fine) for (const el of document.querySelectorAll('[data-lean]')) {
  const most = Number(el.dataset.lean);
  el.addEventListener('pointermove', (e) => { if (still.matches) return; const r = el.getBoundingClientRect(); el.style.setProperty('--lx', `${(((e.clientX - r.left) / r.width - .5) * most).toFixed(2)}deg`); el.style.setProperty('--ly', `${((.5 - (e.clientY - r.top) / r.height) * most).toFixed(2)}deg`); }, { passive: true });
  el.addEventListener('pointerleave', () => { el.style.setProperty('--lx', '0deg'); el.style.setProperty('--ly', '0deg'); });
}

/* Scroll: the bar steps aside on the way down, the screens lean and drift, the line of the steps fills. */
{
  const bar = document.querySelector('header'), shots = [...document.querySelectorAll('.shot')], steps = document.querySelector('.start ol');
  let last = scrollY, asked = false, lean = 0, tip = 0;
  const run = () => {
    asked = false;
    bar.classList.toggle('top', scrollY < 40);
    if (Math.abs(scrollY - last) > 6) { bar.classList.toggle('away', scrollY > last && scrollY > innerHeight * .6); last = scrollY; }
    if (still.matches) return;
    const top = steps.getBoundingClientRect().top;
    steps.style.setProperty('--p', clamp((innerHeight * .92 - top) / (innerHeight * .6)).toFixed(3));
    for (const img of shots) {
      const r = img.closest('article').getBoundingClientRect();
      if (r.bottom < -50 || r.top > innerHeight + 50) continue;
      const far = clamp((r.top - 130) / innerHeight);
      img.style.setProperty('--ry', `${(-30 * far - 9 + lean * 7).toFixed(2)}deg`); img.style.setProperty('--rx', `${(10 * far + 4 - tip * 5).toFixed(2)}deg`); img.style.setProperty('--ty', `${((innerWidth < 900 ? 30 : 110) * far).toFixed(1)}px`); img.style.setProperty('--pop', clamp(1 - far * 1.6).toFixed(3));
    }
  };
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(run); } };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask);
  if (fine) document.querySelector('.cards').addEventListener('pointermove', (e) => { lean = (e.clientX / innerWidth) * 2 - 1; tip = (e.clientY / innerHeight) * 2 - 1; ask(); }, { passive: true });
  ask();
}

/* Build yours: the same pinwheel fills as you pick, and the picks go to the page that writes the file. */
{
  const wall = document.getElementById('wall'), drawing = document.getElementById('mini'), tally = document.getElementById('tally'), carry = document.getElementById('carry');
  const buttons = modules.map((m) => document.getElementById(`m-${m.name}`)), on = picked;
  const rect = (x, y, w, h, name) => { const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); for (const [k, v] of Object.entries({ x: x + .06, y: y + .06, width: w - .12, height: h - .12, rx: .1, class: name })) r.setAttribute(k, v); drawing.append(r); return r; };
  const cells = places.map((s) => rect(s.x, s.y, s.w, s.h, '')); rect(2, 2, 2, 2, 'core');
  const find = (n) => modules.find((m) => m.name === n), title = (n) => find(n)?.title ?? n;
  const show = (more = '') => {
    modules.forEach((m, i) => { buttons[i].setAttribute('aria-pressed', on.has(m.name)); cells[i].classList.toggle('on', on.has(m.name)); });
    tally.textContent = `The core and ${on.size === 1 ? '1 module' : `${on.size} modules`}. ${more}`.trim();
    carry.href = `choose/#${[...on].join(',')}`; mini.show?.(on);
  };
  const add = (n, brought) => { if (on.has(n)) return; on.add(n); for (const x of find(n)?.needs ?? []) if (!on.has(x)) { brought.push(title(x)); add(x, brought); } };
  const drop = (n, gone) => { on.delete(n); for (const m of modules) if (on.has(m.name) && m.needs.includes(n)) { gone.push(m.title); drop(m.name, gone); } };
  buttons.forEach((b, i) => b.addEventListener('click', () => {
    const n = modules[i].name, others = [];
    if (on.has(n)) { drop(n, others); show(others.length ? `${others.join(', ')} left too.` : ''); } else { add(n, others); show(others.length ? `${others.join(' and ')} came along.` : ''); }
  }));
  for (const n of ['financials', 'crm']) if (find(n)) on.add(n);
  show();
  if (fine) wall.addEventListener('pointermove', (e) => { const at = buttons.map((b) => b.getBoundingClientRect()); buttons.forEach((b, i) => { b.style.setProperty('--x', `${e.clientX - at[i].left}px`); b.style.setProperty('--y', `${e.clientY - at[i].top}px`); }); }, { passive: true });
}

/* See it as: what this role may open, and what stays closed. */
{
  const rows = [...document.querySelectorAll('#records li')];
  const show = (role) => rows.forEach((li, i) => { const yes = li.dataset.who.split(' ').includes(role); li.style.setProperty('--n', i); const was = li.classList.contains('no'); li.classList.toggle('no', !yes); li.classList.remove('flip'); if (was === yes) { void li.offsetWidth; li.classList.add('flip'); } li.lastElementChild.textContent = yes ? 'Opens' : 'Closed'; });
  document.querySelector('.roles').addEventListener('change', (e) => show(e.target.value));
  show(document.querySelector('.roles :checked').value);
}
