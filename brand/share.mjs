// node brand/share.mjs <folder with playwright-core and sharp>: makes the pictures that are drawn from the palette and the logo:
// the link preview of each page of the site (brand/share-<page>.jpg, 1200 by 630, words inside the middle square), the icons
// of 32 to 512, the icon a phone may cut to any shape, and favicon.ico. Run it by hand after a change of colours, of the logo or of a
// page's title; this repo installs neither Chrome nor those two packages.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, PAGES, palette } from '../site/head.mjs';

const need = createRequire(join(process.argv[2], 'x.js')), { chromium } = need('playwright-core'), sharp = need('sharp');
const at = (f) => fileURLToPath(new URL(f, import.meta.url)), read = (f) => readFileSync(at(f), 'utf8');
const p = palette(), c = p.site.light, stage = p.logo.stage, font = readFileSync(at('../site/display.woff2')).toString('base64');
const inline = (svg, style) => svg.replace('<svg ', `<svg style="${style}" `);

const card = (say) => `<!DOCTYPE html><meta charset="utf-8"><style>
@font-face { font-family: D; src: url(data:font/woff2;base64,${font}); font-weight: 400 800; }
body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: ${c.lead}; color: ${c['on-lead']}; font-family: D, sans-serif; position: relative; }
.safe { position: absolute; left: 305px; top: 0; width: 590px; height: 630px; display: flex; flex-direction: column; justify-content: center; gap: 34px; }
h1 { font-size: 64px; line-height: 1.05; font-weight: 600; letter-spacing: -.02em; margin: 0; text-wrap: balance; } p { margin: 0; font-size: 24px; opacity: .82; }
</style><body>
${inline(read(`mark-${stage}.svg`), 'position:absolute;left:-150px;top:95px;width:440px;height:440px;opacity:.22')}
${inline(read(`mark-${stage}.svg`), 'position:absolute;left:910px;top:95px;width:440px;height:440px')}
<div class="safe">${inline(read(`logo-${stage}.svg`), 'height:44px;width:auto;align-self:flex-start')}<h1>${say}</h1><p>${HOME.replace(/^https:\/\/|\/$/g, '')}</p></div>`;

const browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const [key, { say }] of Object.entries(PAGES)) {
  await page.setContent(card(say)); await page.evaluate(() => document.fonts.ready);
  await sharp(await page.screenshot()).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toFile(at(`share-${key}.jpg`));
}
await browser.close();

// The icons: the square one as it is, and one with no round corners and the mark inside the middle four fifths, for phones that cut their own shape
const icon = read('icon.svg'), tile = /<rect[^>]*fill="(#[0-9a-fA-F]{6})"/.exec(icon)?.[1] ?? p.logo.tile;
for (const [svg, n] of [[read('favicon.svg'), 32], [icon, 96], [icon, 180], [icon, 192], [icon, 512]]) await sharp(Buffer.from(svg), { density: 600 }).resize(n).png({ compressionLevel: 9 }).toFile(at(`icon-${n}.png`));
const small = await sharp(Buffer.from(icon), { density: 600 }).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: tile } }).composite([{ input: small, left: 56, top: 56 }]).png().toFile(at('icon-maskable-512.png'));
// favicon.ico: one picture of 32 by 32, kept as a PNG inside the file
const png = await sharp(Buffer.from(icon), { density: 300 }).resize(32, 32).png().toBuffer(), ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4); ico[6] = 32; ico[7] = 32; ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); ico.writeUInt32LE(png.length, 14); ico.writeUInt32LE(22, 18);
writeFileSync(at('favicon.ico'), Buffer.concat([ico, png]));
console.log(`Share pictures and icons are in brand/. Now: npm run site`);
