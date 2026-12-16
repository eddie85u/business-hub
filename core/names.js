// Names compared without accents, capitals, punctuation or the kind of company: "ACME, S.A.S." is "Acme".
export const same = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/(?<=.) (llc|inc|ltd|ltda|corp|sas|sa|sl)$/, '');
