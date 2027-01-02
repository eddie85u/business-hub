// node build.mjs <hub.config.js> <folder>: puts together one business's hub from the parts its config names.
// Writes public/ (the page), migrations/ (the tables) and worker.js (the server). Nothing in that folder is edited by hand.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseTemplate } from './modules/documents/rules.js';

const LIB = dirname(fileURLToPath(import.meta.url));
const load = async (file) => (await import(pathToFileURL(file))).default;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function build(configFile, outDir) {
  const config = await load(resolve(configFile));
  const home = dirname(resolve(configFile));
  const out = resolve(outDir);
  // A business can keep modules and connectors of its own next to its config. Same name: its own one wins.
  const find = (kind, name) => { const dir = [join(home, kind, name), join(LIB, kind, name)].find(existsSync); if (!dir) throw new Error(`There is no ${kind.slice(0, -1)} called ${name}`); return dir; };
  const modules = config.modules.map((name) => ({ name, dir: find('modules', name) }));
  const connectors = (config.connectors ?? []).map((name) => ({ name, dir: find('connectors', name) }));
  for (const part of ['public', 'migrations', 'worker.js', 'ai.js']) rmSync(join(out, part), { recursive: true, force: true });
  const pub = join(out, 'public');
  mkdirSync(join(out, 'migrations'), { recursive: true });

  for (const f of readdirSync(join(LIB, 'core'))) if (!['server', 'schema'].includes(f)) cpSync(join(LIB, 'core', f), join(pub, 'core', f), { recursive: true });
  cpSync(join(LIB, 'connectors/csv'), join(pub, 'connectors/csv'), { recursive: true });
  cpSync(resolve(home, config.theme ?? join(LIB, 'themes/plain')), join(pub, 'theme'), { recursive: true });
  // Only what the page needs: server.js and the tables stay out. Rules of modules left out are copied too, since others may use them.
  for (const name of readdirSync(join(LIB, 'modules'))) if (existsSync(join(LIB, 'modules', name, 'rules.js'))) cpSync(join(LIB, 'modules', name, 'rules.js'), join(pub, 'modules', name, 'rules.js'));
  for (const m of modules) for (const f of ['page.js', 'rules.js', 'paper.js']) if (existsSync(join(m.dir, f))) cpSync(join(m.dir, f), join(pub, 'modules', m.name, f));
  for (const dir of [join(LIB, 'core'), ...modules.map((m) => m.dir)]) if (existsSync(join(dir, 'schema'))) for (const f of readdirSync(join(dir, 'schema'))) cpSync(join(dir, 'schema', f), join(out, 'migrations', f));

  const ids = (list, kind) => list.map((m, i) => [`${kind}${i}`, m]);
  writeFileSync(join(pub, 'app.js'), `import { start } from './core/kernel.js';\nimport { first, last } from './core/pages.js';\n${ids(modules, 'm').map(([id, m]) => `import ${id} from './modules/${m.name}/page.js';`).join('\n')}\nstart([first, ${ids(modules, 'm').map(([id]) => id).join(', ')}, last], ${JSON.stringify(config.title)});\n`);
  // Someone outside gets a small app with their own pages. The server gives it to them in place of app.js, and no file of any other module.
  const guest = ids(modules, 'm').filter(([, m]) => /\bguestPages\b/.test(readFileSync(join(m.dir, 'page.js'), 'utf8')));
  writeFileSync(join(pub, 'guest.js'), `import { start } from './core/kernel.js';\n${guest.map(([id, m]) => `import ${id} from './modules/${m.name}/page.js';`).join('\n')}\nstart([${guest.map(([id]) => id).join(', ')}], '');\n`);
  writeFileSync(join(pub, 'index.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(config.title)}</title>
<link rel="icon" href="theme/mark.svg">
<link rel="stylesheet" href="theme/theme.css">
<link rel="stylesheet" href="core/base.css">
<script type="module" src="app.js"></script>
</head>
<body>
<header><div class="top"><img src="theme/mark.svg" alt=""><h1>${esc(config.title)}</h1><span id="who"></span></div><nav id="nav" aria-label="Pages"></nav></header>
<main id="main"><p class="muted">Loading</p></main>
<dialog id="dialog"></dialog>
<div id="toast" role="status"></div>
</body>
</html>
`);

  // What this business left out, so Setup can say what turning it on would add.
  const others = [];
  for (const name of readdirSync(join(LIB, 'modules'))) if (existsSync(join(LIB, 'modules', name, 'server.js')) && !config.modules.includes(name)) { const { title, adds } = await load(join(LIB, 'modules', name, 'server.js')); others.push({ title, adds }); }
  // The business's own document templates, or the examples. They go to the server only: nobody can open them from the page.
  const papers = resolve(home, config.documents ?? join(LIB, 'modules/documents/templates'));
  const documents = config.modules.includes('documents') ? readdirSync(papers).filter((f) => f.endsWith('.md') && f !== 'README.md').sort().map((f) => parseTemplate(f.replace(/^\d+-|\.md$/g, ''), readFileSync(join(papers, f), 'utf8'))) : [];
  const path = (f) => { const p = relative(out, f).replaceAll('\\', '/'); return p.startsWith('.') ? p : `./${p}`; };
  writeFileSync(join(out, 'worker.js'), `// Written by build.mjs from hub.config.js.
import { createHub } from '${path(join(LIB, 'core/server/hub.js'))}';
${ids(modules, 'm').map(([id, m]) => `import ${id} from '${path(join(m.dir, 'server.js'))}';`).join('\n')}
${ids(connectors, 'c').map(([id, c]) => `import ${id} from '${path(join(c.dir, 'connector.js'))}';`).join('\n')}

export default createHub({
  modules: [${ids(modules, 'm').map(([id]) => id).join(', ')}],
  connectors: [${ids(connectors, 'c').map(([id]) => id).join(', ')}],
  others: ${JSON.stringify(others)},
  settings: ${JSON.stringify(config.settings ?? {})},
  documents: ${JSON.stringify(documents)},
  build: ${JSON.stringify(Date.now().toString(36))},
});
`);
  // AI assistants talk to a server of their own: it knows the modules' records and roles, and has none of their addresses (modules/ai/README.md).
  const ai = modules.find((m) => m.name === 'ai');
  if (ai) writeFileSync(join(out, 'ai.js'), `// Written by build.mjs from hub.config.js.
import { createAi } from '${path(join(ai.dir, 'mcp.js'))}';
${ids(modules, 'm').map(([id, m]) => `import ${id} from '${path(join(m.dir, 'server.js'))}';`).join('\n')}

export default createAi({ title: ${JSON.stringify(config.title)}, modules: [${ids(modules, 'm').map(([id]) => id).join(', ')}], settings: ${JSON.stringify(config.settings ?? {})} });
`);
  return { config, out, pub };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { config, out } = await build(process.argv[2], process.argv[3]);
  console.log(`${config.title}: ${config.modules.join(', ')}. Written to ${out}`);
}
