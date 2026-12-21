// node site/shots.mjs <playwright-core folder>: takes the page's screens again from dist/site/demo, in the light and in the dark
// version (`home-1600.webp` and `home-dark-1600.webp`), and cuts the pieces that lift off them. Run it by hand when the hub's screens change; it needs Chrome and `playwright-core` and `sharp`, which this repo does not install.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const need = createRequire(join(process.argv[2], 'x.js')), { chromium } = need('playwright-core'), sharp = need('sharp');
const here = (f) => new URL(`./${f}`, import.meta.url), W = 1280, H = 800, D = 1.5;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (q, r) => { const p = new URL(q.url, 'http://x').pathname; try { const f = await readFile(join('dist/site', p.endsWith('/') ? `${p}index.html` : p)); r.writeHead(200, { 'content-type': TYPES[extname(p) || '.html'] ?? 'application/octet-stream' }).end(f); } catch { r.writeHead(404).end(); } }).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
// What lifts off each screen: a box of the page, and how far it comes out.
const PIECES = {
  home: [['main button.bad', 0, 42], ['main a.pending', 0, 78]],
  financials: [['.stat', 1, 60], ['.stat', 4, 40], ['main section.panel', 0, 76]],
  deals: [['.stat', 2, 40], ['.card', 2, 72], ['.card', 5, 50]],
  'month-end': [['.stat', 1, 60], ['.stat', 3, 40]],
};
const browser = await chromium.launch({ channel: 'chrome' }), found = {};
const file = (f) => new URL(here(f)).pathname.replace(/^\/(\w:)/, '$1');
for (const dark of [false, true]) await Promise.all(Object.entries(PIECES).map(async ([key, pieces]) => {
  const name = dark ? `${key}-dark` : key;
  for (const old of [0, 1, 2]) await rm(here(`${name}-pop${old}.webp`), { force: true });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: D, colorScheme: dark ? 'dark' : 'light' });
  await page.goto(`http://127.0.0.1:${server.address().port}/demo/#${key}`); await page.waitForFunction(() => document.querySelector('#nav a'));
  await page.addStyleTag({ content: '.demo{display:none!important}' }); await page.waitForTimeout(1500);
  const shot = await page.screenshot();
  for (const w of [1600, 800]) await sharp(shot).resize(w).webp({ quality: w > 900 ? 78 : 74 }).toFile(file(`${name}-${w}.webp`));
  if (!dark) found[key] = [];
  for (const [i, [css, nth, z]] of pieces.entries()) {
    const b = await page.locator(css).nth(nth).boundingBox().catch(() => null);
    if (!b || b.x < 0 || b.y < 0 || b.x + b.width > W || b.y + b.height > H || b.width < 40) { console.log(`${name}: piece ${i} is not whole on the screen, left out`); continue; }
    const at = { left: Math.round(b.x * D), top: Math.round(b.y * D), width: Math.round(b.width * D), height: Math.round(b.height * D) };
    await sharp(shot).extract(at).webp({ quality: 84 }).toFile(file(`${name}-pop${i}.webp`));
    if (!dark) found[key].push([`${key}-pop${i}`, ...[b.x / W, b.y / H, b.width / W].map((v) => Number((v * 100).toFixed(2))), z]);
  }
}));
await writeFile(here('pops.json'), `${JSON.stringify(found, null, 1)}\n`);
await browser.close(); server.close();
console.log(JSON.stringify(found));
