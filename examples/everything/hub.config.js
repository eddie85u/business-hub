// Every module the library has, in the project's own look (examples/theme). This is the demo on the project's web page.
export default {
  title: 'Business Hub',
  theme: '../theme',
  modules: ['home', 'pending', 'financials', 'crm', 'services', 'client-invoices', 'month-end', 'time', 'workload', 'reviews', 'documents', 'files', 'portal', 'hiring', 'guides', 'ai'],
  connectors: ['alegra'],
  settings: { currency: 'USD', our_legal_name: 'Demo Services LLC', our_signer: 'Olivia Demo', our_signer_title: 'Director' },
};
