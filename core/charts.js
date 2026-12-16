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
function hover(w, h, n, x0, band, rowsFor) {
  const tip = div('tip');
  const strips = Array.from({ length: n }, (_, i) => {
    const r = s('rect', { class: 'strip', x: x0 + i * band, y: 0, width: band, height: h });
    const show = () => {
      tip.replaceChildren(...rowsFor(i).map(([a, b, cls]) => { const p = div(cls ? `key ${cls}` : '', `${a} `); const v = document.createElement('b'); v.textContent = b; p.append(v); return p; }));
      tip.classList.add('on');
      tip.style.left = `${Math.max(0, Math.min(w - tip.offsetWidth, x0 + (i + 0.5) * band - tip.offsetWidth / 2))}px`;
    };
    r.addEventListener('pointerenter', show);
    r.addEventListener('pointerdown', show);
    r.addEventListener('pointerleave', () => tip.classList.remove('on'));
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
      labels.map((t, i) => [s('text', { x: pad.l + (i + 0.5) * band, y: H - 6, 'text-anchor': 'middle' }, t),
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
    const { tip, strips } = hover(w, H, labels.length, pad.l, band, (i) => [[labels[i], ''], ...series.map((z) => [z.name, z.values[i] === null ? note ?? '' : fmt(z.values[i]), z.cls])]);
    return [s('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}` },
      now >= 0 && s('rect', { class: 'now-band', x: pad.l + now * band, y: 0, width: band, height: H - pad.b }),
      marks.map((m) => [s('line', { class: Math.abs(m) < 1e-9 ? 'zero' : 'gridline', x1: pad.l, x2: w, y1: y(m), y2: y(m) }), s('text', { x: pad.l - 8, y: y(m) + 4, 'text-anchor': 'end' }, axis(m))]),
      limit && [s('line', { class: 'baseline', x1: pad.l, x2: w, y1: y(limit.value), y2: y(limit.value) }), s('text', { x: w - 4, y: y(limit.value) - 6, 'text-anchor': 'end' }, limit.text)],
      labels.map((t, i) => (i % skip ? null : s('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, t))),
      [...series].reverse().map((z) => [s('path', { class: `stroke ${z.cls}`, d: track(z.values, x, y) }), z.values.map((v, i) => (v === null ? null : s('circle', { class: `dot ${z.cls}`, cx: x(i), cy: y(v), r: 4 })))]),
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
    const cls = grew ? 'cost' : 'rev';
    return [s('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}` }, s('line', { class: 'baseline', x1: 0, x2: w, y1: y(base), y2: y(base) }),
      s('path', { class: `stroke ${cls}`, d: track(values, x, y) }), end >= 0 && s('circle', { class: `dot ${cls}`, cx: x(end), cy: y(values[end]), r: 5 }))];
  });
}
