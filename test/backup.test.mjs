import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { hub, makeBucket } from './helpers.mjs';
import { KEEP, weekKey, weeklyBackup } from '../core/server/backup.js';

test('the week names sort by date and stay the same all week', () => {
  assert.equal(weekKey(new Date('2026-12-21T00:00:00Z')), 'backups/2026-W52.json');
  assert.equal(weekKey(new Date('2026-12-27T23:59:00Z')), 'backups/2026-W52.json');
  assert.equal(weekKey(new Date('2027-01-01T12:00:00Z')), 'backups/2026-W53.json');
  assert.equal(weekKey(new Date('2027-01-04T12:00:00Z')), 'backups/2027-W01.json');
});

test('one copy a week of every table, the newest kept, and the sync waits for the next run', async () => {
  const BACKUPS = makeBucket();
  const { worker, env, db } = await hub({ env: { BACKUPS } });
  db.sql.exec("INSERT INTO clients (name, status) VALUES ('Acme', 'active')");
  for (let w = 1; w <= KEEP + 2; w += 1) BACKUPS.kept.set(`backups/2020-W${String(w).padStart(2, '0')}.json`, new Uint8Array([1]));
  BACKUPS.kept.set('other/keep.json', new Uint8Array([1]));
  db.count.queries = 0;
  await worker.scheduled({}, env);
  assert.ok(db.count.queries <= 3, `${db.count.queries} database calls`);
  const key = weekKey();
  const copy = JSON.parse(await (await BACKUPS.get(key)).text());
  assert.equal(copy.tables.clients[0].name, 'Acme');
  assert.ok(!('d1_migrations' in copy.tables) && !('sqlite_sequence' in copy.tables));
  const kept = [...BACKUPS.kept.keys()].filter((k) => k.startsWith('backups/'));
  assert.equal(kept.length, KEEP);
  assert.ok(kept.includes(key) && BACKUPS.kept.has('other/keep.json'));
  assert.equal(await weeklyBackup(env), false, 'the same week is not copied twice');
});

test('no bucket, no backup', async () => {
  const { env } = await hub();
  assert.equal(await weeklyBackup(env), false);
});

test('a backup fills an empty database again, row for row', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const BACKUPS = makeBucket();
  const { env, db, all } = await hub({ env: { BACKUPS } });
  db.sql.exec("INSERT INTO clients (name, status) VALUES ('O''Brien \"Co\"', 'active')");
  await weeklyBackup(env);
  const dir = mkdtempSync(join('dist', 'test', 'restore-'));
  writeFileSync(join(dir, 'b.json'), await (await BACKUPS.get(weekKey())).text());
  const sql = execFileSync(process.execPath, [fileURLToPath(new URL('../restore.mjs', import.meta.url)), join(dir, 'b.json')], { encoding: 'utf8' });
  const fresh = await hub({ rows: false });
  fresh.db.sql.exec(sql.replace('PRAGMA defer_foreign_keys = true;', ''));
  assert.deepEqual(fresh.all('SELECT * FROM clients ORDER BY id'), all('SELECT * FROM clients ORDER BY id'));
  assert.deepEqual(fresh.all('SELECT count(*) AS n FROM users'), all('SELECT count(*) AS n FROM users'));
});

test('a backup that fails does not stop the rest of the run', async () => {
  const { worker, env } = await hub({ env: { BACKUPS: { head: async () => { throw new Error('bucket down'); } } } });
  await worker.scheduled({}, env);
});
