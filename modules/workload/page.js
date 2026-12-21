// Is the work of each seat growing past what was agreed?
import { addDays, monday } from '../../core/dates.js';
import { spark } from '../../core/charts.js';
import { S, add, can, day, get, h, label, openForm, pct, rows, section, slot, table, tag, today, staff } from '../../core/kernel.js';
import { METRICS as METRIC, scopeCheck, withHours } from './rules.js';

const liveSeats = () => rows('engagements').filter((e) => !e.end_date || e.end_date >= today);
const weeksOf = (s) => withHours(rows('workloads').filter((w) => w.engagement_id === s.id), s, { assignments: rows('assignments'), worklogs: rows('worklogs') }, monday(today));
const n = (v) => (v === null || v === undefined ? '' : v.toLocaleString('en-US'));
const loadTable = (list) => table('workloads', [...list].sort((a, b) => b.week_start.localeCompare(a.week_start)).slice(0, 40), [['Week of', (w) => day(w.week_start)], ['Seat', (w) => label('engagements', get('engagements', w.engagement_id))], ['Hours', (w) => n(w.hours), 'num'], ['Transactions', (w) => n(w.transactions), 'num'], ['Bills', (w) => n(w.bills), 'num'], ['Invoices', (w) => n(w.invoices), 'num'], ['Reconciled', (w) => n(w.accounts), 'num'], ['Properties', (w) => n(w.properties), 'num'], ['Outside the scope', (w) => w.extra]], 'No weeks logged yet. Start with one number you can count easily, such as bills entered.');

function scopeCard(s) {
  const weeks = weeksOf(s).sort((a, b) => a.week_start.localeCompare(b.week_start));
  const c = scopeCheck(weeks);
  const trend = (m) => {
    const grew = m.change !== null && m.change >= 0.15;
    const now = m.now === null ? 'not known' : m.now.toFixed(0);
    return h('div', {}, h('div', { class: 'spark-head' }, h('span', {}, METRIC[m.key]), h('span', {}, h('b', {}, now), ' ', m.change !== null && tag(`${m.change >= 0 ? '+' : ''}${pct(m.change)}`, grew ? 'warn' : 'good'))),
      spark({ label: `${METRIC[m.key]} per week: baseline ${m.base.toFixed(0)}, now ${now}`, values: weeks.map((w) => w[m.key] ?? null), base: m.base, grew }));
  };
  return h('article', { class: 'panel' }, h('h3', {}, label('engagements', s), ' ', c.ready ? tag(c.grew ? 'grew 15% or more' : 'in line with the baseline', c.grew ? 'warn' : 'good') : tag(`${c.weeks} of 6 weeks logged`)),
    c.metrics.length > 0 && h('p', { class: 'muted' }, 'Week by week. The dashed line is the baseline: the first four weeks.'),
    h('div', { class: 'sparks' }, c.metrics.map(trend)),
    c.extras.length > 0 && [h('h4', {}, 'Asked for outside the scope'), h('ul', {}, c.extras.map((x) => h('li', {}, `${day(x.week)}: ${x.text}`)))]);
}

export default {
  renamed: () => ({ work: 'scope' }),
  pages: () => [{ id: 'scope', name: 'Scope', group: 'Team', show: () => staff(), draw: () => [
    section('Is the work growing?', add('workloads', 'Add a week', { week_start: monday(today) }), liveSeats().length ? liveSeats().map(scopeCard) : h('p', { class: 'muted' }, 'No seats running yet. ', h('a', { href: '#clients' }, 'Add a seat in Clients'), ' to follow its work.')),
    h('details', { class: 'fold' }, h('summary', {}, `Every week logged (${rows('workloads').length})`), loadTable(rows('workloads'))), slot('workPage')] }],
  mine: (assignments) => [section('Work each week', add('workloads', 'Add a week', { week_start: monday(today), engagement_id: assignments[0]?.engagement_id }), loadTable(rows('workloads')))],
  clientCard: (c) => { const seats = rows('engagements').filter((e) => e.client_id === c.id && e.scope); return seats.length > 0 && [h('details', {}, h('summary', {}, 'Scope'), seats.map((s) => [h('h4', {}, s.role), h('p', { class: 'pre' }, s.scope), s.scope_triggers && h('p', { class: 'pre muted' }, `What reopens the fee: ${s.scope_triggers}`)]))]; },
  signals(c) {
    const checks = liveSeats().filter((s) => s.client_id === c.id).map((s) => scopeCheck(weeksOf(s)));
    const up = Math.max(0, ...checks.flatMap((x) => x.metrics.map((m) => m.change ?? 0)));
    const grew = checks.some((x) => x.grew);
    const ready = checks.length > 0 && checks.every((x) => x.ready);
    return checks.length > 0 && [['Scope', grew ? `Growing, up to +${pct(up)}` : ready ? 'In line' : 'Too early to tell', grew ? 'warn' : ready ? 'good' : '', 'scope']];
  },
  todos() {
    const week = monday(addDays(today, -7));
    return !staff() ? [] : liveSeats().filter((s) => s.start_date <= addDays(week, 4) && !rows('workloads').some((x) => x.engagement_id === s.id && x.week_start === week))
      .map((s) => ({ date: addDays(week, 7), text: `Log last week's work: ${label('engagements', s)}`, why: 'This is what proves the scope later', go: () => openForm('workloads', { engagement_id: s.id, week_start: week }) }));
  },
};
