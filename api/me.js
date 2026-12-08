// GET /api/me — current session (admin or member) incl. member's own status.
const { sb, verifyToken, rowToMember, MEMBER_COLS, send, wrap, idOk } = require('./_lib');

module.exports = wrap(async (req, res) => {
  const t = verifyToken(req);
  if (!t) return send(res, 401, { error: 'Not logged in' });
  if (t.role === 'admin') return send(res, 200, { role: 'admin' });
  if (!idOk(t.id)) return send(res, 401, { error: 'Invalid session' });
  const rows = await sb(`members?select=${MEMBER_COLS}&id=eq.${t.id}&limit=1`);
  if (!rows[0]) return send(res, 401, { error: 'Account not found' });
  send(res, 200, { role: 'member', member: rowToMember(rows[0]) });
});
