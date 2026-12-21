// The public site: what every page must say about itself, and what must never slip back in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { buildChoose } from '../demo/choose.mjs';
import { buildLanding } from '../site/landing.mjs';
import { head, HOME, PAGES } from '../site/head.mjs';

const out = mkdtempSync(join(tmpdir(), 'site-'));
await buildLanding(out);
await buildChoose(join(out, 'choose'), { head: head('choose') });
test.after(() => rmSync(out, { recursive: true, force: true }));
const read = (f) => readFileSync(join(out, f), 'utf8');
const pages = { home: read('index.html'), choose: read('choose/index.html'), demo: `<html lang="en"><head>${head('demo')}</head></html>`, starter: `<html lang="en"><head>${head('starter')}</head></html>` };
const tag = (html, re) => re.exec(html)?.[1] ?? '';

test('every page has a title, a description, one address, a link preview and says what it is', () => {
  const titles = new Set();
  for (const [key, html] of Object.entries(pages)) {
    const title = tag(html, /<title>([^<]*)<\/title>/), about = tag(html, /<meta name="description" content="([^"]*)"/);
    assert.ok(title.endsWith(' | Business Hub') && title.length >= 45 && title.length <= 65, `${key}: title "${title}" (${title.length})`);
    assert.ok(about.length >= 140 && about.length <= 160, `${key}: description of ${about.length} letters`);
    assert.ok(!titles.has(title)); titles.add(title);
    assert.equal(tag(html, /<link rel="canonical" href="([^"]*)"/), HOME + PAGES[key].path);
    assert.equal(tag(html, /property="og:url" content="([^"]*)"/), HOME + PAGES[key].path);
    for (const p of ['og:type', 'og:title', 'og:description', 'og:image:alt', 'og:site_name', 'og:locale']) assert.ok(html.includes(`property="${p}"`), `${key}: ${p}`);
    // The picture of the preview: in the repo, 1200 by 630, a JPEG under 300 KB
    const share = tag(html, /property="og:image" content="([^"]*)"/), file = readFileSync(new URL(`../${share.slice(HOME.length)}`, import.meta.url));
    assert.ok(share.startsWith(HOME) && file.length < 300_000, `${key}: ${share}`);
    const at = file.indexOf(Buffer.from([0xff, 0xc0])) + 5;
    assert.deepEqual([file.readUInt16BE(at + 2), file.readUInt16BE(at)], [1200, 630], `${key}: size of the preview picture`);
    const graph = JSON.parse(tag(html, /<script type="application\/ld\+json">([^]*?)<\/script>/))['@graph'], org = graph.find((n) => n['@type'] === 'Organization');
    assert.ok(org['@id'].endsWith('#organization') && org.name && org.url && org.logo && org.sameAs.length, `${key}: who publishes it`);
    assert.ok(graph.some((n) => n['@type'] === 'WebSite' && n.name && n.url) && graph.some((n) => n['@type'] === 'WebPage' && n.url === HOME + PAGES[key].path));
  }
});

test('the pages that are built whole: one main heading, words for every picture, every file they ask for', () => {
  for (const key of ['home', 'choose']) {
    const html = pages[key], folder = join(out, PAGES[key].path);
    assert.match(html, /<html lang="en"/);
    assert.equal(html.match(/<h1[\s>]/g)?.length, 1, `${key}: one h1`);
    for (const img of html.match(/<img\b[^>]*>/g) ?? []) assert.match(img, /\salt="/, `${key}: ${img.slice(0, 80)}`);
    for (const [, ref] of html.matchAll(/\s(?:href|src)="([^"#:]+)(?:#[^"]*)?"/g)) {
      const file = join(folder, ref.endsWith('/') ? `${ref}index.html` : ref);
      assert.ok(existsSync(file) || /^(\.\.\/)?(demo|starter)\/$/.test(ref) || (key === 'choose' && existsSync(join(dirname(folder), ref.replace(/^\.\.\//, '')))), `${key}: ${ref} is not there`);
    }
    for (const [, set] of html.matchAll(/srcset="([^"]+)"/g)) for (const part of set.split(',')) assert.ok(existsSync(join(folder, part.trim().split(' ')[0])), `${key}: ${part}`);
    assert.doesNotMatch(html, /\{\{|lorem ipsum|example\.com|\u2014/i, `${key}: a placeholder or a long dash`);
    assert.doesNotMatch(html, /http-equiv="content-security-policy"|<meta name="keywords"|https?:\/\/(?!eddie85u\.github\.io\/business-hub\/|github\.com\/eddie85u\/business-hub|schema\.org|www\.w3\.org)[^"'\s]+/i, `${key}: asks another host for something`);
  }
});

test('the page reads the same before its script runs', () => {
  const html = pages.home;
  assert.doesNotMatch(html, /<header class="top"/, 'the bar is see-through only once the script says the page is at the top');
  assert.equal(html.match(/<li data-who="[^"]*"(?: class="no")?><span>[^<]+<\/span><b>(Opens|Closed)<\/b>/g)?.length, 8, 'who opens what is written out');
  assert.doesNotMatch(html, /scroll-behavior:\s*smooth/);
});

test('the files beside the pages', () => {
  const map = read('sitemap.xml'), llms = read('llms.txt'), manifest = JSON.parse(read('site.webmanifest')), lost = read('404.html');
  for (const p of Object.values(PAGES)) { assert.ok(map.includes(`<loc>${HOME}${p.path}</loc>`)); assert.ok(llms.includes(`(${HOME}${p.path})`)); }
  assert.doesNotMatch(map, /priority|changefreq/);
  assert.equal(llms.match(/^# /gm).length, 1); assert.match(llms, /^> /m); assert.doesNotMatch(llms, /\u2014/);
  for (const i of manifest.icons) assert.ok(existsSync(join(out, i.src)), i.src);
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable') && manifest.start_url === './');
  assert.match(lost, /<meta name="robots" content="noindex">/); assert.match(lost, /<base href="\/business-hub\/">/); assert.match(lost, /<a href="\.\/">/);
  assert.ok(existsSync(join(out, 'favicon.ico')));
  // These two count only at the root of a host, which a project's folder on github.io is not: no file that looks as if it worked
  assert.ok(!existsSync(join(out, 'robots.txt')) && !existsSync(join(out, '.well-known')));
});

test('the demo asks no other host for anything', () => {
  const build = readFileSync(new URL('../demo/build.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(build, /<script src="https?:/);
  assert.match(readFileSync(new URL('../demo/vendor/sql-asm.LICENSE.txt', import.meta.url), 'utf8'), /MIT license/);
});
