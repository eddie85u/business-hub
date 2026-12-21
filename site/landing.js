// The page's motion. Without it, or when the visitor asks for less motion, the page reads the same and nothing moves by itself.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const modules = JSON.parse(document.getElementById('data').textContent);
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// The mark is a pinwheel, 6 by 6: a core of 2 by 2 and four arms. The modules share the arms, however many there are.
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

/* The scene: blocks drawn straight on a canvas, with no 3D library. Scrolling brings them together, then the camera
   climbs until it looks straight down, and what it sees is the logo. */
function scene() {
  const stage = document.querySelector('.stage'), canvas = stage.querySelector('canvas'), c = canvas.getContext('2d');
  const color = { floor: '#1b35f5', shade: '#1428cf', top: '#ffffff', left: '#aab4ff', right: '#7f8dff', ink: '#0b0d1f', core: '#d8ff3e', coreL: '#a9cc1d', coreR: '#86a50f' };
  const seed = (i) => { const s = Math.sin(i * 91.7 + 4.1) * 43758.5; return s - Math.floor(s); };
  const blocks = places.map((p, i) => {
    const cx = p.x + p.w / 2 - 3, cy = p.y + p.h / 2 - 3, d = Math.hypot(cx, cy) || 1;
    return { ...p, title: modules[i].title, cx, cy, ox: (cx / d) * (.8 + seed(i) * 1.3) + cx * .42, oy: (cy / d) * (.8 + seed(i + 40) * 1.3) + cy * .42, oz: .4 + seed(i + 80) * 2.8, turn: seed(i + 9) * 6.28, lift: 0, late: seed(i + 60) * .22 };
  });
  blocks.push({ core: true, w: 2, h: 2, cx: 0, cy: 0, ox: 0, oy: 0, oz: 0, turn: 0, lift: 0, late: 0 });
  let W = 0, H = 0, narrow = false, seen = true, raf = 0, mx = 0, my = 0, tx = 0, ty = 0, px = -1e4, py = -1e4, acts = [];
  const from = performance.now();

  const size = () => {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height; narrow = W < 900;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Where each text rests on the screen: in the middle, or low on a phone.
    acts = [...stage.querySelectorAll('.act')].map((a, i) => (i ? (narrow ? a.offsetTop + a.offsetHeight - innerHeight : a.offsetTop + a.offsetHeight / 2 - innerHeight / 2) : 0));
  };
  // 0 at the first text, 1 at the second, 2 at the third, 3 at the last.
  const where = () => {
    for (let i = 1; i < acts.length; i++) if (scrollY < acts[i]) return i - 1 + clamp((scrollY - acts[i - 1]) / (acts[i] - acts[i - 1]));
    return acts.length - 1;
  };
  function draw(now) {
    const calm = still.matches, t = calm ? 0 : (now - from) / 1000, p = calm ? 1.98 : where();
    mx += (tx - mx) * .07; my += (ty - my) * .07;
    const climb = ease(2.05, 2.9, p), focus = ease(.25, .9, p) * (1 - ease(1.05, 1.5, p));
    const yaw = mix(.72 + mx * .22 + Math.sin(t * .25) * .03 + ease(0, 2, p) * .06, 0, climb), tilt = mix(.62 + my * .12, Math.PI / 2, climb);
    const cs = Math.cos(yaw), sn = Math.sin(yaw), st = Math.sin(tilt), ct = Math.cos(tilt);
    const u = (narrow ? Math.min(W / 11.5, H / 17) : Math.min(W / 18.5, H / 10.4)) * mix(1, 1.12, climb) * (narrow ? mix(1, 1.18, ease(1.2, 1.9, p)) : 1);
    const X = narrow ? W / 2 : W * mix(.735, .72, climb), Y = H * (narrow ? mix(.76, .36, calm ? 0 : ease(0, .8, p)) : .55);
    const at = (x, y, z) => [X + (x * cs - y * sn) * u, Y + ((x * sn + y * cs) * st - z * ct) * u];
    // As the camera climbs, the gaps inside an arm close and the ones between arms open: that is the mark.
    const corners = (b, g) => {
      const x = b.x0 - b.w / 2, y = b.y0 - b.h / 2;
      let l = g, r = g, o = g, d = g;
      if (!b.core) {
        const [ax, ay, aw, ah] = ARMS[b.a], near = (m, n) => Math.abs(m - n) < .01, edge = (on) => mix(g, on ? .25 : -.01, climb);
        // The outer edge of the mark keeps its size; only the edge that meets another arm steps back.
        l = edge(near(b.x, ax) && ax > 0); r = edge(near(b.x + b.w, ax + aw) && ax + aw < 6); o = edge(near(b.y, ay) && ay > 0); d = edge(near(b.y + b.h, ay + ah) && ay + ah < 6);
      }
      return [[x + l, y + o], [x + b.w - r, y + o], [x + b.w - r, y + b.h - d], [x + l, y + b.h - d]];
    };
    c.fillStyle = color.floor; c.fillRect(0, 0, W, H);
    // The floor's lines
    c.strokeStyle = '#fff'; c.globalAlpha = .1 * (1 - climb); c.lineWidth = 1; c.beginPath();
    for (let i = -14; i <= 14; i += 2) { c.moveTo(...at(i, -14, 0)); c.lineTo(...at(i, 14, 0)); c.moveTo(...at(-14, i, 0)); c.lineTo(...at(14, i, 0)); }
    c.stroke();
    for (const b of blocks) {
      const e = b.core ? 0 : 1 - ease(1.15 + b.late, 1.75 + b.late, p), spread = e * (1 + focus * .4);
      b.x0 = b.cx + b.ox * spread; b.y0 = b.cy + b.oy * spread;
      // Beside the text, a block that would reach it stays closer to the core and floats higher or lower instead.
      const over = narrow ? 0 : Math.max(0, -3 - (b.x0 * cs - b.y0 * sn)) * .8 * e;
      const away = b.x0 * sn + b.y0 * cs > 0 ? 1.5 : -1.5;
      b.x0 += over * (cs + away * sn); b.y0 += over * (-sn + away * cs);
      const s = at(b.x0, b.y0, b.oz * e + .7), far = Math.hypot(s[0] - px, s[1] - py) / (u * 2.6);
      b.lift += ((fine && !calm ? Math.exp(-far * far) * (1 - climb) * (b.core ? .5 : 1.1) : 0) - b.lift) * .12;
      b.z0 = b.oz * e + Math.sin(t * .9 + b.turn) * .16 * e + b.lift + (b.core ? focus * .7 : 0);
      b.near = b.x0 * sn + b.y0 * cs + b.z0 * .12;
    }
    // Shadows first, all on the floor
    c.fillStyle = color.shade; c.globalAlpha = 1 - climb;
    for (const b of blocks) { const off = .18 + b.z0 * .22; shape(corners(b, 0).map(([x, y]) => at(x + off, y + off, 0))); c.fill(); }
    c.globalAlpha = 1;
    blocks.sort((a, b) => a.near - b.near);
    for (const b of blocks) {
      const k = corners(b, b.core ? mix(.06, .25, climb) : .06), lo = k.map(([x, y]) => at(x, y, b.z0)), hi = k.map(([x, y]) => at(x, y, b.z0 + .72));
      if (ct > .02) {
        // Only the two sides that look at the camera
        side([lo[3], lo[2], hi[2], hi[3]], b.core ? color.coreL : color.left);
        side(sn > 0 ? [lo[1], lo[2], hi[2], hi[1]] : [lo[0], lo[3], hi[3], hi[0]], b.core ? color.coreR : color.right);
      }
      side(hi, b.core ? color.core : color.top);
      if (!b.core) label(b, hi, 1 - ease(2.1, 2.55, p));
    }
  }
  function shape(points) { c.beginPath(); points.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))); c.closePath(); }
  function side(points, fill) { c.fillStyle = c.strokeStyle = fill; c.lineWidth = .8; shape(points); c.fill(); c.stroke(); }
  // The name lies on the block: the top's own two directions become the text's.
  function label(b, k, alpha) {
    if (alpha <= 0) return;
    const w = 200, h = w * (b.h / b.w);
    c.save(); c.globalAlpha = alpha;
    c.transform((k[1][0] - k[0][0]) / w, (k[1][1] - k[0][1]) / w, (k[3][0] - k[0][0]) / h, (k[3][1] - k[0][1]) / h, k[0][0], k[0][1]);
    c.fillStyle = color.ink; c.font = '600 27px Display, system-ui, sans-serif'; c.textBaseline = 'top';
    let line = '', y = 13;
    for (const word of b.title.split(' ')) { const next = line ? `${line} ${word}` : word; if (line && c.measureText(next).width > w - 28) { c.fillText(line, 14, y); y += 29; line = word; } else line = next; }
    c.fillText(line, 14, y);
    if (h > 130 && y < 30) { c.fillStyle = color.floor; [.35, .6, .45, .9, .7].forEach((v, i) => c.fillRect(14 + i * 24, h - 14 - v * 58, 16, v * 58)); }
    else if (h - y > 56) { c.fillStyle = color.left; c.fillRect(14, h - 24, 92, 9); c.fillStyle = color.floor; c.fillRect(14, h - 24, 34 + b.turn * 9, 9); }
    c.restore();
  }
  const loop = (now) => { draw(now); raf = seen && !still.matches ? requestAnimationFrame(loop) : 0; };
  const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
  size(); draw(from);
  document.fonts.ready.then(() => { size(); draw(performance.now()); });
  // The first picture is still; the motion starts once the page has settled, so it never slows the load.
  const begin = () => setTimeout(() => { wake(); new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(canvas); }, 200);
  if (document.readyState === 'complete') begin(); else addEventListener('load', begin, { once: true });
  new ResizeObserver(() => { size(); draw(performance.now()); }).observe(canvas);
  still.addEventListener('change', wake);
  if (fine) {
    addEventListener('pointermove', (e) => { tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1; const r = canvas.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { tx = ty = 0; px = py = -1e4; });
  }
}
scene();

/* Scroll: the bar steps aside on the way down, the screens lean and drift, the line of the steps fills. */
{
  const bar = document.querySelector('header'), shots = [...document.querySelectorAll('.shot img')], steps = document.querySelector('.start ol');
  let last = scrollY, asked = false, lean = 0;
  const run = () => {
    asked = false;
    if (Math.abs(scrollY - last) > 6) { bar.classList.toggle('away', scrollY > last && scrollY > innerHeight * .6); last = scrollY; }
    if (still.matches) return;
    const top = steps.getBoundingClientRect().top;
    steps.style.setProperty('--p', clamp((innerHeight * .92 - top) / (innerHeight * .6)).toFixed(3));
    for (const img of shots) {
      const r = img.closest('article').getBoundingClientRect();
      if (r.bottom < -50 || r.top > innerHeight + 50) continue;
      const far = clamp((r.top - 130) / innerHeight);
      img.style.setProperty('--ry', `${(-26 * far + lean * 3).toFixed(2)}deg`); img.style.setProperty('--rx', `${(9 * far).toFixed(2)}deg`); img.style.setProperty('--ty', `${((innerWidth < 900 ? 30 : 110) * far).toFixed(1)}px`);
    }
  };
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(run); } };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask);
  if (fine) document.querySelector('.cards').addEventListener('pointermove', (e) => { lean = (e.clientX / innerWidth) * 2 - 1; ask(); }, { passive: true });
  ask();
}

/* Build yours: the same pinwheel fills as you pick, and the picks go to the page that writes the file. */
{
  const wall = document.getElementById('wall'), mini = document.getElementById('mini'), tally = document.getElementById('tally'), carry = document.getElementById('carry');
  const buttons = modules.map((m) => document.getElementById(`m-${m.name}`)), on = new Set();
  const rect = (x, y, w, h, name) => { const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); for (const [k, v] of Object.entries({ x: x + .06, y: y + .06, width: w - .12, height: h - .12, rx: .1, class: name })) r.setAttribute(k, v); mini.append(r); return r; };
  const cells = places.map((s) => rect(s.x, s.y, s.w, s.h, '')); rect(2, 2, 2, 2, 'core');
  const find = (n) => modules.find((m) => m.name === n), title = (n) => find(n)?.title ?? n;
  const show = (more = '') => {
    modules.forEach((m, i) => { buttons[i].setAttribute('aria-pressed', on.has(m.name)); cells[i].classList.toggle('on', on.has(m.name)); });
    tally.textContent = `The core and ${on.size === 1 ? '1 module' : `${on.size} modules`}. ${more}`.trim();
    carry.href = `choose/#${[...on].join(',')}`;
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
  const show = (role) => rows.forEach((li, i) => { const yes = li.dataset.who.split(' ').includes(role); li.style.setProperty('--n', i); li.classList.toggle('no', !yes); li.lastElementChild.textContent = yes ? 'Opens' : 'Closed'; });
  document.querySelector('.roles').addEventListener('change', (e) => show(e.target.value));
  show(document.querySelector('.roles :checked').value);
}
