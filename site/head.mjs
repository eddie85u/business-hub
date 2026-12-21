// What every page of the public site says about itself to search engines, link previews and AI assistants, and the small
// files that go with it: the sitemap, llms.txt, the page for an address that does not exist and the web manifest.
// The site lives in a folder of github.io, so every address here is whole or relative, never one that starts with `/`.
// Colours come from brand/palette.json. No robots.txt and no security.txt: those count only at the root of a host.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const REPO = 'https://github.com/eddie85u/business-hub';
export const HOME = 'https://eddie85u.github.io/business-hub/';
export const NAME = 'Business Hub';
const ABOUT = 'A private hub for one business: clients, work and money in one place. A core plus modules, so a business takes only what it needs.';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const palette = () => JSON.parse(readFileSync(new URL('../brand/palette.json', import.meta.url), 'utf8'));

/* The pages. `path` from the root of the site, `up` the way back to the root, `title` without the name of the site (it is added),
   `description` of 140 to 160 letters, `card` and `alt` for the link preview, whose picture is brand/share-<key>.jpg
   (brand/share.mjs makes them), `from` the files whose last change is the page's date in the sitemap. */
export const PAGES = {
  home: { path: '', up: '', title: 'A private hub for clients, work and money', from: ['site', 'brand', 'modules'],
    description: (n) => `One private place to see your clients, your work and your money, and what to decide next. A core plus ${n} modules: take only what your business needs.`,
    card: 'One private place to run the business. A core plus the modules you need.', say: 'One private place to run the business' },
  demo: { path: 'demo/', up: '../', title: 'Try the full hub with an invented company', from: ['.'],
    description: () => 'The whole hub with every module, running in your browser with an invented company. See it as an owner, a team lead, a team member or the public.',
    card: 'Every module, with invented clients, people and numbers. It runs in your browser.', say: 'Try the full hub with an invented company' },
  starter: { path: 'starter/', up: '../', title: 'Try the small hub, only money and deals', from: ['.'],
    description: () => 'The small hub with two modules, Financials and Clients and deals, running in your browser with an invented company. Enough for a business that invoices.',
    card: 'Two modules, Financials and Clients and deals, with an invented company. It runs in your browser.', say: 'Try the small hub, only money and deals' },
  choose: { path: 'choose/', up: '../', title: 'Choose your modules and get your settings file', from: ['demo/choose.mjs', 'modules', 'connectors'],
    description: () => 'Tick the modules and connectors your business needs. A module that needs another ticks it too, and the page writes your hub.config.js. Nothing is sent.',
    card: 'Tick what your business needs and copy your settings file.', say: 'Choose your modules and get your settings file' },
};

/** The lines for the head of a page: title, description, its one address, the link preview, icons and what it is. */
export function head(key, { count = 0 } = {}) {
  const p = PAGES[key], url = HOME + p.path, description = p.description(count);
  const data = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': `${HOME}#organization`, name: NAME, url: HOME, logo: `${HOME}brand/icon-512.png`, description: ABOUT, sameAs: [REPO] },
    { '@type': 'WebSite', '@id': `${HOME}#website`, url: HOME, name: NAME, publisher: { '@id': `${HOME}#organization` }, inLanguage: 'en' },
    { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: p.title, description, isPartOf: { '@id': `${HOME}#website` }, about: { '@id': `${HOME}#organization` }, inLanguage: 'en' },
  ] };
  return [
    `<title>${esc(`${p.title} | ${NAME}`)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<link rel="canonical" href="${url}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:title" content="${esc(p.title)}">`,
    `<meta property="og:description" content="${esc(p.card)}">`,
    `<meta property="og:image" content="${HOME}brand/share-${key}.jpg">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${esc(`${NAME}. ${p.say}`)}">`,
    `<meta property="og:site_name" content="${NAME}">`,
    '<meta property="og:locale" content="en_US">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<link rel="icon" href="${p.up}favicon.ico" sizes="32x32">`,
    `<link rel="icon" href="${p.up}brand/favicon.svg" type="image/svg+xml">`,
    `<link rel="icon" href="${p.up}brand/icon-96.png" type="image/png" sizes="96x96">`,
    `<link rel="apple-touch-icon" href="${p.up}brand/icon-180.png">`,
    `<link rel="manifest" href="${p.up}site.webmanifest">`,
    `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
  ].join('\n');
}

// The day a page last changed: the last commit that touched its files. With no git history at hand, the sitemap leaves the date out.
const changed = (paths) => { try { return execFileSync('git', ['log', '-1', '--format=%cI', '--', ...paths], { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

/** The files beside the pages. `count` is how many modules there are. */
export function buildExtras(out, { count }) {
  const { site: { light } } = palette(), write = (f, text) => writeFileSync(join(out, f), text);
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.values(PAGES).map((p) => { const day = changed(p.from); return `<url><loc>${HOME}${p.path}</loc>${day ? `<lastmod>${day}</lastmod>` : ''}</url>`; }).join('\n')}\n</urlset>\n`);
  write('site.webmanifest', `${JSON.stringify({ name: NAME, short_name: NAME, description: ABOUT, start_url: './', scope: './', display: 'browser', background_color: light.paper, theme_color: light.lead, lang: 'en',
    icons: [{ src: 'brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: 'brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: 'brand/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }, null, 1)}\n`);
  write('llms.txt', `# ${NAME}

> ${ABOUT}

${NAME} is a public code library, not a hosted service. A business copies it into a private repo of its own, picks modules, adds its own look and puts it online on Cloudflare: a Worker, a database and a login, all three with free plans. There are ${count} modules. The code is public to read and has no license yet, so ask before using it.

It fits services firms with monthly clients: accounting, staffing, agencies, consultancies, IT support. With two modules it fits almost any business that invoices. It has no stock, till or appointments, so shops, restaurants and clinics with bookings are outside it for now.

Each person sees only their part. An owner sees all, a team lead sees client work with no costs or money results, a team member sees their own work, an admin assistant sees the month end list. Each business has its own database. Connections to billing systems only read.

This site sets no cookies and has no trackers. The demos use invented clients, people and numbers, and keep changes in the visitor's browser.

## Pages

- [${NAME}](${HOME}): what it is, who it fits, screens, the modules, how to start, who sees what
- [The full demo](${HOME}demo/): every module with an invented company, seen as an owner, a team lead, a team member or the public
- [The small demo](${HOME}starter/): only Financials and Clients and deals
- [Choose your modules](${HOME}choose/): lists every module with what it needs and writes the settings file

## Code

- [The repository](${REPO}): the core, the modules, the connectors, the themes and the README with how to deploy
- [How modules meet](${REPO}/blob/main/modules/README.md): slots and hooks, so any module can be missing

## Optional

- [The brand's colours](${REPO}/blob/main/brand/README.md): the palette of this project's own pages
`);
  write('404.html', `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found | ${NAME}</title>
<base href="${new URL(HOME).pathname}">
<link rel="icon" href="favicon.ico" sizes="32x32">
<link rel="icon" href="brand/favicon.svg" type="image/svg+xml">
<meta name="theme-color" content="${light.lead}">
<style>
@font-face { font-family: Display; src: url(landing/display.woff2) format('woff2'); font-weight: 400 800; font-display: swap; }
@font-face { font-family: Text; src: url(landing/text.woff2) format('woff2'); font-weight: 400 700; font-display: swap; }
body { margin: 0; min-height: 100vh; min-height: 100svh; display: grid; align-content: center; gap: 28px; padding: 32px max(6vw, 24px); background: ${light.lead}; color: ${light['on-lead']}; font: 18px/1.55 Text, system-ui, sans-serif; }
img { height: 32px; width: auto; display: block; } h1 { font: 600 clamp(40px, 6vw, 84px)/1.04 Display, system-ui, sans-serif; letter-spacing: -.02em; margin: 0 0 20px; } p { margin: 0; max-width: 34em; }
a { color: inherit; text-underline-offset: 5px; display: inline-block; padding-block: 10px; } a:focus-visible { outline: 3px solid currentColor; outline-offset: 4px; }
</style>
</head>
<body>
<a href="./" aria-label="${NAME}, first page"><img src="brand/logo-${palette().logo.stage}.svg" alt="" width="207" height="32"></a>
<main>
<h1>Page not found</h1>
<p>Nothing lives at this address. Go to the <a href="./">first page</a>, open the <a href="demo/">live demo</a> or <a href="choose/">choose your modules</a>.</p>
</main>
</body>
</html>
`);
}
