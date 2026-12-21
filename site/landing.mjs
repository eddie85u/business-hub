// The project's own web page, at the root of the site. Its modules come from each module's `title`, `adds` and `needs`,
// so a new one shows up here, in the 3D scene and in the picker with no change.
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { esc, load } from '../demo/choose.mjs';
import { buildExtras, head, HOME, REPO } from './head.mjs';

const here = (f) => new URL(`./${f}`, import.meta.url);
const count = (n) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] ?? String(n);

// The words of the page that are not in a module.
const SHOTS = [
  ['home', 'The day, in one sentence', 'Home opens with how each goal is doing against its own line and what the bank will hold. Then what is late, oldest first.', 'Home and goals: the state of the business in one sentence, a list of what is next and the owners’ list'],
  ['financials', 'What moved the money', 'Revenue, margin, EBITDA and cash, with what needs a look. The chart shows what changed since last month, line by line.', 'Financials: six key figures, alerts and what moved EBITDA since the month before'],
  ['deals', 'What you may win next', 'Your own stages, and every deal with its next step. The forecast counts each one by its chance to win.', 'Deals: a board with a column for each stage'],
  ['month-end', 'What to invoice, what to pay', 'Worked out from the contracts, the start dates and the hours. Tick each line as it goes out.', 'Month end: what to invoice and what to pay, with the lines already done'],
];
// Each screen comes in a light and a dark version (site/shots.mjs takes both), and the device picks.
const SIZES = '(max-width: 560px) 160vw, (max-width: 899px) 92vw, 62vw';
const FITS = (n) => [
  ['Services firms with monthly clients', 'Accounting, staffing, agencies, consultancies, IT support.', n, 'Every module'],
  ['Almost any business that invoices', 'What comes in, what goes out, cash by week, margin and open deals.', 2, 'Financials, Clients and deals'],
  ['Anyone who just wants a deals board', 'With a trail of every call.', 1, 'Clients and deals'],
  ['Shops, restaurants, clinics with bookings', 'They need stock, a till or appointments, and those do not exist here.', 0, 'Not yet'],
];
const STEPS = [
  ['Pick your modules', 'Tick them on a page. It writes the settings file for you.', "modules: ['financials', 'crm'],"],
  ['Copy the library', 'Into a private repo of your own. It moves to a new version only when you say so.', 'node copy-to.mjs ../my-hub'],
  ['Give it your look', 'Your colours, letters and logo, in one folder.', "theme: './theme',"],
  ['Put it online', 'A Worker, a database and a login on Cloudflare. All three have free plans.', 'node business-hub/build.mjs hub.config.js dist'],
];
// What each role opens, as the server decides it (`read` in core/server/base.js and modules/*/server.js).
const ROLES = [['owner', 'Owner'], ['lead', 'Team lead'], ['member', 'Team member'], ['assistant', 'Admin assistant'], ['public', 'Not on the list']];
const RECORDS = [
  ['Costs and margins', 'owner'], ['What each person earns', 'owner'], ['Signed agreements', 'owner'],
  ['Deals', 'owner lead'], ['Client invoices', 'owner lead'], ['The month end list', 'owner assistant'],
  ['The clients they work with', 'owner lead member'], ['Their own hours', 'owner lead member'],
];

export async function buildLanding(out) {
  const modules = await load('modules', 'server.js');
  const title = (name) => modules.find((m) => m.name === name)?.title ?? name;
  // The pieces that lift off each screen, and where they sit on it (site/pops.json, cut by the same run as the screens)
  const pops = JSON.parse(readFileSync(here('pops.json'), 'utf8'));
  const fill = {
    REPO, HOME, HEAD: head('home', { count: modules.length }), COUNT: modules.length, LEANING: count(modules.filter((m) => m.needs.length).length),
    DATA: JSON.stringify(modules.map(({ name, title: t, needs }) => ({ name, title: t, needs }))).replace(/</g, '\\u003c'),
    MODULES: modules.map((m) => `<li><button type="button" data-lean="12" id="m-${esc(m.name)}" aria-pressed="false"><b>${esc(m.title)}</b><span>${esc(m.adds)}</span>${m.needs.length ? `<small>Builds on ${m.needs.map((n) => esc(title(n))).join(', ')}</small>` : ''}</button></li>`).join('\n'),
    SHOTS: SHOTS.map(([f, h, p, alt]) => `<article><div class="say"><h3>${h}</h3><p>${p}</p></div><div class="shot"><div class="slab"><picture><source media="(prefers-color-scheme: dark)" srcset="landing/${f}-dark-800.webp 800w, landing/${f}-dark-1600.webp 1600w" sizes="${SIZES}"><img src="landing/${f}-1600.webp" srcset="landing/${f}-800.webp 800w, landing/${f}-1600.webp 1600w" sizes="${SIZES}" width="1600" height="1000" loading="lazy" decoding="async" alt="${esc(alt)}"></picture>${(pops[f] ?? []).map(([n, x, y, w, z]) => `<picture class="pop" style="left:${x}%;top:${y}%;width:${w}%;--z:${z}px"><source media="(prefers-color-scheme: dark)" srcset="landing/${n.replace('-pop', '-dark-pop')}.webp"><img src="landing/${n}.webp" alt="" loading="lazy"></picture>`).join('')}</div></div></article>`).join('\n'),
    FITS: FITS(modules.length).map(([who, why, n, take]) => `<li><h3>${who}</h3><p>${why}</p><div class="fit"><span class="cells" aria-hidden="true">${modules.map((_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</span><b>${take}</b></div></li>`).join('\n'),
    STEPS: STEPS.map(([h, p, code]) => `<li><h3>${h}</h3><p>${p}</p><code>${esc(code)}</code></li>`).join('\n'),
    ROLES: ROLES.map(([id, name]) => `<label><input type="radio" name="role" id="r-${id}" value="${id}"${id === 'lead' ? ' checked' : ''}><span>${name}</span></label>`).join(''),
    RECORDS: RECORDS.map(([name, who]) => { const yes = who.split(' ').includes('lead'); return `<li data-who="${who}"${yes ? '' : ' class="no"'}><span>${name}</span><b>${yes ? 'Opens' : 'Closed'}</b></li>`; }).join('\n'),
    CSS: readFileSync(here('landing.css'), 'utf8').trim(),
  };
  const html = readFileSync(here('landing.html'), 'utf8').replace(/\{\{([A-Z]+)\}\}/g, (all, k) => { if (!(k in fill)) throw new Error(`landing.html asks for ${all}`); return fill[k]; });
  mkdirSync(join(out, 'landing'), { recursive: true });
  writeFileSync(join(out, 'index.html'), html);
  for (const f of readdirSync(here(''))) if (/\.(webp|woff2|js|txt)$/.test(f)) cpSync(here(f), join(out, 'landing', f));
  // Of the brand folder only the pictures go out: the palette's own files stay in the repo
  cpSync(new URL('../brand', import.meta.url), join(out, 'brand'), { recursive: true, filter: (f) => !/\.(md|mjs|json|ico)$/.test(f) });
  cpSync(new URL('../brand/favicon.ico', import.meta.url), join(out, 'favicon.ico'));
  buildExtras(out, { count: modules.length });
}
