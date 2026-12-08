// POST /api/register — public self-registration. Created as 'pending' until an admin approves.
const crypto = require('crypto');
const { sb, uploadDataUrl, hashPassword, send, wrap } = require('./_lib');

const clean = (v, n = 120) => String(v || '').trim().slice(0, n);

module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = req.body || {};
  const username = clean(b.username, 20).toLowerCase();
  const password = String(b.password || '');
  const nameEn = clean(b.nameEn), nameBn = clean(b.nameBn), phone = clean(b.phone, 30);

  if (!nameEn) return send(res, 400, { error: 'Name is required' });
  if (!phone) return send(res, 400, { error: 'Phone is required' });
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return send(res, 400, { error: 'Username: 3–20 letters, numbers or underscore' });
  if (password.length < 6) return send(res, 400, { error: 'Password must be at least 6 characters' });
  const blood = ['O+','O-','A+','A-','B+','B-','AB+','AB-'].includes(b.blood) ? b.blood : '';

  const exists = await sb(`members?select=id&username=eq.${encodeURIComponent(username)}&limit=1`);
  if (exists.length) return send(res, 409, { error: 'This username is already taken' });

  let photo = '';
  if (b.photo) photo = await uploadDataUrl(b.photo, 'members');

  const id = 'm_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  await sb('members', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: {
      id, code: '', name_en: nameEn, name_bn: nameBn, role: 'Member', blood, phone,
      email: clean(b.email), joined: new Date().toISOString().slice(0, 10), status: 'Active',
      photo, approval: 'pending', username, pass_hash: hashPassword(password)
    }
  });
  send(res, 200, { ok: true });
});
