// The invoice as a PDF file, and the email that carries it. The printing and the sending are the hub's own (core/server/mail.js).
import { access, esc, h, login, look, message, print, send } from '../../core/server/mail.js';
import { paper } from './paper.js';

export { access, login, message, send };
// Everything it needs goes inside, so the browser that prints it opens no address of the hub.
export async function page(bill, assets) {
  const { css, mark } = await look(assets);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Invoice ${esc(bill.number)}</title><style>${css}</style></head><body>${paper(bill, h).html.replace('src="theme/mark.svg"', `src="${mark}"`)}</body></html>`;
}
export const pdf = async (env, bill) => print(env, await page(bill, env.ASSETS));
export const fileName = (bill) => `${bill.from.name} - Invoice ${bill.number}.pdf`.replace(/[^\w .-]/g, '');
