// POST /api/contact — public "Contact Us" messages (stored for the admin inbox).
const crypto = require('crypto');
const { sb, send, wrap } = require('./_lib');

const clean = (v, n) => String(v || '').trim().slice(0, n);

module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = req.body || {};
  const name = clean(b.name, 100), contact = clean(b.contact, 100), message = clean(b.message, 2000);
  if (!name || !contact || !message) return send(res, 400, { error: 'Missing fields' });
  const id = 'msg_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  const data = { id, name, contact, purpose: clean(b.purpose, 80), message, date: new Date().toISOString().slice(0, 10), read: false };
  await sb('items', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { collection: 'messages', id, data, sort: 0 } });
  send(res, 200, { ok: true });
});
