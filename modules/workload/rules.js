// Baseline = first four logged weeks; now = last four. Needs six weeks before it says anything.
export const METRICS = { hours: 'Hours', transactions: 'Transactions', bills: 'Bills', invoices: 'Invoices', accounts: 'Accounts reconciled', properties: 'Properties' };
export function scopeCheck(weeks) {
  const sorted = [...weeks].sort((a, b) => a.week_start.localeCompare(b.week_start));
  const avg = (list, k) => { const v = list.map((w) => w[k]).filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const out = { weeks: sorted.length, ready: sorted.length >= 6, metrics: [], extras: sorted.filter((w) => w.extra).map((w) => ({ week: w.week_start, text: w.extra })) };
  for (const k of Object.keys(METRICS)) {
    const base = avg(sorted.slice(0, 4), k);
    const now = avg(sorted.slice(-4), k);
    if (base !== null) out.metrics.push({ key: k, base, now, change: out.ready && base && now !== null ? now / base - 1 : null });
  }
  out.grew = out.metrics.some((m) => m.change !== null && m.change >= 0.15);
  return out;
}
