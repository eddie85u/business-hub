// Turns a weekly backup (core/server/backup.js) into SQL for a new database made by the same migrations.
// A row the migrations already added (default stages and such) is replaced by the one in the backup.
// node business-hub/restore.mjs backup.json > restore.sql
// Try it on a new, empty database first, never on the live one. How: AGENTS.md of the hub, "Online".
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) { console.error('Usage: node restore.mjs <backup.json>'); process.exit(1); }
const { made_at, tables } = JSON.parse(readFileSync(file, 'utf8'));
const name = (n) => `"${String(n).replaceAll('"', '""')}"`;
const value = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
const out = [`-- Backup made at ${made_at}`, 'PRAGMA defer_foreign_keys = true;'];
for (const [table, rows] of Object.entries(tables)) {
  for (const row of rows) {
    const cols = Object.keys(row);
    out.push(`INSERT OR REPLACE INTO ${name(table)} (${cols.map(name).join(', ')}) VALUES (${cols.map((c) => value(row[c])).join(', ')});`);
  }
}
process.stdout.write(`${out.join('\n')}\n`);
