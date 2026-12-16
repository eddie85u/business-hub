// What the deals bring to the forecast: each one weighted by the chance its stage gives it, from its expected start.
import { dayOf, daysBetween, monthEnd, monthOf, monthStart } from '../../core/dates.js';

export function forecastLines(month, d) {
  const out = [];
  for (const deal of d.deals ?? []) {
    const stage = d.stages.find((s) => s.id === deal.stage_id);
    if (!stage || stage.outcome === 'lost' || !deal.expected_start || !deal.amount_cents) continue;
    // With seats turned on, a won deal becomes a seat, and the seat brings the revenue.
    if (stage.outcome === 'won' && d.engagements) continue;
    const start = monthOf(deal.expected_start);
    if (deal.billing === 'once' ? start !== month : start > month) continue;
    const inMonth = daysBetween(monthStart(month), monthEnd(month)) + 1;
    const part = deal.billing === 'once' || start < month ? 1 : (daysBetween(deal.expected_start, monthEnd(month)) + 1) / inMonth;
    const won = stage.outcome === 'won';
    const chance = won ? 1 : stage.win_pct / 100;
    const client = deal.client_id && d.clients.find((c) => c.id === deal.client_id);
    const base = { from: won ? deal.title : `${deal.title}, ${stage.win_pct}% chance`, likely: !won, deal: deal.id, cash: dayOf(month, 28) };
    out.push({ ...base, kind: 'revenue', ...(client ? { key: `client:${client.id}`, name: client.name } : { key: 'deals', name: 'New deals' }), amount: Math.round(deal.amount_cents * part * chance), monthly: won && deal.billing !== 'once' ? deal.amount_cents : 0 });
    if (deal.cost_cents) out.push({ ...base, kind: 'direct cost', key: 'deals', name: 'New deals', amount: Math.round(deal.cost_cents * part * chance) });
  }
  return out.filter((l) => l.amount > 0);
}
