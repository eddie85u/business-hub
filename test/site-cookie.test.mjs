import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';

// site_cookie: the website shows "sign in" to someone who signed in here. One word, never an ID or a name.
test('the site cookie goes with the page, only after the login, only when the business asks for it', async () => {
  const { call } = await hub({ settings: { site_cookie: 'acme_hub; .acme.test' } });
  const page = await call('owner@x.co', 'GET', '/');
  assert.equal(page.headers.get('Set-Cookie'), 'acme_hub=1; Path=/; Max-Age=34128000; Secure; SameSite=Lax; Domain=.acme.test');
  assert.equal((await call('owner@x.co', 'GET', '/api/me')).headers.get('Set-Cookie'), null, 'not on the API');
  assert.equal((await call('owner@x.co', 'GET', '/core/base.css')).headers.get('Set-Cookie'), null, 'not on files');
  assert.equal((await call(null, 'GET', '/')).headers.get('Set-Cookie'), null, 'not without a login');
  assert.equal((await call('nobody@else.co', 'GET', '/')).headers.get('Set-Cookie'), null, 'not for an email with no access');
  const plain = await hub();
  assert.equal((await plain.call('owner@x.co', 'GET', '/')).headers.get('Set-Cookie'), null, 'off unless set');
});
