// The two 3D scenes of the page: the hub that comes together as you scroll, and the one you build by picking modules.
import { add, both, camera, engine, LOOKS, spin, STILL, STRIP, turn } from './engine.js';

/* The two choices of the scenes: the finish (see LOOKS in engine.js) and how the hub turns into the logo (see ENDS below).
   To try another without changing this file, add it to the address: ?look=clay or ?end=open. */
const FINISH = 'duo', ENDING = 'rise';

const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
/* palette:start */
const TONE = { white: '#ffffff', blue: '#2843c4', deep: '#151ea2', lime: '#d9ec6e', core: '#d9ec6e', ink: '#1e2026', pale: '#bac3ec', slot: '#3550cd', name: '#1e2026' };
/* palette:end */
const asked = new URLSearchParams(location.search);
const LOOK = { name: TONE.name, ...(LOOKS[asked.get('look')] ?? LOOKS[FINISH]) };
const C = Object.fromEntries(Object.entries({ ...TONE, body: LOOK.body ?? TONE.white }).map(([k, v]) => [k, hex(v)]));
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], TALL = .36, BIG = 1.2;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const seed = (i) => { const s = Math.sin(i * 91.7 + 4.1) * 43758.5; return s - Math.floor(s); };

/* What stands on each module. A part: x, y and z of its base, half width, half depth, half height, colour, then its round edge,
   its turn and how narrow its top is. All of a set: nothing higher than about .5, the tall parts near the front, so that
   nothing hides the name of the block behind, one part in the accent colour, and no part thinner than .02. */
const box = (x, y, z, w, d, h, color, edge = .025, q = STILL, narrow = null) => ({ at: [x, y, z + h], half: [w, d, h], edge: [Math.min(edge, w, d), Math.min(edge, h)], color: C[color], q, narrow });
const can = (x, y, z, r, h, color, narrow = 1) => ({ at: [x, y, z + h], half: [r, r, h], edge: [r, Math.min(.02, h)], color: C[color], q: STILL, narrow: [narrow, narrow] });
const disc = (at, r, h, color, q = STILL) => ({ at, half: [r, r, h], edge: [r, Math.min(.015, h)], color: C[color], q });
const ball = (x, y, z, r, color) => ({ at: [x, y, z + r], half: [r, r, r], edge: [r, r], color: C[color], q: STILL });
// A pill from one point to another, and a row of them along a curve: a ring, a handle, a dial.
const aim = (d) => { const flat = Math.hypot(d[0], d[1]); return flat < 1e-5 ? (d[2] < 0 ? turn(X, Math.PI) : STILL) : turn([-d[1] / flat, d[0] / flat, 0], Math.acos(d[2] / Math.hypot(...d))); };
const pill = (a, b, r, color) => { const d = add(b, a, -1); return { at: add(a, d, .5), half: [r, r, Math.hypot(...d) / 2 + r], edge: [r, r], color: C[color], q: aim(d) }; };
const arc = (c, R, r, from, to, n, color, q = STILL) => Array.from({ length: n }, (_, i) => { const at = (a) => add(c, spin(q, [R * Math.cos(a), 0, R * Math.sin(a)])); return pill(at(mix(from, to, i / n)), at(mix(from, to, (i + 1) / n)), r, typeof color === 'string' ? color : color(i)); });
// Parts drawn on a plate that leans: `o` is its middle and `q` its turn.
const lean = (o, q, parts) => parts.map((p) => ({ ...p, at: add(o, spin(q, p.at)), q: both(q, p.q) }));
const chair = (x, color) => [can(x, 0, 0, .12, .014, 'deep'), can(x, 0, .02, .03, .065, 'deep'), box(x, 0, .15, .15, .13, .035, color, .04), box(x, -.1, .2, .15, .035, .1, color, .035)];
const person = (x, y, z, color) => [can(x, y, z, .12, .025, color), can(x, y, z + .04, .1, .115, color, .5), ball(x, y, z + .25, .095, color)];
// What stands up is thin, stands near the front and faces the usual camera a little.
const FACE = -.3, front = (parts, y = .1, a = FACE) => lean([0, y, 0], turn(Z, a), parts);
const star = (c, s, color, a) => [{ at: c, half: [.1 * s, .1 * s, .1 * s], edge: [.1 * s, .1 * s], color: C[color], q: STILL }, ...[0, 1, 2, 3].map((i) => { const q = both(turn(Z, a - .8), turn(Y, i * Math.PI / 2)), long = (i % 2 ? .21 : .27) * s; return { at: add(c, spin(q, [0, 0, long / 2])), half: [.085 * s, .065 * s, long / 2], edge: [.012, .012], color: C[color], q, narrow: [.04, .04] }; })];
const ON = {
  financials: () => front([box(0, 0, 0, .72, .17, .02, 'pale', .03), ...[.14, .27, .2, .45].map((h, i) => box(-.51 + i * .34, 0, .03, .11, .11, h / 2, i === 3 ? 'lime' : 'blue', .03))], .1, 0),
  home: () => [box(-.3, .04, 0, .27, .17, .12, 'white', .03), box(-.3, .04, .23, .32, .215, .1, 'blue', .03, STILL, [1, .05]), box(-.3, .21, 0, .06, .016, .08, 'lime', .014),
    can(.42, .08, 0, .19, .014, 'pale'), can(.42, .08, .025, .11, .012, 'white'), can(.42, .08, .04, .028, .2, 'ink'), { at: [.56, .08, .355], half: [.08, .016, .11], edge: [.012, .012], color: C.lime, q: turn(Y, Math.PI / 2), narrow: [.04, 1] }],
  crm: () => [box(0, 0, 0, .76, .22, .02, 'pale', .03), ...[-.5, 0, .5].flatMap((x, i) => [box(x, -.095, .03, .2, .075, .04, i === 2 ? 'white' : 'blue'), i < 2 && box(x, .095, .03, .2, .075, .04, i ? 'lime' : 'white')]).filter(Boolean)],
  services: () => front([...chair(-.52, 'blue'), ...chair(0, 'blue'), ...chair(.52, 'lime')], .09, 0),
  hiring: () => [...person(-.48, .08, 0, 'blue'), ...person(.48, .08, 0, 'blue'), can(0, .1, 0, .19, .014, 'white'), ...person(0, .1, .026, 'lime')],
  time: (t) => {
    const hand = (a, long, wide, color) => ({ ...box(Math.sin(a) * long, -Math.cos(a) * long, .068, wide, long, .012, color, .012), q: turn(Z, a) });
    return front([box(0, 0, 0, .2, .12, .025, 'deep', .03), pill([0, -.08, .03], [0, -.04, .2], .035, 'deep'), ...lean([0, .02, .23], turn(X, -1.1), [disc([0, 0, 0], .21, .055, 'blue'), disc([0, 0, .05], .165, .018, 'white'), disc([0, -.235, 0], .05, .04, 'lime', turn(X, Math.PI / 2)), hand(.9 + t * .1, .05, .02, 'ink'), hand(t * 1.2, .068, .016, 'blue'), disc([0, 0, .075], .028, .014, 'ink')])]);
  },
  'month-end': () => [box(0, 0, 0, .62, .22, .04, 'white', .035), box(0, -.16, .08, .62, .06, .025, 'blue'), can(-.32, -.16, .11, .032, .025, 'pale'), can(.32, -.16, .11, .032, .025, 'pale'),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => box(-.435 + (i % 4) * .29, -.03 + (i > 3) * .145, .08, .105, .05, i < 5 ? .03 : .014, i === 4 ? 'lime' : i < 4 ? 'blue' : 'pale', .02))],
  workload: () => { const q = turn(X, .25), c = [0, 0, .1]; return front([box(0, 0, 0, .46, .1, .05, 'deep', .03), ...arc(c, .34, .045, Math.PI, 0, 9, (i) => (i < 6 ? 'blue' : 'pale'), q), ...lean(c, q, [disc([0, -.03, 0], .3, .02, 'white', turn(X, Math.PI / 2)), pill([0, .03, 0], [.12, .03, .2], .032, 'lime'), disc([0, .03, 0], .07, .03, 'ink', turn(X, Math.PI / 2))])], .1, -.2); },
  reviews: () => front([box(0, .07, 0, .3, .06, .04, 'deep', .03), ...lean([0, 0, .25], turn(X, -1.15), [box(0, 0, -.05, .38, .21, .05, 'blue', .12), { at: [-.18, .24, -.01], half: [.085, .04, .09], edge: [.02, .02], color: C.blue, q: turn(X, -Math.PI / 2), narrow: [.1, .7] }, ...[-.18, 0, .18].map((x, i) => disc([x, 0, .06], .055, .02, i === 2 ? 'lime' : 'white'))])], .1, -.12),
  documents: () => [...[0, 1, 2].map((i) => box(-.04 + i * .03, -.02, i * .045, .4, .18, .018, i === 2 ? 'white' : 'pale', .025, turn(Z, [-.16, .1, -.03][i]))),
    ...lean([.02, -.02, .126], turn(Z, -.03), [box(-.1, -.1, 0, .22, .026, .012, 'blue', .012), box(-.16, -.025, 0, .16, .026, .012, 'blue', .012), box(-.12, .05, 0, .2, .026, .012, 'pale', .012), can(.24, .06, 0, .07, .016, 'lime')])],
  files: () => front([box(0, 0, 0, .25, .12, .15, 'blue', .05), ...arc([0, 0, .32], .14, .042, Math.PI, 0, 7, 'pale'), pill([-.14, 0, .24], [-.14, 0, .32], .042, 'pale'), pill([.14, 0, .24], [.14, 0, .32], .042, 'pale'), disc([0, .125, .18], .05, .016, 'lime', turn(X, Math.PI / 2)), box(0, .125, .07, .018, .014, .045, 'lime', .014)]),
  portal: () => front([box(0, -.02, 0, .26, .12, .018, 'pale', .03), pill([0, -.08, .02], [0, -.05, .2], .035, 'pale'), ...lean([0, .02, .25], turn(X, -1.1), [box(0, 0, -.028, .43, .225, .028, 'white', .04), box(0, -.155, .028, .37, .03, .012, 'blue', .012), box(-.21, .04, .028, .16, .11, .012, 'pale', .02),
    ...[.06, .09, .125].map((h, i) => box(.07 + i * .125, .15 - h, .028, .045, h, .014, i === 2 ? 'lime' : 'blue', .015))])], .1, -.12),
  guides: () => [box(0, 0, 0, .6, .22, .016, 'blue', .03), box(-.285, 0, .03, .27, .195, .04, 'white', .025, turn(Y, .16)), box(.285, 0, .03, .27, .195, .04, 'white', .025, turn(Y, -.16)), box(0, 0, .02, .035, .205, .03, 'blue', .02),
    ...lean([.285, 0, .112], turn(Y, -.16), [box(-.02, -.09, 0, .16, .026, .01, 'pale', .01), box(-.05, -.015, 0, .13, .026, .01, 'pale', .01), box(-.02, .06, 0, .16, .026, .01, 'pale', .01)]), ...lean([-.285, 0, .112], turn(Y, .16), [box(.08, .07, 0, .045, .14, .012, 'lime', .012)])],
  pending: () => front([box(0, .06, 0, .24, .06, .04, 'deep', .03), ...lean([0, 0, .24], turn(X, -1.1), [box(0, 0, -.05, .25, .25, .05, 'blue', .08), pill([-.13, 0, .04], [-.04, .1, .04], .04, 'lime'), pill([-.04, .1, .04], [.14, -.1, .04], .04, 'lime')])], .1, -.2),
  ai: (t) => [can(-.1, .1, 0, .13, .014, 'pale'), ...star([-.1, .1, .3], 1, 'lime', Math.sin(t * .7) * .5), ...star([.33, .12, .16], .5, 'blue', Math.sin(t * .7 + 2) * .6), ball(.3, .06, .36, .035, 'white')],
};

// The names: one size of letters for all, along the front edge of each block.
const letters = () => document.fonts.load('600 40px Display').catch(() => {});
function names(scene, modules, places) {
  const pen = document.createElement('canvas').getContext('2d'); pen.font = '600 100px Display, system-ui, sans-serif';
  const size = Math.min(.2, ...modules.map((m, i) => (places[i].w - .26) / (pen.measureText(m.title).width / 100)));
  return scene.labels(Math.max(1, modules.length), (c, i) => {
    c.save(); c.scale(1024 / places[i].w / 100, 128 / STRIP / 100); c.fillStyle = '#fff'; c.font = `600 ${size * 100}px Display, system-ui, sans-serif`;
    c.fillText(modules[i].title, 13, (STRIP - .085) * 100); c.restore();
  });
}
// A module: its block and what stands on it, `grown` from 0 to 1.
function module(scene, b, at, half, q, i, t, { tag = 1, grown = 1, edge = .1, kind = 0 } = {}) {
  const round = edge * (LOOK.round ?? 1);
  const aloft = at[2] - half[2];
  scene.put(at, half, [Math.min(round, half[0], half[1]), Math.min(round * .5, half[2])], q, C.body, 0, i, tag, null, kind, aloft);
  if (grown < .14) return; // smaller than this it is a speck, not a thing
  // What stands on it keeps behind the name, in the middle of the room that is left.
  const s = grown * BIG, back = .03 - STRIP / 2;
  for (const p of (ON[b.name] ?? ON.financials)(t)) scene.put(add(at, spin(q, [p.at[0] * s, back + p.at[1] * s, half[2] + p.at[2] * s - .008])), p.half.map((v) => v * s), p.edge.map((v) => v * s * (LOOK.round ?? 1)), both(q, p.q), p.color, p.color === C.lime ? .16 : 0, 0, 0, p.narrow, 1, aloft);
}
// The core: the heart of every hub, with its four pages on top.
function heart(scene, at, half, edge, own, pages = 1) {
  scene.put(at, half, edge, STILL, C.core, own, 0, 0, null, 2);
  if (pages > .02) for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) scene.put(add(at, [x * half[0] * .46, y * half[1] * .46, half[2] + .03 * pages - .012]), [half[0] * .36, half[1] * .36, .03 * pages], [.07, .03 * pages], STILL, C.core, own, 0, 0, null, 2);
}
/** For the pictures of the whole set, and to try another version of what stands on a module. */
export const set = { ON, C, box, can, disc, ball, pill, arc, lean, star, module, names, heart };
// Frames that take too long take fewer samples for the soft shadows, then make the picture a little coarser, step by step and never
// under half its size, so the motion stays smooth on any phone or laptop.
function pace() { let sum = 0, n = 0, share = 1, rich = 1; return { get share() { return share; }, get fine() { return rich; }, tick(ms) { if (ms > 200) return false; sum += ms; if (++n < 45) return false; const slow = sum / n > 25 && share > .5; sum = n = 0; if (slow && rich) { rich = 0; return false; } if (slow) share = Math.max(.5, share * .8); return slow; } }; }
const swell = (waves, x, y) => { let up = 0; for (const w of waves) { const r = Math.hypot(x - w.x, y - w.y) - w.age * 6.5; up += .5 * w.on * Math.exp(-r * r * 1.4); } return up; };
const aging = (waves, dt) => { for (const w of waves) { w.age += dt; w.on = Math.exp(-w.age * 1.5); } while (waves.length && waves[0].age > 3) waves.shift(); };

/* How the hub turns into the logo: a block that is 5 wide, with one corner open down to 2 and the core standing in it, 4 high.
   So the blocks at the back grow into two walls and the ones in front stay the floor. Each way gives, for `k` from 0 to 1,
   how high a block of the walls is, one of the floor, the core, and how far above their place the two loose walls are
   (null: there are none, the blocks themselves grow). `late`, 0 to 1, is how far the block is from the corner at the back. */
const SLAB = TALL * 2, drop = (k) => { const t = clamp(k); return t < 1 ? 9 * (1 - t * t) : 0; };
const ENDS = {
  // The blocks at the back grow, one after another, from the far corner outwards.
  rise: (k, late) => ({ wall: mix(SLAB, 5, ease(.1 + late * .34, .56 + late * .34, k)), floor: mix(SLAB, 2, ease(.1, .5, k)), core: mix(SLAB, 4, ease(.4, .85, k)), loose: null }),
  // All of it grows into one solid block, then the corner in front sinks and leaves the core standing.
  open: (k, late) => { const up = ease(.05, .45, k), down = ease(.5 + late * .12, .86 + late * .12, k); return { wall: mix(SLAB, 5, up), floor: mix(mix(SLAB, 5, up), 2, down), core: mix(mix(SLAB, 5, up), 4, ease(.6, .95, k)), loose: null }; },
  // The floor thickens, and two walls fall from above, one after the other.
  drop: (k) => ({ wall: mix(SLAB, 2, ease(.1, .45, k)), floor: mix(SLAB, 2, ease(.1, .45, k)), core: mix(SLAB, 4, ease(.3, .7, k)), loose: [[drop((k - .4) / .3)], [drop((k - .58) / .3)]] }),
  // The walls are laid in three layers, like floors of a building.
  stack: (k) => ({ wall: mix(SLAB, 2, ease(.1, .4, k)), floor: mix(SLAB, 2, ease(.1, .4, k)), core: mix(SLAB, 4, ease(.3, .7, k)), loose: [0, 1].map((w) => [0, 1, 2].map((j) => drop((k - .34 - j * .16 - w * .06) / .22))) }),
  // The walls climb like stairs, from one end of the corner round to the other.
  steps: (k, late, along) => ({ wall: mix(SLAB, 5, ease(.1 + along * .5, .4 + along * .5, k)), floor: mix(SLAB, 2, ease(.1, .5, k)), core: mix(SLAB, 4, ease(.5, .9, k)), loose: null }),
  // The core goes first and too far, then all the walls jump up together and settle.
  spring: (k) => { const up = ease(.42, .8, k), over = Math.sin(up * Math.PI) * .7, c = ease(.05, .4, k); return { wall: mix(SLAB, 5, up) + over, floor: mix(SLAB, 2, ease(.3, .6, k)), core: mix(SLAB, 4, c) + Math.sin(c * Math.PI) * 1.2, loose: null }; },
};
const END = asked.get('end') ?? ENDING, ISO = Math.asin(1 / Math.sqrt(3));

/* The hub of the first screens. Scrolling brings the modules in, they lock, and the hub grows into the logo: the camera
   moves to where the logo is drawn from and the light goes flat, so the last picture is the logo itself. */
export function hub(stage, modules, places, ARMS) {
  const canvas = stage.querySelector('canvas'), scene = engine(canvas, LOOK);
  if (!scene) return false;
  const blocks = places.map((p, i) => {
    const cx = p.x + p.w / 2 - 3, cy = p.y + p.h / 2 - 3, d = Math.hypot(cx, cy) || 1, a = seed(i + 21) * 6.28;
    return { ...p, i, name: modules[i].name, cx, cy, ox: 0, oy: 0, ox0: (cx / d) * (.9 + seed(i) * 1.3) + cx * .5, oy0: (cy / d) * (.9 + seed(i + 40) * 1.3) + cy * .5, oz: .8 + seed(i + 80) * 1.3, turn: seed(i + 9) * 6.28, axis: [Math.cos(a), Math.sin(a), 0], lean: .1 + seed(i + 33) * .2, late: seed(i + 60) * .24, lift: 0 };
  });
  // Floating, no block hides another or reaches the text. `a` runs across the screen and `b` down it, as the first camera
  // sees them, so a block that floats higher counts as further up. The core is at 0, 0.
  const spread = (left, right, top, low) => {
    const cs = Math.cos(.76), sn = Math.sin(.76), S = .565, R = .825, at = blocks.map((b) => { const x = b.cx + b.ox0, y = b.cy + b.oy0; return [x * cs - y * sn, (x * sn + y * cs) * S - b.oz * R]; });
    for (let n = 0; n < 240; n++) {
      at.forEach((p, i) => { for (const q of [...at.slice(i + 1), [0, -.3]]) { const a = p[0] - q[0], b = (p[1] - q[1]) * 1.4, d = Math.hypot(a, b) || .01, need = 2.62 - d; if (need > 0) { const k = need / d * .3; p[0] += a * k; p[1] += b * k / 1.4; if (at.includes(q)) { q[0] -= a * k; q[1] -= b * k / 1.4; } } } });
      for (const p of at) { p[1] = clamp(p[1], top, low); p[0] = clamp(p[0], left, right - Math.max(p[1], 0) * .4); }
    }
    blocks.forEach((b, i) => { const v = (at[i][1] + b.oz * R) / S; b.ox = at[i][0] * cs + v * sn - b.cx; b.oy = -at[i][0] * sn + v * cs - b.cy; });
  };
  const waves = [], speed = pace(), old = END === 'pinwheel', end = ENDS[END] ?? ENDS.rise;
  let W = 0, H = 0, narrow = false, seen = true, raf = 0, last = 0, t = 0, open = scrollY > 80 ? 1 : 0, acts = [], cam = null, ready = false, locked = null;
  let mx = 0, my = 0, tx = 0, ty = 0, px = null, py = 0, hand = null, handOn = 0;
  const size = () => {
    const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; narrow = W < 900;
    // The room the floating blocks have: beside the first text, or under it on a phone, and inside the screen.
    const u = narrow ? Math.min(W / 11.5, H / 17) : Math.min(W / 19, H / 11.7), x = narrow ? W / 2 : W * .735, y = H * (narrow ? .77 : .61), text = stage.querySelector('.hero > div');
    spread(narrow ? 1.7 - x / u : Math.max(-5.2, Math.min(-3.5, (text.offsetLeft + text.offsetWidth - x) / u + 2.4)), (W - x) / u - (narrow ? 1.9 : 2.25), narrow ? 1.7 - (y - text.offsetTop - text.offsetHeight) / u : 1.4 - y / u, (H - y) / u - (narrow ? 2.4 : 2.75));
    scene.size(W, H, Math.min(devicePixelRatio || 1, narrow ? 2 : 1.75) * speed.share);
    // Where each text rests on the screen: in the middle, or low on a phone.
    acts = [...stage.querySelectorAll('.act')].map((a, i) => (i ? (narrow ? a.offsetTop + a.offsetHeight - innerHeight : a.offsetTop + a.offsetHeight / 2 - innerHeight / 2) : 0));
  };
  // 0 at the first text, 1 at the second, 2 at the third, 3 at the last.
  const where = () => { for (let i = 1; i < acts.length; i++) if (scrollY < acts[i]) return i - 1 + clamp((scrollY - acts[i - 1]) / (acts[i] - acts[i - 1])); return acts.length - 1; };

  function draw(dt) {
    // With less motion nothing moves by itself: the hub stands locked, and at the last text it is the logo.
    const calm = still.matches, p = calm ? (where() > 2.5 ? 3 : 1.98) : where();
    if (!calm) { t += dt; open += (1 - open) * (1 - Math.exp(-dt * 2.6)); }
    aging(waves, dt);
    const k = 1 - Math.exp(-dt * 5); mx += (tx - mx) * k; my += (ty - my) * k;
    // The hub becomes the logo between the third text and the last. On a phone the third text passes over the hub first, so there it starts later.
    const g0 = narrow ? 2.52 : 2.08, at = (v) => g0 + (v - 2.08) * (narrow ? .62 : 1);
    const climb = ease(g0, at(2.8), p), grow = old ? 0 : ease(g0, at(2.76), p), focus = ease(.25, .9, p) * (1 - ease(1.0, 1.4, p)), flat = ease(at(old ? 2.45 : 2.6), at(2.86), p), over = ease(1.3, 1.9, p);
    const yaw = mix(.7 + mx * .26 + Math.sin(t * .22) * .05 + ease(0, 2, p) * .1, old ? 0 : Math.PI / 4, climb), tilt = mix(mix(.6, .54, focus) + over * .18 + my * .13, old ? Math.PI / 2 - .0001 : ISO, climb);
    const u = mix((narrow ? Math.min(W / 11.5, H / 17) : Math.min(W / 19, H / 11.7)) * mix(1, narrow ? 1.18 : 1.07, over) * (1 + focus * .03), old ? (narrow ? Math.min(W / 11.5, H / 17) : Math.min(W / 19, H / 11.7)) * 1.1 : narrow ? Math.min(W / 13, H / 27) : Math.min(W / 25, H / 14.5), climb);
    // On the way, the lens closes while the camera moves away: the depth folds flat, as in the logo.
    cam = camera({ W, H, X: narrow ? W / 2 : W * (mix(.735, .72, climb) + focus * .03), Y: H * (narrow ? mix(.77, .37, calm ? (p > 2 ? 1 : 0) : ease(0, .8, p)) : mix(.61, .5, climb)), u, yaw, tilt, lens: mix(.56, old ? .05 : .012, climb), to: old ? [0, 0, mix(.5, 0, climb)] : [-.5 * climb, -.5 * climb, mix(.5, 2.5, climb)] });
    if (px !== null) { const to = cam.touch(px, py, 1); if (to) hand = hand ? hand.map((v, i) => mix(v, [to[0], to[1], 2.1][i], 1 - Math.exp(-dt * 9))) : [to[0], to[1], 2.1]; }
    handOn += ((px !== null && !calm ? 1 : 0) - handOn) * k;
    // The moment the last one lands sends a wave through the floor, once each time.
    const shut = p > 1.84 && p < 2.4; if (locked === false && shut && !calm) waves.push({ x: 0, y: 0, age: 0, on: 1 }); locked = shut;

    scene.clear();
    const beat = calm ? 0 : Math.sin(t * 1.6) * .5 + .5, coreUp = focus * .75 + swell(waves, 0, 0) * .3 * (1 - climb), sharp = 1 - ease(.25, .7, grow), tight = 1 - ease(0, .4, grow);
    // In the logo the part in front is half as deep: what lies past the core moves in.
    const fit = (v) => (v > 1 ? 1 + (v - 1) * mix(1, .5, ease(.1, .5, grow)) : v), done = !old && grow > .995;
    if (old) { const rim = mix(.06, .25, climb); heart(scene, [0, 0, TALL + coreUp], [1 - rim, 1 - rim, TALL], [mix(.12, .17, climb), .1], mix(.3 + beat * .12, 1, flat), 1 - ease(at(2.1), at(2.4), p)); }
    else { const tall = end(grow, 0).core / 2, rim = .06 * tight; heart(scene, [0, 0, tall + coreUp], [1 - rim, 1 - rim, tall], [.12 * sharp, .06 * sharp], mix(.3 + beat * .12, .5, grow), 1 - ease(0, .3, grow)); }
    if (!done) for (const b of blocks) {
      const away = calm ? 0 : open * (1 - ease(1.02 + b.late, 1.55 + b.late, p)), high = calm ? 0 : open * (1 - ease(1.32 + b.late, 1.62 + b.late, p)), wide = away * (1 + focus * .1);
      const gone = p - 1.62 - b.late, bounce = gone > 0 && !calm ? .16 * Math.exp(-gone * 9) * Math.abs(Math.sin(gone * 16)) : 0;
      // In the old logo, the gaps inside an arm close and the ones between arms open. In the new one they all close.
      const [ax, ay, aw, ah] = ARMS[b.a], by = (m, n) => Math.abs(m - n) < .01, gap = (on) => (old ? mix(.05, on ? .25 : 0, climb) : .05 * tight);
      const l = gap(by(b.x, ax) && ax > 0), r = gap(by(b.x + b.w, ax + aw) && ax + aw < 6), o = gap(by(b.y, ay) && ay > 0), e = gap(by(b.y + b.h, ay + ah) && ay + ah < 6);
      const x0 = fit(b.x - 3) + l, x1 = fit(b.x + b.w - 3) - r, y0 = fit(b.y - 3) + o, y1 = fit(b.y + b.h - 3) - e, x = (x0 + x1) / 2 + b.ox * wide, y = (y0 + y1) / 2 + b.oy * wide;
      const to = end(grow, clamp((b.cx + b.cy + 5) / 8), clamp((b.cx - b.cy + 5) / 10)), tall = (old ? SLAB : b.cx < -1 || b.cy < -1 ? to.wall : to.floor) / 2;
      const d = hand ? Math.hypot(x - hand[0], y - hand[1]) : 99; b.lift += (Math.exp(-d * d * .32) * handOn * (1 - climb) * .75 - b.lift) * k;
      const z = tall + b.oz * high + high * (1 - away) * .5 + Math.sin(t * .9 + b.turn) * .14 * away + bounce + b.lift + swell(waves, x, y) * (1 - climb);
      const q = away > .001 ? both(turn(b.axis, (b.lean + Math.sin(t * .5 + b.turn) * .09) * away), turn(Z, Math.sin(t * .3 + b.turn * 2) * .16 * away)) : STILL;
      module(scene, b, [x, y, z], [(x1 - x0) / 2, (y1 - y0) / 2, tall], q, b.i, t, { tag: 1 - ease(at(2.1), at(2.36), p), grown: 1 - ease(at(2.02), at(2.36), p), edge: .1 * sharp });
    }
    // The old logo: the four arms in one piece each, rising just enough to cover the seams.
    if (old && climb > .7) for (const [x, y, w, h] of ARMS) { const l = x > 0 && w === 4 ? .25 : 0, r = x === 0 && w === 4 ? .25 : 0, o = y > 0 && h === 4 ? .25 : 0, e = y === 0 && h === 4 ? .25 : 0, tx0 = w === 4 ? 0 : x ? .25 : 0, tx1 = w === 4 ? 0 : x ? 0 : .25, ty0 = h === 4 ? 0 : y ? .25 : 0, ty1 = h === 4 ? 0 : y ? 0 : .25, a = l + tx0, b = r + tx1, c = o + ty0, d = e + ty1; scene.put([x + w / 2 - 3 + (a - b) / 2, y + h / 2 - 3 + (c - d) / 2, TALL + ease(.7, .95, climb) * .06 - .03], [(w - a - b) / 2, (h - c - d) / 2, TALL], [.25, .05], STILL, C.white, flat); }
    // The new one: walls that come from above, where the way asks for them. At the very end, the two walls and the floor in one piece each, so no seam shows.
    const walls = (z0, z1, up, a, b) => { const h = (z1 - z0) / 2; if (a) scene.put([-2, -.5, z0 + h + up], [1, 2.5, h], [0, 0], STILL, C.body); if (b) scene.put([.5, -2, z0 + h + up], [1.5, 1, h], [0, 0], STILL, C.body); };
    if (done) { walls(0, 5, 0, 1, 1); scene.put([.5, .5, 1], [1.5, 1.5, 1], [0, 0], STILL, C.body); }
    else if (!old) end(grow, 0).loose?.forEach((part, w) => part.forEach((up, j, all) => { if (up < 8.9) walls(2 + j * 3 / all.length, 2 + (j + 1) * 3 / all.length, up, !w, w); }));
    // What the business already has, coming in along the floor.
    const come = ease(1.55, 1.9, p) * (1 - ease(at(2.05), at(2.3), p)) * (calm ? 0 : 1);
    if (come > .01) for (let i = 0; i < 22; i++) { const lane = [-2, 0, 2][i % 3], far = 10.5 - ((t * (1.5 + seed(i) * .9) + seed(i + 5) * 7.4) % 7.4), s = come * .085 * ease(3.1, 3.7, far) * (1 - ease(9.2, 10.5, far)), a = turn(Z, (i % 4) * Math.PI / 2); if (s > .004) scene.put(spin(a, [far, lane, s]), [s * 1.7, s, s], [s * .4, s * .4], a, i % 4 === 1 ? C.lime : C.white, .5, 0, 0, null, 1); }
    scene.draw(cam, { flat, glow: (.75 + beat * .35 + focus * .7) * (1 - flat) * (1 - grow), core: [0, 0, TALL * 2 + .5 + coreUp], hand, handOn: handOn * (1 - climb), waves, reach: mix(10.5, 5.5, calm ? 1 : ease(1.3, 1.9, p)), fine: speed.fine, close: 1 - ease(.02, .4, grow) });
  }
  const loop = (now) => { const ms = last ? now - last : 16; last = now; draw(Math.min(ms, 50) / 1000); if (speed.tick(ms)) size(); raf = seen && !still.matches ? requestAnimationFrame(loop) : 0; if (!raf) last = 0; if (!ready) { ready = true; stage.classList.add('on'); } };
  let warm = false; const wake = () => { if (warm && !raf) raf = requestAnimationFrame(loop); };
  size();
  Promise.all([scene.ready, letters().then(() => names(scene, modules, places))]).then(() => { warm = true; wake(); }, (e) => { console.warn(e); stage.classList.add('plain'); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(canvas);
  new ResizeObserver(() => { size(); wake(); }).observe(canvas);
  still.addEventListener('change', wake);
  addEventListener('scroll', () => { if (still.matches && seen) wake(); }, { passive: true });
  // The graphics card took the picture away (a sleeping tab, a driver that restarts): the flat picture comes back and stays.
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); raf = 1; stage.classList.remove('on'); stage.classList.add('plain'); });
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
  const scene = engine(canvas, LOOK);
  if (!scene) return null;
  const blocks = places.map((p, i) => ({ ...p, i, name: modules[i].name, cx: p.x + p.w / 2 - 3, cy: p.y + p.h / 2 - 3, on: false, v: 0, s: 0 })), waves = [], speed = pace();
  let W = 0, H = 0, raf = 0, last = 0, t = 0, seen = false, by = 0, to = 0, held = null;
  const size = () => { const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; scene.size(W, H, Math.min(devicePixelRatio || 1, 2) * speed.share); };
  function draw(dt) {
    const calm = still.matches; if (!calm) t += dt; aging(waves, dt); by += (to - by) * (1 - Math.exp(-dt * 8));
    const cam = camera({ W, H, X: W / 2, Y: H * .54, u: Math.min(W / 9.4, H / 7.2), yaw: .7 + by + (calm ? 0 : Math.sin(t * .3) * .16), tilt: .78, lens: .5, to: [0, 0, .35] });
    scene.clear(); heart(scene, [0, 0, TALL + swell(waves, 0, 0) * .3], [.94, .94, TALL], [.12, .06], .34);
    let moving = Math.abs(to - by) > .002;
    for (const b of blocks) {
      // An empty place: a low, pale tile, so it reads as a place and not as a hole.
      scene.put([b.cx, b.cy, .025], [b.w / 2 - .08, b.h / 2 - .08, .025], [.08, .025], STILL, C.slot, .55);
      const goal = b.on ? 1 : 0, was = b.v;
      if (calm) b.v = goal; else { b.s += ((goal - b.v) * 90 - b.s * 13) * dt; b.v += b.s * dt; }
      if (b.on && was < .96 && b.v >= .96 && !b.landed && !calm) { b.landed = true; waves.push({ x: b.cx, y: b.cy, age: 0, on: 1 }); }
      moving ||= Math.abs(goal - b.v) > .002;
      const v = clamp(b.v), s = clamp(b.v * 2.2); if (s < .02) continue;
      module(scene, b, [b.cx, b.cy, TALL * s + (1 - v) * 3.2 + Math.max(0, b.v - 1) * 1.2 + swell(waves, b.cx, b.cy) * .5], [(b.w / 2 - .05) * s, (b.h / 2 - .05) * s, TALL * s], turn(Z, (1 - v) * 1.4), b.i, t, { grown: s });
    }
    scene.draw(cam, { glow: .8, core: [0, 0, 1.2], waves, reach: 6.5, grid: .7, fine: speed.fine });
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
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); raf = 1; canvas.closest('aside')?.classList.remove('deep'); });
  return (picked) => { for (const b of blocks) { const on = picked.has(b.name); if (on !== b.on) { b.on = on; b.landed = false; } } wake(); };
}
