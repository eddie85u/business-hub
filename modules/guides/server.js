import { needed } from '../../core/server/fields.js';

export default {
  name: 'guides',
  title: 'Guides',
  adds: 'Your own processes and AI prompts, kept next to the work.',
  entities: { guides: { one: 'Guide', read: ['owner'], write: ['owner'], fields: [['title', 'text', 'Title', needed], ['body', 'long', 'Text', needed]] } },
};
