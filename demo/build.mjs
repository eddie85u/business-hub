// node demo/build.mjs <hub.config.js> <folder>: the same hub as a page that runs alone in the browser, with invented data.
import { build as bundle } from 'esbuild';
import { mkdtempSync, readFileSync, readdirSync, rmSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.mjs';

// extra: more SQL to load after the invented company, such as the business's own guides. demo: changes to the config's own demo options.
export async function buildDemo(configFile, outDir, { extra = '', demo: more = {} } = {}) {
  const work = mkdtempSync(join(tmpdir(), 'hub-'));
  const { config, pub, out } = await build(configFile, work);
  const demo = { version: '1', people: [['owner@demo.test', 'Owner'], ['lead@demo.test', 'Team lead'], ...(config.modules.includes('month-end') ? [['assistant@demo.test', 'Admin assistant']] : []), ['ana@demo.test', 'Member'], ['stranger', 'The public, no login']], ...config.demo, ...more };
  const tables = readdirSync(join(out, 'migrations')).sort().map((f) => readFileSync(join(out, 'migrations', f), 'utf8')).join('\n');
  const made = { 'demo:tables': [tables, 'text'], 'demo:options': [JSON.stringify({ version: demo.version, modules: config.modules, extra }), 'json'] };
  const folder = resolve(outDir);
  cpSync(pub, folder, { recursive: true });
  const { metafile } = await bundle({ entryPoints: [fileURLToPath(new URL('page.js', import.meta.url))], outfile: join(folder, 'demo.js'), bundle: true, format: 'esm', target: 'es2022', external: ['./app.js'], metafile: true,
    nodePaths: [fileURLToPath(new URL('../node_modules', import.meta.url)), resolve('node_modules')],
    plugins: [{ name: 'demo', setup(b) {
      b.onResolve({ filter: /^demo:worker$/ }, () => ({ path: join(out, 'worker.js') }));
      b.onResolve({ filter: /^demo:/ }, (a) => ({ path: a.path, namespace: 'demo' }));
      b.onLoad({ filter: /.*/, namespace: 'demo' }, (a) => ({ contents: made[a.path][0], loader: made[a.path][1] }));
    } }] });
  rmSync(work, { recursive: true, force: true });
  const bar = `<div class="demo"><span><b>Demo.</b> Invented clients, people and numbers. Your changes stay in this browser.${(demo.links ?? []).map(([t, to]) => (to ? ` <a href="${to}">${t}</a>` : ` <b>${t}</b>`)).join(' ·')}</span><label for="as">See it as</label><select id="as">${demo.people.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select><button id="again" class="small">Start over</button></div>`;
  const css = '<style>.demo{background:var(--warn);display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:8px 24px;font-size:14px}.demo span{flex:1 1 280px}.demo a{color:inherit}.demo label{margin:0}.demo select{width:auto;max-width:100%}.door{max-width:480px;margin:48px auto}.door input{margin-bottom:12px}@media(max-width:700px){.demo{padding:8px 16px}}</style>';
  const search = `<meta name="description" content="A private hub for a business: money, deals, people and reviews in one place. Try it with an invented company.">\n<meta name="claude:search" content="Interactive demo of ${config.title}, a private business hub filled with invented data. Switch between owner, team lead, assistant, member and public to see what each can open. Covers ${config.modules.join(', ')}, with forecast, real numbers, cash by week and alerts.">`;
  const edit = (html, a, b) => { if (!html.includes(a)) throw new Error(`index.html changed: ${a}`); return html.replace(a, b); };
  let html = readFileSync(join(folder, 'index.html'), 'utf8');
  html = edit(html, /<title>.*<\/title>/.exec(html)[0], `<title>${demo.title ?? `${config.title} demo`}</title>\n${search}`);
  html = edit(html, '<script type="module" src="app.js"></script>', `${css}\n<script src="https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-asm.js"></script>\n<script type="module" src="demo.js"></script>`);
  writeFileSync(join(folder, 'index.html'), edit(html, '<body>', `<body>\n${bar}`));
  return Object.keys(metafile.inputs).length;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(`Demo ready, ${await buildDemo(process.argv[2], process.argv[3])} files bundled`);
