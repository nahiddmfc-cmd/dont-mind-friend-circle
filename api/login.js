// POST /api/login  { kind: 'admin'|'member', username, password }
const { sb, checkPassword, safeEqual, signToken, rowToMember, MEMBER_COLS, send, wrap } = require('./_lib');

module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const { kind, username = '', password = '' } = req.body || {};
  const u = String(username).trim().toLowerCase();

  if (kind === 'admin') {
    const AU = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
    const AP = process.env.ADMIN_PASSWORD;
    if (!AP) return send(res, 503, { error: 'ADMIN_PASSWORD is not set in Vercel environment variables.' });
    if (!safeEqual(u, AU) | !safeEqual(password, AP)) return send(res, 401, { error: 'Invalid username or password' });
    return send(res, 200, { token: signToken({ role: 'admin' }, 1), role: 'admin' });
  }

  if (!/^[a-z0-9_]{3,20}$/.test(u)) return send(res, 401, { error: 'Invalid username or password' });
  const rows = await sb(`members?select=${MEMBER_COLS},pass_hash&username=eq.${encodeURIComponent(u)}&limit=1`);
  const row = rows[0];
  if (!row || !row.pass_hash || !checkPassword(password, row.pass_hash)) return send(res, 401, { error: 'Invalid username or password' });
  send(res, 200, { token: signToken({ role: 'member', id: row.id }, 30), role: 'member', member: rowToMember(row) });
});
