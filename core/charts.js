// Small charts drawn as SVG at their real width. Text stays in text colours; marks carry the colour.
const NS = 'http://www.w3.org/2000/svg';
function s(tag, props = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const div = (cls, ...kids) => { const el = document.createElement('div'); el.className = cls; el.append(...kids); return el; };

// Redraws when its box changes width.
function responsive(label, draw) {
  const box = div('chart');
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', label);
  let last = 0;
  new ResizeObserver(() => { const w = Math.floor(box.clientWidth); if (w > 0 && w !== last) { last = w; box.replaceChildren(...draw(w)); } }).observe(box);
  return box;
}
function ticks(min, max) {
  const span = max - min || 1;
  const base = 10 ** Math.floor(Math.log10(span / 3));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * base).find((x) => span / x <= 4) ?? span;
  const out = [];
  for (let i = Math.floor(min / step); i * step < max + step * 0.999; i += 1) out.push(i * step);
  return out;
}
// One hover strip per month, shared by both big charts.
function hover(w, h, n, x0, band, rowsFor, guide) {
  const tip = div('tip');
  const strips = Array.from({ length: n }, (_, i) => {
    const r = s('rect', { class: 'strip', x: x0 + i * band, y: 0, width: band, height: h });
    const show = () => {
      tip.replaceChildren(...rowsFor(i).map(([a, b, cls]) => { const p = div(cls ? `key ${cls}` : '', `${a} `); const v = document.createElement('b'); v.textContent = b; p.append(v); return p; }));
      tip.classList.add('on');
      if (guide) { guide.setAttribute('x1', x0 + (i + 0.5) * band); guide.setAttribute('x2', x0 + (i + 0.5) * band); guide.classList.add('on'); }
      tip.style.left = `${Math.max(0, Math.min(w - tip.offsetWidth, x0 + (i + 0.5) * band - tip.offsetWidth / 2))}px`;
    };
    r.addEventListener('pointerenter', show);
    r.addEventListener('pointerdown', show);
    r.addEventListener('pointerleave', () => { tip.classList.remove('on'); guide?.classList.remove('on'); });
    return r;
  });
  return { tip, strips };
}
const column = (x, y, w, h) => { const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
const H = 240;

export function columns({ label, labels, series, fmt, axis }) {
  return responsive(label, (w) => {
    const pad = { l: 60, b: 26, t: 10 };
    const marks = ticks(0, Math.max(1, ...series.flatMap((x) => x.values)));
    const max = marks.at(-1);
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
    const band = (w - pad.l) / labels.length;
    const bw = Math.min(24, (band * 0.7) / series.length);
    const left = (i, k) => pad.l + (i + 0.5) * band - (bw * series.length + 2) / 2 + k * (bw + 2);
    const { tip, strips } = hover(w, H, labels.length, pad.l, band, (i) => [[labels[i], ''], ...series.map((x) => [x.name, fmt(x.values[i]), x.cls])]);
    return [s('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}` },
      marks.map((m) => [s('line', { class: m ? 'gridline' : 'zero', x1: pad.l, x2: w, y1: y(m), y2: y(m) }), s('text', { x: pad.l - 8, y: y(m) + 4, 'text-anchor': 'end' }, axis(m))]),
      labels.map((t, i) => [i % Math.ceil(40 / band) ? null : s('text', { x: pad.l + (i + 0.5) * band, y: H - 6, 'text-anchor': 'middle' }, t),
        series.map((x, k) => (x.values[i] > 0 ? s('path', { class: `fill ${x.cls}`, d: column(left(i, k), y(x.values[i]), bw, y(0) - y(x.values[i])) }) : null))]), strips), tip];
  });
}

// A missing month (null) breaks the line instead of pretending to know it.
const track = (values, x, y) => values.map((v, i) => (v === null ? '' : `${i && values[i - 1] !== null ? 'L' : 'M'}${x(i)},${y(v)}`)).join('');

// series: [{ name, cls, values }]. limit: a dashed line people should stay above. now: index of the current period.
export function line({ label, labels, series, fmt, axis, note, limit, now }) {
  return responsive(label, (w) => {
    const pad = { l: 60, b: 26, t: 22 };
    const known = [...series.flatMap((x) => x.values.filter((v) => v !== null)), ...(limit ? [limit.value] : [])];
    const marks = ticks(Math.min(0, ...known), Math.max(0.1, ...known));
    const [lo, hi] = [marks[0], marks.at(-1)];
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
    const band = (w - pad.l) / labels.length;
    const x = (i) => pad.l + (i + 0.5) * band;
    const skip = Math.ceil(52 / band); // not every label fits on a phone
    const [main] = series;
    const end = main.values.findLastIndex((v) => v !== null);
    const guide = s('line', { class: 'guide', y1: pad.t, y2: H - pad.b });
    const { tip, strips } = hover(w, H, labels.length, pad.l, band, (i) => [[labels[i], ''], ...series.map((z) => [z.name, z.values[i] === null ? note ?? '' : fmt(z.values[i]), z.cls])], guide);
    return [s('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}` },
      now >= 0 && s('rect', { class: 'now-band', x: pad.l + now * band, y: 0, width: band, height: H - pad.b }),
      marks.map((m) => [s('line', { class: Math.abs(m) < 1e-9 ? 'zero' : 'gridline', x1: pad.l, x2: w, y1: y(m), y2: y(m) }), s('text', { x: pad.l - 8, y: y(m) + 4, 'text-anchor': 'end' }, axis(m))]),
      limit && [s('line', { class: 'baseline', x1: pad.l, x2: w, y1: y(limit.value), y2: y(limit.value) }), s('text', { x: w - 4, y: y(limit.value) - 6, 'text-anchor': 'end' }, limit.text)],
      labels.map((t, i) => (i % skip ? null : s('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, t))), guide,
      [...series].reverse().map((z) => [s('path', { class: `stroke ${z.cls}`, d: track(z.values, x, y) }), z.values.map((v, i) => (v === null ? null : s('circle', { class: `dot ${z.cls}`, cx: x(i), cy: y(v), r: band < 26 ? 3 : 4 })))]),
      end >= 0 && s('text', { class: 'strong', x: Math.min(x(end), w - 34), y: y(main.values[end]) - 12, 'text-anchor': 'middle' }, fmt(main.values[end])), strips), tip];
  });
}

// One small weekly trend, with a dashed line at the baseline.
export function spark({ label, values, base, grew }) {
  return responsive(label, (w) => {
    const h = 56;
    const known = values.filter((v) => v !== null);
    const [lo, hi] = [Math.min(base, ...known), Math.max(base, ...known)];
    const pad = (hi - lo) * 0.25 || 1;
    const y = (v) => 4 + (h - 8) * (1 - (v - lo + pad) / (hi - lo + 2 * pad));
    const x = (i) => 6 + ((w - 12) * i) / Math.max(1, values.length - 1);
    const end = values.findLastIndex((v) => v !== null);
    const cls = grew ? 'warn' : 'good'; // a status: growing past the baseline, or in line
    return [s('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}` }, s('line', { class: 'baseline', x1: 0, x2: w, y1: y(base), y2: y(base) }),
      s('path', { class: `stroke ${cls}`, d: track(values, x, y) }), end >= 0 && s('circle', { class: `dot ${cls}`, cx: x(end), cy: y(values[end]), r: 5 }))];
  });
}

/* ---------- goals and cash by week (the Home page) ---------- */
const DAY = 86400000;
const ms = (d) => Date.parse(`${d}T00:00:00Z`);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const monthText = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const inside = (min, max, most) => { const span = max - min || 1; const base = 10 ** Math.floor(Math.log10(span / 2)); const step = [1, 2, 2.5, 5, 10].map((k) => k * base).find((x) => span / x <= most) ?? span; const out = []; for (let i = Math.ceil(min / step); i * step <= max; i += 1) out.push(i * step); return out; };
const walk = (list, x, y) => list.map((p, i) => `${i ? 'L' : 'M'}${x(p)},${y(p)}`).join('');
// A box people can act on, so it is a group and not one picture. again() draws it at the same width.
export function drawn(label, draw) {
  const box = div('chart live');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  let last = 0;
  box.again = () => { if (last) box.replaceChildren(...[draw(last)].flat()); };
  new ResizeObserver(() => { const w = Math.floor(box.clientWidth); if (w > 0 && w !== last) { last = w; box.again(); } }).observe(box);
  return box;
}
let clips = 0;
/* One goal on a shared time axis: what was, what is expected, the straight line to the goal, and the goal as a ring.
   g: { cls, past, ahead: [{ date, value }], start: { date, value }, goal: { date, value }, floor, low: { date, value, text }, fmt }
   o: { w, h, from, to, today, axis (months under it), first (says Today) }. Gives { svg, read(t), off(), time(event) }: lanes share one reading. */
export function lane(g, o) {
  const { w, h, fmt = g.fmt } = o;
  const [d0, d1, now, t0, t1] = [o.from, o.to, o.today, g.start.date, g.goal.date].map(ms);
  const pad = { l: 58, r: 18, t: 10, b: o.axis ? 28 : 8 };
  const x = (t) => pad.l + ((t - d0) / (d1 - d0)) * (w - pad.l - pad.r);
  const at = (p) => x(ms(p.date));
  const line = (t) => g.start.value + ((g.goal.value - g.start.value) * (t - t0)) / (t1 - t0);
  const last = g.past.at(-1);
  const next = last ? [last, ...g.ahead.filter((p) => p.date > last.date)] : g.ahead;
  const seen = (p) => ms(p.date) >= d0 - 31 * DAY && ms(p.date) <= d1 + 31 * DAY;
  const [a, b] = [Math.max(d0, t0), Math.min(d1, t1)];
  const values = [...g.past.filter(seen), ...next.filter(seen)].map((p) => p.value).concat(b > a ? [line(a), line(b)] : []);
  if (g.floor) values.push(g.floor - (Math.max(...values) - Math.min(...values)) * 0.32);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const room = (max - min) * 0.14 || 1;
  const [lo, hi] = [min - room, max + room];
  const y = (v) => pad.t + ((hi - v) / (hi - lo)) * (h - pad.t - pad.b);
  const base = h - pad.b;
  const clip = `lane${clips += 1}`;
  const every = (d1 - d0) / DAY > 1400 ? 12 : (d1 - d0) / DAY > 460 ? 6 : 3;
  const marks = Array.from({ length: 80 }, (_, i) => { const d = new Date(d0); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1); }).filter((t) => t >= d0 && t <= d1 && new Date(t).getUTCMonth() % every === 0);
  const cross = s('line', { class: 'guide', y1: pad.t - 4, y2: base });
  const dot = s('circle', { class: `dot ${g.cls}`, r: 4.5, opacity: 0 });
  const onScreen = now >= d0 && now <= d1;
  const lowX = g.low && ms(g.low.date) <= d1 ? at(g.low) : null;
  const flip = lowX !== null && lowX > w - pad.r - 190;
  const svg = s('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}` },
    s('clipPath', { id: clip }, s('rect', { x: pad.l, y: 0, width: w - pad.l - pad.r + 8, height: h })),
    onScreen && s('rect', { class: 'ahead', x: x(now), y: pad.t - 4, width: w - pad.r - x(now), height: base - pad.t + 4 }),
    inside(lo + room * 0.6, hi - room * 0.6, 2.4).map((v) => [s('line', { class: 'gridline', x1: pad.l, x2: w - pad.r, y1: y(v), y2: y(v) }), s('text', { x: pad.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, fmt(v))]),
    g.floor && [s('rect', { class: 'under', x: pad.l, y: y(g.floor), width: w - pad.l - pad.r, height: Math.max(0, base - y(g.floor)) }), s('text', { class: 'ink', x: pad.l + 6, y: base - 6 }, w > 560 ? `Under your comfortable level of ${fmt(g.floor)}` : `Under ${fmt(g.floor)}`)],
    s('g', { 'clip-path': `url(#${clip})` }, b > a && s('line', { class: 'pace', x1: x(t0), y1: y(g.start.value), x2: x(t1), y2: y(g.goal.value) }),
      next.length > 1 && s('path', { class: `stroke ahead-line ${g.cls}`, d: walk(next, at, (p) => y(p.value)) }), s('path', { class: `stroke ${g.cls}`, d: walk(g.past, at, (p) => y(p.value)) })),
    onScreen && s('line', { class: 'now', x1: x(now), x2: x(now), y1: pad.t - 4, y2: base }), onScreen && o.first && s('text', { class: 'ink b', x: x(now) + 6, y: pad.t + 8 }, 'Today'),
    t1 <= d1 ? s('circle', { class: 'ring', cx: x(t1), cy: y(g.goal.value), r: 5.5 }) : s('text', { class: 'halo', x: w - pad.r, y: pad.t + 8, 'text-anchor': 'end' }, `The goal is in ${monthText(t1)}`),
    last && s('circle', { class: `dot ${g.cls}`, cx: at(last), cy: y(last.value), r: 4.5 }),
    lowX !== null && [s('circle', { class: 'dot low', cx: lowX, cy: y(g.low.value), r: 5 }), w > 420 && s('text', { class: 'ink b', x: lowX + (flip ? -10 : 10), y: Math.min(base - 6, y(g.low.value) + 16), 'text-anchor': flip ? 'end' : 'start' }, g.low.text)],
    o.axis && marks.map((t) => s('text', { x: x(t), y: h - 8, 'text-anchor': 'middle' }, monthText(t))), cross, dot);
  const between = (list, t) => { const i = list.findIndex((p) => ms(p.date) >= t); if (i < 0) return null; if (ms(list[i].date) === t) return list[i].value; if (!i) return null; const [p, q] = [list[i - 1], list[i]]; return p.value + ((q.value - p.value) * (t - ms(p.date))) / (ms(q.date) - ms(p.date)); };
  return { svg,
    // What this goal says at a moment: the value then, and where the line was.
    read(t) {
      const when = Math.max(d0, Math.min(d1, t));
      const was = last && when <= ms(last.date);
      const v = between(was ? g.past : next, when);
      for (const k of ['x1', 'x2']) cross.setAttribute(k, x(when));
      cross.classList.add('on');
      dot.setAttribute('opacity', v === null ? 0 : 1);
      if (v !== null) { dot.setAttribute('cx', x(when)); dot.setAttribute('cy', y(v)); }
      return `${monthText(when)}: ${v === null ? (was ? 'not known' : 'no forecast') : `${fmt(v)}${was ? '' : ' expected'}`}${when >= t0 && when <= t1 ? `, the line says ${fmt(line(when))}` : ''}`;
    },
    off() { cross.classList.remove('on'); dot.setAttribute('opacity', 0); },
    time(e) { const r = svg.getBoundingClientRect(); return ms(iso(d0 + ((e.clientX - r.left - pad.l) / (w - pad.l - pad.r)) * (d1 - d0))); } };
}

/* Money in, money out and what is left, week by week, all on one scale.
   c: { weeks: [{ in, out, open, close, name }], floor, known (a bank balance is there), fmt, open (index or -1), pick(i) } */
export function cashWeeks(c, w, h = 334) {
  const { weeks, fmt, known } = c;
  const pad = { l: 64, r: 6, t: 48, b: 56 };
  const under = (k) => known && c.floor > 0 && k.close < c.floor;
  const dip = (i) => (i ? weeks[i - 1].close : weeks[0].open) > weeks[i].close && weeks[i + 1]?.close > weeks[i].close; // its number goes under the line
  const band = (w - pad.l - pad.r) / weeks.length;
  const all = weeks.flatMap((k) => [k.in, k.out, ...(known ? [k.open, k.close] : [])]);
  const marks = ticks(Math.min(0, ...all), Math.max(1, ...all) * 1.08);
  const [lo, hi] = [marks[0], marks.at(-1)];
  const y = (v) => pad.t + (h - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
  const x = (i) => pad.l + (i + 0.5) * band;
  const bw = Math.max(10, Math.min(26, band * 0.2));
  const act = (i) => () => c.pick(c.open === i ? -1 : i);
  const text = (k) => `Week of ${k.name}: ${fmt(k.in)} in, ${fmt(k.out)} out${known ? `, ends at ${fmt(k.close)}` : ''}${under(k) ? ', under your comfortable level' : ''}`;
  return s('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}` },
    weeks.map((k, i) => { const r = s('rect', { class: `week${c.open === i ? ' on' : ''}`, x: pad.l + i * band + 2, y: 0, width: band - 4, height: h, rx: 8, tabindex: 0, role: 'button', 'aria-expanded': String(c.open === i), 'aria-label': text(k), 'data-week': i });
      r.addEventListener('click', act(i)); r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(i)(); } }); return r; }),
    s('g', { 'pointer-events': 'none' }, marks.map((m) => [s('line', { class: m ? 'gridline' : 'zero', x1: pad.l, x2: w - pad.r, y1: y(m), y2: y(m) }), s('text', { x: pad.l - 8, y: y(m) + 4, 'text-anchor': 'end' }, fmt(m))]),
      known && c.floor > 0 && s('line', { class: 'floor', x1: pad.l, x2: w - pad.r, y1: y(c.floor), y2: y(c.floor) }),
      s('text', { x: 0, y: 20 }, 'Week of'), s('text', { x: 0, y: h - 32 }, 'In'), s('text', { x: 0, y: h - 12 }, 'Out'),
      weeks.map((k, i) => [s('text', { class: 'ink b', x: x(i), y: 20, 'text-anchor': 'middle' }, k.name), k.in > 0 && s('path', { class: 'fill rev', d: column(x(i) - bw - 1, y(k.in), bw, y(0) - y(k.in)) }), k.out > 0 && s('path', { class: 'fill cost', d: column(x(i) + 1, y(k.out), bw, y(0) - y(k.out)) }),
        s('text', { class: 'ink', x: x(i), y: h - 32, 'text-anchor': 'middle' }, k.in ? fmt(k.in) : '0'), s('text', { class: 'ink', x: x(i), y: h - 12, 'text-anchor': 'middle' }, k.out ? fmt(k.out) : '0')]),
      known && [s('path', { class: 'left', d: `M${pad.l},${y(weeks[0].open)}${weeks.map((k, i) => `L${x(i)},${y(k.close)}`).join('')}` }),
        weeks.map((k, i) => [s('circle', { class: under(k) ? 'dot low' : 'dot ink', cx: x(i), cy: y(k.close), r: under(k) ? 6 : 4.5 }), s('text', { class: `b halo ${under(k) ? 'bad-text' : 'ink'}`, x: x(i), y: y(k.close) + (under(k) || dip(i) ? 22 : -11), 'text-anchor': 'middle' }, fmt(k.close))])]));
}
// A line with no axis, next to its number.
export function tiny(values) {
  const [w, h] = [110, 34];
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const x = (i) => 4 + (i * (w - 10)) / Math.max(1, values.length - 1);
  const y = (v) => (hi === lo ? h / 2 : 5 + ((hi - v) / (hi - lo)) * (h - 10));
  return s('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' }, s('path', { class: 'stroke plan', d: track(values, x, y) }), s('circle', { class: 'dot ink', cx: x(values.length - 1), cy: y(values.at(-1)), r: 4 }));
}
