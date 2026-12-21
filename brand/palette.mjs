// node brand/palette.mjs [file.json]: writes one palette into every place that holds the brand's colours: the web page, its 3D scene,
// the module picker, the demo's theme and the logo files. With no file it writes brand/palette.json again, which holds the palette in use.
// The PNG icons and the share image are pictures: make them again after a change of the logo's colours.
import { readFileSync, writeFileSync } from 'node:fs';

const at = (f) => new URL(`../${f}`, import.meta.url);
const read = (f) => readFileSync(at(f), 'utf8');
const now = JSON.parse(read('brand/palette.json'));
const next = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : now;

const vars = (set) => Object.entries(set).map(([k, v]) => `--${k}: ${v};`).join(' ');
const both = (light, dark, who = ':root') => `${who} { color-scheme: ${dark ? 'light dark' : 'light'}; ${vars(light)} }${dark ? `\n@media (prefers-color-scheme: dark) { :root { ${vars(dark)} } }` : ''}`;
// What stands between the two marks of a file
const between = (f, text) => { const s = read(f), m = /(\/\* palette:start \*\/\n)[^]*?(\/\* palette:end \*\/)/; if (!m.test(s)) throw new Error(`${f} has no palette marks`); writeFileSync(at(f), s.replace(m, (all, a, b) => `${a}${text}\n${b}`)); };
const swap = (f, pairs) => { let s = read(f); for (const [from, to] of pairs) { if (!from.test(s)) throw new Error(`${f}: ${from} is not there`); s = s.replace(from, to); } writeFileSync(at(f), s); };
const js = (o) => `{ ${Object.entries(o).map(([k, v]) => `${k}: ${typeof v === 'string' ? `'${v}'` : `[${v.join(', ')}]`}`).join(', ')} }`;

const site = both(next.site.light, next.site.dark);
between('site/landing.css', site);
between('demo/choose.mjs', site);
between('examples/theme/theme.css', both(next.hub.light, next.hub.dark, ':root, .paper'));
between('site/blocks.js', `const TONE = ${js(next.scene.blocks)};`);
// The logo that stands on the lead colour: the white one, or the coloured one when the lead colour is light
const stage = next.logo.stage;
swap('site/landing.html', [[/(<meta name="theme-color" content=")[^"]*/, `$1${next.site.light.lead}`], [/(class="logo"[^>]*><img src="brand\/logo-)\w+/, `$1${stage}`]]);
swap('site/landing.css', [[/(url\(brand\/mark-)\w+/, `$1${stage}`]]);
swap('demo/choose.mjs', [[/(<header><nav><a href="\.\.\/"><img src="\.\.\/brand\/logo-)\w+/, `$1${stage}`]]);
// The logo is a solid with three lit sides, so each of its colours has two darker tones. They are mixed here, the same way for
// every palette (and the same way the logo's drawings were made), so that a new palette gives a whole logo and not half of one.
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const even = (n) => { const r = Math.round(n); return Math.abs(n % 1) === .5 && r % 2 ? r - 1 : r; };
const mix = (p, q, t) => `#${rgb(p).map((x, i) => even(x + (rgb(q)[i] - x) * t).toString(16).padStart(2, '0')).join('')}`;
const tones = (p) => {
  const L = p.logo, paper = p.site.light.paper, deep = mix(L.core, '#1f2a00', .62);
  return {
    dark: { top: L.onDark, side1: mix(L.onDark, L.lead, .34), side2: mix(L.onDark, L.lead, .6), core: L.core, core1: mix(L.core, deep, .42), core2: mix(L.core, deep, .78), tile: L.tile },
    light: { top: mix(L.lead, paper, .24), side1: L.lead, side2: mix(L.lead, L.ink, .46), core: L.core, core1: mix(L.core, deep, .36), core2: mix(L.core, deep, .7), ink: L.ink },
  };
};
const was = tones(now), will = tones(next);
// The last picture of the opening scene is the logo on the lead colour: the scene takes its side tones from here.
const { side1, side2, core1, core2 } = will.dark;
between('site/engine.js', `const TONE = ${js({ ...next.scene.engine, side1, side2, core1, core2 })};`);
// The logo files: each tone of the palette in use becomes the same tone of the next one
const paint = (f, set) => { const map = Object.fromEntries(Object.keys(was[set]).map((k) => [was[set][k].toLowerCase(), will[set][k]])); writeFileSync(at(f), read(f).replace(/#[0-9a-fA-F]{3,6}\b/g, (c) => { const long = c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c; return map[long.toLowerCase()] ?? c; })); };
for (const f of ['brand/logo-dark.svg', 'brand/mark-dark.svg', 'brand/favicon.svg', 'brand/icon.svg', 'examples/theme/mark.svg']) paint(f, 'dark');
for (const f of ['brand/logo-light.svg', 'brand/mark-light.svg']) paint(f, 'light');
writeFileSync(at('brand/palette.json'), `${JSON.stringify(next, null, 1)}\n`);
console.log(`Palette "${next.title ?? next.name}" is in. Now: npm run site`);
