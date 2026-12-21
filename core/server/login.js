// Who is calling? Cloudflare Access signs every request; we check the signature ourselves as well.
// Each server has its own Access application, so `ACCESS_AUD` makes a login of one useless on the other.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { Refused } from './records.js';

const LOCAL = ['localhost', '127.0.0.1'];
// Local testing only: needs the .dev.vars flag AND a local address.
export const isLocal = (request, env) => Boolean(env.DEV_LOGIN) && LOCAL.includes(new URL(request.url).hostname);
const keys = new Map();
export async function signedInEmail(request, env) {
  if (isLocal(request, env)) return decodeURIComponent(/(?:^|; )dev_user=([^;]+)/.exec(request.headers.get('Cookie') ?? '')?.[1] ?? env.DEV_LOGIN);
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) throw new Refused(503, 'Login is not set up yet');
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) throw new Refused(401, 'Please sign in');
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  if (!keys.has(issuer)) keys.set(issuer, createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)));
  try {
    const { payload } = await jwtVerify(token, keys.get(issuer), { issuer, audience: env.ACCESS_AUD, algorithms: ['RS256'] });
    if (typeof payload.email !== 'string') throw new Error('no email');
    return payload.email;
  } catch { throw new Refused(401, 'Please sign in again'); }
}
