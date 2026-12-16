// node copy-to.mjs <folder>: puts a copy of this library in a business's own repo, as <folder>/business-hub.
// A copy, not a link: Cloudflare builds that repo alone, and a change here never reaches a live hub until someone copies and tests it.
import { execSync } from 'node:child_process';
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const to = join(process.argv[2], 'business-hub');
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim();
if (git('status --porcelain')) throw new Error('Commit first, so the copy can say which version it is');
rmSync(to, { recursive: true, force: true });
for (const f of ['core', 'modules', 'connectors', 'themes', 'demo', 'test', 'build.mjs']) cpSync(f, join(to, f), { recursive: true });
writeFileSync(join(to, 'VERSION.md'), `Copy of business-hub at ${git('rev-parse --short HEAD')} (${git('log -1 --format=%cs')}).\n\nDo not edit here: change business-hub, then run \`node copy-to.mjs\` again. What belongs only to this business goes in its own \`modules/\`, \`connectors/\` or \`theme/\`, next to \`hub.config.js\`.\n`);
console.log(`Copied ${git('rev-parse --short HEAD')} to ${to}`);
