// node demo/site.mjs <folder>: the project's web page. The full demo at the root and the small one in starter/.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildDemo } from './build.mjs';

const out = process.argv[2] ?? 'dist/site';
const links = (all, starter) => [['Everything', all], ['Only money and deals', starter], ['Code on GitHub', 'https://github.com/eddie85u/business-hub']];
rmSync(out, { recursive: true, force: true });
// Both live on one address, so each keeps its changes under its own name in the browser.
await buildDemo('examples/everything/hub.config.js', out, { demo: { version: 'everything-4', links: links(null, 'starter/') } });
await buildDemo('examples/starter/hub.config.js', join(out, 'starter'), { demo: { version: 'starter-3', links: links('../', null) } });
console.log(`Site ready in ${out}`);
