// The records every business has, whatever modules it turns on.
import { ROLES } from '../names.js';
import { needed, pick } from './fields.js';

const ALL = ['owner', 'lead'];
const OWN = ['owner', 'lead', 'member'];
export default {
  name: 'core',
  entities: {
    clients: { one: 'Client', read: OWN, write: ALL, fields: [
      ['name', 'text', 'Name', needed], ['legal_name', 'text', 'Legal entity', { hideOwn: true }],
      ['billing_name', 'text', 'Name in the billing system, if different', { hideOwn: true }],
      ['status', 'pick', 'Status', pick('lead', 'active', 'paused', 'ended')],
      ['partner_id', 'ref', 'Through a partner (the firm that hires us for them, and pays)', { ref: 'clients', hideOwn: true }],
      ['contacts', 'long', 'Contacts', { hideOwn: true }], ['systems', 'text', 'Systems', { hideOwn: true }], ['notes', 'long', 'Notes', { hideOwn: true }],
      ['source', 'text', 'Came from', { auto: true, hideOwn: true }]] },
    people: { one: 'Person', read: OWN, write: ALL, fields: [
      ['name', 'text', 'Name', needed], ['email', 'email', 'Email', { hideOwn: true }], ['country', 'text', 'Country', { hideOwn: true }],
      ['status', 'pick', 'Status', pick('active', 'on leave', 'ended')],
      ['billing_name', 'text', 'Name in the billing system, if different', { hideOwn: true }], ['notes', 'long', 'Notes', { hideOwn: true }]] },
    users: { one: 'Login', read: ['owner'], write: ['owner'], fields: [
      ['email', 'email', 'Email', needed], ['name', 'text', 'Name', needed],
      ['role', 'pick', 'Access', { ...pick('owner', 'lead', 'assistant', 'member'), names: ROLES }],
      ['person_id', 'ref', 'Person (if they work in the seats too)', { ref: 'people' }], ['active', 'int', 'Active (1 or 0)', { required: true, max: 1 }],
      ['keeps_time', 'int', 'Owners: adds time by hand and approves their own week (1 or 0)', { max: 1 }]] },
  },
  // row is null when deleting.
  async before({ db, Refused }, entity, row, before) {
    if (entity === 'clients' && row?.partner_id) {
      const one = await db.prepare('SELECT partner_id FROM clients WHERE id = ?').bind(row.partner_id).first();
      const under = before && await db.prepare('SELECT 1 AS x FROM clients WHERE partner_id = ?').bind(before.id).first();
      if (row.partner_id === before?.id || one?.partner_id || under) throw new Refused(400, 'A partner is a firm we work with directly: it cannot have a partner of its own');
    }
    if (entity !== 'users' || !before || (row && row.role === 'owner' && row.active === 1)) return;
    const other = await db.prepare("SELECT 1 AS x FROM users WHERE role = 'owner' AND active = 1 AND id <> ?").bind(before.id).first();
    if (!other) throw new Refused(400, 'Keep at least one active owner');
  },
};
