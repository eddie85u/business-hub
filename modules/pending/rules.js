// open: nobody started. answered: an owner decided, and someone still has to do what the answer asks.
export const STAGES = ['open', 'doing', 'answered', 'done'];
export const NAMES = { open: 'To do', doing: 'In progress', answered: 'Answered, still to do', done: 'Done' };
// The lines somebody else wrote after the last one this person read.
export const fresh = (notes, seen, id) => notes.filter((n) => n.pending_id === id && !n.mine && n.id > (seen[id] ?? 0)).length;
// Important first, then by date, then the oldest.
export const order = (a, b) => (b.important === 'yes') - (a.important === 'yes') || (a.due_date ?? '9').localeCompare(b.due_date ?? '9') || a.id - b.id;
