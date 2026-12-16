import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import { code, fill, parseTemplate } from '../modules/documents/rules.js';

const all = (call, who = 'owner@x.co') => call(who, 'GET', '/api/all').then((r) => r.data);
const SIGNER = { our_legal_name: 'Us LLC', our_signer: 'Olivia', our_signer_title: 'Director' };

test('a template with a mistake stops the build', () => {
  const t = (head, body = 'x') => () => parseTemplate('t', `title: T\nfor: client\n${head}\n---\n${body}`);
  assert.throws(t('', '{{nope}}'), /nope.* has no field/);
  assert.throws(t('field a: A | somewhere'), /not a place/);
  assert.throws(t('field a: A | | dates'), /not a mark/);
  assert.throws(t('when: later'), /won or hired/);
  assert.throws(() => parseTemplate('t', 'title: T'), /---/);
});

test('blanks: what someone wrote wins, then the records, then their other documents', () => {
  const t = parseTemplate('t', 'title: T\nfor: client\nfield a: Name | client.legal_name, same\nfield b: Day | deal.start | date\nfield c: Tasks | | long\nfield d: Tax | | theirs\nfield e: Extra | = None\n---\n{{a}}, {{b}}, {{d}}, {{e}}\n\n{{c}}');
  const r = fill(t, { 'deal.start': '2027-01-04' }, { c: '- one\ntwo | {{a}}' }, { a: 'Acme' });
  assert.equal(r.text, 'Acme, January 4, 2027, ______________________, None\n\n- one\n- two     a');
  assert.deepEqual(r.missing, []);
  assert.deepEqual(fill(t, { 'client.legal_name': 'Acme LLC' }, {}, { a: 'Acme' }).fields[0].source, 'client');
  assert.deepEqual(fill(t, {}).missing, ['Name', 'Day', 'Tasks']);
  assert.match(fill(t, {}).text, /^==Name==, ==Day==/);
  assert.deepEqual([code('Harbor Homes', 4521), code('Ño', 0), code('', 8999)], ['HRB-5521', 'NOX-1000', 'DCO-9999']);
});

test('a won deal brings its NDA and agreement, once, whoever moves it and however it gets there', async () => {
  const { call, all: sql } = await hub({ settings: SIGNER });
  const docs = () => sql('SELECT template, deal_id, client_id, status FROM documents ORDER BY id');
  await call('lead@x.co', 'POST', '/api/move-deal', { id: 1, stage_id: 5 });
  assert.deepEqual(docs(), [{ template: 'nda', deal_id: 1, client_id: null, status: 'draft' }, { template: 'agreement', deal_id: 1, client_id: null, status: 'draft' }]);
  await call('lead@x.co', 'POST', '/api/move-deal', { id: 1, stage_id: 4 });
  await call('lead@x.co', 'POST', '/api/move-deal', { id: 1, stage_id: 5 });
  assert.equal(docs().length, 2);
  // Through the form, for a client who already has an NDA: only a new agreement.
  await call('owner@x.co', 'PUT', '/api/rows/deals/1', { title: 'One', client_id: 1, kind: 'new', stage_id: 5, billing: 'monthly' });
  await call('owner@x.co', 'POST', '/api/document', { template: 'nda', client_id: 1 });
  await call('owner@x.co', 'PUT', '/api/rows/deals/2', { title: 'Two', client_id: 1, kind: 'upsell', stage_id: 5, billing: 'monthly' });
  assert.deepEqual(docs().slice(3), [{ template: 'agreement', deal_id: 2, client_id: 1, status: 'draft' }]);
});

test('only owners see documents and their templates', async () => {
  const { call } = await hub();
  await call('lead@x.co', 'POST', '/api/move-deal', { id: 1, stage_id: 5 });
  for (const who of ['lead@x.co', 'ana@x.co', 'sol@x.co']) {
    const d = await all(call, who);
    assert.deepEqual([d.data.documents, d.meta.documents, d.templates], [undefined, undefined, undefined], who);
    assert.equal((await call(who, 'GET', '/api/document/1')).status, 403, who);
    assert.equal((await call(who, 'POST', '/api/document/1', { status: 'cancelled' })).status, 403, who);
    assert.equal((await call(who, 'POST', '/api/document', { template: 'nda', client_id: 1 })).status, 403, who);
    assert.equal((await call(who, 'DELETE', '/api/rows/documents/1')).status, 403, who);
  }
  assert.equal((await all(call)).data.documents.length, 2);
});

test('from draft to signed: nothing missing, then the text never changes', async () => {
  const { call, db } = await hub({ settings: SIGNER });
  const doc = (id, body) => call('owner@x.co', body ? 'POST' : 'GET', `/api/document/${id}`, body);
  await call('owner@x.co', 'PUT', '/api/rows/deals/1', { title: 'Clerk', client_id: 1, kind: 'new', stage_id: 5, billing: 'monthly', amount_cents: 260000, expected_start: '2027-01-04', contact: 'Pat' });
  await call('owner@x.co', 'POST', '/api/move-deal', { id: 1, stage_id: 5 });
  const [nda, agreement] = [1, 2];
  assert.deepEqual((await doc(nda)).data.missing, []);
  await doc(nda, { values: { address: '1 Main St', party: 'Acme LLC' } });
  const draft = (await doc(agreement)).data;
  assert.match(draft.text, /\| Client \| Acme LLC \|[\s\S]*1 Main St[\s\S]*\$2,600 \|[\s\S]*January 4, 2027/);
  assert.match(draft.number, /^ACM-\d{4}$/);
  assert.deepEqual(draft.missing, ['What we do, one per line']);
  assert.equal((await doc(agreement, { status: 'final' })).status, 409);
  assert.equal((await doc(agreement, { status: 'signed', signed_on: '2026-12-01' })).status, 409, 'a draft is never signed');
  assert.equal((await doc(nda, { status: 'final' })).status, 200);
  for (const bad of [{ status: 'signed' }, { status: 'signed', signed_on: '2099-01-01' }, { status: 'signed', signed_on: '2026-12-01', link: 'javascript:alert(1)' }, { values: { party: 'Other' } }]) assert.ok((await doc(nda, bad)).status >= 400, JSON.stringify(bad));
  assert.equal((await doc(nda, { status: 'signed', signed_on: '2026-12-01' })).status, 200);
  assert.match((await doc(agreement)).data.text, /NDA signed on \| December 1, 2026/);
  db.count.queries = 0;
  await doc(agreement, { values: { duties: 'Bills\nBank' } });
  assert.ok(db.count.queries <= 50, `${db.count.queries} queries`);
  await doc(agreement, { status: 'final' });
  const before = (await doc(agreement)).data.text;
  await call('owner@x.co', 'PUT', '/api/rows/deals/1', { title: 'Clerk', client_id: 1, kind: 'new', stage_id: 5, billing: 'monthly', amount_cents: 999900 });
  assert.equal((await doc(agreement)).data.text, before);
  for (const body of [{ status: 'draft' }, { status: 'cancelled' }]) assert.equal((await doc(nda, body)).status, 409, 'signed is the end');
  assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/documents/1')).status, 409);
  assert.equal((await call('owner@x.co', 'PUT', '/api/rows/documents/1', { title: 'x', status: 'draft' })).status, 409);
  assert.equal((await doc(agreement, { status: 'draft' })).status, 200);
  assert.match((await doc(agreement)).data.text, /\$9,999/);
  assert.equal((await doc(99)).status, 404);
  assert.equal((await doc(agreement, { values: { nope: 'x' } })).status, 400);
});

test('without who signs for us a document cannot be final', async () => {
  const { call } = await hub();
  await call('owner@x.co', 'POST', '/api/document', { template: 'nda', client_id: 1 });
  assert.deepEqual((await call('owner@x.co', 'GET', '/api/document/1')).data.missing, ['Who signs for us (in Setup)']);
});

test('hired: one new person, their documents, and pay only owners see', async () => {
  const { call, all: sql, db } = await hub({ settings: SIGNER });
  const lead = await all(call, 'lead@x.co');
  assert.ok(!JSON.stringify(lead).match(/43219|45678/), 'a lead never sees what a candidate earns');
  assert.ok(!lead.meta.candidates.fields.some(([f]) => /cents/.test(f)));
  for (const who of ['ana@x.co', 'sol@x.co']) {
    assert.equal((await all(call, who)).data.candidates, undefined);
    assert.equal((await call(who, 'POST', '/api/move-candidate', { id: 1, stage_id: 6 })).status, 403);
  }
  db.count.queries = 0;
  assert.equal((await call('lead@x.co', 'POST', '/api/move-candidate', { id: 1, stage_id: 6 })).status, 200);
  assert.ok(db.count.queries <= 50, `${db.count.queries} queries`);
  assert.deepEqual(sql("SELECT name, email, status FROM people WHERE id = 3"), [{ name: 'Cleo', email: 'cleo@x.co', status: 'active' }]);
  assert.equal(sql('SELECT COUNT(*) AS n FROM users WHERE person_id = 3')[0].n, 0, 'being hired never opens a login');
  assert.deepEqual(sql('SELECT template, candidate_id, person_id FROM documents ORDER BY id'), [{ template: 'contractor-nda', candidate_id: 1, person_id: 3 }, { template: 'contractor', candidate_id: 1, person_id: 3 }]);
  const contract = (await call('owner@x.co', 'GET', '/api/document/2')).data;
  assert.match(contract.text, /Cleo[\s\S]*Clerk[\s\S]*January 4, 2027[\s\S]*\$432\.19/);
  assert.deepEqual(contract.missing, ['Country of residence']);
  await call('owner@x.co', 'POST', '/api/move-candidate', { id: 1, stage_id: 5 });
  await call('owner@x.co', 'POST', '/api/move-candidate', { id: 1, stage_id: 6 });
  assert.deepEqual([sql('SELECT COUNT(*) AS n FROM people')[0].n, sql('SELECT COUNT(*) AS n FROM documents')[0].n], [3, 2]);
});

test('someone we already know is not added twice, and a lead can edit a candidate without losing the pay', async () => {
  const { call, all: sql } = await hub();
  await call('lead@x.co', 'PUT', '/api/rows/candidates/1', { name: 'Ana', role: 'Senior', stage_id: 5 });
  assert.deepEqual(sql('SELECT role, pay_cents FROM candidates WHERE id = 1'), [{ role: 'Senior', pay_cents: 43219 }]);
  await call('lead@x.co', 'PUT', '/api/rows/candidates/1', { name: 'Ana', role: 'Senior', stage_id: 6 });
  assert.deepEqual([sql('SELECT person_id FROM candidates WHERE id = 1')[0].person_id, sql('SELECT COUNT(*) AS n FROM people')[0].n], [1, 2]);
});

test('hiring keeps its own stages and trail', async () => {
  const { call, all: sql } = await hub();
  await call('lead@x.co', 'POST', '/api/move-candidate', { id: 2, stage_id: 7, reason: 'Pay' });
  assert.equal(sql("SELECT body FROM candidate_notes WHERE kind = 'moved'")[0].body, 'Applied to Not now: Pay');
  const stages = sql('SELECT id, name, outcome, stale_days FROM hiring_stages ORDER BY position');
  assert.equal((await call('owner@x.co', 'POST', '/api/hiring-stages', { stages: stages.filter((s) => s.outcome !== 'hired') })).status, 400);
  assert.equal((await call('owner@x.co', 'POST', '/api/hiring-stages', { stages: stages.filter((s) => s.id !== 5) })).status, 409, 'someone is in Offer');
  assert.equal((await call('owner@x.co', 'POST', '/api/hiring-stages', { stages: [...stages.slice(0, 5), { name: 'Trial week', outcome: 'open', stale_days: 5 }, ...stages.slice(5)] })).status, 200);
  assert.equal(sql("SELECT position FROM hiring_stages WHERE name = 'Trial week'")[0].position, 6);
  await call('lead@x.co', 'DELETE', '/api/rows/candidates/2');
  assert.equal(sql('SELECT COUNT(*) AS n FROM candidate_notes WHERE candidate_id = 2')[0].n, 0, 'their trail goes with them');
});
