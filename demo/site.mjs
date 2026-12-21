// node demo/site.mjs <folder>: the project's web page. The full demo at the root and the small one in starter/.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildDemo } from './build.mjs';
import { buildChoose } from './choose.mjs';

const out = process.argv[2] ?? 'dist/site';
const links = (all, starter, choose) => [['Everything', all], ['Only money and deals', starter], ['Choose your modules', choose], ['Code on GitHub', 'https://github.com/eddie85u/business-hub']];
rmSync(out, { recursive: true, force: true });
// Both live on one address, so each keeps its changes under its own name in the browser.
await buildDemo('examples/everything/hub.config.js', out, { demo: { version: 'everything-8', links: links(null, 'starter/', 'choose/') } });
await buildDemo('examples/starter/hub.config.js', join(out, 'starter'), { demo: { version: 'starter-4', links: links('../', null, '../choose/') } });
await buildChoose(join(out, 'choose'), { picked: ['financials', 'crm'] });
console.log(`Site ready in ${out}`);
