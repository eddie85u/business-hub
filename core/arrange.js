// The order each person chose for their tabs and blocks. choice: { order: [ids], hide: [ids] }.
// Something they never placed, such as a new module, shows up after the one it normally follows.
export function arrange(items, choice) {
  const by = new Map(items.map((x) => [x.id, x]));
  const ids = (choice?.order ?? []).filter((id) => by.has(id));
  items.forEach((x, i) => { if (!ids.includes(x.id)) ids.splice(i ? ids.indexOf(items[i - 1].id) + 1 : 0, 0, x.id); });
  return ids.map((id) => by.get(id));
}
export const shown = (items, choice) => arrange(items, choice).filter((x) => !choice?.hide?.includes(x.id));
// The full order after the ones on screen were moved. Hidden or empty ones keep their place.
export function reorder(items, choice, ids) {
  const others = (choice?.order ?? []).filter((id) => !items.some((x) => x.id === id)).map((id) => ({ id }));
  const next = [...ids];
  return arrange([...items, ...others], choice).map((x) => (ids.includes(x.id) ? next.shift() : x.id));
}

// Only lists of short names are kept, whatever the page sends. Null when it is something else.
const part = (v) => { const list = (x) => Array.isArray(x) && x.length <= 60 && x.every((id) => typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id)); return v && list(v.order) && list(v.hide) ? { order: [...new Set(v.order)], hide: [...new Set(v.hide)] } : null; };
export function cleanView(view) {
  const blocks = Object.entries(view?.blocks ?? {}).slice(0, 20).map(([page, v]) => [page, /^[a-z0-9-]{1,40}$/.test(page) && part(v)]);
  const tabs = part(view?.tabs ?? { order: [], hide: [] });
  return tabs && blocks.every(([, v]) => v) ? { tabs, blocks: Object.fromEntries(blocks) } : null;
}
