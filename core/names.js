// Names compared without accents, capitals, punctuation or the kind of company: "ACME, S.A.S." is "Acme".
// Who pays for a client: the partner firm that hires us for it, or the client itself.
export const payer = (clients, id) => (clients ?? []).find((c) => c.id === id)?.partner_id ?? id;
export const same = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/(?<=.) (llc|inc|ltd|ltda|corp|sas|sa|sl)$/, '');
// What people read for each kind of access. The words in the database stay short.
export const ROLES = { owner: 'Owner', lead: 'Team lead', assistant: 'Admin assistant', member: 'Team member', client: 'Client', partner: 'Partner' };
