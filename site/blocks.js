// The two 3D scenes of the page: the hub that comes together as you scroll, and the one you build by picking modules.
import { add, both, camera, engine, spin, STILL, turn } from './engine.js';

const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
/* palette:start */
const TONE = { white: '#ffffff', blue: '#2843c4', deep: '#151ea2', lime: '#d9ec6e', core: '#d9ec6e', ink: '#1e2026', pale: '#bac3ec', slot: '#1e32b3', name: '#1e2026' };
/* palette:end */
const C = Object.fromEntries(Object.entries(TONE).map(([k, v]) => [k, hex(v)]));
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], TALL = .36;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const seed = (i) => { const s = Math.sin(i * 91.7 + 4.1) * 43758.5; return s - Math.floor(s); };

// What stands on each module. A part: x, y and z of its base, half width, half depth, half height, colour, then its round edge and its turn.
const box = (x, y, z, w, d, h, color, edge = .03, q = STILL) => ({ at: [x, y, z + h], half: [w, d, h], edge: [edge, edge], color: C[color], q });
const can = (x, y, z, r, h, color, q = STILL) => ({ at: [x, y, z + h], half: [r, r, h], edge: [r, Math.min(.03, h)], color: C[color], q });
const ball = (x, y, z, r, color) => ({ at: [x, y, z + r], half: [r, r, r], edge: [r, r], color: C[color], q: STILL });
const person = (x, y, color) => [can(x, y, 0, .13, .17, color), ball(x, y, .32, .115, color)];
const bars = [.16, .27, .21, .36, .48].map((h, i) => box(-.62 + i * .31, -.12, 0, .1, .12, h / 1.35, i === 4 ? 'lime' : 'blue'));
const chair = (x, color) => [box(x, -.05, .2, .17, .17, .04, color), box(x, -.2, .28, .17, .035, .2, color), can(x, -.05, 0, .035, .1, 'ink')];
const ON = {
  financials: () => bars,
  home: () => [box(-.1, -.12, 0, .32, .22, .17, 'white'), box(-.1, -.12, .17, .27, .27, .27, 'blue', .03, turn(Y, Math.PI / 4)), box(-.1, .11, 0, .07, .02, .11, 'lime'), can(.55, -.15, 0, .035, .1, 'ink'), ball(.55, -.15, .16, .17, 'lime')],
  crm: () => [-.58, 0, .58].flatMap((x, i) => [box(x, -.12, 0, .25, .3, .025, 'pale'), box(x, -.26, .05, .19, .1, .05, 'blue'), i < 2 && box(x, 0, .05, .19, .1, .05, i ? 'lime' : 'blue')]).filter(Boolean),
  services: () => [...chair(-.55, 'blue'), ...chair(0, 'blue'), ...chair(.55, 'lime')],
  hiring: () => [...person(-.5, -.1, 'blue'), ...person(0, -.1, 'lime'), ...person(.5, -.1, 'blue')],
  time: (t) => { const lean = turn(X, -1.0); const on = (x, y, z, w, d, h, c, a) => { const q = both(lean, turn(Z, a)); return { at: add([0, -.1, .36], spin(q, [x, y, z])), half: [w, d, h], edge: [.02, .02], color: C[c], q }; }; return [{ at: [0, -.1, .36], half: [.36, .36, .07], edge: [.36, .03], color: C.blue, q: lean }, { at: add([0, -.1, .36], spin(lean, [0, 0, .06])), half: [.29, .29, .03], edge: [.29, .02], color: C.white, q: lean }, on(0, -.09, .11, .022, .11, .015, 'ink', t * .12), on(0, -.12, .13, .016, .15, .012, 'blue', t * 1.4)]; },
  'month-end': () => [box(0, -.12, 0, .62, .32, .05, 'white'), box(0, -.36, .1, .62, .08, .05, 'blue'), ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => box(-.44 + (i % 5) * .22, -.17 + (i > 4) * .2, .1, .07, .07, i < 7 ? .04 : .02, i < 7 ? (i === 6 ? 'lime' : 'blue') : 'pale', .02))],
  workload: () => [can(0, -.12, 0, .4, .08, 'blue'), can(0, -.12, .16, .3, .08, 'pale'), can(0, -.12, .32, .21, .08, 'blue'), can(.03, -.1, .48, .13, .08, 'lime')],
  reviews: () => [box(-.45, -.12, 0, .2, .2, .08, 'pale'), box(0, -.12, 0, .2, .2, .17, 'blue'), box(.45, -.12, 0, .2, .2, .27, 'blue'), ball(.45, -.12, .54, .13, 'lime')],
  documents: () => [0, 1, 2, 3].map((i) => box(-.05 + i * .02, -.12, i * .06, .44, .3, .022, i % 2 ? 'pale' : 'white', .02, turn(Z, [-.2, .1, -.08, .06][i]))).concat([-.12, 0].map((y, i) => box(-.08 + i * .06, y - .06, .225, .26 - i * .06, .025, .012, 'blue', .01)), box(.24, .06, .225, .08, .04, .02, 'lime', .01)),
  files: () => [box(0, -.1, 0, .3, .17, .2, 'blue', .05), box(-.17, -.1, .38, .04, .04, .13, 'pale', .04), box(.17, -.1, .38, .04, .04, .13, 'pale', .04), box(0, -.1, .6, .21, .04, .04, 'pale', .04), can(0, .06, .16, .06, .03, 'lime', turn(X, Math.PI / 2))],
  portal: () => { const q = turn(X, -1.15), on = (x, y, w, d, c) => ({ at: add([0, -.12, .36], spin(q, [x, y, .045])), half: [w, d, .025], edge: [.015, .015], color: C[c], q }); return [{ at: [0, -.12, .36], half: [.58, .34, .03], edge: [.04, .03], color: C.white, q }, on(0, -.24, .5, .05, 'blue'), on(-.3, .06, .2, .16, 'pale'), on(.09, .1, .06, .12, 'blue'), on(.26, .04, .06, .18, 'blue'), on(.43, .12, .06, .1, 'lime')]; },
  guides: () => [box(-.27, -.12, .06, .28, .29, .04, 'white', .03, turn(Y, .22)), box(.27, -.12, .06, .28, .29, .04, 'white', .03, turn(Y, -.22)), box(0, -.12, 0, .06, .3, .03, 'blue'), box(.27, -.2, .16, .16, .03, .012, 'blue', .01, turn(Y, -.22)), box(.27, -.08, .16, .16, .03, .012, 'blue', .01, turn(Y, -.22)), box(-.2, -.3, .16, .05, .16, .015, 'lime', .01, turn(Y, .22))],
  pending: () => [0, 1, 2].flatMap((i) => [box(-.55, -.34 + i * .22, 0, .08, .08, .08, i < 2 ? 'lime' : 'pale', .02), box(.12, -.34 + i * .22, 0, [.5, .38, .46][i], .07, .05, i < 2 ? 'blue' : 'pale')]),
  ai: (t) => [ball(0, -.12, .12, .24, 'blue'), ...[0, 1, 2].map((i) => { const a = t * (.7 + i * .2) + i * 2.1; return ball(Math.cos(a) * .52, -.12 + Math.sin(a) * .34, .28 + Math.sin(a + i) * .12, .075, i ? 'pale' : 'lime'); })],
};

// The names, painted once each, along the front edge of its block.
const letters = () => document.fonts.load('600 40px Display').catch(() => {});
function names(scene, modules, places) {
  return scene.labels(Math.max(1, modules.length), (c, i) => {
    const deep = places[i].h, px = 512 / places[i].w, py = 256 / deep;
    c.save(); c.scale(px, py); c.fillStyle = TONE.name; c.textBaseline = 'alphabetic';
    let size = .27; c.font = `600 100px Display, system-ui, sans-serif`;
    const wide = c.measureText(modules[i].title).width / 100; size = Math.min(size, (places[i].w - .3) / wide);
    c.scale(size / 100, size / 100); c.fillText(modules[i].title, .15 * 100 / size, (deep - .16) * 100 / size); c.restore();
  });
}
// A module: its block and what stands on it, `grown` from 0 to 1.
function module(scene, b, at, half, q, i, t, { tag = 1, grown = 1, edge = .09 } = {}) {
  scene.put(at, half, [edge, Math.min(edge, .09)], q, C.white, 0, i, tag);
  if (grown < .02) return;
  for (const p of (ON[b.name] ?? (() => bars))(t)) scene.put(add(at, spin(q, [p.at[0] * grown, p.at[1] - (b.h > 1.2 ? .08 : 0), half[2] + p.at[2] * grown - .01])), p.half.map((v) => v * grown), p.edge.map((v) => v * grown), both(q, p.q), p.color, p.color === C.lime ? .25 : 0);
}
// Frames that take too long make the picture a little coarser, so the motion stays smooth on any phone or laptop.
function pace() { let sum = 0, n = 0, share = 1; return { get share() { return share; }, tick(ms) { if (ms > 200) return false; sum += ms; if (++n < 45) return false; const slow = sum / n > 25 && share > .5; sum = n = 0; if (slow) share *= .8; return slow; } }; }
const swell = (waves, x, y) => { let up = 0; for (const w of waves) { const r = Math.hypot(x - w.x, y - w.y) - w.age * 6.5; up += .5 * w.on * Math.exp(-r * r * 1.4); } return up; };
const aging = (waves, dt) => { for (const w of waves) { w.age += dt; w.on = Math.exp(-w.age * 1.5); } while (waves.length && waves[0].age > 3) waves.shift(); };

/* The hub of the first screens. Scrolling brings the modules in, they lock, the camera climbs until it looks
   straight down, and what it sees is the logo. */
export function hub(stage, modules, places, ARMS) {
  const canvas = stage.querySelector('canvas'), scene = engine(canvas);
  if (!scene) return false;
  const blocks = places.map((p, i) => {
    const cx = p.x + p.w / 2 - 3, cy = p.y + p.h / 2 - 3, d = Math.hypot(cx, cy) || 1, a = seed(i + 21) * 6.28;
    return { ...p, i, name: modules[i].name, cx, cy, ox: (cx / d) * (.9 + seed(i) * 1.3) + cx * .5, oy: (cy / d) * (.9 + seed(i + 40) * 1.3) + cy * .5, oz: .8 + seed(i + 80) * 1.3, turn: seed(i + 9) * 6.28, axis: [Math.cos(a), Math.sin(a), 0], lean: .1 + seed(i + 33) * .2, late: seed(i + 60) * .24, lift: 0 };
  });
  // Floating, no block hides another or reaches the text. `a` runs across the screen and `b` into it, with the core at 0, 0.
  const spread = (left, right, deep) => {
    const cs = Math.cos(.76), sn = Math.sin(.76), at = blocks.map((b) => { const x = b.cx + b.ox, y = b.cy + b.oy; return [x * cs - y * sn, x * sn + y * cs]; });
    for (let n = 0; n < 160; n++) {
      at.forEach((p, i) => { for (const q of [...at.slice(i + 1), [0, 0]]) { const a = p[0] - q[0], b = (p[1] - q[1]) * .82, d = Math.hypot(a, b) || .01, need = 2.75 - d; if (need > 0) { const k = need / d * .3; p[0] += a * k; p[1] += b * k; if (at.includes(q)) { q[0] -= a * k; q[1] -= b * k; } } } });
      for (const p of at) { p[0] = clamp(p[0], left, right); p[1] = clamp(p[1], -deep, deep * .72); }
    }
    blocks.forEach((b, i) => { b.ox = at[i][0] * cs + at[i][1] * sn - b.cx; b.oy = -at[i][0] * sn + at[i][1] * cs - b.cy; });
  };
  const waves = [], speed = pace();
  let W = 0, H = 0, narrow = false, seen = true, raf = 0, last = 0, t = 0, open = scrollY > 80 ? 1 : 0, acts = [], cam = null, ready = false, locked = null;
  let mx = 0, my = 0, tx = 0, ty = 0, px = null, py = 0, hand = null, handOn = 0;
  const size = () => {
    const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; const was = narrow; narrow = W < 900; if (!acts.length || was !== narrow) spread(narrow ? -4.4 : -3.7, narrow ? 4.4 : 4.7, narrow ? 7.4 : 6.9);
    scene.size(W, H, Math.min(devicePixelRatio || 1, narrow ? 2 : 1.75) * speed.share);
    // Where each text rests on the screen: in the middle, or low on a phone.
    acts = [...stage.querySelectorAll('.act')].map((a, i) => (i ? (narrow ? a.offsetTop + a.offsetHeight - innerHeight : a.offsetTop + a.offsetHeight / 2 - innerHeight / 2) : 0));
  };
  // 0 at the first text, 1 at the second, 2 at the third, 3 at the last.
  const where = () => { for (let i = 1; i < acts.length; i++) if (scrollY < acts[i]) return i - 1 + clamp((scrollY - acts[i - 1]) / (acts[i] - acts[i - 1])); return acts.length - 1; };

  function draw(dt) {
    const calm = still.matches, p = calm ? 1.98 : where();
    if (!calm) { t += dt; open += (1 - open) * (1 - Math.exp(-dt * 2.6)); }
    aging(waves, dt);
    const k = 1 - Math.exp(-dt * 5); mx += (tx - mx) * k; my += (ty - my) * k;
    const climb = ease(2.08, 2.85, p), focus = ease(.25, .9, p) * (1 - ease(1.0, 1.4, p)), flat = ease(2.45, 2.85, p);
    const yaw = mix(.7 + mx * .26 + Math.sin(t * .22) * .05 + ease(0, 2, p) * .1, 0, climb), tilt = mix(mix(.6, .54, focus) + my * .13, Math.PI / 2 - .0001, climb);
    const u = (narrow ? Math.min(W / 11.5, H / 17) : Math.min(W / 19, H / 10.6)) * mix(1, 1.1, climb) * mix(1, narrow ? 1.18 : 1.07, ease(1.2, 1.9, p) * (narrow ? 1 : 1 - climb)) * (1 + focus * .03);
    // Climbing, the lens closes while the camera moves away: the depth folds flat, as in the logo.
    cam = camera({ W, H, X: narrow ? W / 2 : W * (mix(.735, .72, climb) + focus * .03), Y: H * (narrow ? mix(.77, .37, calm ? 0 : ease(0, .8, p)) : mix(.61, .5, climb)), u, yaw, tilt, lens: mix(.56, .05, climb), to: [0, 0, mix(.5, 0, climb)] });
    if (px !== null) { const to = cam.touch(px, py, 1); if (to) hand = hand ? hand.map((v, i) => mix(v, [to[0], to[1], 2.1][i], 1 - Math.exp(-dt * 9))) : [to[0], to[1], 2.1]; }
    handOn += ((px !== null && !calm ? 1 : 0) - handOn) * k;
    // The moment the last one lands sends a wave through the floor, once each time.
    const shut = p > 1.84 && p < 2.4; if (locked === false && shut && !calm) waves.push({ x: 0, y: 0, age: 0, on: 1 }); locked = shut;

    scene.clear();
    const beat = calm ? 0 : Math.sin(t * 1.6) * .5 + .5, coreUp = focus * .75 + swell(waves, 0, 0) * .3 * (1 - climb);
    const rim = mix(.06, .25, climb); scene.put([0, 0, TALL + coreUp], [1 - rim, 1 - rim, TALL], [mix(.12, .17, climb), .1], STILL, C.core, mix(.3 + beat * .12, 1, flat));
    for (const b of blocks) {
      const away = calm ? 0 : open * (1 - ease(1.02 + b.late, 1.55 + b.late, p)), high = calm ? 0 : open * (1 - ease(1.32 + b.late, 1.62 + b.late, p)), wide = away * (1 + focus * .1);
      const x = b.cx + b.ox * wide, y = b.cy + b.oy * wide;
      const gone = p - 1.62 - b.late, bounce = gone > 0 && !calm ? .16 * Math.exp(-gone * 9) * Math.abs(Math.sin(gone * 16)) : 0;
      const d = hand ? Math.hypot(x - hand[0], y - hand[1]) : 99; b.lift += (Math.exp(-d * d * .32) * handOn * (1 - climb) * .75 - b.lift) * k;
      const z = TALL + b.oz * high + high * (1 - away) * .5 + Math.sin(t * .9 + b.turn) * .14 * away + bounce + b.lift + swell(waves, x, y) * (1 - climb);
      const q = away > .001 ? both(turn(b.axis, (b.lean + Math.sin(t * .5 + b.turn) * .09) * away), turn(Z, Math.sin(t * .3 + b.turn * 2) * .16 * away)) : STILL;
      // In the logo, the gaps inside an arm close and the ones between arms open.
      const [ax, ay, aw, ah] = ARMS[b.a], near = (m, n) => Math.abs(m - n) < .01, gap = (on) => mix(.05, on ? .25 : 0, climb);
      const l = gap(near(b.x, ax) && ax > 0), r = gap(near(b.x + b.w, ax + aw) && ax + aw < 6), o = gap(near(b.y, ay) && ay > 0), e = gap(near(b.y + b.h, ay + ah) && ay + ah < 6);
      module(scene, b, [x + (l - r) / 2, y + (o - e) / 2, z], [(b.w - l - r) / 2, (b.h - o - e) / 2, TALL], q, b.i, t, { tag: 1 - ease(2.1, 2.4, p), grown: 1 - ease(2.02, 2.4, p) });
    }
    // The four arms in one piece each, rising just enough to cover the seams.
    if (climb > .7) for (const [x, y, w, h] of ARMS) { const l = x > 0 && w === 4 ? .25 : 0, r = x === 0 && w === 4 ? .25 : 0, o = y > 0 && h === 4 ? .25 : 0, e = y === 0 && h === 4 ? .25 : 0, tx0 = w === 4 ? 0 : x ? .25 : 0, tx1 = w === 4 ? 0 : x ? 0 : .25, ty0 = h === 4 ? 0 : y ? .25 : 0, ty1 = h === 4 ? 0 : y ? 0 : .25, a = l + tx0, b = r + tx1, c = o + ty0, d = e + ty1; scene.put([x + w / 2 - 3 + (a - b) / 2, y + h / 2 - 3 + (c - d) / 2, TALL + ease(.7, .95, climb) * .06 - .03], [(w - a - b) / 2, (h - c - d) / 2, TALL], [.25, .05], STILL, C.white, flat); }
    // What the business already has, coming in along the floor.
    const come = ease(1.55, 1.9, p) * (1 - ease(2.05, 2.3, p)) * (calm ? 0 : 1);
    if (come > .01) for (let i = 0; i < 22; i++) { const lane = [-2, 0, 2][i % 3], far = 10.5 - ((t * (1.5 + seed(i) * .9) + seed(i + 5) * 7.4) % 7.4), s = come * .085 * ease(3.1, 3.7, far) * (1 - ease(9.2, 10.5, far)), a = turn(Z, (i % 4) * Math.PI / 2); if (s > .004) scene.put(spin(a, [far, lane, s]), [s * 1.7, s, s], [s * .4, s * .4], a, i % 4 === 1 ? C.lime : C.white, .5); }
    scene.draw(cam, { flat, glow: (.75 + beat * .35 + focus * .7) * (1 - flat), core: [0, 0, TALL * 2 + .5 + coreUp], hand, handOn: handOn * (1 - climb), waves, reach: mix(10.5, 5.5, calm ? 1 : ease(1.3, 1.9, p)) });
  }
  const loop = (now) => { const ms = last ? now - last : 16; last = now; draw(Math.min(ms, 50) / 1000); if (speed.tick(ms)) size(); raf = seen && !still.matches ? requestAnimationFrame(loop) : 0; if (!raf) last = 0; if (!ready) { ready = true; stage.classList.add('on'); } };
  let warm = false; const wake = () => { if (warm && !raf) raf = requestAnimationFrame(loop); };
  size();
  Promise.all([scene.ready, letters().then(() => names(scene, modules, places))]).then(() => { warm = true; wake(); }, (e) => { console.warn(e); stage.classList.add('plain'); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(canvas);
  new ResizeObserver(() => { size(); wake(); }).observe(canvas);
  still.addEventListener('change', wake);
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); raf = 1; stage.classList.remove('on'); });
  if (fine) {
    addEventListener('pointermove', (e) => { tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1; const r = canvas.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { tx = ty = 0; px = null; });
  }
  // A press on the floor sends a wave through the blocks.
  canvas.addEventListener('click', (e) => { if (still.matches || !cam) return; const r = canvas.getBoundingClientRect(), to = cam.touch(e.clientX - r.left, e.clientY - r.top, .5); if (to) waves.push({ x: to[0], y: to[1], age: 0, on: 1 }); });
  return true;
}

/* Build yours, in 3D: a picked module drops into its place. Drag it to turn it around. */
export function builder(canvas, modules, places) {
  const scene = engine(canvas);
  if (!scene) return null;
  const blocks = places.map((p, i) => ({ ...p, i, name: modules[i].name, cx: p.x + p.w / 2 - 3, cy: p.y + p.h / 2 - 3, on: false, v: 0, s: 0 })), waves = [], speed = pace();
  let W = 0, H = 0, raf = 0, last = 0, t = 0, seen = false, by = 0, to = 0, held = null;
  const size = () => { const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; scene.size(W, H, Math.min(devicePixelRatio || 1, 2) * speed.share); };
  function draw(dt) {
    const calm = still.matches; if (!calm) t += dt; aging(waves, dt); by += (to - by) * (1 - Math.exp(-dt * 8));
    const cam = camera({ W, H, X: W / 2, Y: H * .54, u: Math.min(W / 9.4, H / 7.2), yaw: .7 + by + (calm ? 0 : Math.sin(t * .3) * .16), tilt: .68, lens: .5, to: [0, 0, .35] });
    scene.clear(); scene.put([0, 0, TALL + swell(waves, 0, 0) * .3], [.94, .94, TALL], [.12, .1], STILL, C.core, .34);
    let moving = Math.abs(to - by) > .002;
    for (const b of blocks) {
      scene.put([b.cx, b.cy, .02], [b.w / 2 - .08, b.h / 2 - .08, .02], [.08, .02], STILL, C.slot, .8);
      const goal = b.on ? 1 : 0, was = b.v;
      if (calm) b.v = goal; else { b.s += ((goal - b.v) * 90 - b.s * 13) * dt; b.v += b.s * dt; }
      if (b.on && was < .96 && b.v >= .96 && !b.landed && !calm) { b.landed = true; waves.push({ x: b.cx, y: b.cy, age: 0, on: 1 }); }
      moving ||= Math.abs(goal - b.v) > .002;
      const v = clamp(b.v), s = clamp(b.v * 2.2); if (s < .02) continue;
      module(scene, b, [b.cx, b.cy, TALL * s + (1 - v) * 3.2 + Math.max(0, b.v - 1) * 1.2 + swell(waves, b.cx, b.cy) * .5], [(b.w / 2 - .05) * s, (b.h / 2 - .05) * s, TALL * s], turn(Z, (1 - v) * 1.4), b.i, t, { grown: s });
    }
    scene.draw(cam, { glow: .8, core: [0, 0, 1.2], waves, reach: 6.5, grid: .7 });
    return moving || waves.length > 0;
  }
  const loop = (now) => { const ms = last ? now - last : 16; last = now; const more = draw(Math.min(ms, 40) / 1000); if (speed.tick(ms)) size(); raf = seen && (!still.matches || more) ? requestAnimationFrame(loop) : 0; if (!raf) last = 0; };
  let warm = false; const wake = () => { if (warm && !raf) raf = requestAnimationFrame(loop); };
  size(); Promise.all([scene.ready, letters().then(() => names(scene, modules, places))]).then(() => { warm = true; wake(); }, console.warn);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(canvas);
  new ResizeObserver(() => { size(); wake(); }).observe(canvas);
  canvas.addEventListener('pointerdown', (e) => { held = { x: e.clientX, to }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (held) { to = held.to - (e.clientX - held.x) * .011; wake(); } });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { held = null; });
  return (picked) => { for (const b of blocks) { const on = picked.has(b.name); if (on !== b.on) { b.on = on; b.landed = false; } } wake(); };
}
