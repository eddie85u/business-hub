// What the page and the AI server both say: the limits, the terms, the tools and what is never there.

// Room for real use, and far below the free plan's daily limits, which the hub itself shares.
export const LIMITS = { minute: 30, day: 300, everyone: 1000, rows: 500000 };
export const KEEP_DAYS = 180; // how long the log of reads stays

// A change in the text is a new version: everyone accepts again.
export const TERMS = { version: 1, text: [
  'I connect only my own AI account, of a type the company approved, protected by two-step login, with training on my content turned off.',
  'What the assistant reads here is confidential under my agreement with the company and its agreements with clients. I use it only for company work. I do not share those chats, and I do not paste or send what it reads anywhere else, by hand or through another tool connected to the same assistant.',
  'Every read is recorded under my name.',
  'If I think somebody else got into my AI account or my hub login, I tell an owner the same day so they can switch it off.',
  'An assistant can be wrong. The hub is the record.'] };

export const NEVER = ['costs and margins', 'what people earn', 'tax papers', 'files', 'notes', 'contacts', 'surveys'];

// name, what it gives, a question to try, and the records a person must be able to see in the hub to have it.
export const TOOLS = [
  { name: 'about', title: 'About this hub', does: 'Who you are here, what you can read, what is left out and the limits.', ask: 'What can you see in my hub?', needs: [] },
  { name: 'month_summary', title: 'Month in short', does: 'What was invoiced, paid, still open and overdue in a month, in all and by client.', ask: 'How is this month going?', needs: ['invoices'] },
  { name: 'list_clients', title: 'Clients', does: 'Each client: status, open seats and since when.', ask: 'Which clients are active?', needs: ['clients'] },
  { name: 'list_invoices', title: 'Invoices', does: 'Invoices by month, client or state, the newest first.', ask: 'Which invoices are overdue?', needs: ['invoices'] },
  { name: 'who_works_where', title: 'Who works where', does: 'Who is in each seat now or soon, the role and the hours a week.', ask: 'Who works for each client?', needs: ['assignments', 'engagements'] },
  { name: 'open_items', title: 'Open items', does: 'What is late or coming up: overdue invoices, client reviews, actions and renewal notices.', ask: 'What needs attention this week?', needs: ['clients'] }];
