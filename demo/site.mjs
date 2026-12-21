// node demo/site.mjs <folder>: the project's web page at the root, the full demo in demo/, the small one in starter/ and the module picker in choose/.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildDemo } from './build.mjs';
import { buildChoose } from './choose.mjs';
import { buildLanding } from '../site/landing.mjs';
import { head } from '../site/head.mjs';

const out = process.argv[2] ?? 'dist/site';
const links = (all, starter, choose) => [['About', '../'], ['Everything', all], ['Only money and deals', starter], ['Choose your modules', choose], ['Code on GitHub', 'https://github.com/eddie85u/business-hub']];
rmSync(out, { recursive: true, force: true });
await buildLanding(out);
// Both demos live on one address, so each keeps its changes under its own name in the browser.
await buildDemo('examples/everything/hub.config.js', join(out, 'demo'), { demo: { version: 'everything-8', head: head('demo'), links: links(null, '../starter/', '../choose/') } });
await buildDemo('examples/starter/hub.config.js', join(out, 'starter'), { demo: { version: 'starter-4', head: head('starter'), links: links('../demo/', null, '../choose/') } });
await buildChoose(join(out, 'choose'), { picked: ['financials', 'crm'], head: head('choose') });
console.log(`Site ready in ${out}`);
